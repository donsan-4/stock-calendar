// '지금 이슈' 순위(tools/issues.mjs, issues.js): 언론사 수로 세기, 한 시간 전 비교, AI 답 확인
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { read } from "./_helpers.mjs";
import { accept, articles, attach, cluster, lines, noise, numbersOk, rank, run, short, system, winOf } from "../tools/issues.mjs";

const NOW = Date.parse("2026-12-29T09:00:00+09:00"), M = 6e4;
const P = ["www.yna.co.kr", "www.hankyung.com", "www.mk.co.kr", "www.edaily.co.kr", "www.mt.co.kr", "www.fnnews.com", "www.sedaily.com", "www.asiae.co.kr"];
const art = (title, k, ago, n = 0) => ({ t: NOW - ago * M, title, url: `https://${P[k]}/a/${encodeURIComponent(title)}${k}${n}` });
const chip = (k, ago) => art("앱클론 혈액암 치료제 임상 2상 환자 67% 완전관해", k, ago), oil = (k, ago) => art("美 쿠바 공습에도 국제유가 하락 WTI 79달러", k, ago);
const feed = { nv: [0, 1, 2, 3, 4].map((k) => chip(k, 10 + k)), rss: [...[0, 1, 2, 3].map((k) => oil(k, 100)), oil(4, 5), ...Array.from({ length: 6 }, (_, k) => art(`서로 다른 작은 소식 ${"가나다라마바"[k].repeat(6)}`, k, 20))] };
const ai = async (tag, sys, user) => {
  const no = (re) => user.split("\n").map((l, i) => (re.test(l) ? i + 1 : 0)).filter(Boolean);
  return { issues: [{ n: no(/쿠바/), r: "美 쿠바 공습", t: "美 쿠바 공습에도 유가 하락", w: "유가가 79달러로 내렸어요.", th: "지정학", s: [] },
    { n: no(/앱클론/), r: "앱클론 임상 성공", t: "앱클론 치료제 임상 2상 67% 완전관해", w: "환자 67%가 완전관해예요. 시장은 9조 원이에요.", th: "바이오", s: ["앱클론", "셀트리온"] }] };
};

test("같은 언론사가 여러 번 써도 한 곳, 목표가와 홍보성 기사는 뺌", () => {
  const a = articles({ nv: [chip(0, 5), { ...chip(0, 6), url: "https://www.yna.co.kr/z" }, chip(1, 5)], rss: [chip(1, 5)] }, NOW, 2);
  assert.equal(a.length, 3); assert.equal(cluster(a).length, 1);
  for (const t of ["삼성전자 목표가 30만원으로 상향", "[브랜드평판] 로봇 상장기업 12월 1위", "카카오뱅크 OX 퀴즈, 12월 29일 정답은?"]) assert.ok(noise(t), t);
  assert.ok(!noise("앱클론, 혈액암 치료제 임상 2상 환자 67% 완전관해"));
});
test("평일 낮은 2시간, 밤과 주말은 6시간", () => {
  assert.equal(winOf(NOW), 2); assert.equal(winOf(NOW + 13 * 36e5), 6); assert.equal(winOf(Date.parse("2026-12-26T10:00:00+09:00")), 6);
});
test("순위는 언론사 수, 한 시간 안에 처음 나온 이슈는 '새로'", async () => {
  const { out, st } = await run(feed, {}, NOW, ai);
  assert.deepEqual(out.items.map((x) => [x.t.slice(0, 3), x.c, x.m]), [["美 쿠", 5, 0], ["앱클론", 5, "new"]]);
  assert.deepEqual(out.items[1].s, ["앱클론"], "제목에 없는 종목은 빠짐");
  assert.equal(out.items[1].w, "환자 67%가 완전관해예요.", "제목에 없는 숫자가 든 문장은 빠짐");
  assert.equal(out.at, NOW);
  // AI 가 멈춰도 직전 이슈에 새 기사를 붙여 다시 셈. at 은 그대로라 오래되면 화면이 숨김
  const r = await run({ ...feed, nv: [...feed.nv, { ...chip(5, 0), t: NOW + 11 * M }] }, JSON.parse(JSON.stringify(st)), NOW + 12 * M, async () => null);
  assert.deepEqual(r.out.items.map((x) => [x.t.slice(0, 3), x.c]), [["앱클론", 6], ["美 쿠", 5]]);
  assert.equal(r.out.at, NOW);
});
test("이름표가 같은 사건이면 이어지고, 번호를 두 번 쓰거나 없는 번호면 버림", async () => {
  const { st } = await run(feed, {}, NOW, ai), ls = lines(cluster(articles(feed, NOW, 2)), st.issues), k = ls.findIndex((x) => /앱클론/.test(x.text)) + 1;
  assert.match(ls[k - 1].text, /기존 i2/);
  const g = accept({ issues: [{ n: [k], id: "i2", r: "가", t: "나" }, { n: [k, 999], id: "i2", r: "다", t: "라" }, { n: "x" }] }, ls, st.issues, 9);
  assert.deepEqual(g.issues.map((x) => x.id), ["i2"]);
  assert.deepEqual(accept(null, ls).issues, []);
});
test("한 시간 전보다 오르내린 만큼 화살표", () => {
  const A = articles({ nv: [...[0, 1, 2, 3].map((k) => oil(k, 90)), ...[0, 1].map((k) => chip(k, 80)), ...[2, 3, 4].map((k) => chip(k, 5))] }, NOW, 3);
  const is = [/쿠바/, /앱클론/].map((re, i) => ({ id: `i${i}`, r: "r", t: "제목", w: "", th: "", s: [], urls: A.filter((x) => re.test(x.title)).map((x) => x.url) }));
  assert.deepEqual(rank(is, attach(is, A).mem, NOW, 2).map((x) => [x.id, x.c, x.m]), [["i1", 5, 1], ["i0", 4, -1]]);
});
test("숫자는 제목에 있는 것만, AI 에게도 못 박음", () => {
  assert.ok(numbersOk("1627억 달러 적자", "11월 무역적자 1,627억 달러")); assert.ok(!numbersOk("34.7조", "국민성장펀드 34조7천억"));
  assert.match(system(), /지어내지 않는다/);
});
test("짧은 제목은 낱말 중간에서 안 잘림", () => {
  assert.equal(short("삼성, CES 2027에 C랩 스타트업 15곳 출격"), "삼성, CES 2027에 C랩"); assert.equal(short("앱클론 임상 2상 성공"), "앱클론 임상 2상 성공");
  assert.equal(short("개미 코스피 손실 29조, 7764 돼야 본전이에요"), "개미 코스피 손실 29조");
  assert.ok(noise("[오늘의 투자전략] 코스피 배당락에도 반등 전망"));
});
test("화면: 이름으로 가장 최근 등락률을 찾고 지난 날 값은 안 섞음", () => {
  const w = {}; vm.runInNewContext(read("issues.js"), { window: w, document: { getElementById: () => null } });
  const f = [{ date: "2026-12-29", snaps: [{ t: "08:50", s: [["1", "가", 1.5]] }, { t: "09:10", s: [["1", "가", 2.5]] }] }, { date: "2026-12-28", snaps: [{ t: "20:00", s: [["2", "나", 9]] }] }, null];
  assert.equal(JSON.stringify(w.DsIssue.ratesOf(f, new Set(["가", "나"]))), JSON.stringify({ 가: { code: "1", rate: 2.5 } }));
});
