// 매크로 발표 반응 기록(tools/macrolog.mjs): 발표 묶기 · 다음 국장 거래일 · 발표 직후 등락 · 평소 대비 테마 비중
import { test } from "node:test";
import assert from "node:assert/strict";
import { releases, nextKr, fastMove, themeMove, level, num, whyOf } from "../tools/macrolog.mjs";

test("큰 발표가 있는 날만, 같은 날 다른 지표도 함께", () => {
  const L = [{ d: "2026-12-22", t: "10:00", n: "CB Consumer Confidence", i: "M", a: null, f: "101.6" },
    { d: "2026-12-23", t: "08:30", n: "Core PCE Price Index m/m", i: "H", a: "0.3%", f: "0.2%", p: "0.3%", as: "bea" },
    { d: "2026-12-23", t: "08:30", n: "Final GDP q/q", i: "H", a: null, f: "4.3%" },
    { d: "2026-12-23", t: "08:30", n: "Final GDP Price Index q/q", i: "M", a: null, f: "1.9%" }];
  const r = releases(L);
  assert.equal(r.length, 1);
  assert.deepEqual(r[0].fam, ["PCE", "GDP"]);
  assert.equal(r[0].items.length, 3);
  assert.equal(r[0].items[0].diff, 0.1);
  assert.equal(r[0].items[1].diff, null); // 실제 값이 없으면 0이 아니라 빈칸
  assert.equal(r[0].items[2].fam, null);
  assert.equal(num("-0.1%"), -0.1);
  assert.equal(num("1,234K"), 1234);
});

test("다음 국장: 휴장은 건너뛰고, 한쪽 자료가 하루 빠져도 더 이른 날", () => {
  assert.equal(nextKr("2026-12-24", ["2026-12-24", "2026-12-28"], ["2026-12-24", "2026-12-28"]), "2026-12-28");
  assert.equal(nextKr("2026-12-15", ["2026-12-16", "2026-12-17"], ["2026-12-17"]), "2026-12-16"); // 일지가 빠짐
  assert.equal(nextKr("2026-12-15", ["2026-12-17"], ["2026-12-16"]), "2026-12-16"); // 일봉이 빠짐
  assert.equal(nextKr("2026-12-28", ["2026-12-28"], ["2026-12-28"]), null);
});

test("발표 직전 봉 대비 5분·30분 뒤", () => {
  const ts = Date.parse("2026-12-23T13:30:00Z"), T = [-5, 0, 5, 10, 15, 20, 25].map((m) => (ts + m * 60e3) / 1000);
  const r = { timestamp: T, indicators: { quote: [{ close: [100, 101, 102, 102, 102, 102, 98] }] } };
  assert.deepEqual(fastMove(r, ts), { m5: 1, m30: -2 });
  assert.equal(fastMove({ timestamp: T.slice(1), indicators: { quote: [{ close: [1, 1] }] } }, ts), null);
});

test("지수: 전일 종가 대비 시가와 종가", () => {
  assert.deepEqual(level([["a", 99, 100], ["b", 101, 103]], "b"), { c: 103, chg: 3, pct: 3, open: 1 });
  assert.equal(level([["b", 101, 103]], "b"), null);
});

test("테마 비중: 평소 평균 대비, 안 나온 날은 0, 대금 기준이 다른 날은 안 섞음", () => {
  const J = (date, themes) => ({ date, at: { "15:30": { snap: "15:30", total: 100, themes: Object.entries(themes).map(([name, share]) => ({ name, share, amt: share, amtUp: 0, n: 1, up: 1 })) } } });
  const m = themeMove(J("2026-12-24", { 원전: 20, 반도체: 40 }), [J("2026-12-17", { 원전: 90 }), J("2026-12-22", { 원전: 10, 반도체: 50 }), J("2026-12-23", { 반도체: 50 }), J("2026-12-28", { 원전: 90 })]);
  assert.equal(m.baseDays, 2);
  assert.deepEqual(m.themes.map((t) => [t.name, t.avg, t.d]), [["반도체", 50, -10], ["원전", 5, 15]]);
  assert.equal(themeMove(J("2026-12-14", { 원전: 1 }), []).themes[0].avg, null);
  assert.equal(themeMove(null, []), null);
});

test("날마다 이름이 다른 같은 테마는 하나로 합쳐 비교", () => {
  const J = (date, L) => ({ date, flow: { themes: { "보안주(정보)": [1, 2, 3], "양자암호/보안": [1, 1, 1] } }, at: { "15:30": { snap: "15:30", total: 100, themes: L.map(([name, share]) => ({ name, share, amt: share, amtUp: 0, n: 1, up: 1 })) } } });
  const m = themeMove(J("2026-12-24", [["보안주(정보)", 10], ["양자암호/보안", 5], ["미분류", 3]]), [J("2026-12-23", [["정보보안/양자암호", 6]])]);
  assert.deepEqual(m.themes.map((t) => [t.name, t.share, t.avg, t.n]), [["양자암호/보안", 15, 6, 2], ["미분류", 3, 0, 1]]);
  assert.deepEqual(m.themes[0].flow, [2, 3, 4]);
});

test("명분: 발표부터 다음 날 09:00까지의 브리핑만, 그 전엔 안 남김", () => {
  const T = (s) => Date.parse(s + "+09:00"), e = { d: "2026-12-23", fam: ["PCE"], items: [{ fam: "PCE", t: "08:30" }] };
  const f = (s, t) => ({ at: T(s), t, body: t, src: [{ s: "A", url: "https://a" }] });
  const M = { usflash: { list: [f("2026-12-24T10:00", "늦음"), f("2026-12-24T01:00", "밤"), f("2026-12-23T22:31", "직후"), f("2026-12-23T20:00", "전")] }, usbrief: { mode: "post", at: T("2026-12-24T07:00"), lines: ["마감"] } };
  assert.equal(whyOf(e, M, T("2026-12-24T08:00")), null);
  const o = whyOf(e, M, T("2026-12-24T19:30"));
  assert.deepEqual([o.news.map((x) => x.t), o.part, o.close], [["직후", "밤"], false, ["마감"]]);
  M.usbrief.at = T("2026-12-25T07:00"); M.usflash.list.length = 2; // 다음 날 마감 시황은 안 붙이고, 앞이 밀려났으면 표시
  assert.deepEqual([whyOf(e, M, T("2026-12-25T19:30")).close, whyOf(e, M, T("2026-12-25T19:30")).part], [null, true]);
});
