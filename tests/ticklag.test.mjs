// 돈쏠림 지연 재기: 체결 초의 끝 시각과 가운데 값 계산
import test from "node:test";
import assert from "node:assert/strict";
import { secEnd, sum } from "../tools/ticklag.mjs";

test("체결 초의 끝은 그 초 + 1초(한국 시간)", () => {
  assert.equal(secEnd("2026-12-28", "092005"), Date.parse("2026-12-28T00:20:06Z"));
});
test("가운데 값, 90%, 가장 큰 값", () => {
  assert.deepEqual(sum([5, 1, 3, 2, 4, 6, 7, 8, 9, 10]), { n: 10, p50: 6, p90: 10, max: 10 });
  assert.deepEqual(sum([]), { n: 0, p50: null, p90: null, max: null });
});
