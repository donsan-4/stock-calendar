// 사용자가 두 번 고쳐 준 것이 다음 날 또 틀리지 않게(12-24 "니가 했던것들의 문제점을 파악해보고, 개선점을 학습해")
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { loadWin } from "./_helpers.mjs";

process.env.RADAR_NO_MAIN = "1";
const { userSet, __test } = await import("../tools/radarnews.mjs");
const W = loadWin("radar.js", loadWin("data/sectormap.js"));
const lock = (n, d, nw = {}) => W.Radar.cands(n, W.Radar.dict(W, d), nw).lock;

describe("하루짜리 지정이 없는 날에도 로봇", () => {
  const D = "2099-03-02";
  test("LG전자, 현대오토에버, HL만도 기본값 = 로봇", () => ["LG전자", "현대오토에버", "HL만도"].forEach((n) => assert.equal(lock(n, D), "로봇")));
  test("점검이 다른 카드로 옮긴 기록이 있어도 로봇(12-24 실제 기록)", () => {
    W.RADAR_GROUP = { audit: { 현대오토에버: { to: "AI·소프트웨어", by: "s" }, HL만도: { to: "자동차", by: "h" } } };
    ["현대오토에버", "HL만도"].forEach((n) => assert.equal(lock(n, D), "로봇"));
  });
  test("그날 묶음이 다르면 그날 묶음이 먼저", () => {
    W.RADAR_GROUP = { groups: [{ name: "AI·소프트웨어", stocks: ["현대오토에버"] }] };
    assert.equal(lock("현대오토에버", D, { 현대오토에버: { title: "현대오토에버 AI" } }), "AI·소프트웨어");
    W.RADAR_GROUP = null;
  });
});

describe("userSet: 자동 점검이 안 건드리는 종목", () => {
  const w = { SECTOR_TODAY: { "2099-03-02": { 대우건설: "원전" } } }, d = "2099-03-02";
  test("그날 사용자가 정한 종목", () => assert.ok(userSet(w, d, "대우건설", "원전")));
  test("다른 날, 안 정한 종목은 점검 대상", () => { assert.ok(!userSet(w, "2099-03-03", "대우건설", "원전")); assert.ok(!userSet(w, d, "GS건설", "건설")); });
  const vc = [{ n: "아주IB투자", rate: 18 }, { n: "미래에셋벤처투자", rate: 5 }];
  test("우주주가 같이 오르면 아주IB투자는 우주항공 그대로", () => assert.ok(userSet(w, d, "아주IB투자", "우주항공", [...vc, { n: "켄코아에어로스페이스", rate: 6.9 }])));
  test("창투사 둘만 남았거나 우주주가 내리면 해당 없음", () => { assert.ok(!userSet(w, d, "아주IB투자", "우주항공", vc)); assert.ok(!userSet(w, d, "아주IB투자", "우주항공", [...vc, { n: "AP위성", rate: -1.6 }])); });
  test("다른 카드에 있으면 해당 없음", () => assert.ok(!userSet(w, d, "아주IB투자", "바이오", [{ n: "에이비엘바이오", rate: 5 }])));
});

describe("검사와 점검 코드가 userSet을 부름", () => {
  test("cardCheck, audit 둘 다", () => { assert.match(String(__test.cardCheck), /userSet\(/); assert.match(String(__test.audit), /userSet\(/); });
});
