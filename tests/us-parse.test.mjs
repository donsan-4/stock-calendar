// 미장노트 규칙(usmarket·usbrief·usflash) · 파서(infostock·newsdates·newsrecall) · 레이더 뉴스(radarnews) · 신연확 점수(strength.js)
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { loadWin, pickFns } from "./_helpers.mjs";
import { inUsSession, indKo, US_FIX, pickStocks, pickMovers, pickGainers, levShare, etfStats, PICK } from "../tools/usmarket.mjs";
import { usMode, TITLE } from "../tools/usbrief.mjs";
import { isMacro, simTitle, coveredBy, dedupeList } from "../tools/usflash.mjs";
import { htmlText, parseRss, pickToday, parseRadar } from "../tools/infostock.mjs";
import { toKst, findPublished } from "../tools/newsdates.mjs";
import { parseList } from "../tools/newsrecall.mjs";
process.env.RADAR_NO_MAIN = "1"; // import 때 수집이 돌지 않게
const { hubTheme, pick, open, ownFeature, strippable, sure, pickAny, tidyGroups, storyOf, issuesOf, PRESS } = await import("../tools/radarnews.mjs");

const et = (s) => Date.parse(s); // ISO + 오프셋

describe("미국 정규장 시간(서머타임 자동)", () => {
  test("겨울(EST): 09:30~16:10 ET", () => {
    assert.equal(inUsSession(et("2026-12-21T09:29:00-05:00")), false);
    assert.equal(inUsSession(et("2026-12-21T09:30:00-05:00")), true);
    assert.equal(inUsSession(et("2026-12-21T16:09:00-05:00")), true);
    assert.equal(inUsSession(et("2026-12-21T16:10:00-05:00")), false);
  });
  test("여름(EDT)도 현지 시각 기준", () => assert.equal(inUsSession(et("2026-07-15T09:30:00-04:00")), true));
  test("주말은 장 아님", () => assert.equal(inUsSession(et("2026-12-19T12:00:00-05:00")), false));
  test("usMode: 프리 04:00~09:30, 정규장, 그 외 마감", () => {
    assert.equal(usMode(et("2026-12-21T03:59:00-05:00")), "post");
    assert.equal(usMode(et("2026-12-21T04:00:00-05:00")), "pre");
    assert.equal(usMode(et("2026-12-21T10:00:00-05:00")), "live");
    assert.equal(usMode(et("2026-12-21T17:00:00-05:00")), "post");
    assert.equal(usMode(et("2026-12-20T10:00:00-05:00")), "post"); // 일요일
    assert.deepEqual(Object.keys(TITLE).sort(), ["live", "post", "pre"]);
  });
});

describe("indKo 업종 한글", () => {
  test("industry 우선", () => { assert.equal(indKo("X", "Semiconductors", "Technology"), "반도체"); assert.equal(indKo("X", "Biotechnology: Biological Products", ""), "바이오"); });
  test("industry 모르면 sector", () => assert.equal(indKo("X", "Something odd", "Energy"), "에너지"));
  // 12-31 사용자 "다 소프트인게 이상한데"
  test("사람 정정이 나스닥 업종보다 먼저, 화면(usnote.js)과 같은 표", () => {
    const SW = "Computer Software: Prepackaged Software";
    for (const s of ["S", "OKTA", "CRWD"]) assert.equal(indKo(s, SW, "Technology"), "보안");
    assert.equal(indKo("PANW", "Computer peripheral equipment", "Technology"), "보안");
    assert.equal(indKo("NOW", SW, "Technology"), "소프트웨어");
    assert.equal(indKo("X", "Computer Communications Equipment", "Technology"), "통신장비");
    assert.deepEqual(pickFns("usnote.js", ["US_FIX"]).US_FIX, US_FIX);
  });
  test("둘 다 모르면 빈 문자열", () => { assert.equal(indKo("X", "", ""), ""); assert.equal(indKo("X"), ""); });
});

describe("pickStocks 전일 미장 특징 종목", () => {
  const r = (s, p, pct, v, extra = {}) => ({ s, n: s, p, pct, v, ...extra });
  test("조건: +7%↑·$5↑·대금 $1.5억↑·시총 $3억↑, 대금 큰 순 5개", () => {
    const rows = [r("AAA", 10, 8, 2e7), r("BBB", 50, 10, 1e7), r("LOW", 4.9, 20, 1e9), r("SMALLDV", 10, 8, 1e7), r("CAP", 10, 8, 1e8, { mc: 2e8 }), r("IDX^", 10, 8, 1e8), r("BRK.B", 10, 8, 1e8), r("PCT", 10, 6.9, 1e8)];
    assert.deepEqual(pickStocks(rows).map((x) => x.s), ["BBB", "AAA"]);
  });
  test("최대 5개", () => assert.equal(pickStocks(Array.from({ length: 9 }, (_, i) => r("S" + i, 10, 10, 1e8))).length, PICK.n));
  test("거래량 몇 배(vx)·백만달러 단위", () => { const [x] = pickStocks([r("A", 10, 10, 3e7, { av: 1e7, mc: 5e9 })]); assert.equal(x.vx, 3); assert.equal(x.dv, 300); assert.equal(x.mc, 5000); });
  test("빈 목록", () => assert.deepEqual(pickStocks([]), []));
});

describe("pickMovers / pickGainers", () => {
  test("movers: +5%↑·$5↑·대금 $5천만↑ → [티커, 이름, 업종, 등락, 대금(백만$)]", () => {
    const out = pickMovers([{ s: "A", n: "a", p: 10, pct: 5, v: 5e6, ind: "Semiconductors" }, { s: "B", n: "b", p: 10, pct: 4.9, v: 1e8 }, { s: "C", n: "c", p: 10, pct: 9, v: 1e6 }]);
    assert.deepEqual(out, [["A", "a", "반도체", 5, 50]]);
  });
  test("movers: 업종 모르면 '기타'", () => assert.equal(pickMovers([{ s: "A", n: "a", p: 10, pct: 6, v: 1e7 }])[0][2], "기타"));
  test("gainers: 등락률 순, $1↑·대금 $300만↑, 하락 제외", () => {
    const out = pickGainers([{ s: "A", n: "a", p: 2, pct: 50, v: 2e6 }, { s: "B", n: "b", p: 2, pct: 80, v: 2e6 }, { s: "C", n: "c", p: 0.9, pct: 300, v: 1e9 }, { s: "D", n: "d", p: 5, pct: -10, v: 1e9 }, { s: "E", n: "e", p: 2, pct: 90, v: 1e6 }]);
    assert.deepEqual(out.map((x) => x[0]), ["B", "A"]);
  });
});

describe("levShare 3배 롱·숏 쏠림", () => {
  const days = Array.from({ length: 25 }, (_, i) => `2026-11-${String(i + 1).padStart(2, "0")}`);
  test("오늘 롱 비중 vs 직전 20일 평균", () => {
    const L = days.map((d, i) => [d, i === 24 ? 3e8 : 1e8]), S = days.map((d) => [d, 1e8]);
    const r = levShare(L, S);
    assert.equal(r.d, "2026-11-25"); assert.equal(r.r, 75); assert.equal(r.avg, 50); assert.equal(r.lv, 300); assert.equal(r.sv, 100);
  });
  test("짝이 맞는 날 6일 미만이면 null", () => assert.equal(levShare(days.slice(0, 5).map((d) => [d, 1]), days.slice(0, 5).map((d) => [d, 1])), null));
  test("숏 쪽에 없는 날·0인 날은 뺌", () => assert.equal(levShare(days.map((d) => [d, 1e8]), days.slice(0, 3).map((d) => [d, 1e8])), null));
});

describe("etfStats ETF 1년 통계", () => {
  const mk = (n, f) => { const ts = [], c = []; for (let i = 0; i < n; i++) { ts.push(Date.parse("2026-01-02T21:00:00Z") / 1000 + i * 86400); c.push(f(i)); } return { timestamp: ts, indicators: { quote: [{ close: c }] } }; };
  test("자료 30개 미만이면 null", () => assert.equal(etfStats(mk(29, () => 100)), null));
  test("1년 수익률·고점 대비·전일 대비", () => {
    const s = etfStats(mk(300, (i) => 100 + i));
    assert.equal(s.p, 399); assert.equal(s.y1, 299); assert.equal(s.dd, 0); assert.equal(s.pct, 0.25); // 전일 대비는 소수 둘째 자리까지(12-26: QQQ +0.53%가 +0.50%로 보임)
  });
  test("고점에서 내려오면 dd 음수", () => { const s = etfStats(mk(100, (i) => (i < 50 ? 100 + i : 149 - (i - 50)))); assert.ok(s.dd < 0); });
  test("null 종가는 건너뜀", () => { const r = mk(40, () => 100); r.indicators.quote[0].close[39] = null; assert.equal(etfStats(r).p, 100); });
});

describe("usflash 매크로 속보·중복", () => {
  test("isMacro: 지정학·유가·연준·관세", () => {
    for (const ko of ["이란 공습에 유가 5% 급등", "파월 금리 동결", "트럼프 관세 25%"]) assert.equal(isMacro({ ko }), true, ko);
    assert.equal(isMacro({ en: "Oil jumps as Iran tensions rise" }), true);
    assert.equal(isMacro({ b: 1, ko: "아무거나" }), true);
    assert.equal(isMacro({ ko: "애플 신제품 출시" }), false);
    assert.equal(isMacro(null), false);
  });
  test("simTitle: 같은 제목 1, 너무 짧으면 0", () => { assert.equal(simTitle("Nvidia beats earnings estimates", "Nvidia beats earnings estimates"), 1); assert.equal(simTitle("ab", "ab"), 0); });
  test("coveredBy: 같은 주소+비슷한 제목, 또는 거의 같은 제목이면 이미 다룬 것", () => {
    const cov = coveredBy([{ src: [{ url: "https://a/1", ko: "베트남 무역협정 타결 소식" }] }]);
    assert.equal(cov({ url: "https://a/1", ko: "베트남 무역협정 타결 소식에" }), true);
    assert.equal(cov({ url: "https://b/2", ko: "베트남 무역협정 타결 소식" }), true);
    assert.equal(cov({ url: "https://b/2", ko: "엔비디아 실적 발표 앞두고 관망" }), false);
  });
  test("dedupeList: 근거 기사가 24시간 안 앞 브리핑에 다 있던 것은 뺌(첫 것만)", () => {
    const H = 36e5;
    const out = dedupeList([{ at: 1 * H, src: [{ url: "u1" }] }, { at: 2 * H, src: [{ url: "u1" }] }, { at: 3 * H, src: [{ url: "u1" }, { url: "u2" }] }, { at: 30 * H, src: [{ url: "u1" }] }, { at: 4 * H, ed: 1, src: [{ url: "u1" }] }]);
    assert.deepEqual(out.map((x) => x.at / H), [30, 4, 3, 1]);
  });
});

describe("infostock 파서", () => {
  test("htmlText: 태그·스크립트 빼고 줄바꿈 정리", () => assert.equal(htmlText("<p>가&amp;나</p><script>x()</script><br>다 &nbsp; 라"), "가&나\n다 라"));
  test("parseRss: 제목·링크·시각(CDATA 포함)", () => {
    const x = parseRss("<rss><item><title><![CDATA[[1221시황레이더] 오전장]]></title><link>https://x/1</link><pubDate>2026-12-21 11:30:12</pubDate></item><item><title>둘</title></item></rss>");
    assert.deepEqual(x[0], { title: "[1221시황레이더] 오전장", link: "https://x/1", pub: "2026-12-21 11:30" });
    assert.equal(x.length, 2); assert.equal(x[1].link, "");
  });
  test("pickToday: 오늘 날짜 시황레이더·테마시황만", () => {
    const items = [{ title: "[1221시황레이더] a", pub: "2026-12-21 11:30" }, { title: "[1220시황레이더] b", pub: "2026-12-21 11:31" }, { title: "[테마시황] c", pub: "2026-12-21 10:50" }, { title: "[1221시황레이더] d", pub: "2026-12-20 11:30" }];
    const r = pickToday(items, "2026-12-21");
    assert.deepEqual(r.radar.map((x) => x.title), ["[1221시황레이더] a"]); assert.deepEqual(r.theme.map((x) => x.title), ["[테마시황] c"]);
  });
  test("parseRadar: ■ 종목(코드), 이유 → 방향", () => {
    const r = parseRadar("서두\n■ 네오사피엔스(0161M0), AI 목소리 출시 소식에 상한가\n본문 설명 홍길동 기자 a@b.kr\n■ 가나다(123456), 실적 부진에 하락\n■ 잘못된 줄\n■ 라마(654321), 보합권");
    assert.deepEqual(r.map((x) => [x.n, x.code, x.dir]), [["네오사피엔스", "0161M0", 1], ["가나다", "123456", -1], ["라마", "654321", 0]]);
    assert.equal(r[0].body, "본문 설명");
  });
  test("parseRadar: 빈 글", () => { assert.deepEqual(parseRadar(""), []); assert.deepEqual(parseRadar(null), []); });
});

describe("newsdates 기사 발행 시각", () => {
  test("UTC 표기 → 한국 시각", () => assert.equal(toKst("2026-11-30T21:52:31Z"), "2026-12-01T06:52"));
  test("+09:00 그대로", () => assert.equal(toKst("2026-12-01T06:52:31+09:00"), "2026-12-01T06:52"));
  test("시간대 없으면 한국 시각으로 봄", () => { assert.equal(toKst("2026.12.1 6:05"), "2026-12-01T06:05"); assert.equal(toKst("2026-12-01"), "2026-12-01T00:00"); });
  test("날짜 뒤 점이 붙은 국내 꼴(2026.12.01. 07:15)", () => assert.equal(toKst("2026.12.01. 07:15"), "2026-12-01T07:15"));
  test("날짜 아니면 null", () => { assert.equal(toKst(""), null); assert.equal(toKst(null), null); assert.equal(toKst("어제"), null); });
  test("findPublished: 메타 태그 → JSON-LD → 네이버 → 본문 '입력'", () => {
    assert.equal(findPublished('<meta property="article:published_time" content="2026-12-01T06:52:00+09:00">'), "2026-12-01T06:52");
    assert.equal(findPublished('<meta content="2026-12-01T06:52:00+09:00" property="article:published_time">'), "2026-12-01T06:52");
    assert.equal(findPublished('<script>{"datePublished":"2026-11-30T21:00:00Z"}</script>'), "2026-12-01T06:00");
    assert.equal(findPublished('<span data-date-time="2026-12-01 07:10:00">'), "2026-12-01T07:10");
    assert.equal(findPublished("<span>입력 2026.12.01. 07:15</span>"), "2026-12-01T07:15");
    assert.equal(findPublished("<p>날짜 없음</p>"), null);
  });
});

describe("newsrecall.parseList 매니저 장전 목록", () => {
  test("날짜 줄 → 제목+주소 짝, 같은 소식은 한 번만", () => {
    const out = parseList("12/4\n삼성전자 HBM 공급\nhttps://a.kr/1\n삼성전자 HBM 공급\nhttps://b.kr/2\n\n12/5\n[코스피200 지수]\n단독] 제룡전기 수주…\nhttps://c.kr/3 메모", 2026);
    assert.deepEqual(Object.keys(out), ["2026-12-04", "2026-12-05"]);
    assert.equal(out["2026-12-04"].length, 1);
    assert.deepEqual(out["2026-12-05"], [{ title: "[단독] 제룡전기 수주", url: "https://c.kr/3" }]);
  });
  test("날짜 줄 전 주소는 버림", () => assert.deepEqual(parseList("제목\nhttps://a.kr/1", 2026), {}));
});

describe("radarnews.hubTheme 시장이 부르는 'OO 관련주'", () => {
  test("고유 이름", () => { assert.equal(hubTheme("리벨리온 관련주 급등"), "리벨리온"); assert.equal(hubTheme("[특징주] 화신, 보스턴다이나믹스 수혜주 부각"), "보스턴다이나믹스"); });
  test("흔한 낱말(AI·반도체·관련 등)·숫자 시작은 null", () => { assert.equal(hubTheme("AI 관련주 강세"), null); assert.equal(hubTheme("반도체 관련주"), null); assert.equal(hubTheme("2차전지 테마주"), null); assert.equal(hubTheme("3분기 관련주"), null); });
  test("낱말 없으면 null", () => { assert.equal(hubTheme("오늘 장"), null); assert.equal(hubTheme(null), null); });
});

// 12-23 사용자 "왜올랐는지는 니가 잘 서치해야지": 점검이 기사를 떼면 재료가 빈칸으로 남던 일
describe("radarnews 뗀 기사 다음 기사로·자기 [특징주] 지키기", () => {
  const D = "2026-12-23", at = (t) => `${D}T${t}`;
  const xg = { title: "[특징주] 엑스게이트 주가 13% 급락…172만주 매도 계획", desc: "엔키화이트햇과 라온시큐어는 올랐다", link: "xg", pub: at("13:26") };
  const pqc = { title: "라온시큐어, PQC 진단 전환 솔루션 출시", desc: "", link: "pqc", pub: at("09:46") };
  test("뗀 기사(nb)는 고르기 전에 빠져 다음 기사가 뽑힘", () => {
    assert.equal(pick("라온시큐어", open("라온시큐어", [xg], ["xg"]), D), null);
    assert.equal(pick("라온시큐어", open("라온시큐어", [xg, pqc], ["xg"]), D).link, "pqc");
  });
  test("뗀 기사가 없으면 후보 그대로", () => assert.equal(open("라온시큐어", [xg, pqc]).length, 2));
  test("자기 [특징주] 기사는 점검이 못 떼고, 이미 뗐어도 다시 씀", () => {
    const own = "[특징주] 강원에너지, 원전 테마 매수세 유입에 급반등";
    assert.ok(ownFeature("강원에너지", own));
    assert.equal(strippable("강원에너지", { title: own }), false);
    assert.equal(open("강원에너지", [{ title: own, link: "kw" }], ["kw"]).length, 1);
  });
  test("남의 [특징주]·일반 기사·이름이 이어지는 다른 회사는 뗄 수 있음", () => {
    assert.ok(strippable("라온시큐어", xg));
    assert.ok(strippable("비에이치아이", { title: "비에이치아이 5.97% 상승, 계약 2529억원으로 정정" }));
    assert.equal(ownFeature("LS", "[특징주] LS에코에너지, 희토류주 동반 급등"), false);
  });
  test("뗀 적 있는 종목은 요약에만 나온 기사를 규칙만으로 안 붙임", () => {
    const ball = { title: "프로야구 FA 총액 역대 최고 돌파", desc: "두산은 3명을 계약했다", link: "ball", pub: at("12:00") };
    assert.equal(sure(pick("두산", [ball], D), ["x"]), null);
    assert.equal(sure(pick("두산", [ball], D), []).link, "ball");
    assert.equal(sure(pick("라온시큐어", [pqc], D), ["xg"]).link, "pqc");
  });
  test("전날 저녁 '전날 장 정리' 기사는 요약에만 이름이 나오면 오늘 재료로 안 씀(12-24 전력설비)", () => {
    const prevDay = new Date(Date.parse(D + "T00:00:00Z") - 86400e3).toISOString().slice(0, 10);
    const recap = { title: "중국 희토류 수출 제한 우려에 전기장비주 강세…LS에코에너지 상한가 기염", desc: "HD현대일렉트릭, 효성중공업 등 전력기기 관련주로 매수세가 몰렸다", link: "recap", pub: prevDay + "T19:01" };
    const grid = { title: "미국 전력망 확충 본격화…HD현대일렉트릭·산일전기에 실적개선 기회 오나", desc: "HD현대일렉트릭, 효성중공업 등이 수혜 후보", link: "grid", pub: D + "T06:49" };
    assert.equal(pick("효성중공업", [recap], D), null);
    assert.equal(pick("효성중공업", [recap, grid], D), null); // 오늘 기사가 이름을 제목에 안 쓰고 재료 낱말도 없으면 빈 줄이 틀린 줄보다 나음
    assert.equal(pick("효성중공업", [{ ...recap, pub: D + "T10:00" }], D).link, "recap"); // 오늘 장중 기사는 그대로
  });
  test("장 정리, 장전 브리핑 기사는 요약에만 이름이 나오면 오늘 재료로 안 씀(12-29 알테오젠, 삼천당제약 → 반도체)", () => {
    const after = { title: "미 반도체 수출통제 강화에 희토류주 급등 [애프터마켓 리뷰]", desc: "알테오젠, 삼천당제약 등 바이오주도 올랐다", link: "after", pub: D + "T07:51" };
    assert.equal(pick("알테오젠", [after], D), null);
    assert.equal(pick("삼천당제약", [{ ...after, title: "[프리마켓 브리핑] 반도체 수출통제 발효" }], D), null);
    // 12-24 삼천당제약 → 희토류, 12-28 디아이씨, 빅텍 → 양자암호/보안(같은 종류 장 정리 기사)
    assert.equal(pick("삼천당제약", [{ ...after, title: "중국의 희토류 보복 우려, 국내 대체기업 급등 [애프터마켓 리뷰]", desc: "삼천당제약도 올랐다" }], D), null);
    for (const n of ["디아이씨", "빅텍"]) assert.equal(pick(n, [{ title: "[주식마감] '양자내성암호 기반 신사업 기대' 제논 상한가… 한국첨단솔루션 급등", desc: `${n} 등도 강세`, link: "m", pub: D + "T19:40" }], D), null);
  });
  test("사람·인포스탁이 고정한 기사, 기사 없는 종목은 안 뗌", () => {
    assert.equal(strippable("인터엑스", { title: "아무 기사", fix: 1 }), false);
    assert.equal(strippable("인터엑스", {}), false);
  });
});

describe("radarnews.pick 급등 종목의 그날 재료 기사", () => {
  const day = "2026-12-21";
  const it = (title, pub, desc = "") => ({ title, link: "https://n/" + encodeURIComponent(title), pub, desc });
  test("[특징주] 제목을 대표로", () => {
    const r = pick("에이엘로봇", [it("에이엘로봇, 신제품 출시", "2026-12-21T09:10"), it("[특징주] 에이엘로봇, 휴머노이드 수주에 상한가", "2026-12-21T10:00")], day);
    assert.match(r.title, /^\[특징주\]/); assert.equal(r.pub, "2026-12-21T10:00");
  });
  test("전날 16시 전 기사·다음 날 기사는 안 씀", () => {
    assert.equal(pick("에이엘로봇", [it("[특징주] 에이엘로봇 급등", "2026-12-20T15:59")], day), null);
    assert.ok(pick("에이엘로봇", [it("[특징주] 에이엘로봇 급등", "2026-12-20T16:00")], day));
    assert.equal(pick("에이엘로봇", [it("[특징주] 에이엘로봇 급등", "2026-12-22T00:01")], day), null);
  });
  test("이름 뒤 다른 글자가 붙으면 다른 종목(삼성전자 ≠ 삼성전자우)", () => {
    assert.equal(pick("삼성전자", [it("[특징주] 삼성전자우 급등", "2026-12-21T10:00")], day), null);
    assert.ok(pick("삼성전자", [it("[특징주] 삼성전자가 급등", "2026-12-21T10:00")], day));
  });
  test("시세 자동 기사·마감 모음 기사는 뺌", () => {
    assert.equal(pick("에이엘로봇", [it("에이엘로봇, 거래대금 1,200억 기록", "2026-12-21T10:00"), it("[마감시황] 에이엘로봇 등 상승", "2026-12-21T16:00"), it("오늘의 특징주 에이엘로봇", "2026-12-21T12:00")], day), null);
  });
  test("strict: '왜' 낱말 없는 제목은 뺌", () => assert.equal(pick("에이엘로봇", [it("에이엘로봇 대표 인터뷰", "2026-12-21T10:00")], day, true), null));
  test("제목에 없으면 요약 속 이름으로(via d)", () => {
    const r = pick("에스브이인베", [it("리벨리온, 3000억 투자 유치", "2026-12-21T08:00", "에스브이인베 등이 참여")], day);
    assert.equal(r?.via, "d");
  });
  test("후보가 없으면 null", () => assert.equal(pick("없는종목", [], day), null));
});

describe("strength.js 신연확 점수(브라우저·서버 공용)", () => {
  const SNP = loadWin("strength.js").SNP;
  const ctx = { day: "2026-12-21", history: [], later: [], names: ["제룡전기", "삼성전자"], moves: {}, interest: {}, labels: {} };
  test("공개 이름표", () => { assert.deepEqual(JSON.parse(JSON.stringify(SNP.NAMES)), { f: "신선", c: "연속", p: "확장" }); assert.equal(typeof SNP.score, "function"); });
  test("항목마다 0~3점", () => {
    for (const title of ["제룡전기, 美 전력사 1조 변압기 수주", "삼성전자, 엔비디아에 HBM4 공급", "오늘 날씨"]) {
      const s = SNP.score({ title, url: "https://x/" + title }, ctx);
      for (const k of ["f", "c", "p"]) assert.ok(s[k] >= 0 && s[k] <= 3, `${title} ${k}=${s[k]}`);
    }
  });
  test("시황 기사(지수 마감)는 라벨 없음", () => { const s = SNP.score({ title: "코스피 1.2% 상승 마감", url: "u" }, ctx); assert.equal(s.tags.length, 0); assert.equal(s.market, true); });
  test("재료 낱말 없는 기사는 라벨 없음", () => { const s = SNP.score({ title: "오늘 날씨 맑음", url: "u2" }, ctx); assert.equal(s.tags.length, 0); assert.equal(s.material, false); });
  test("주가 반응·빅네임 자체 소식·나쁜 소식·추측은 라벨 없음(12-21 마이크론 사고)", () => {
    for (const title of [
      "마이크론, 사상 최대 실적에도 장중 11%↓…메모리주 약세",
      "마이크론, AI 호황에 매출 366% 급증…사상 최대 실적에도 시간외 5%↓",
      "세미파이브 10.62% 상승…2137만달러 규모 반도체 설계 계약",
      "삼현, 장중 8만8200원 찍고 하락 전환…로봇 양산 성과가 관건",
      "예스티 3만원선 올라서…삼성전자 장비 공급기한 내년 9월로 연장",
      "앤트로픽, AI에이전트 '클로드 듀엣' 글로벌 출시",
      "엔비디아, 중국행 저성능 AI칩 4종까지 공급 중단 통보",
      "디앤디파마텍, 멧세라에 경구용 비만치료제 기술이전 계약 해지권 행사 통지",
      "현대모비스·HL만도, CES 2027서 '로봇 부품' 수주전",
    ]) { const s = SNP.score({ title, url: "https://r/" + title }, ctx); assert.equal(s.tags.length, 0, title); }
  });
  test("국내 종목 진짜 재료는 그대로 라벨", () => {
    for (const title of ["제룡전기, 美 전력사 1조 변압기 수주", "삼성전자, 엔비디아에 HBM4 공급", "제룡전기, 450억원 규모 변압기 공급계약"]) {
      const s = SNP.score({ title, url: "https://g/" + title }, ctx); assert.ok(s.tags.length > 0, title);
    }
  });
  test("사람이 고친 값(labels)이 우선", () => {
    const s = SNP.score({ title: "제룡전기 변압기 수주", url: "https://fix" }, { ...ctx, labels: { "https://fix": { f: 3, c: 0, p: 0 } } });
    assert.ok(s.tags.includes("f")); assert.ok(!s.tags.includes("c")); assert.ok(!s.tags.includes("p"));
  });
  test("amountOf: 조·억·달러 환산(억 원)", () => {
    assert.equal(SNP.amountOf("1조 2,000억 원 규모 수주"), 12000);
    assert.equal(SNP.amountOf("500억 규모 공급 계약"), 500);
    assert.ok(SNP.amountOf("1억 달러 규모 수주") >= 1000);
    assert.equal(SNP.amountOf("오늘 날씨") || 0, 0);
  });
  test("어제 같은 소식이 있으면 신선 점수가 낮아짐", () => {
    const t = "제룡전기, 美 전력사와 변압기 공급 계약";
    const fresh = SNP.score({ title: t, url: "a" }, ctx).f;
    const stale = SNP.score({ title: t, url: "b" }, { ...ctx, history: [{ day: "2026-12-20", title: t, url: "c" }] }).f;
    assert.ok(stale < fresh, `${stale} < ${fresh}`);
  });
});

// 12-25 사용자 "삼성에스디에스는 보안 아니냐", "종목이 아니라 시장을 봐라"
describe("기사 이름이 다른 종목, 사람이 정한 테마 지키기", () => {
  const D2 = "2026-12-24", it = (title, link) => ({ title, desc: "", link, pub: `${D2}T09:30:00.000Z` });
  test("상장 이름으로 못 찾으면 기사 이름(삼성SDS, LG CNS)으로 찾음", () => {
    const sds = it("[클릭 e종목] 삼성SDS, 보안 급부상에 매출성장 기대…목표가↑", "sds");
    assert.equal(pick("삼성에스디에스", [sds], D2), null);
    assert.equal(pickAny("삼성에스디에스", [sds], D2).link, "sds");
    assert.equal(pickAny("LG씨엔에스", [it("[특징주] LG CNS, CES 앞두고 로봇 기대에 7% 급등", "cns")], D2).link, "cns");
    assert.ok(ownFeature("LG씨엔에스", "[특징주] LG CNS, CES 앞두고 로봇 기대에 7% 급등"));
    assert.equal(pickAny("삼성에스디에스", [it("삼성SDI, 전고체 배터리 공급 계약", "sdi")], D2), null);
  });
  test("기사 이름 표는 상장 이름과 겹치지 않음", async () => {
    const fs = await import("node:fs");
    const listed = new Set(JSON.parse(fs.readFileSync(new URL("../tools/bars-names.json", import.meta.url), "utf8")).map(([n]) => n));
    for (const [n, a] of Object.entries(PRESS)) { assert.ok(listed.has(n), n); for (const x of a) assert.equal(listed.has(x) && x !== "LIG넥스원", false, x); }
  });
  test("정한 테마가 오늘 살아 있으면 자기 기사 없이 딴 묶음으로 못 감", () => {
    const W = { SECTOR_FIX: { 삼성에스디에스: "양자암호/보안", LG씨엔에스: "양자암호/보안", 대덕전자: "반도체 소부장", 미래에셋벤처투자: "창투사" } };
    const ai = { name: "AI 데이터센터", w: "", stocks: ["삼성에스디에스", "LG씨엔에스", "가", "나"] }, sec = { name: "양자암호/보안", w: "", stocks: ["지니언스", "안랩"] };
    const t = tidyGroups([ai, sec], { W, cache: { LG씨엔에스: { title: "[특징주] LG CNS, AI 데이터센터 기대에 급등" } } });
    assert.deepEqual(t.groups[0].stocks, ["LG씨엔에스", "가", "나"]);
    assert.deepEqual(tidyGroups([ai], { W, flow: ["양자암호/보안"] }).groups[0].stocks, ["가", "나"]);
    // 같은 갈래, 정한 테마가 오늘 조용한 날은 그날 묶음을 따름
    assert.deepEqual(tidyGroups([{ name: "반도체", w: "", stocks: ["대덕전자", "심텍"] }], { W, flow: ["반도체 소부장"] }).groups[0].stocks, ["대덕전자", "심텍"]);
    assert.deepEqual(tidyGroups([{ name: "우주항공", w: "", stocks: ["미래에셋벤처투자", "아주IB투자"] }], { W, flow: ["로봇"] }).groups[0].stocks, ["미래에셋벤처투자", "아주IB투자"]);
    assert.deepEqual(tidyGroups([{ name: "우주항공", w: "", stocks: ["미래에셋벤처투자", "아주IB투자"] }], { W: { ...W, SECTOR_FIX: { 아주IB투자: "창투사", 미래에셋벤처투자: "창투사" }, SECTOR_WITH: { 아주IB투자: "우주항공", 미래에셋벤처투자: "우주항공" } }, flow: ["창투사"] }).groups[0].stocks, ["미래에셋벤처투자", "아주IB투자"]); // 창투사도 살아 있는 날(12-30)
  });
  test("기사 테마가 다른 종목과 공통 재료 없는 묶음은 빠짐", () => {
    const rows = undefined;
    assert.deepEqual(tidyGroups([{ name: "원전", w: "", stocks: ["한전기술", "강원에너지"] }], { W: {}, cache: { 한전기술: { title: "x", th: "원자력" } } }).groups[0].stocks.length, 2);
    const js = { SECTOR_FIX: { 제이에스링크: "희토류/광물" } }, rb = [{ name: "로봇", w: "", stocks: ["기아", "제이에스링크", "삼현"] }, { name: "희토류/광물", w: "", stocks: ["고려아연", "유니온"] }];
    assert.deepEqual(tidyGroups(rb, { W: js, cache: { 제이에스링크: { title: "[특징주] 제이에스링크, 희토류 공급망 기대", th: "희토류/광물" } } }).groups[0].stocks, ["기아", "삼현"]);
    // 수주 기사에 '휴머노이드'가 있어도 영구자석(희토류) 회사는 희토류 묶음으로 옮김. 테마 기대 기사(LG CNS 로봇 기대)는 그대로 근거
    const t2 = tidyGroups(rb, { W: js, cache: { 제이에스링크: { title: "[특징주] 제이에스링크, 북미 휴머노이드 영구자석 100억 공급 소식에 17% 급등", th: "로봇" } } });
    assert.deepEqual(t2.groups.map((g) => g.stocks), [["기아", "삼현"], ["고려아연", "유니온", "제이에스링크"]]);
    const cns = { SECTOR_FIX: { LG씨엔에스: "양자암호/보안" } }, g3 = [{ name: "로봇", w: "", stocks: ["LG전자", "LG씨엔에스"] }, { name: "양자암호/보안", w: "", stocks: ["안랩", "지니언스"] }];
    assert.deepEqual(tidyGroups(g3, { W: cns, cache: { LG씨엔에스: { title: "[특징주] LG씨엔에스, CES 앞두고 로봇·피지컬 AI 기대에 7% 급등", th: "로봇" } } }).groups[0].stocks, ["LG전자", "LG씨엔에스"]);
    const v = [{ name: "AI·소프트웨어", w: "소프트웨어 업종 약세 속 개별 강세", stocks: ["NAVER", "카카오"] }];
    assert.deepEqual(tidyGroups(v, { W: {}, rows }).groups, []);
    assert.equal(tidyGroups(v, { W: {}, rows, flow: ["AI·소프트웨어"] }).groups.length, 1);
  });
});

// 12-25 사용자 "이슈를 중심으로", "시황의 흐름에 맞춰서 종목들의 움직임을 트래킹해야"
test("묶기 전에 읽힐 이야기: 오늘 장전 시황, 앞선 이틀 시황, 앞선 거래일 묶음", () => {
  const PM = { "2026-12-22": { mood: "보안과 우주로 돈" }, "2026-12-23": { mood: "AI칩 수출통제 법안, 돈은 희토류로", news: [{ theme: "반도체", title: "美 매치법 통과" }] }, "2026-12-24": { mood: "내일 것" } };
  const s = storyOf("2026-12-23", PM, [{ d: "2026-12-22", groups: [{ name: "희토류/광물", w: "中 규제 우려", stocks: ["제이에스링크", "유니온머티리얼즈"] }] }]);
  assert.equal(s.today.mood, "AI칩 수출통제 법안, 돈은 희토류로");
  assert.deepEqual(s.today.news, ["[반도체] 美 매치법 통과"]);
  assert.deepEqual(s.before.map((x) => x.d), ["2026-12-22"]); // 오늘 뒤 날짜는 안 봄
  assert.equal(s.recent[0].themes[0].stocks[0], "제이에스링크");
  assert.deepEqual(storyOf("2026-12-23", {}, []), { today: { mood: null, news: [] }, before: [], recent: [] });
});

test("시황 구조화 결과: 테마 없는 줄과 빈 칸은 빼고 짧게", () => {
  const a = issuesOf([{ theme: "희토류/광물", chain: "美 AI칩 수출통제 법안 → 中 희토류 규제 우려 → 대체 공급망주", geo: "美 매치법", macro: "", us: "희토류주 강세", extra: 1 }, { chain: "테마 없음" }, null]);
  assert.deepEqual(a, [{ theme: "희토류/광물", chain: "美 AI칩 수출통제 법안 → 中 희토류 규제 우려 → 대체 공급망주", geo: "美 매치법", us: "희토류주 강세" }]);
  assert.deepEqual(issuesOf("x"), []);
});
