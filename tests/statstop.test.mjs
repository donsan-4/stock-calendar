// 매일 방문 통계 텔레에 붙는 '많이 본 칸·많이 누른 것' 고르기
import test from "node:test";
import assert from "node:assert/strict";
import { topOf, topLines } from "../tools/statstop.mjs";

const H = (path, count, title = "") => ({ path, count, title });
const HITS = [
  H("/", 1000), H("seen-tab-brief", 900, "칸 노출 · 탭 열기 · 1분요약"), H("seen-market", 950, "칸 노출 · 지표 띠"), H("seen-us-ticker", 940, "칸 노출 · 한 줄 롤링"),
  H("seen-leaders-rdlive", 500, "칸 노출 · 주도테마 · 실시간 주도테마"), H("seen-viewrank-stock", 800, "칸 노출 · 조회순위 · 종목 누름"), H("seen-index-couple", 300, "칸 노출 · 지수·수급 · 오늘 움직임(정비례·반비례)"),
  H("hit-viewrank-stock", 120, "누름 · 실시간 조회순위 · 종목"), H("stock-삼성전자", 40), H("stock-us-NVDA", 60), H("theme-로봇", 30), H("issue-긴 이슈 제목이 아주 길게 이어져서 잘려야 하는 경우", 9), H("kw-원전", 0),
];
test("탭 열기, 늘 보이는 칸, 누른 것은 '많이 본 칸'에서 빠짐", () => {
  const t = topOf(HITS, "2026-12-29");
  assert.deepEqual(t.seen, [["주도테마 실시간 주도테마", 500], ["지수, 수급 오늘 움직임(정비례, 반비례)", 300]]);
  assert.deepEqual(t.hit, [["실시간 조회순위 종목", 120]]);
  assert.deepEqual(t.stock, [["삼성전자", 40]], "미국 종목이 국내에 섞임"); assert.deepEqual(t.us, [["NVDA", 60]]);
  assert.deepEqual(t.kw, []);
});
test("텔레 문구: 날짜가 다르거나 비면 안 붙고, 긴 이름은 자름", () => {
  const t = topOf(HITS, "2026-12-29"), s = topLines(t, "2026-12-29").join("\n");
  assert.match(s, /많이 누른 종목: 삼성전자 40/); assert.match(s, /이슈: .{21}… 9/); assert.ok(!s.includes("뉴스 키워드")); assert.ok(!s.includes("·"));
  assert.deepEqual(topLines(t, "2026-12-28"), []); assert.deepEqual(topLines(null, "2026-12-29"), []); assert.deepEqual(topLines(topOf([], "2026-12-29"), "2026-12-29"), []);
});
