// 뉴스 관심도 화면(trend.js): 장전 카드는 휴장일을 건너뛰고, '평소 대비' 순위는 기사 10건 이상부터 (12-26)
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickFns } from "./_helpers.mjs";

const { preStats, byRatio } = pickFns("trend.js", ["HOT_RATIO", "PRE_RATIO", "KR_OFF", "preStats", "ratioTier", "byRatio"]);
const pre = { "2026-12-21": 4, "2026-12-22": 14, "2026-12-23": 10, "2026-12-24": 13, "2026-12-25": 20 };

test("장전 기사: 성탄절은 건너뛰고 12.24", () => {
  const p = preStats({ pre, preLive: null });
  assert.deepEqual([p.date, p.n, p.live], ["2026-12-24", 13, false]);
  assert.equal(p.base, 28 / 3);
});
test("장전 기사: 휴장일 창이 쌓이는 중이어도 마지막 거래일", () => {
  const p = preStats({ pre, preLive: "2026-12-25" });
  assert.deepEqual([p.date, p.live], ["2026-12-24", false]);
});
test("장전 기사: 다음 거래일은 진행 중으로, 평균에서도 휴장일은 빠짐", () => {
  const p = preStats({ pre: { ...pre, "2026-12-28": 9 }, preLive: "2026-12-28" });
  assert.deepEqual([p.date, p.live, p.base], ["2026-12-28", true, 41 / 4]);
});
test("장전 기사: 휴장일 기록만 있으면 없음", () => assert.equal(preStats({ pre: { "2026-12-25": 20 } }), null));

test("평소 대비 순위: 10건 이상 먼저, 10건 미만은 아래, 배수 없음은 맨 뒤", () => {
  const L = [["전고체", 4, 1.3], ["새 키워드", 50, null], ["해킹", 122, 1.1], ["열건", 10, 0.5], ["아홉건", 9, 3]].map(([n, last24, ratio]) => ({ n, last24, ratio }));
  assert.deepEqual(L.sort(byRatio).map((x) => x.n), ["해킹", "열건", "아홉건", "전고체", "새 키워드"]);
});
