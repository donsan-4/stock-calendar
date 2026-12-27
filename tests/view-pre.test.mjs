// 장전 조회순위 등락률(app.js nxtTraded·fillPreRates): NXT에서 거래된 보합은 0.0%, NXT 미거래 종목은 '–'(null) 또는 KRX 예상체결
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { pickFns, read } from "./_helpers.mjs";

const { nxtTraded, fillPreRates, viewPx, viewAmts, openRates } = pickFns("app.js", ["nxtTraded", "fillPreRates", "viewPx", "viewAmts", "openRates"]);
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
  test("예상체결로 채운 값만 '예상' 표시가 붙음 (12-28 사용자 \"엔키 프리장 안되는데 왜 플러스1이냐\")", () => {
    const go = (rate, snaps, ex) => { const rows = [{ code: "A", name: "가", rate }]; fillPreRates(rows, snaps, nxtTraded(snaps), new Map(ex)); return [rows[0].rate, !!rows[0].est]; };
    assert.deepEqual(go(0, [kw("08:50", 0)], [["A", 1.09]]), [1.09, true]);
    assert.deepEqual(go(1.5, [kw("08:50", 1.5)], [["A", 1.09]]), [1.5, false]);
    assert.deepEqual(go(0, [kw("08:50", 0)], []), [null, false]);
  });
  test("예상 등락률은 테마 카드 자료(VR_NOW)로 안 넘어감", () => assert.match(read("app.js"), /VR_NOW = \{[^\n]*rate: x\.est \? null : x\.rate/));
  test("08:00 전(스냅샷 없음)은 0 → null", () => assert.equal(run({ rate: 0 }), null));
  test("등락률이 있으면 그대로", () => assert.equal(run({ rate: 4.7 }, { snaps: [kw("08:10", 1)] }), 4.7));
  test("채움 종목의 0은 최근 스냅샷 값으로", () => {
    assert.equal(run({ rate: 0, fill: 1 }, { snaps: [kw("08:05", 0), { t: "08:10", s: [["A", "가", 1.2, 30]] }] }), 1.2);
  });
});

describe("조회순위 주가(viewPx): 화면 등락률과 같은 응답에서 온 주가만", () => {
  const snaps = [{ t: "10:59", vpx: [["A", 1000, 1.5]] }, { t: "11:00", vpx: [["A", 1010, 2.51], ["B", 1326000, 0], ["C", 0, 3]] }];
  const px = (code, rate, sn = snaps) => viewPx(sn)({ code, rate });
  test("코드·등락률이 같으면 그 주가", () => { assert.equal(px("A", 2.51), 1010); assert.equal(px("A", 1.5), 1000); assert.equal(px("B", 0), 1326000); });
  test("등락률이 다른 값(다른 시각·시장)이면 주가 없음", () => assert.equal(px("A", 2.4), null));
  test("등락률이 '–'이거나 주가 0·없는 종목은 주가 없음", () => { assert.equal(px("B", null), null); assert.equal(px("C", 3), null); assert.equal(px("Z", 1), null); });
  test("장전 예상체결은 예상가, 예전 모양(가격 없음)은 건너뜀", () => {
    assert.equal(px("A", 2.5, [{ t: "08:35", vexp: [["A", 2.5, 5120]] }]), 5120);
    assert.equal(px("A", 2.5, [{ t: "08:35", vexp: [["A", 2.5]] }]), null);
  });
});

describe("조회순위 대금(viewAmts)", () => {
  const kwf = (o) => ({ source: "kiwoom-rest ka10032", snaps: [{ t: "19:59", ...o }] }), kis = (o) => ({ source: "kis volume-rank", snaps: [{ t: "15:49", ...o }] });
  test("키움 등락률 순위의 추정 대금보다 실제 대금(대금 순위)", () => {
    assert.equal(viewAmts([kis({ up: [["A", "가", 25, 1362.7]] }), kwf({ s: [["A", "가", 22, 1459.7]], up: [["A", "가", 22, 1492]] })]).get("A"), 1459.7);
    assert.equal(viewAmts([kwf({ dn: [["A", "가", -9, 90]] }), kis({ vamt: [["A", 80]] })]).get("A"), 80);
  });
  test("실제 대금이 없으면 추정이라도", () => assert.equal(viewAmts([kwf({ up: [["A", "가", 22, 300]] })]).get("A"), 300));
  test("같은 날 누적이라 큰 값(장전 KRX 몇억이 NXT 대금을 안 가림)", () => assert.equal(viewAmts([kis({ s: [["A", "가", 1, 900]], view: [["A", "가", 1, 1]] })]).get("A"), 900));
});

describe("9시 직후 조회순위 등락률 (12-24 사용자 \"시세 왜빨리안되냐\")", () => {
  const go = (rate, t, snaps, traded = []) => { const rows = [{ code: "A", name: "가", rate }]; openRates(rows, t, snaps, new Set(traded)); return rows[0].rate; };
  const kis = (t, r, amt) => ({ t, view: [["A", "가", r, amt]], vpx: [["A", 25650, r]] });
  test("키움 09:00의 0.0은 한투 9시 값으로", () => assert.equal(go(0, "09:00", [kw("09:00", 0), kis("09:00", 220.62, 274.7)]), 220.62));
  test("아직 아무 값도 없으면 0.0%가 아니라 null", () => assert.equal(go(0, "09:00", [kw("09:00", 0), { t: "08:59", view: [["A", "가", 5, 0]] }]), null));
  test("NXT에서 거래된 보합, 대금 있는 보합은 0", () => {
    assert.equal(go(0, "09:00", [kw("09:00", 0)], ["A"]), 0);
    assert.equal(go(0, "09:01", [kis("09:01", 0, 12)]), 0);
  });
  test("키움이 한 번 건너뛰면 더 새 한투 값, 같은 시각이면 키움 값 그대로", () => {
    assert.equal(go(10, "09:02", [kis("09:03", 12, 50)]), 12);
    assert.equal(go(10, "09:02", [kis("09:02", 12, 50)]), 10);
  });
  test("09:05 뒤의 0.0은 진짜 보합", () => assert.equal(go(0, "09:06", [kw("09:06", 0)]), 0));
});
