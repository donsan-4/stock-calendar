// 12-29 사용자 "오늘 실수가 좀 있었는데 … 개선됐는지 체크, 안됐으면 개선": 그날 지정(SECTOR_TODAY)으로만 막아 둬서 다음 날 되풀이될 것들
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { loadWin } from "./_helpers.mjs";
import { THEME_KW } from "../tools/autotheme.mjs";
import { accept, bare } from "../tools/issues.mjs";

const W = loadWin("radar.js", loadWin("data/themes-hist.js", loadWin("data/sectormap.js")));
W.RADAR_GROUP = { groups: [{ name: "양자암호/보안", stocks: ["엔키화이트햇", "제논"] }, { name: "로봇", stocks: ["LG씨엔에스", "로보티즈"] }], audit: {} };
const lock = (n, d, nw = {}) => W.Radar.cands(n, W.Radar.dict(W, d), nw).lock;
const kw = (t) => (THEME_KW.find(([re]) => re.test(t)) || [])[1] || null;

describe("기본값 있는 종목은 자기 기사 테마가 그날 묶음과 같을 때만 옮김", () => {
  test("제논: 상장 사흘째 기사로 보안에 안 감", () => assert.equal(lock("제논", "2027-03-02", { 제논: { title: "[ET특징주]제논, 상장 사흘째 상승세", th: "AI·소프트웨어" } }), "AI·소프트웨어"));
  test("LG씨엔에스: 자기 기사가 로봇이면 그날 묶음(로봇)으로", () => assert.equal(lock("LG씨엔에스", "2027-03-02", { LG씨엔에스: { title: "[특징주] LG씨엔에스, 로봇 기대에 급등", th: "로봇" } }), "로봇"));
  test("SK이터닉스: 전력 묶음에 들어가도 자기 기사가 전력이 아니면 신재생(12-29 사용자 \"야 sk이터닉스 신재생이야\")", () => {
    const g = W.RADAR_GROUP; W.RADAR_GROUP = { groups: [{ name: "전선/전력설비", stocks: ["SK이터닉스", "효성중공업"] }] };
    for (const d of ["2026-12-29", "2027-03-02"]) assert.equal(lock("SK이터닉스", d, { SK이터닉스: { title: "[특징주] SK이터닉스, 전력 인프라·신재생에너지 훈풍", th: "수소" } }), "태양광/신재생");
    W.RADAR_GROUP = g;
  });
  test("서진시스템 기본값은 2차전지", () => assert.equal(lock("서진시스템", "2027-03-02"), "2차전지"));
});

describe("신규주는 처음 적은 날부터 14일 이어짐", () => {
  test("12-30에 따로 안 적어도 신규주", () => ["제논", "인터엑스", "다비오", "데스틴파워"].forEach((n) => assert.equal(W.SECTOR_TODAY["2026-12-30"][n], "신규주")));
  test("14일 지나면 풀림(제논 12-24 → 01-07까지)", () => { assert.equal(W.SECTOR_TODAY["2027-01-07"].제논, "신규주"); assert.equal(W.SECTOR_TODAY["2027-01-08"]?.제논, undefined); });
  test("지난 날 지정은 그대로", () => assert.equal(W.SECTOR_TODAY["2026-12-28"].엠디에스코리아, undefined));
});

describe("기사 낱말 테마", () => {
  test("회사 이름 속 낱말은 안 셈", () => { assert.equal(kw("포스코인터내셔널, 1.3Tcf 규모 가스 지분 인수"), null); assert.equal(kw("코스닥 '급등'...알테오젠·삼천당제약·펩트론·클로봇 '점프'"), null); });
  test("진짜 낱말은 그대로", () => { assert.equal(kw("비트코인 급등에 코인 관련주 강세"), "가상자산"); assert.equal(kw("삼성 로봇 공개"), "로봇"); });
  test("태양광이 건설보다 먼저", () => assert.equal(kw("태양광 발전소 건설 확대"), "태양광/신재생"));
  test("포스코인터내셔널 옛 기록에 가상자산 없음", () => assert.deepEqual([...W.THEME_HIST.포스코인터내셔널], ["석유/가스"]));
});

test("지금 이슈 제목 머리의 [특징주] 뗌", () => {
  assert.equal(bare("[특징주] 서진시스템 급등"), "서진시스템 급등");
  const ls = [{ c: Object.assign([{ url: "u", title: "[특징주] 서진시스템 급등", g: new Set(["서진", "진시", "시스", "스템"]) }], {}) }];
  const [i] = accept({ new: [{ n: [1], r: "[특징주] 서진시스템", t: "[특징주] 서진시스템 급등", w: "서진시스템이 올랐어요.", s: [] }] }, ls, [], 1, 0).issues;
  if (i) assert.ok(!/특징주/.test(i.r + i.t));
  else assert.fail("이슈가 안 만들어짐");
});

test("12-29 '태양광/신재생 으로 다 묶어': 태양광, 풍력, 신재생에너지가 한 이름, 기본값도 같은 이름", () => {
  for (const t of ["태양광", "신재생에너지", "풍력에너지", "태양광/신재생"]) assert.equal(W.Radar.canon(t), "태양광/신재생");
  for (const n of ["SK이터닉스", "한화솔루션", "OCI홀딩스", "HD현대에너지솔루션", "신성이엔지"]) assert.equal(W.SECTOR_FIX[n], "태양광/신재생");
  assert.equal(W.Radar.canon("원전/신재생"), "원전");
});
