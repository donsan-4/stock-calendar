// 시장 필터(riskfilter) · 투자경고 후보(warnpred) · 테마 정하기(themeof)
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { stateOf, MA, SLOPE, HI_DAYS, STALE } from "../tools/riskfilter.mjs";
import { yegoAt, warnToday, maybe } from "../tools/warnpred.mjs";
import { makeThemeOf, NEWS_NEG } from "../tools/themeof.mjs";

const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));

describe("riskfilter.stateOf (20일선 + 전고점)", () => {
  test("상수: 20일선·5일 기울기·60일 고점·10일 정체", () => assert.deepEqual([MA, SLOPE, HI_DAYS, STALE], [20, 5, 60, 10]));
  test("자료가 25개 미만이면 null", () => { assert.equal(stateOf(range(24, (i) => 100 + i)), null); assert.equal(stateOf([]), null); });
  test("꾸준히 오르는 지수 = up, 고점 오늘", () => {
    const s = stateOf(range(60, (i) => 100 + i));
    assert.equal(s.state, "up"); assert.equal(s.below, false); assert.equal(s.sinceHi, 0); assert.equal(s.falling, false);
    assert.ok(s.gap > 0); assert.ok(s.slope > 0);
  });
  test("고점 뒤 30일 하락 = down(20일선 아래 + 전고점 10일 넘게 못 깸)", () => {
    const s = stateOf([...range(30, (i) => 100 + i), ...range(30, (i) => 129 - i)]);
    assert.equal(s.state, "down"); assert.equal(s.below, true); assert.equal(s.noBreak, true); assert.equal(s.falling, true);
    assert.equal(s.hi, 129); assert.ok(s.sinceHi >= 10); assert.ok(s.gap < 0);
  });
  test("최근 고점을 쓴 뒤 눌림 = weak", () => {
    // 50일 상승 후 3일 급락(고점 3일 전) → 20일선 아래지만 고점이 최근
    const s = stateOf([...range(50, (i) => 100 + i), 120, 110, 100]);
    assert.equal(s.state, "weak"); assert.equal(s.below, true); assert.equal(s.noBreak, false); assert.equal(s.sinceHi, 3);
  });
  test("sinceHi 가 정확히 10이면 noBreak(경계 포함)", () => {
    const c = [...range(40, (i) => 100 + i), 200, ...range(10, () => 120)];
    const s = stateOf(c);
    assert.equal(s.sinceHi, 10); assert.equal(s.noBreak, true);
  });
  test("같은 고점이 두 번이면 더 최근 날을 고점으로", () => {
    const c = [...range(30, () => 100), 150, ...range(5, () => 100), 150, 100];
    assert.equal(stateOf(c).sinceHi, 1);
  });
  test("null·NaN·Infinity 값은 건너뜀", () => {
    const c = range(30, (i) => 100 + i); c.splice(5, 0, null, NaN, Infinity);
    const s = stateOf(c);
    assert.equal(s.px, 129); assert.equal(s.state, "up");
  });
  test("날짜를 주면 고점 날짜(hiD)를 돌려줌, 없으면 null", () => {
    const c = range(30, (i) => (i === 20 ? 500 : 100));
    const d = range(30, (i) => `2026-11-${String(i + 1).padStart(2, "0")}`);
    assert.equal(stateOf(c, d).hiD, "2026-11-21");
    assert.equal(stateOf(c).hiD, null);
  });
  test("숫자는 소수 둘째 자리 반올림", () => {
    const s = stateOf(range(30, (i) => 100 + i / 3));
    for (const k of ["px", "ma20", "hi", "gap", "slope"]) assert.equal(Math.round(s[k] * 100) / 100, s[k]);
  });
});

describe("warnpred.yegoAt (투자경고 지정예고 사유)", () => {
  const flat = (n, v = 100) => range(n, () => v);
  test("15일 최고가 아니면 null", () => assert.equal(yegoAt([...flat(10), 300, 250], 11), null));
  test("3일 전 대비 +100% = 초단기(strict)", () => assert.deepEqual(yegoAt([...flat(10), 100, 120, 160, 200], 13), { why: "초단기", strict: true }));
  test("3일 +99%는 초단기 아님", () => assert.notEqual(yegoAt([...flat(10), 100, 120, 160, 199], 13)?.why, "초단기"));
  test("5일 전 대비 +60% = 단기", () => assert.deepEqual(yegoAt([...flat(10), 100, 110, 120, 130, 140, 160], 15), { why: "단기", strict: true }));
  test("15일 전 대비 +100% = 중장기", () => {
    const S = range(16, (i) => 100 * Math.pow(2, i / 15)); // 15일에 정확히 2배, 3·5일 상승률은 작음
    assert.deepEqual(yegoAt(S, 15), { why: "중장기", strict: true });
  });
  test("5일 +45%만 = 단기+불건전(strict false)", () => assert.deepEqual(yegoAt([...flat(10), 100, 105, 110, 120, 130, 146], 15), { why: "단기+불건전", strict: false }));
  test("15일 +75%만 = 중장기+불건전", () => {
    const S = range(16, (i) => 100 * Math.pow(1.75, i / 15));
    assert.deepEqual(yegoAt(S, 15), { why: "중장기+불건전", strict: false });
  });
  test("첫날(j=0)은 판단 안 함", () => assert.equal(yegoAt([100], 0), null));
  test("조금 오른 건 null", () => assert.equal(yegoAt([...flat(15), 110], 15), null));
});

describe("warnpred.warnToday (예고 뒤 지정 요건)", () => {
  // 예고: 5일 +60%를 j=15에 만든 뒤 계속 올라 오늘도 15일 최고
  const base = [...range(10, () => 100), 100, 110, 120, 130, 140, 160];
  test("예고 없이 오늘 처음 급등하면 null(오늘은 예고일 뿐)", () => assert.equal(warnToday([...range(14, () => 100), 210], null), null));
  test("예고 뒤 오늘 5일 +60%·15일 최고 = 지정 후보", () => {
    const S = [...base, 170, 190, 210, 240, 280];
    const w = warnToday(S, null);
    assert.ok(w); assert.equal(w.strict, true); assert.match(w.why, /^(3|5|15)일 \+\d+%$/); assert.ok(w.yegoDaysAgo >= 1 && w.yegoDaysAgo <= 10);
  });
  test("오늘이 15일 최고가 아니면 null", () => assert.equal(warnToday([...base, 300, 250], null), null));
  test("지수가 같이 많이 오르면(5배 못 넘음) strict 사유 탈락", () => {
    const S = [...base, 170, 190, 210, 240, 280];
    const I = S.map((v) => v); // 지수도 같은 비율로 오름 → 종목 상승률 < 지수×5
    const w = warnToday(S, I);
    assert.ok(!w || w.strict === false);
  });
  test("지수가 내렸으면 지수 조건은 늘 충족", () => {
    const S = [...base, 170, 190, 210, 240, 280];
    const I = S.map((_, i) => 1000 - i);
    assert.equal(warnToday(S, I)?.strict, true);
  });
  test("예고 뒤 10거래일이 지나면 예고 효력 없음", () => {
    const S = [...base, ...range(11, (i) => 161 + i * 0.1)];
    assert.equal(warnToday(S, null), null);
  });
  test("maybe: 오늘 상한가로 끝나도 요건 못 닿으면 false", () => assert.equal(maybe(range(20, () => 100)), false));
  test("maybe: 예고 중인 급등주는 true", () => assert.equal(maybe([...base, 170, 190, 210, 240]), true));
});

describe("themeof.makeThemeOf (종목 → 테마 우선순위)", () => {
  const W = {
    LEADERS: { "2026-12-10": { sectors: [{ name: "양자암호 관련주", stocks: [{ name: "우리로" }] }, { name: "로봇", stocks: [{ name: "최근로봇주" }] }] } },
    SECTOR_FIX: { 사람정정주: "조선" },
    THEME_HIST: { 과거주: ["원전", "전력"] },
    SECTOR_MAP: { "반도체 업종": ["업종주", "최근로봇주"] },
  };
  const AUTO = { 자동고정주: { fix: true, th: "우주항공" }, 자동주: { th: "바이오" }, 사람정정주: { th: "엉뚱" } };
  const { themeOf, themeWhy } = makeThemeOf(W, AUTO, "2026-12-20");
  test("AUTO fix 가 1순위", () => assert.deepEqual(themeWhy("자동고정주"), { th: "우주항공", src: "fix" }));
  test("SECTOR_FIX(사람 정정)가 뉴스·자동보다 우선", () => assert.deepEqual(themeWhy("사람정정주", { 사람정정주: { th: "AI", title: "[특징주] 사람정정주 급등" } }), { th: "조선", src: "fix" }));
  test("그날 [특징주] 뉴스 테마가 최근 기록보다 우선", () => assert.deepEqual(themeWhy("최근로봇주", { 최근로봇주: { th: "AI 반도체", title: "[특징주] 최근로봇주, AI 칩 수주" } }), { th: "AI 반도체", src: "news" }));
  test("부정 기사(해킹 피해 등) 뉴스 테마는 안 씀", () => {
    assert.ok(NEWS_NEG.test("해킹 피해"));
    assert.equal(themeWhy("최근로봇주", { 최근로봇주: { th: "보안", title: "[특징주] 최근로봇주 해킹 피해 우려" } }).src, "recent");
  });
  test("[특징주]가 아닌 기사 테마는 안 씀", () => assert.equal(themeWhy("최근로봇주", { 최근로봇주: { th: "보안", title: "최근로봇주 소식" } }).src, "recent"));
  test("최근 30일 장마감 기록", () => assert.deepEqual(themeWhy("최근로봇주"), { th: "로봇", src: "recent" }));
  test("30일 넘은 기록은 안 씀", () => {
    const t = makeThemeOf({ LEADERS: { "2026-10-01": { sectors: [{ name: "게임", stocks: [{ name: "옛주" }] }] } } }, {}, "2026-12-20");
    assert.equal(t.themeOf("옛주"), null);
  });
  test("과거 테마 표(첫 테마)", () => assert.deepEqual(themeWhy("과거주"), { th: "원전", src: "hist" }));
  test("뉴스 자동 테마", () => assert.deepEqual(themeWhy("자동주"), { th: "바이오", src: "auto" }));
  test("업종 표", () => assert.deepEqual(themeWhy("업종주"), { th: "반도체 업종", src: "sector" }));
  test("이름 단서(…전선 → 전선/전력설비)", () => assert.deepEqual(themeWhy("가온전선"), { th: "전선/전력설비", src: "name" }));
  test("이름 단서: 로보틱스 → 로봇, 시큐 → 보안(장마감 기록 없을 때)", () => { const t = makeThemeOf({}, {}, "2026-12-20"); assert.equal(t.themeOf("두산로보틱스"), "로봇"); assert.equal(t.themeOf("케이사인시큐"), "보안"); });
  test("이름 단서 '보안'도 장마감 기록의 같은 묶음 이름(양자암호)으로 맞춤", () => assert.equal(themeOf("케이사인시큐"), "양자암호"));
  test("아무 단서 없으면 null", () => assert.equal(themeWhy("전혀모름"), null));
  test("우선주(…우)는 보통주 기록을 씀", () => assert.equal(themeOf("과거주우"), "원전"));
  test("'관련주·테마' 꼬리는 떼고, 같은 묶음 이름(양자·보안)은 가장 최근 장마감 이름으로", () => {
    assert.equal(themeOf("우리로"), "양자암호");
    const t = makeThemeOf({ ...W, SECTOR_FIX: { 보안주: "보안 테마" } }, {}, "2026-12-20");
    assert.equal(t.themeOf("보안주"), "양자암호");
  });
});
