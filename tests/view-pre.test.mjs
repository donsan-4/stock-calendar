// 장전 조회순위 등락률(app.js nxtTraded·fillPreRates): NXT에서 거래된 보합은 0.0%, NXT 미거래 종목은 '–'(null) 또는 KRX 예상체결
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { pickFns } from "./_helpers.mjs";

const { nxtTraded, fillPreRates } = pickFns("app.js", ["nxtTraded", "fillPreRates"]);
const run = (row, { snaps = [], all = snaps, ex = [] } = {}) => {
  const rows = [{ code: "A", name: "가", ...row }];
  fillPreRates(rows, snaps, nxtTraded(all), new Map(ex));
  return rows[0].rate;
};
const kw = (t, rate) => ({ t, view: [["A", "가", rate, 0]] });

describe("장전 조회순위 등락률", () => {
  test("키움 0.0 + 한투 대금 있음(vamt·거래대금 순위·조회순위) → 보합 0", () => {
    assert.equal(run({ rate: 0 }, { snaps: [kw("08:10", 0), { t: "08:10", vamt: [["A", 44.2]] }] }), 0);
    assert.equal(run({ rate: 0 }, { snaps: [kw("08:10", 0), { t: "08:10", s: [["A", "가", 0, 44.1]] }] }), 0);
    assert.equal(run({ rate: 0 }, { snaps: [{ t: "08:10", view: [["A", "가", 0, 44.1]] }] }), 0);
  });
  test("한투가 멈춰 대금이 없어도 아까 키움 등락률이 움직였으면 → 보합 0", () => {
    assert.equal(run({ rate: 0 }, { snaps: [kw("08:10", 0)], all: [kw("08:04", -0.19), kw("08:10", 0)] }), 0);
  });
  test("방금 보합이 된 종목은 1분 전 등락률이 아니라 지금 값 0", () => {
    assert.equal(run({ rate: 0 }, { snaps: [kw("08:06", -0.39), kw("08:07", 0)] }), 0);
  });
  test("NXT 미거래(키움 0.0, 한투 빈칸·대금 0) → null, 예상체결이 있으면 그 값", () => {
    const snaps = [kw("08:35", 0), { t: "08:35", view: [["A", "가", null, 0]] }];
    assert.equal(run({ rate: 0 }, { snaps }), null);
    assert.equal(run({ rate: 0 }, { snaps, ex: [["A", 2.5]] }), 2.5);
    assert.equal(run({ rate: null }, { snaps, ex: [["A", 0]] }), 0);
  });
  test("08:00 전(스냅샷 없음)은 0 → null", () => assert.equal(run({ rate: 0 }), null));
  test("등락률이 있으면 그대로", () => assert.equal(run({ rate: 4.7 }, { snaps: [kw("08:10", 1)] }), 4.7));
  test("채움 종목의 0은 최근 스냅샷 값으로", () => {
    assert.equal(run({ rate: 0, fill: 1 }, { snaps: [kw("08:05", 0), { t: "08:10", s: [["A", "가", 1.2, 30]] }] }), 1.2);
  });
});
