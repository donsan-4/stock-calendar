// 지수·수급 '오늘 코스피 움직임' 말: 0.4 이상 정비례, 0.2~0.4 약한 정비례, 그 아래 무관(반비례도 같게) (12-23 사용자)
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickFns } from "./_helpers.mjs";

const { cword, kwPair } = pickFns("invest.js", ["cword", "kwPair"]);

test("정비례·약한 정비례·무관 경계", () => {
  for (const [c, w] of [[1, "정비례"], [0.4, "정비례"], [0.399, "약한 정비례"], [0.2, "약한 정비례"], [0.199, "무관"], [0, "무관"]]) assert.equal(cword(c), w, String(c));
});
test("반비례 쪽도 같은 경계", () => {
  for (const [c, w] of [[-1, "반비례"], [-0.4, "반비례"], [-0.399, "약한 반비례"], [-0.2, "약한 반비례"], [-0.199, "무관"]]) assert.equal(cword(c), w, String(c));
});

test("장전: 화면이 전 거래일이면 전 거래일 통합 수급 파일을 씀 (12-24)", async () => {
  const files = { "kw-flow": { date: "2026-12-24" }, "kw-flow-prev": { date: "2026-12-23" } };
  const read = async (f) => files[f] || null;
  assert.equal((await kwPair("2026-12-23", read)).date, "2026-12-23");
  assert.equal((await kwPair("2026-12-24", read)).date, "2026-12-24");
  delete files["kw-flow-prev"]; // 아직 안 올라온 날은 예전처럼(날짜가 달라 KRX 값으로)
  assert.equal((await kwPair("2026-12-23", read)).date, "2026-12-24");
});
