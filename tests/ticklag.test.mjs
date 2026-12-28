// 돈쏠림 지연 재기: 체결 초의 끝 시각과 가운데 값 계산
import test from "node:test";
import assert from "node:assert/strict";
import { secEnd, sum, firstSeen } from "../tools/ticklag.mjs";

test("체결 초의 끝은 그 초 + 1초(한국 시간)", () => {
  assert.equal(secEnd("2026-12-28", "092005"), Date.parse("2026-12-28T00:20:06Z"));
});
test("가운데 값, 90%, 가장 큰 값", () => {
  assert.deepEqual(sum([5, 1, 3, 2, 4, 6, 7, 8, 9, 10]), { n: 10, p50: 6, p90: 10, max: 10 });
  assert.deepEqual(sum([]), { n: 0, p50: null, p90: null, max: null });
});
test("주도주가 처음 잡힌 시각: 2,000억과 고가 15%를 넘은 종목만, 대금 큰 순서, 두 번 뜬 종목은 앞의 것", () => {
  const snaps = [{ t: "09:30", s: [["A", "가", 16, 900, 16.5], ["B", "나", 4, 2500, 6], ["C", "다", 20, 100, 21]] },
    { t: "15:30", s: [["A", "가", 9, 2100, 16.5], ["B", "나", 3, 5000, 6], ["C", "다", 18, 3000, 21]] },
    { t: "15:40", s: [["D", "라", 30, 9000, 30]] }];
  const first = [["A", "가", "130000"], ["A", "가", "090312"], ["B", "나", "090100"]];
  assert.deepEqual(firstSeen(snaps, first), [["C", null], ["A", "090312"]]);
});
