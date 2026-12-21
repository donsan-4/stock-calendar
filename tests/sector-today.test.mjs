// 그날 사용자가 직접 지정한 테마(data/sectormap.js SECTOR_TODAY) — 12-21 사용자 "바이오로 묶어 큐리오시스 프로티나"
//  그날 묶음(radar-group, Claude가 '의료AI'로 묶음)·자동 점검·뉴스 판정보다 먼저, 그날만
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { loadWin } from "./_helpers.mjs";

const W = loadWin("radar.js", loadWin("data/sectormap.js"));
W.RADAR_GROUP = { groups: [{ name: "의료AI", stocks: ["쓰리빌리언", "프로티나", "큐리오시스"] }], audit: { 큐리오시스: { to: "AI·소프트웨어", by: "s" } } };
const lock = (n, d, nw = {}) => W.Radar.cands(n, W.Radar.dict(W, d), nw).lock;

describe("SECTOR_TODAY", () => {
  test("12-21 큐리오시스·프로티나 = 바이오(그날 묶음·점검보다 먼저)", () => {
    assert.equal(lock("큐리오시스", "2026-12-21"), "바이오");
    assert.equal(lock("프로티나", "2026-12-21"), "바이오");
  });
  test("뉴스 판정(인포스탁 is)보다도 먼저", () => assert.equal(lock("프로티나", "2026-12-21", { 프로티나: { is: 1, th: "의료AI" } }), "바이오"));
  test("지정 안 한 종목은 그날 묶음 그대로", () => assert.equal(lock("쓰리빌리언", "2026-12-21"), "의료AI"));
  test("그날에만 적용(다른 날엔 그날 묶음)", () => {
    W.SECTOR_TODAY["2099-01-01"] = { 쓰리빌리언: "바이오" };
    assert.equal(lock("쓰리빌리언", "2099-01-01"), "바이오");
    assert.equal(lock("쓰리빌리언", "2099-01-02"), "의료AI");
  });
});
