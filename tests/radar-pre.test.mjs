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
  // 12-25 사용자 "현차 5% 밑으로 간다고 통째로 빼면 어떻게 하냐", "돈들어온건 팩튼데", "마이너스로 가는것만 아니면 내비둬"
  test("한 번 테마에 센 종목은 5% 아래 대형주가 돼도, 1%대로 식어도 합계에 남음. 마이너스가 되면 빠짐", () => {
    const first = at("14:00", { 큰차: { rate: 5.5 } });
    assert.equal(sum(run([first], "14:00"), "로봇"), 12000);
    const v = (o) => sum(run([first, at("14:30", o)], "14:30"), "로봇");
    assert.equal(v({ 큰차: { rate: 3, add: 500 } }), 12500);
    assert.equal(v({ 큰차: { rate: 0.2 }, 로봇나: { rate: 0.5 } }), 12000);
    assert.equal(v({ 큰차: { rate: -0.3 } }), 5000);
    assert.equal(v({ 큰차: { rate: 3 }, 로봇나: { rate: -1 } }), 10000);
  });
  test("한 번도 5%를 못 간 대형주는 앞 스냅샷이 있어도 안 셈", () => {
    assert.equal(sum(run([at("14:00", { 큰차: { rate: 3 } }), at("14:30", { 큰차: { rate: 4 } })], "14:30"), "로봇"), 5000);
  });
  test("센 종목이 목록에서 사라지면 마지막 대금 그대로 남고, 하루 내내 합계가 줄지 않음", () => {
    const b = at("14:30"); b.s = b.s.filter((r) => r[1] !== "로봇나");
    assert.equal(sum(run([at("14:00"), b], "14:30"), "로봇"), 12000);
    const day = [5.5, 4.4, 3, 5.2, 1, 4.6, 2].map((rate, i) => at(`1${i}:00`.replace("10:", "10:").slice(0, 5), { 큰차: { rate, add: i * 100 }, 로봇가: { add: i * 10 } }));
    day.forEach((x, i) => { x.t = `${10 + i}:00`; });
    const seq = day.map((x) => sum(run(day, x.t), "로봇"));
    assert.deepEqual(seq, [...seq].sort((p, q) => p - q));
    assert.equal(seq.at(-1), 12000 + 600 + 60);
  });
  test("섰던 카드는 대장이 5% 아래로 밀려도 2% 넘는 종목이 있으면 남고, 처음부터 4.9%면 안 섬", () => {
    const names = (snaps, t) => run(snaps, t).map((x) => x.name);
    const cool = { 위성가: { rate: 4.9 }, 위성나: { rate: 4.6 } };
    assert.equal(names([at("14:00"), at("14:30", cool)], "14:30").includes("우주항공"), true);
    assert.equal(names([at("14:30", cool)], "14:30").includes("우주항공"), false);
    assert.equal(names([at("14:00"), at("14:30", { 위성가: { rate: 3.2 }, 위성나: { rate: 2.1 } })], "14:30").includes("우주항공"), true);
    assert.equal(names([at("14:00"), at("14:30", { 위성가: { rate: 1.8 }, 위성나: { rate: 1.2 } })], "14:30").includes("우주항공"), false);
  });
  test("300억 미만이거나 장 마감 뒤엔 표시 없음", () => {
    assert.equal(run([at("13:30"), at("14:00", { 위성가: { add: 200 } })], "14:00").some((x) => x.hot30), false);
    assert.equal(run([at("15:20"), at("15:50", { 위성가: { add: 900 } })], "15:50").some((x) => x.hot30), false);
  });
});

// 12-25 사용자 "삼성에스디에스는 보안 아니냐": 사람이 고정한 종목은 오늘 자기 기사가 있을 때만 그날 묶음이 다른 테마로 옮김
describe("그날 묶음과 사람 고정표", () => {
  const snaps = [{ t: "10:00", s: [["1", "에스디에스", 6, 2000], ["2", "보안가", 12, 900], ["3", "에이아이가", 8, 900], ["4", "에이아이나", 7, 800]] }];
  const Wg = () => ({ SECTOR_FIX: { 에스디에스: "보안", 보안가: "보안", 에이아이가: "AI·소프트웨어", 에이아이나: "AI·소프트웨어" }, RADAR_GROUP: { groups: [{ name: "AI·소프트웨어", w: "", stocks: ["에스디에스", "에이아이가", "에이아이나"] }] } });
  test("자기 기사가 없으면 고정표 테마 그대로", () => {
    assert.equal(build({ date: DAY, snaps }, Wg(), {}, "10:00").all["에스디에스"], "양자암호/보안");
  });
  test("오늘 자기 기사가 있으면 그날 묶음을 따름", () => {
    assert.equal(build({ date: DAY, snaps }, Wg(), { 에스디에스: { title: "에스디에스, AI 데이터센터 수주", th: "AI·소프트웨어" } }, "10:00").all["에스디에스"], "AI·소프트웨어");
  });
});

// 12-28 사용자 "양자암호에 엔키가 왜 안보이냐 돈은 겁나 터졌는데": 카드 돈 1위가 5% 아래로 밀리자 맨 끝(7번째)으로 가 화면에서 사라지던 일
describe("돈 큰 종목이 카드에서 안 사라짐", () => {
  const names = ["큰손", "나", "다", "라", "마", "바", "사", "아"], Wb = { SECTOR_FIX: Object.fromEntries(names.map((n) => [n, "보안"])) };
  const at = (t, big, amt = 1336) => ({ t, s: names.map((n, i) => (i ? [String(i), n, 6 + i, 100 + i * 10, 15] : ["0", n, big, amt, 6.1])) });
  const order = (snaps, t) => build({ date: "2026-12-28", snaps }, Wb, null, t).themes[0].stocks.map((x) => x.name);
  test("센 종목은 5% 아래로 밀려도 300억 미만 종목보다 앞(첫 쪽)", () => {
    assert.equal(order([at("09:08", 5.55, 825), at("09:21", 4.26)], "09:21")[0], "큰손");
  });
  test("한 번도 테마에 안 센 대형주는 예전대로 맨 뒤", () => {
    assert.equal(order([at("09:21", 3)], "09:21").at(-1), "큰손");
  });
  test("앞 종목이 많아도 대금 1위는 화면에 보이는 6번째 안", () => {
    const hot = (t, big) => ({ t, s: at(t, big).s.map((r, i) => (i ? [r[0], r[1], r[2], 400 + i, 15] : r)) });
    const L = order([hot("09:08", 5.55), hot("09:21", 4.26)], "09:21");
    assert.equal(L.indexOf("큰손"), 5); assert.equal(L.length, 8); assert.equal(new Set(L).size, 8);
  });
});

// 12-31 속도: 첫 화면의 하루치 앞 계산을 조각내 먼저 돌려도(prime) 카드가 예전과 같아야 함
describe("앞 계산 나눠 돌리기(prime)", () => {
  const { prime } = globalThis.Radar;
  const fix = { 가: "로봇", 나: "로봇", 다: "보안", 라: "보안" };
  const row = (a, b, c, d, m) => [["1", "가", a, 900 * m, 12], ["2", "나", b, 700 * m, 9], ["3", "다", c, 1200 * m, 14], ["4", "라", d, 500 * m, 8]];
  const file = { date: DAY, snaps: [{ t: "08:40", s: row(3, 2, 4, 2, 0.2) }, { t: "09:05", s: row(9, 6, 12, 7, 1) }, { t: "10:00", s: row(3, 1.5, 11, 3, 2) }, { t: "11:00", s: row(0.4, 5, 0.2, 6, 3) }, { t: "13:00", s: row(-1, 6, 3, 7, 4) }] };
  const fresh = () => ({ SECTOR_FIX: { ...fix } }); // 기억은 SECTOR_FIX 에 묶이므로 새로 만들면 처음 연 화면과 같음
  for (const at of [null, "11:00", "09:05", "08:40", "07:00"]) test(`${at || "끝"}까지: 나눠 돌린 뒤 build = 바로 build`, () => {
    const a = build(file, fresh(), null, at), W = fresh(); let n = 0;
    for (const _ of prime(file, W, null, at)) n++;
    assert.deepEqual(build(file, W, null, at), a);
    if (!at) { assert.equal(n, 3); assert.equal([...prime(file, W, null, at)].length, 0); } // 앞 3개를 하나씩, 이미 셌으면 안 함
  });
  test("자료가 없으면 아무 일도 안 함", () => { assert.equal([...prime(null, fresh(), null)].length, 0); });
});
