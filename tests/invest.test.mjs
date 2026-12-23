// 지수·수급 '오늘 코스피 움직임' 말: 0.4 이상 정비례, 0.2~0.4 약한 정비례, 그 아래 무관(반비례도 같게) (12-23 사용자)
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickFns } from "./_helpers.mjs";

const { cword } = pickFns("invest.js", ["cword"]);

test("정비례·약한 정비례·무관 경계", () => {
  for (const [c, w] of [[1, "정비례"], [0.4, "정비례"], [0.399, "약한 정비례"], [0.2, "약한 정비례"], [0.199, "무관"], [0, "무관"]]) assert.equal(cword(c), w, String(c));
});
test("반비례 쪽도 같은 경계", () => {
  for (const [c, w] of [[-1, "반비례"], [-0.4, "반비례"], [-0.399, "약한 반비례"], [-0.2, "약한 반비례"], [-0.199, "무관"]]) assert.equal(cword(c), w, String(c));
});
