// 우리 자료만으로 테마 붙이기(12-25 사용자 "우리가 분류하는 로직 엔진을 갖춰야돼")
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { loadWin } from "./_helpers.mjs";
import { tidy } from "../tools/histfix.mjs";
process.env.RADAR_NO_MAIN = "1";
const { userExamples } = await import("../tools/radarnews.mjs");

const W = loadWin("radar.js", loadWin("data/themes-hist.js", loadWin("data/sectormap.js")));
const first = (n) => { const l = W.Radar.cands(n, W.Radar.dict(W, "2099-01-02"), {}).list; return l[0]; };

describe("뉴스 표 첫 칸 정리", () => {
  const c = W.Radar.canon, SM = { "조선": ["한화엔진"], "2차전지": ["LG화학"], "AI·소프트웨어": ["솔트룩스"], "항공": ["대한항공"], "지주·대형": ["SK"] };
  test("업종 표와 맞는 테마가 뒤에 있으면 앞으로", () => assert.deepEqual(tidy({ 한화엔진: ["AI·소프트웨어", "조선/기자재"], LG화학: ["석유/가스", "바이오", "2차전지"] }, SM, c), { 한화엔진: ["조선/기자재", "AI·소프트웨어"], LG화학: ["2차전지", "석유/가스", "바이오"] }));
  test("두루뭉술한 테마는 구체적인 테마 뒤로", () => assert.deepEqual(tidy({ 산일전기: ["AI·소프트웨어", "전선/전력설비"] }, SM, c).산일전기, ["전선/전력설비", "AI·소프트웨어"]));
  test("금융주가 아닌데 붙은 증권·금융은 뺌, 금융주는 그대로", () => assert.deepEqual(tidy({ 자화전자: "증권·금융", 키움증권: "증권·금융" }, SM, c), { 키움증권: "증권·금융" }));
  test("유가 기사로 붙은 항공사는 업종을 앞에, 정유·도시가스는 그대로", () => {
    assert.equal(tidy({ 대한항공: "석유/가스" }, SM, c).대한항공[0], "항공");
    assert.deepEqual(tidy({ 대성산업: ["석유/가스", "반도체"] }, SM, c).대성산업, ["석유/가스", "반도체"]);
  });
  test("AI만 있는 종목은 AI 그대로", () => assert.equal(tidy({ NAVER: "AI·소프트웨어" }, { "인터넷·게임": ["NAVER"] }, c).NAVER, "AI·소프트웨어"));
});

test("남의 기록 없이도 첫 테마가 맞음", () => {
  for (const [n, t] of [["기아", "자동차"], ["LG화학", "2차전지"], ["에코프로비엠", "2차전지"], ["대한항공", "항공"], ["산일전기", "전선/전력설비"], ["세미파이브", "반도체"], ["NAVER", "AI·소프트웨어"]]) assert.equal(first(n), t, n);
});

describe("AI 묶음 예시 = 사용자가 직접 정한 묶음", () => {
  const ex = userExamples(W, "2026-12-24");
  test("그날 이전 지정만, 2종목 이상, 개별이슈·신규상장 빼고", () => {
    assert.ok(ex.every((x) => x.d < "2026-12-24" && x.stocks.length >= 2 && !/개별|신규상장/.test(x.name)));
    assert.ok(ex.some((x) => x.name === "세종시" && x.stocks.includes("유라테크")));
  });
  test("장마감 표(LEADERS)는 안 봄", () => assert.deepEqual(userExamples({ ...W, LEADERS: { "2026-12-23": { themes: [{ name: "가짜", reason: "가", stocks: [{ name: "나" }, { name: "다" }] }] } } }, "2026-12-24"), ex));
});
