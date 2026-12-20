// 주도주 규칙(app.js) — 12-09 사용자 "거래대금 2000억 + 고가 15% 못 채운 애는 주도에 절대 넣지 마"
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { pickFns } from "./_helpers.mjs";

const A = pickFns("app.js", ["AMT_HL_MIN", "RATE_HL_MIN", "isAmtHl", "isLead", "leadOrder", "flowAmtMin"]);

describe("주도 문턱 상수", () => {
  test("대금 2,000억 · 등락률 15%", () => {
    assert.equal(A.AMT_HL_MIN, 2000);
    assert.equal(A.RATE_HL_MIN, 15);
  });
});

describe("isLead (대금 2,000억↑ + 고가 15%↑)", () => {
  test("정확히 문턱이면 통과(경계 포함)", () => assert.equal(A.isLead({ amount: 2000, high: 15 }), true));
  test("둘 다 넉넉하면 통과", () => assert.equal(A.isLead({ amount: 8000, high: 29.9, rate: 12 }), true));
  test("고가가 있으면 종가 등락률이 낮아도 고가 기준으로 통과", () => assert.equal(A.isLead({ amount: 3000, high: 16, rate: 3 }), true));
  test("고가가 없으면 등락률로 판단", () => assert.equal(A.isLead({ amount: 3000, rate: 15 }), true));
  test("대금 1,999억이면 탈락", () => assert.equal(A.isLead({ amount: 1999, high: 30 }), false));
  test("고가 14.99%면 탈락", () => assert.equal(A.isLead({ amount: 9000, high: 14.99 }), false));
  test("고가가 낮으면 등락률이 높아도 고가 기준으로 탈락(high 우선)", () => assert.equal(A.isLead({ amount: 9000, high: 10, rate: 20 }), false));
  test("대금이 없으면 탈락", () => assert.equal(A.isLead({ high: 30 }), false));
  test("대금 null 이면 탈락", () => assert.equal(A.isLead({ amount: null, high: 30 }), false));
  test("등락률·고가 둘 다 없으면 탈락", () => assert.equal(A.isLead({ amount: 5000 }), false));
  test("하락 종목은 탈락", () => assert.equal(A.isLead({ amount: 5000, high: -3, rate: -5 }), false));
});

describe("isAmtHl (노란 형광펜: 대금 2,000억↑ + 등락률 15%↑)", () => {
  test("둘 다 채우면 true", () => assert.equal(A.isAmtHl({ amount: 2000, rate: 15 }), true));
  test("등락률은 종가 기준(고가는 안 봄)", () => assert.equal(A.isAmtHl({ amount: 5000, rate: 10, high: 25 }), false));
  test("등락률 없으면 false", () => assert.equal(A.isAmtHl({ amount: 5000 }), false));
  test("대금 없으면 false", () => assert.equal(A.isAmtHl({ rate: 20 }), false));
});

describe("leadOrder (테마별 대장 1개 → 주도1·2 순서)", () => {
  const L = (sectors, extra = {}) => ({ sectors, ...extra });
  test("문턱 못 넘은 종목은 사람이 rank 를 넣어도 빠짐", () => {
    const out = A.leadOrder(L([{ name: "로봇", stocks: [{ name: "가", amount: 1500, high: 30, rank: 1 }, { name: "나", amount: 3000, high: 20 }] }]));
    assert.deepEqual(out.map((x) => x.name), ["나"]);
  });
  test("테마마다 대장 1개만", () => {
    const out = A.leadOrder(L([{ name: "로봇", stocks: [{ name: "가", amount: 5000, high: 30, rate: 30 }, { name: "나", amount: 3000, high: 20, rate: 18 }] }]));
    assert.equal(out.length, 1);
    assert.equal(out[0].name, "가");
    assert.equal(out[0].sector, "로봇");
  });
  test("대장 = 대금 순위 + 등락률 순위 합이 가장 작은 종목", () => {
    // 가: 대금 1위·등락 3위(합 2) / 나: 대금 2위·등락 1위(합 1) → 나
    const out = A.leadOrder(L([{ name: "보안", stocks: [
      { name: "가", amount: 9000, high: 16, rate: 16 }, { name: "나", amount: 5000, high: 30, rate: 30 }, { name: "다", amount: 2500, high: 25, rate: 25 },
    ] }]));
    assert.equal(out[0].name, "나");
  });
  test("순위 합이 같으면 대금 큰 쪽", () => {
    // 가: 대금 0·등락 1 = 1 / 나: 대금 1·등락 0 = 1 → 대금 큰 가
    const out = A.leadOrder(L([{ name: "원전", stocks: [{ name: "가", amount: 9000, high: 20, rate: 16 }, { name: "나", amount: 3000, high: 30, rate: 29 }] }]));
    assert.equal(out[0].name, "가");
  });
  test("사람 지정 rank 가 먼저", () => {
    const out = A.leadOrder(L([
      { name: "로봇", stocks: [{ name: "가", amount: 9000, high: 30, rate: 30 }] },
      { name: "조선", stocks: [{ name: "나", amount: 2500, high: 16, rate: 16, rank: 1 }] },
    ]));
    assert.deepEqual(out.map((x) => x.name), ["나", "가"]);
  });
  test("rank 없으면 형광펜(종가 15%↑) 종목 먼저, 그다음 대금 큰 순", () => {
    const out = A.leadOrder(L([
      { name: "A", stocks: [{ name: "큰대금", amount: 9000, high: 20, rate: 5 }] },
      { name: "B", stocks: [{ name: "형광펜", amount: 2500, high: 20, rate: 18 }] },
      { name: "C", stocks: [{ name: "중간", amount: 4000, high: 20, rate: 3 }] },
    ]));
    assert.deepEqual(out.map((x) => x.name), ["형광펜", "큰대금", "중간"]);
  });
  test("같은 종목이 두 테마에 있으면 처음 것만", () => {
    const out = A.leadOrder(L([
      { name: "로봇", stocks: [{ name: "가", amount: 5000, high: 20, rate: 20 }] },
      { name: "AI", stocks: [{ name: "가", amount: 5000, high: 20, rate: 20 }] },
    ]));
    assert.equal(out.length, 1);
    assert.equal(out[0].sector, "로봇");
  });
  test("대금·등락률이 비면 특징주·신고가 목록에서 채움", () => {
    const out = A.leadOrder(L([{ name: "로봇", stocks: [{ name: "가", high: 20 }] }], { features: [{ name: "가", amount: 3000, rate: 17 }] }));
    assert.equal(out.length, 1);
    assert.equal(out[0].amount, 3000);
  });
  test("특징주 목록에도 대금이 없으면 빠짐", () => {
    assert.deepEqual(A.leadOrder(L([{ name: "로봇", stocks: [{ name: "가", high: 20 }] }])), []);
  });
  test("빈 자료는 빈 목록", () => {
    assert.deepEqual(A.leadOrder({}), []);
    assert.deepEqual(A.leadOrder({ sectors: [{ name: "x" }] }), []);
  });
  test("그날 돈이 한 테마면 주도 후보도 그 테마 하나(억지로 나누지 않음)", () => {
    const out = A.leadOrder(L([
      { name: "양자", stocks: [{ name: "가", amount: 8000, high: 30, rate: 30 }, { name: "나", amount: 6000, high: 30, rate: 30 }] },
      { name: "보안", stocks: [{ name: "다", amount: 900, high: 10, rate: 8 }] },
    ]));
    assert.deepEqual(out.map((x) => x.sector), ["양자"]);
  });
});

describe("flowAmtMin (1초 종목압축 대금 문턱: 장중 1,500억 → 15:20부터 2,000억)", () => {
  for (const [t, v] of [["09:00", 1500], ["11:59", 1500], ["12:00", 1500], ["15:19", 1500], ["15:20", 2000], ["15:30", 2000], ["19:59", 2000]]) {
    test(`${t} → ${v}억`, () => assert.equal(A.flowAmtMin(t), v));
  }
});
