// 우리 자료만으로 테마 붙이기(12-25 사용자 "우리가 분류하는 로직 엔진을 갖춰야돼")
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { loadWin } from "./_helpers.mjs";
import { tidy } from "../tools/histfix.mjs";
import { addDay, hasDay, ownPrev, ownRows, parseJs, toJs } from "../tools/ownlog.mjs";
process.env.RADAR_NO_MAIN = "1";
const { userExamples, strayParent, parentOf } = await import("../tools/radarnews.mjs");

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

describe("우리 기록(매일 우리가 묶은 테마)", () => {
  const D = "2099-01-05", w = (own) => ({ Radar: W.Radar, THEME_OWN: own });
  const list = (own, d = D) => [...W.Radar.cands("가나다", W.Radar.dict(w(own), d), {}).list]; // vm 배열이라 풀어서 견줌
  test("근거가 있던 날은 하루만으로도, 따라 묶인 테마는 두 날부터 씀", () => {
    assert.deepEqual(list({ 가나다: [["990104", "로봇", 1]] }), ["로봇"]);
    assert.deepEqual(list({ 가나다: [["990104", "로봇"]] }), []);
    assert.deepEqual(list({ 가나다: [["990102", "로봇"], ["990104", "로봇"]] }), ["로봇"]);
  });
  test("그날과 그 뒤 기록은 안 봄(답 미리 보기 막기)", () => assert.deepEqual(list({ 가나다: [["990105", "로봇", 1], ["990106", "로봇", 1]] }), []));
  test("시장이 산 테마로 쳐 줌", () => assert.ok(W.Radar.cands("가나다", W.Radar.dict(w({ 가나다: [["990104", "로봇", 1]] }), D), {}).mk.has("로봇")));
  test("하루 치 넣기: 같은 날은 새로 쓰고 아홉 달 지난 날은 뺌", () => {
    const t = addDay(addDay({ 옛날: [["260101", "조선"]] }, "2026-12-24", { A: ["로봇", 0], B: ["로봇", 1] }), "2026-12-24", { A: ["바이오", 1] });
    assert.deepEqual(t, { A: [["261224", "바이오", 1]] });
    assert.ok(hasDay(t, "2026-12-24") && !hasDay(t, "2026-12-23"));
    assert.deepEqual(JSON.parse(JSON.stringify(parseJs(toJs(t)))), t);
  });
  test("앞선 거래일 묶음은 그날 이전 것만", () => assert.deepEqual(ownPrev({ A: [["261223", "로봇"], ["261224", "로봇"]], B: [["261223", "로봇"]] }, "2026-12-24"), [{ d: "2026-12-23", groups: [{ name: "로봇", stocks: ["A", "B"] }] }]));
  test("마감 화면에서 두 종목 이상 카드만, 자기 기사와 사용자 지정은 근거로", () => {
    const R = { themes: [{ name: "로봇", stocks: [{ name: "가" }, { name: "나" }, { name: "다" }] }, { name: "신규상장주", stocks: [{ name: "라" }, { name: "마" }] }], minor: [{ name: "원전", stocks: [{ name: "바" }] }] };
    assert.deepEqual(ownRows(R, { Radar: W.Radar, SECTOR_FIX: { 나: "로봇" } }, { 가: { title: "가, 로봇 공개", th: "로봇", ai: 1, fit: 3 }, 다: { title: "나 로봇 강세", th: "로봇" } }, "2026-12-24"), { 가: ["로봇", 1], 나: ["로봇", 1], 다: ["로봇", 0] });
  });
});

test("이름 앞부분만 같은 남남 회사 기사는 안 붙임(12-28 디아이씨에 디아이 기사)", () => {
  assert.equal(parentOf("디아이씨"), null);
  assert.equal(parentOf("위메이드맥스"), "위메이드");
  assert.ok(strayParent("디아이씨", { title: "디아이·유니테스트, SK하이닉스 848억 수주" }));
  assert.ok(!strayParent("디아이씨", { title: "디아이씨, 로봇 감속기 공급" }));
  assert.ok(!strayParent("위메이드맥스", { title: "위메이드 임시주총" }));
});
