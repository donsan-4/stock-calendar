// 실시간 주도테마 되감기 08:00부터(12-24 사용자 "8시부터 되게"): NXT 프리를 정규장 앞에 붙여도 09:00 뒤 계산은 그대로
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

createRequire(import.meta.url)("../radar.js");
const { withPre, build } = globalThis.Radar;
const DAY = "2026-12-24", W = { SECTOR_FIX: { 가: "로봇", 나: "로봇" } };
const s = (r, a) => [["1", "가", r, a], ["2", "나", r - 1, a / 2]];
const krx = { date: DAY, snaps: [{ t: "09:00", s: s(6, 900) }, { t: "09:20", s: s(8, 2000) }] };
const pre = { date: DAY, market: "NXT 프리마켓", snaps: [{ t: "08:00", s: [] }, { t: "08:05", s: s(3.5, 200) }, { t: "08:50", s: s(30, 700) }] };
const strip = ({ times, ...R }) => R;

describe("NXT 프리 붙이기", () => {
  test("08시대가 앞에 오고, 빈 스냅샷은 뺌", () => {
    assert.deepEqual(withPre(krx, pre).snaps.map((x) => x.t), ["08:05", "08:50", "09:00", "09:20"]);
  });
  test("날짜가 다르거나 프리가 없으면 그대로, 정규장이 없으면 프리만", () => {
    assert.equal(withPre(krx, { ...pre, date: "2026-12-23" }), krx);
    assert.equal(withPre(krx, null), krx);
    assert.equal(withPre(null, pre).src, "pre");
    assert.equal(withPre(null, null), null);
  });
  test("09:00 뒤 결과는 프리를 붙이기 전과 똑같음(상한가 시각·30분 유입 포함)", () => {
    const m = withPre(krx, pre);
    for (const t of ["09:00", "09:20", null]) assert.deepEqual(strip(build(m, W, null, t)), strip(build(krx, W, null, t)));
  });
  test("08시대는 프리 기준(대장 3%↑)으로 카드가 생김", () => {
    const R = build(withPre(krx, pre), W, null, "08:05");
    assert.equal(R.t, "08:05"); assert.equal(R.themes[0]?.name, "로봇");
  });
});

// 12-24 사용자 카드 승인: 엔키화이트햇(고가 +15%)이 4.86%로 밀리는 순간 7,000억이 합계에서 빠지던 일, 최근 30분 돈 1위 표시
describe("테마 합계와 30분 돈 1위", () => {
  const W2 = { SECTOR_FIX: { 큰보안: "보안", 작은보안: "보안", 큰차: "로봇", 로봇가: "로봇", 로봇나: "로봇", 위성가: "우주항공", 위성나: "우주항공" } };
  const at = (t, o) => ({ t, s: [["1", "큰보안", 4.8, 7000, 15.4], ["2", "작은보안", 12, 1500, 13], ["3", "큰차", 4.8, 7000, 6], ["4", "로봇가", 20, 3000, 22], ["5", "로봇나", 8, 2000, 9], ["6", "위성가", 25, 1000, 26], ["7", "위성나", 9, 600, 10]].map((r) => [r[0], r[1], o?.[r[1]]?.rate ?? r[2], r[3] + (o?.[r[1]]?.add || 0), r[4]]) });
  const run = (snaps, t) => build({ date: DAY, snaps }, W2, null, t).themes;
  const sum = (T, n) => Math.round(T.find((x) => x.name === n)?.sum || 0);
  test("오늘 10% 넘었던 종목은 5% 아래로 밀려도 합계에 남고, 10%를 못 간 대형주는 빠짐(3%대)", () => {
    const T = run([at("15:00", { 큰보안: { rate: 3 }, 큰차: { rate: 3 } })]);
    assert.equal(sum(T, "양자암호/보안"), 8500); assert.equal(sum(T, "로봇"), 5000);
  });
  test("2% 아래로 밀리면 10% 넘었던 종목도 빠짐", () => {
    const x = at("15:00", { 큰보안: { rate: 1.5 } }); x.s.push(["8", "작은보안2", 9, 600, 10]);
    const T = build({ date: DAY, snaps: [x] }, { SECTOR_FIX: { ...W2.SECTOR_FIX, 작은보안2: "보안" } }, null, "15:00").themes;
    assert.equal(sum(T, "양자암호/보안"), 2100);
  });
  test("5%를 넘었던 대형주는 4.5%까지 남아 5% 턱에서 들락날락하지 않음", () => {
    const v = (rate) => sum(run([at("15:00", { 큰차: { rate } })]), "로봇");
    assert.equal(v(5.1), 12000); assert.equal(v(4.8), 12000); assert.equal(v(4.4), 5000);
  });
  test("30분 돈 1위는 순서를 안 바꾸고 표시만: 누적 3위여도 최근 돈이 제일 많으면 붙음, 대형주 돈은 안 셈", () => {
    const T = run([at("13:30", { 큰차: { rate: 3 } }), at("14:00", { 위성가: { add: 500 }, 큰차: { add: 3000, rate: 3 }, 로봇가: { add: 100 } })], "14:00");
    assert.deepEqual(T.map((x) => x.name), ["양자암호/보안", "로봇", "우주항공"]);
    assert.deepEqual(T.filter((x) => x.hot30).map((x) => x.name), ["우주항공"]);
  });
  test("300억 미만이거나 장 마감 뒤엔 표시 없음", () => {
    assert.equal(run([at("13:30"), at("14:00", { 위성가: { add: 200 } })], "14:00").some((x) => x.hot30), false);
    assert.equal(run([at("15:20"), at("15:50", { 위성가: { add: 900 } })], "15:50").some((x) => x.hot30), false);
  });
});
