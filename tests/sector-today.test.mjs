// 그날 사용자가 직접 지정한 테마(data/sectormap.js SECTOR_TODAY) — 12-21 사용자 "바이오로 묶어 큐리오시스 프로티나"
//  그날 묶음(radar-group, Claude가 '의료AI'로 묶음)·자동 점검·뉴스 판정보다 먼저, 그날만
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { loadWin } from "./_helpers.mjs";

const W = loadWin("radar.js", loadWin("data/sectormap.js"));
W.RADAR_GROUP = { groups: [{ name: "의료AI", stocks: ["쓰리빌리언", "프로티나", "큐리오시스"] }], audit: { 큐리오시스: { to: "AI·소프트웨어", by: "s" } } };
const lock = (n, d, nw = {}) => W.Radar.cands(n, W.Radar.dict(W, d), nw).lock;

describe("SECTOR_TODAY", () => {
  test("12-21 큐리오시스·프로티나 = 바이오(그날 묶음·점검보다 먼저)", () => {
    assert.equal(lock("큐리오시스", "2026-12-21"), "바이오");
    assert.equal(lock("프로티나", "2026-12-21"), "바이오");
  });
  test("뉴스 판정(인포스탁 is)보다도 먼저", () => assert.equal(lock("프로티나", "2026-12-21", { 프로티나: { is: 1, th: "의료AI" } }), "바이오"));
  test("지정 안 한 종목은 그날 묶음 그대로", () => assert.equal(lock("쓰리빌리언", "2026-12-21"), "의료AI"));
  test("그날에만 적용(다른 날엔 그날 묶음)", () => {
    W.SECTOR_TODAY["2099-01-01"] = { 쓰리빌리언: "바이오" };
    assert.equal(lock("쓰리빌리언", "2099-01-01"), "바이오");
    assert.equal(lock("쓰리빌리언", "2099-01-02"), "의료AI");
  });
});

// 12-21 사용자 "현대모비스 현대차 현대오토에버 다같이 오르잖아 셋이 묶어 로봇관련일걸" + 그날 카드 재료 줄(SECTOR_TODAY_W)
describe("SECTOR_TODAY 현대차그룹 로봇·재료 줄", () => {
  test("셋 다 로봇(+LG전자)", () => ["현대모비스", "현대차", "현대오토에버", "LG전자"].forEach((n) => assert.equal(lock(n, "2026-12-21"), "로봇")));
  test("로봇 카드 재료 줄 = 사람이 정한 줄(종목 이름 들어가도)", () => {
    const snap = { t: "11:10", s: [["005380", "현대차", 6, 9000], ["012330", "현대모비스", 7, 4000], ["307950", "현대오토에버", 8, 1500]] };
    const R = W.Radar.build({ date: "2026-12-21", snaps: [snap] }, W, {});
    const c = (R?.themes || []).find((t) => t.name === "로봇");
    assert.ok(c, "로봇 카드");
    assert.match(c.why?.news?.title || c.why?.w || JSON.stringify(c.why || {}), /CES 로봇 기대감/);
  });
});

// 12-21 사용자 "이런 카드들은 뭐라도 재료 못 붙이겠니": 반도체 대형주 카드 재료 줄
describe("반도체 대형주 카드 재료 줄", () => {
  const snap = { t: "11:10", s: [["005930", "삼성전자", 4, 50000], ["000660", "SK하이닉스", 2, 40000]] };
  test("그날 사람이 정한 줄이 먼저", () => {
    const R = W.Radar.build({ date: "2026-12-21", snaps: [snap] }, W, {});
    assert.match(R.mega?.why?.title || "", /美 증시 훈풍/);
  });
  test("없으면 대형주 자기 기사(시세 기사는 뺌)", () => {
    const nw = { 삼성전자: { title: "[특징주] 삼성전자, HBM4 공급 기대에 강세", link: "https://a" }, SK하이닉스: { title: "SK하이닉스 주가 3% 상승", link: "https://b" } };
    const R = W.Radar.build({ date: "2099-02-02", snaps: [snap] }, W, nw);
    assert.equal(R.mega?.why?.title, "삼성전자, HBM4 공급 기대에 강세");
  });
});

// 12-23 사용자 "희토류맞네": 옛 기록(석유/가스·전선/전력설비)보다 먼저, 화면마다 같은 이름
test("12-23 제이에스링크·LS에코에너지 = 희토류/광물", () => ["제이에스링크", "LS에코에너지"].forEach((n) => assert.equal(lock(n, "2026-12-23"), "희토류/광물")));

// 12-28 사용자 "야 에코에너지 희토류자나": 하루 지정이 끝나도 기본 희토류
test("지정 없는 날에도 LS에코에너지·제이에스링크 = 희토류/광물", () => ["LS에코에너지", "제이에스링크"].forEach((n) => assert.equal(lock(n, "2099-03-05"), "희토류/광물")));
// 12-28 사용자 "이녹스첨단소재 우주임? 2차전지아닌가"(12-24에도 같은 말): 옛 기록 우주항공보다 먼저
test("지정 없는 날에도 이녹스첨단소재 = 2차전지", () => ["2026-12-28", "2099-03-05"].forEach((d) => assert.equal(lock("이녹스첨단소재", d), "2차전지")));
test("12-28 사용자 표 종목 = 희토류/광물(그날 묶음이 달라도)", () => ["고려아연", "유니온머티리얼", "유니온", "삼화전자", "현대비앤지스틸", "티플랙스", "동국알앤에스", "노바텍"].forEach((n) => assert.equal(lock(n, "2026-12-28"), "희토류/광물")));
test("12-28 희토류 카드 재료 줄 = 트럼프 발언(사용자)", () => {
  const snap = { t: "09:30", s: [["229640", "LS에코에너지", 12, 900], ["010130", "고려아연", 3, 300], ["412540", "제이에스링크", 5, 200]] };
  const c = W.Radar.build({ date: "2026-12-28", snaps: [snap] }, W, {}).themes.find((t) => t.name === "희토류/광물");
  assert.equal(c.stocks.length, 3); assert.match(c.why.title, /트럼프/);
});
test("12-28 미래나노텍 = 희토류/광물(그날만)", () => { assert.equal(lock("미래나노텍", "2026-12-28"), "희토류/광물"); assert.notEqual(lock("미래나노텍", "2099-03-05"), "희토류/광물"); });

// 12-23 사용자 "그거로해라"(필에너지 = 2차전지/ESS): 레이더 이름은 '2차전지' 하나
test("12-23 필에너지 = 2차전지", () => assert.equal(lock("필에너지", "2026-12-23"), "2차전지"));

// 12-23 사용자 "미래나노텍 실시간조회 분류안되냐" → 오늘 하루 희토류. 강원에너지는 아침 희토류 → 09:40 "ㅇㅇ원전으로 돌려"
test("12-23 미래나노텍 = 희토류/광물, 강원에너지 = 원전", () => { assert.equal(lock("미래나노텍", "2026-12-23"), "희토류/광물"); assert.equal(lock("강원에너지", "2026-12-23"), "원전"); });
test("12-23 원전 카드 재료 줄 = 사람이 정한 줄", () => {
  const snap = { t: "09:40", s: [["034020", "두산에너빌리티", 10, 2200], ["083650", "비에이치아이", 11, 420], ["114190", "강원에너지", 11, 340]] };
  const c = (W.Radar.build({ date: "2026-12-23", snaps: [snap] }, W, {})?.themes || []).find((t) => t.name === "원전");
  assert.ok(c, "원전 카드");
  assert.match(c.why?.title || "", /체코 원전 2기 EU 보조금 승인/);
});

// 12-23 엠디에스코리아(코스닥 상장 첫날): 12-21 인터엑스와 같게 신규상장
test("12-23 엠디에스코리아 = 신규상장", () => assert.equal(lock("엠디에스코리아", "2026-12-23"), "신규상장"));

// 12-23 사용자 "엠디에스코리아, 인터엑스, 다비오 다 신규상장주로 묶어버려", "엠디에스코리아만 신규상장이라고 표기"
describe("12-23 신규상장주 한 카드", () => {
  const snap = { t: "10:29", s: [["0159M0", "엠디에스코리아", 20, 3500, 130], ["480200", "인터엑스", 22, 1240, 27], ["0012G0", "다비오", -1, 810, 11]] };
  const R = W.Radar.build({ date: "2026-12-23", snaps: [snap] }, W, {});
  test("셋 다 같은 묶음(내린 종목도), 테마 카드로는 안 섬", () => {
    assert.deepEqual([...R.ipo].map((x) => x.name), ["엠디에스코리아", "인터엑스", "다비오"]);
    assert.ok(R.ipo.every((x) => x.th === "신규주"));
    assert.equal(R.themes.length, 0);
  });
  test("신규상장 표시는 오늘 상장한 종목만", () => assert.deepEqual([...R.ipo].filter((x) => x.day1).map((x) => x.name), ["엠디에스코리아"]));
});

// 12-28 사용자 "데스틴파워 다비오 제논 신규주애들 같이 하나로 묶어", "상장을 바로한건아니니까 신규주 라고 하던지"
describe("12-28 신규주 한 카드", () => {
  const snap = { t: "10:20", s: [["0158J0", "제논", 27.1, 2152, 30], ["0012G0", "다비오", 18.4, 586, 20.4], ["273940", "데스틴파워", 7.2, 364, 9], ["480200", "인터엑스", 8.3, 280, 9]] };
  const R = W.Radar.build({ date: "2026-12-28", snaps: [snap] }, W, { 제논: { is: 1, th: "양자암호/보안" } });
  test("넷 다 신규주(기사 판정보다 먼저), 오늘 상장 표시는 없음", () => {
    assert.deepEqual([...R.ipo].map((x) => [x.name, x.th, !!x.day1]), [["제논", "신규주", false], ["다비오", "신규주", false], ["데스틴파워", "신규주", false], ["인터엑스", "신규주", false]]);
    assert.equal(R.themes.length, 0);
  });
});

// 12-23 사용자 "유라테크 실시간 분류좀": 2차 공공기관 이전 계획(세종 27곳) 발표 → 세종시
test("12-23 유라테크·계룡건설 = 세종시", () => ["유라테크", "계룡건설"].forEach((n) => assert.equal(lock(n, "2026-12-23"), "세종시")));
test("12-23 세종시 카드 재료 줄 = 사람이 정한 줄", () => {
  const snap = { t: "11:10", s: [["013580", "계룡건설", 11, 420], ["048430", "유라테크", 21, 300]] };
  const c = (W.Radar.build({ date: "2026-12-23", snaps: [snap] }, W, {})?.themes || []).find((t) => t.name === "세종시");
  assert.ok(c, "세종시 카드");
  assert.match(c.why?.title || "", /세종 공공기관 이전 발표 수혜/);
});

// 12-23 사용자 "삼표 뭘로 간 거야?": 그날 사람이 정한 종목 재료 줄(STOCK_TODAY_W)이 자동 재료 줄보다 먼저
describe("STOCK_TODAY_W 종목 재료 줄", () => {
  test("삼표시멘트 자동 '영업이익 개선' 대신 사람 줄", () => {
    const snap = { t: "13:10", s: [["038500", "삼표시멘트", 21, 900]] };
    const nw = { 삼표시멘트: { title: "삼표시멘트 주가 21% 급등…최대주주 차입금 50억원 상환·영업이익 32% ...", w: "최대주주 차입금 50억 상환과 영업이익 개선 소식", link: "https://x", th: "건설", ai: 1, fit: 2 } };
    const R = W.Radar.build({ date: "2026-12-23", snaps: [snap] }, W, nw);
    const x = [...(R.themes || []), ...(R.minor || [])].flatMap((t) => t.stocks).concat(R.solo || []).find((y) => y.name === "삼표시멘트");
    assert.ok(x, "삼표시멘트");
    assert.match(x.news.w, /32% 감소/);
    assert.doesNotMatch(x.news.w, /개선/);
  });
});

// 12-24 사용자 "한텍 원전": 옛 기록(전쟁·석유/가스)보다 먼저
test("12-24 한텍 = 원전", () => assert.equal(lock("한텍", "2026-12-24"), "원전"));

// 12-24 사용자 "우주애들움직이면 우주로묶어": 기본값(창투사)보다 먼저, 그날만
test("12-24 아주IB투자·미래에셋벤처투자 = 우주항공, 다른 날은 창투사", () => ["아주IB투자", "미래에셋벤처투자"].forEach((n) => {
  assert.equal(lock(n, "2026-12-24"), "우주항공");
  assert.equal(lock(n, "2099-01-03"), "창투사");
}));

describe("12-24 1%대 동반 종목 묶기", () => {
  const snap = { t: "10:30", s: [["267260", "HD현대일렉트릭", 2.6, 400], ["298040", "효성중공업", 1.2, 300], ["010120", "LS ELECTRIC", 1.5, 250], ["005930", "삼성전자", 1.1, 9000], ["000660", "SK하이닉스", 1.3, 8000], ["051910", "LG화학", 1.4, 600], ["006400", "삼성SDI", 1.2, 500]] };
  const R = W.Radar.build({ date: "2099-02-02", snaps: [snap] }, W, {});
  test("2%↑ 하나 있는 테마에 1%대가 같이 묶임", () => {
    const c = [...R.themes, ...R.minor].find((t) => t.stocks.some((x) => x.name === "HD현대일렉트릭"));
    assert.ok(c, "전력설비 카드");
    assert.equal(c.stocks.map((x) => x.name).sort().join(","), ["HD현대일렉트릭", "LS ELECTRIC", "효성중공업"].sort().join(","));
  });
  test("1%대끼리만 모인 테마는 카드도 개별이슈도 안 됨", () => {
    const names = [...R.themes, ...R.minor].flatMap((t) => t.stocks.map((x) => x.name)).concat(R.solo.map((x) => x.name));
    assert.ok(!names.includes("LG화학") && !names.includes("삼성SDI"));
  });
});

// 12-24 사용자 "우주애들움직이면 우주로묶어" (data/sectormap.js SECTOR_WITH): 그날 하루가 아니라 늘. 종목과 수치는 규칙 확인용
describe("SECTOR_WITH 우주가 움직이면 우주로", () => {
  const vc = [["1", "아주IB투자", 15, 900, 16], ["2", "미래에셋벤처투자", 9, 500, 10]];
  const space = [["3", "AP위성", 3.3, 100, 4.2], ["4", "쎄트렉아이", 2.4, 900, 3.4]];
  const all = (date, s, w = {}) => W.Radar.build({ date, snaps: [{ t: "10:00", s }] }, { ...W, RADAR_GROUP: null, ...w }, {}).all;
  test("우주 2종목이 움직이면 우주항공", () => { const a = all("2099-03-02", [...vc, ...space]); assert.equal(a["아주IB투자"], "우주항공"); assert.equal(a["미래에셋벤처투자"], "우주항공"); });
  test("우주가 조용하면 창투사 그대로", () => assert.equal(all("2099-03-02", vc)["아주IB투자"], "창투사"));
  test("창투사 친구가 더 많이 움직이면 창투사(12-14 리벨리온 날)", () => assert.equal(all("2099-03-02", [...vc, ...space, ["5", "SV인베스트먼트", 25, 600, 27], ["6", "캡스톤파트너스", 9, 300, 11], ["7", "창투가짜", 9, 300, 11]], { SECTOR_FIX: { ...W.SECTOR_FIX, 창투가짜: "창투사" } })["아주IB투자"], "창투사"));
  test("휴장일 파일은 직전 거래일 지정으로(12-25 → 12-24)", () => {
    const KR_CAL = { off: (d) => d === "2026-12-25", last: () => "2026-12-24" };
    assert.equal(all("2026-12-25", vc, { KR_CAL })["아주IB투자"], "우주항공");
    assert.equal(all("2026-12-25", vc)["아주IB투자"], "창투사");
  });
});

// 12-28 사용자 "포스코엠텍 2차전지 아님?"
test("포스코엠텍 기본 = 2차전지", () => assert.equal(lock("포스코엠텍", "2099-03-05"), "2차전지"));

// 12-28 사용자 "강원에너지 2차전지 맞냐", "아깐원전이든데": 자동 점검이 2차전지로 옮겨도 원전
test("강원에너지 = 원전(자동 점검이 2차전지로 옮겨도)", () => {
  const old = W.RADAR_GROUP;
  W.RADAR_GROUP = { groups: [], audit: { 강원에너지: { to: "2차전지", by: "h" } } };
  try { for (const d of ["2026-12-28", "2099-03-05"]) assert.equal(lock("강원에너지", d), "원전"); } finally { W.RADAR_GROUP = old; }
});

// 12-29 사용자 "바이오로 루닛 뷰노 알테오젠 삼천당 다 묶여야 된다고": 그날 직접 묶은 종목은 대금 하한 아래여도 카드에
test("그날 지정 종목은 카드 대금 하한 아래여도 같은 카드", () => {
  const s = [["1", "알테오젠", 3, 120], ["2", "뷰노", 13.6, 61], ["3", "루닛", 1.3, 37], ["4", "삼천당제약", 4.5, 31]];
  const R = W.Radar.build({ date: "2026-12-29", snaps: [{ t: "10:30", s }] }, { ...W, RADAR_GROUP: null }, {});
  const c = R.themes.find((t) => t.name === "바이오");
  assert.ok(c, "바이오 카드");
  assert.equal(c.stocks.map((x) => x.name).sort().join(","), ["알테오젠", "뷰노", "루닛", "삼천당제약"].sort().join(","));
});

// 12-29 사용자 "실시간 조회순위에 있으면 대금 좀 적어도 카드에 반영하는거 로직에 넣어": 조회순위 종목은 카드 대금 하한 아래여도(30억↑) 자기 테마 카드에
test("조회순위 종목은 카드 대금 하한 아래여도 테마 카드에", () => {
  const s = [["1", "셀트리온", 3, 900], ["2", "삼성바이오로직스", 2.5, 700], ["3", "유한양행", 4, 40]];
  const b = (vw) => W.Radar.build({ date: "2099-03-06", snaps: [{ t: "10:30", s, ...(vw ? { vw } : {}) }] }, { ...W, RADAR_GROUP: null }, {});
  const names = (R) => ([...R.themes, ...R.minor].find((t) => t.stocks.some((x) => x.name === "셀트리온"))?.stocks || []).map((x) => x.name);
  assert.ok(!names(b()).includes("유한양행"), "조회순위 아니면 하한에 걸림");
  assert.ok(names(b([s[2]])).includes("유한양행"), "조회순위면 카드에");
});

// 12-29 사용자 "스피어가 왜 의료ai냐 우주항공이지", "원인분석하고 개선방안 찾고 고쳐라": 동향 기사에 이름만 나온 것(hub, Claude fit 1)이 테마를 확정
test("Claude가 약하다(fit 1)고 본 기사는 hub여도 테마 확정 못 함, 다른 기록 없으면 개별", () => {
  const nw = { 가상종목: { title: "병원 밖 진료에 돈 몰린다… 가상종목 급등 탄 디지털 헬스케어", th: "의료AI", ai: 1, fit: 1, hub: 1 } };
  assert.equal(lock("가상종목", "2099-03-03", nw), null);
  assert.equal(lock("가상종목", "2099-03-03", { 가상종목: { ...nw.가상종목, fit: 2 } }), "의료AI");
});

// 12-30 사용자 "안랩이왜 로봇이고": 기본값이 있는 종목은 자기 기사(fit 3)가 기본값 테마 낱말도 말하면 기본값 그대로
test("기본값 보안 종목의 '로봇 전용 보안 솔루션' 기사는 로봇으로 못 옮김", () => {
  const nw = { 안랩: { title: "안랩, 로봇 전용 보안 솔루션 출시…피지컬 AI 시장 공략", th: "로봇", ai: 1, fit: 3 } };
  assert.equal(lock("안랩", "2099-04-04", nw), "양자암호/보안");
});
