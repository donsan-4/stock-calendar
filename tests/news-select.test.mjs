// 뉴스 선별 공용 규칙: autonews(묶기·언론사·시간창) · newslabels(기사 유형) · tgnews(텔방 재료 기준·시장 알림·같은 사건)
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { kst } from "./_helpers.mjs";
import { outletOf, similar, windowStart, materialOf, cluster, interestOf, companiesOf, THEMES } from "../tools/autonews.mjs";
import { newsType, NEWS_LABELS } from "../tools/newslabels.mjs";
import * as T from "../tools/tgnews.mjs";

describe("autonews.outletOf 언론사", () => {
  test("www·m·news 앞머리 떼고 이름 찾기", () => {
    assert.deepEqual(outletOf("https://www.hankyung.com/article/1"), { host: "hankyung.com", name: "한국경제" });
    assert.deepEqual(outletOf("https://m.news.mt.co.kr/x"), { host: "mt.co.kr", name: "머니투데이" });
  });
  test("모르는 언론사는 name null, host 뒤 3조각", () => assert.deepEqual(outletOf("https://a.b.unknown-news.example/x"), { host: "b.unknown-news.example", name: null }));
  test("주소가 아니면 빈 값", () => { assert.deepEqual(outletOf("not a url"), { host: "", name: null }); assert.deepEqual(outletOf(undefined), { host: "", name: null }); });
});

describe("autonews.similar 제목 유사도(두 글자 조각)", () => {
  test("같은 제목 = 1", () => assert.equal(similar("삼성전자 HBM4 엔비디아 공급", "삼성전자 HBM4 엔비디아 공급"), 1));
  test("[단독]·괄호 머리는 무시", () => assert.equal(similar("[단독] 삼성전자 HBM4 공급", "삼성전자 HBM4 공급(종합)"), 1));
  test("전혀 다른 제목 = 낮음", () => assert.ok(similar("삼성전자 HBM4 공급", "현대차 로봇 공장 착공") < 0.2));
  test("빈 제목 = 0", () => { assert.equal(similar("", "abc"), 0); assert.equal(similar("가", "가"), 0); });
  test("대칭", () => { const a = "LS일렉트릭 美 변압기 수주", b = "LS일렉트릭, 미국서 변압기 대규모 수주"; assert.equal(similar(a, b), similar(b, a)); });
  test("짧은 쪽 기준(긴 제목 안에 짧은 제목이 다 들어가면 1)", () => assert.equal(similar("변압기 수주", "LS일렉트릭 변압기 수주 소식"), 1));
});

describe("autonews.windowStart 직전 거래일 15:30", () => {
  test("화요일 아침 → 월요일 15:30", () => assert.equal(windowStart(kst("2026-12-22T07:00")), kst("2026-12-21T15:30")));
  test("월요일 아침 → 금요일 15:30(주말 건너뜀)", () => assert.equal(windowStart(kst("2026-12-21T07:00")), kst("2026-12-18T15:30")));
  test("일요일 → 금요일", () => assert.equal(windowStart(kst("2026-12-20T12:00")), kst("2026-12-18T15:30")));
  test("한국 자정 직후(UTC 전날)도 한국 날짜 기준", () => assert.equal(windowStart(kst("2026-12-23T00:10")), kst("2026-12-22T15:30")));
});

describe("autonews.materialOf 재료 유형", () => {
  test("수주", () => assert.deepEqual(materialOf("제룡전기, 美 변압기 수주"), ["납품·수주"]));
  test("여러 유형", () => { const m = materialOf("한미반도체 사상 최대 실적… 공장 증설"); assert.ok(m.includes("실적")); assert.ok(m.includes("투자·증설")); });
  test("'투자증권'은 투자·증설 아님", () => assert.ok(!materialOf("한국투자증권 리포트").includes("투자·증설")));
  test("재료 없으면 빈 배열", () => assert.deepEqual(materialOf("오늘 날씨 맑음"), []));
});

describe("autonews.cluster 같은 소식 묶기", () => {
  const theme = { must: ["변압기"] };
  const it = (t, title, url) => ({ t, title, url });
  test("두 언론사 이상 쓴 소식만 남김", () => {
    const g = cluster([it(1, "LS일렉트릭 美 변압기 대규모 수주", "https://www.hankyung.com/1"), it(2, "LS일렉트릭 美 변압기 대규모 수주 성공", "https://www.mk.co.kr/2"), it(3, "효성중공업 변압기 단독 소식", "https://unknown.example/3")], theme);
    assert.equal(g.length, 1); assert.equal(g[0].outlets, 2); assert.equal(g[0].size, 2);
  });
  test("must 낱말 없는 기사·같은 주소·잡기사([포토])는 뺌", () => {
    const g = cluster([it(1, "[포토] 변압기 공장", "https://www.hankyung.com/1"), it(2, "반도체 소식", "https://www.mk.co.kr/2"), it(3, "변압기 수주", "https://www.mk.co.kr/3"), it(4, "변압기 수주", "https://www.mk.co.kr/3")], theme);
    assert.deepEqual(g, []);
  });
  test("이름 있는 언론사의 [단독]은 혼자여도 남김, 이름 없는 곳 단독은 뺌", () => {
    assert.equal(cluster([it(1, "[단독] 효성중공업 변압기 2조 수주", "https://www.hankyung.com/1")], theme).length, 1);
    assert.equal(cluster([it(1, "[단독] 효성중공업 변압기 2조 수주", "https://nobody.example/1")], theme).length, 0);
  });
  test("대표 기사 = 이름 있는 언론사 중 가장 먼저 쓴 것", () => {
    const g = cluster([it(1, "LS일렉트릭 美 변압기 대규모 수주", "https://nobody.example/1"), it(2, "LS일렉트릭 美 변압기 대규모 수주", "https://www.mk.co.kr/2"), it(3, "LS일렉트릭 美 변압기 대규모 수주", "https://www.hankyung.com/3")], theme);
    assert.equal(g[0].lead.url, "https://www.mk.co.kr/2"); assert.equal(g[0].first, 1); assert.equal(g[0].last, 3);
  });
  test("점수 높은 묶음 먼저(언론사 많을수록)", () => {
    const g = cluster([
      it(1, "A사 변압기 수주", "https://www.hankyung.com/1"), it(2, "A사 변압기 수주", "https://www.mk.co.kr/2"),
      it(3, "B사 변압기 공장 증설 완료", "https://www.hankyung.com/3"), it(4, "B사 변압기 공장 증설 완료", "https://www.mk.co.kr/4"), it(5, "B사 변압기 공장 증설 완료", "https://www.edaily.co.kr/5"),
    ], theme);
    assert.ok(g[0].lead.title.startsWith("B사")); assert.ok(g[0].score > g[1].score);
  });
});

describe("autonews.interestOf 뉴스 관심도 배수", () => {
  const now = kst("2026-12-20T12:00");
  const hours = {}; for (let h = now - 24 * 3600e3; h < now; h += 3600e3) hours[new Date(h + 9 * 3600e3).toISOString().slice(0, 13)] = 2; // 24시간 48건
  const days = { "2026-12-13": 10, "2026-12-14": 10, "2026-12-15": 10, "2026-12-16": 10, "2026-12-17": 10, "2026-12-18": 10, "2026-12-19": 10, "2026-12-20": 999 };
  test("최근 24시간 ÷ 직전 7일 평균(오늘 제외)", () => {
    const r = interestOf({ keywords: [{ id: "k", hours, days }] }, ["k"], now);
    assert.equal(r.ratio, 4.8); assert.deepEqual(r.keywords.k, { last24h: 48, avg7d: 10, ratio: 4.8, days: 7 });
  });
  test("기록이 3일 미만이면 ratio null", () => assert.equal(interestOf({ keywords: [{ id: "k", hours, days: { "2026-12-19": 10, "2026-12-18": 10 } }] }, ["k"], now).ratio, null));
  test("자료·키워드 없으면 null", () => { assert.equal(interestOf(null, ["k"], now), null); assert.equal(interestOf({ keywords: [] }, [], now), null); });
  test("없는 키워드는 건너뜀", () => assert.deepEqual(interestOf({ keywords: [] }, ["x"], now), { ratio: null, keywords: {} }));
});

describe("autonews.companiesOf 제목 속 상장사", () => {
  test("긴 이름 먼저, 겹치면 하나만(삼성전자우 X)", () => assert.deepEqual(companiesOf("삼성전자, HBM 공급"), ["삼성전자"]));
  test("두 회사", () => { const c = companiesOf("SK하이닉스·현대차 협력"); assert.ok(c.includes("SK하이닉스")); assert.ok(c.includes("현대차")); });
  test("없으면 빈 배열", () => assert.deepEqual(companiesOf("오늘 날씨"), []));
  test("THEMES 마다 이름·검색어·필수 낱말", () => { for (const t of THEMES) { assert.ok(t.name); assert.ok(t.q.length); assert.ok(t.must.length); } });
});

describe("newslabels.newsType 기사 유형", () => {
  test("빅테크+수주·공급", () => assert.equal(newsType("삼성전자, 엔비디아에 HBM4 공급").type, "빅테크+삼성·하이닉스+수주·공급"));
  test("회사 재료면 '회사'가 맨 앞", () => assert.equal(newsType("제룡전기 美 변압기 수주", true).type.split("+")[0], "회사"));
  test("최대 3개까지", () => assert.ok(newsType("트럼프 관세에 엔비디아 실적 수주 투자 금리", true).type.split("+").length <= 3));
  test("'단독'은 유형에서 뺌", () => assert.ok(!newsType("[단독] 제룡전기 수주").labels.includes("단독")));
  test("아무것도 없으면 기타", () => assert.equal(newsType("오늘 날씨").type, "기타"));
  test("강조 표현", () => {
    assert.deepEqual(newsType("사상 최대 실적, 세계 최초 3배").expr.sort(), ["N배", "사상최대최고", "최대", "최초"].sort());
    assert.ok(newsType("2조 규모 수주").expr.includes("조단위"));
    assert.ok(newsType("첫 수출").expr.includes("첫"));
    assert.deepEqual(newsType("오늘 날씨").expr, []);
  });
  test("라벨 표 이름 중복 없음", () => { const n = NEWS_LABELS.map(([k]) => k); assert.equal(new Set(n).size, n.length); });
});

describe("tgnews.score 장전 묶음 점수", () => {
  test("빅네임+거래가 가장 큼", () => assert.ok(T.score({ title: "삼성전자, 엔비디아와 HBM 공급 계약" }) > T.score({ title: "중소기업 공급 계약" })));
  test("단독 +3, 속보 +1", () => {
    const b = T.score({ title: "가나다" });
    assert.equal(T.score({ title: "가나다", exclusive: true }) - b, 3);
    assert.equal(T.score({ title: "가나다", breaking: true }) - b, 1);
  });
  test("금액 +2", () => assert.equal(T.score({ title: "가 1조" }) - T.score({ title: "가" }), 2));
  test("사건·사고(압수수색 등) -4", () => assert.equal(T.score({ title: "가 압수수색" }) - T.score({ title: "가" }), -4));
  test("언론사 많을수록 점수↑", () => assert.ok(T.score({ title: "가", outlets: 8 }) > T.score({ title: "가", outlets: 1 })));
});

describe("tgnews.sameDeal 같은 거래(같은 금액 + 같은 핵심 낱말 2개)", () => {
  test("같은 1조 LNG선 수주", () => assert.equal(T.sameDeal("HD현대, 1조 LNG선 수주", "HD한국조선해양 1조 LNG선 수주 성공"), true));
  test("금액이 다르면 다른 거래", () => assert.equal(T.sameDeal("HD현대 1조 LNG선 수주", "HD현대 2조 LNG선 수주"), false));
  test("금액 같아도 낱말이 안 겹치면 다른 거래", () => assert.equal(T.sameDeal("삼성 1조 투자", "현대차 1조 로봇"), false));
  test("금액 없으면 false", () => assert.equal(T.sameDeal("LNG선 수주", "LNG선 수주"), false));
});

describe("tgnews.liveImportant 텔방 재료(회사 + 구체적 재료)", () => {
  test("금액 있는 수주", () => assert.equal(T.liveImportant("제룡전기, 美 전력사와 1,200억 변압기 공급계약"), "수주·계약"));
  test("M&A", () => assert.equal(T.liveImportant("한화에어로스페이스, 오스탈 인수 추진"), "M&A"));
  test("FDA 승인", () => assert.equal(T.liveImportant("알테오젠, FDA 품목허가 획득"), "임상·허가"));
  test("흑자전환", () => assert.equal(T.liveImportant("셀트리온, 3분기 흑자 전환"), "실적"));
  test("자사주 소각", () => assert.equal(T.liveImportant("삼성전자, 3조 자사주 소각"), "주주환원"));
  test("빅네임 협력", () => assert.equal(T.liveImportant("레인보우로보틱스, 엔비디아와 협력"), "빅네임 협력"));
  for (const t of [
    "HD현대일렉트릭 수주 기대감",       // 추측
    "변압기 수혜주는?",                 // 추측·물음표
    "제룡전기, 30억 공급계약",           // 50억 미만 작은 수주
    "[포토] 제룡전기 공장 준공",          // 잡기사
    "구자욱, 308억 FA 계약",             // 스포츠
    "[단독] 국제법관협회 대법원장 탄핵",  // 정치·사법
    "지자체, 1조 예산 투입",             // 정부 예산
    "삼성전자 목표가 상향",              // 리포트
    "오늘 날씨 맑음",
  ]) test(`거름: ${t}`, () => assert.equal(T.liveImportant(t), null));
});

describe("tgnews.liveWorthy 실시간 속보 수집 기준", () => {
  test("빅네임", () => assert.equal(T.liveWorthy("엔비디아, 신형 GPU 공개"), "빅네임"));
  test("정책(증시 정책)", () => assert.equal(T.liveWorthy("금융위, 증시 밸류업 지원책 발표"), "정책"));
  test("반박(사실무근)", () => assert.equal(T.liveWorthy("제룡전기, 美 공장 착공 사실무근"), "반박"));
  test("원자재 급변 = 시장", () => assert.equal(T.liveWorthy("구리값 5% 급등"), "시장"));
  test("해외", () => assert.equal(T.liveWorthy("뉴욕증시, 기술주 반등"), "해외"));
  for (const t of ["[포토] 신제품", "민주당 지지율 하락", "사회공헌 봉사활동", "[특징주] 제룡전기 급등", "오늘 날씨"]) test(`거름: ${t}`, () => assert.equal(T.liveWorthy(t), null));
});

describe("tgnews.liveMarket 🚨 시장 알림", () => {
  const day = kst("2026-12-21T10:00"), night = kst("2026-12-21T22:00");
  test("사이드카 발동", () => assert.equal(T.liveMarket("[속보] 코스피 매도 사이드카 발동", day), true));
  test("국내 지수 3%↑ 급락", () => assert.equal(T.liveMarket("코스피 3.2% 급락", day), true));
  test("국내 지수 2%대는 흔해서 안 보냄", () => assert.equal(T.liveMarket("코스피 2.5% 하락", day), false));
  test("해외 지수는 2%부터", () => assert.equal(T.liveMarket("나스닥 2.1% 급락", day), true));
  test("코인 5%↑", () => { assert.equal(T.liveMarket("비트코인 11% 급락", night), true); assert.equal(T.liveMarket("비트코인 4% 하락", night), false); });
  test("지수 선 붕괴·탈환은 장중에만", () => { assert.equal(T.liveMarket("코스피 4000선 붕괴", day), true); assert.equal(T.liveMarket("코스피 4000선 붕괴", night), false); });
  test("국내 지수 소식은 밤, 새벽에 안 보냄(12-30 05:21 어제 장마감 기사)", () => {
    const at = (s) => Date.parse(`${s}:00+09:00`), a = "코스피 5,200선 회복 마감…코스닥 3%대 급등";
    for (const s of ["2026-12-30T05:21", "2026-12-29T22:00", "2026-12-30T08:30", "2027-01-02T11:00"]) assert.equal(T.liveMarket(a, at(s)), false);
    assert.equal(T.liveMarket(a, at("2026-12-29T15:40")), true);
    assert.equal(T.liveMarket("코스피200 야간선물 3.4% 급락", at("2026-12-30T05:21")), true);
    assert.equal(T.liveMarket("나스닥 3.1% 급락", at("2026-12-30T05:21")), true);
  });
  test("환율 급등", () => assert.equal(T.liveMarket("원·달러 환율 1,500원 돌파", night), true));
  for (const t of ["코스피 3% 급락 이유는?", "[마감시황] 코스피 3.5% 급락", "코스피 3% 급락 전망", "공모주 상장 첫날 30% 급등"]) test(`거름: ${t}`, () => assert.equal(T.liveMarket(t, day), false));
});

describe("tgnews.mktFacts / newsWorthy 같은 사건은 새 사실 있을 때만", () => {
  test("사건 키 = 시장 + 방향", () => {
    assert.equal(T.mktFacts("코스피 3% 급락").key, "kr:down");
    assert.equal(T.mktFacts("나스닥 2% 급등").key, "us:up");
    assert.equal(T.mktFacts("비트코인 10% 폭락").key, "coin:down");
    assert.equal(T.mktFacts("원·달러 환율 급등").key, "fx:up");
    assert.equal(T.mktFacts("신제품 출시").key, null);
  });
  test("낙폭 구간(3·5·7·10…)", () => { assert.ok(T.mktFacts("코스피 5.4% 급락").facts.has("p5")); assert.ok(!T.mktFacts("코스피 2% 급락").facts.has("p3")); });
  test("사이드카 = p5 + 시장별 표시", () => { const f = T.mktFacts("코스닥 매도 사이드카 발동").facts; assert.ok(f.has("p5")); assert.ok(f.has("sc-kq")); assert.ok(!f.has("sc-ks")); });
  test("처음 보는 사건은 보냄", () => assert.equal(T.newsWorthy("코스피 3% 급락", []), true));
  test("같은 구간 다시는 안 보냄", () => assert.equal(T.newsWorthy("코스피 3.4% 급락", [{ lane: "시장", title: "코스피 3.1% 급락" }]), false));
  test("더 큰 낙폭 구간이면 보냄", () => assert.equal(T.newsWorthy("코스피 5.2% 급락", [{ lane: "시장", title: "코스피 3.1% 급락" }]), true));
  test("사이드카 뒤 4%대 급락은 새 사실 아님", () => assert.equal(T.newsWorthy("코스피 4.5% 급락", [{ lane: "시장", title: "코스피 매도 사이드카 발동" }]), false));
  test("방향이 바뀌면 다른 사건", () => assert.equal(T.newsWorthy("코스피 3% 급등", [{ lane: "시장", title: "코스피 3% 급락" }]), true));
  test("다른 레인(재료) 기록은 안 봄", () => assert.equal(T.newsWorthy("코스피 3% 급락", [{ lane: "재료", title: "코스피 3% 급락" }]), true));
});

describe("tgnews 시간대·종류", () => {
  test("mktKind", () => {
    assert.equal(T.mktKind("비트코인 10% 급락"), "coin"); assert.equal(T.mktKind("코스피 사이드카"), "halt");
    assert.equal(T.mktKind("나스닥 급락"), "us"); assert.equal(T.mktKind("코스닥 급락"), "kq"); assert.equal(T.mktKind("코스피 급락"), "ks"); assert.equal(T.mktKind("기타"), "etc");
  });
  test("isNight: 평일 07~20시만 낮", () => {
    assert.equal(T.isNight(kst("2026-12-21T06:59")), true); assert.equal(T.isNight(kst("2026-12-21T07:00")), false);
    assert.equal(T.isNight(kst("2026-12-21T19:59")), false); assert.equal(T.isNight(kst("2026-12-21T20:00")), true);
    assert.equal(T.isNight(kst("2026-12-19T12:00")), true); // 토
    assert.equal(T.isNight(kst("2026-12-20T12:00")), true); // 일
  });
  test("isQuiet: 22~07시 무음", () => {
    assert.equal(T.isQuiet(kst("2026-12-21T21:59")), false); assert.equal(T.isQuiet(kst("2026-12-21T22:00")), true);
    assert.equal(T.isQuiet(kst("2026-12-21T06:59")), true); assert.equal(T.isQuiet(kst("2026-12-21T07:00")), false);
  });
  test("sameEvent: 같은 제목은 같은 사건", () => assert.equal(T.sameEvent("테슬라·스페이스X 합병설", "테슬라·스페이스X 합병설"), true));
  test("sameEvent: 다른 회사 다른 사건", () => assert.equal(T.sameEvent("제룡전기 변압기 수주", "알테오젠 FDA 허가"), false));
  test("leadQ: 2글자 이상·기존 검색어 빼고 최대 6개", () => {
    assert.deepEqual(T.leadQ({ strong: ["가", "로봇", "보안", "양자", "원전", "조선", "방산", "우주"] }, ["보안"]), ["로봇", "양자", "원전", "조선", "방산", "우주"]);
    assert.deepEqual(T.leadQ(null), []);
  });
});

describe("tgnews.message 장전 묶음 글", () => {
  test("날짜·요일 머리, 테마별 묶음, 앱 링크, HTML 이스케이프", () => {
    const m = T.message({ date: "2026-12-21" }, [{ theme: "전력", title: "A&B <수주>", url: "https://x.kr/1?a=1&b=2", src: "한경" }, { theme: "전력", title: "C", url: "https://x.kr/2", src: "매경" }]);
    assert.match(m, /12\/21\(월\) 장전 핵심 뉴스/);
    assert.equal((m.match(/\[전력\]/g) || []).length, 1);
    assert.match(m, /A&amp;B &lt;수주&gt;/); assert.match(m, /a=1&amp;b=2/);
    assert.match(m, /donsan\.kr\/\?ref=telegram#news\/2026-12-21/);
  });
});

describe("tgnews 텔방 재료 잡음 거르기(12-21 건설 수주 쏠림)", () => {
  test("누적·잔고·기획 수주는 거름", () => {
    for (const t of ["GS건설, 도시정비 수주 11조 돌파…창사 이래 최대 실적", "비에이치아이, 내년 경영 비전 발표 \"수주잔고 2조원 돌파·글로벌 경영...", "K바이오 기술수출 22조 시대…알테오젠·한미약품 쌍끌이", "북미 수주 신기록에 5919억원 추가 투자…HD현대일렉트릭의 자신감"])
      assert.ok(T.tgNoise(t), t);
  });
  test("아파트·정비사업 도급은 거름", () => {
    assert.equal(T.tgNoise("HS화성, 안산장상 A-12BL 아파트 건설공사 1공구 수주…계약금액 1172억원"), "주택 도급");
    assert.equal(T.tgNoise("DL이앤씨, 부천 중동역서측 도심복합사업 수주…7595억 규모"), "주택 도급");
  });
  test("새 계약은 그대로", () => {
    for (const t of ["유니테스트, SK하이닉스와 356억원 규모 공급계약", "포인트모바일, 182억원 규모 아마존 미국 PM84P 터미널 공급 계약", "대우건설, 파푸아뉴기니서 3.2조원 규모 LNG 플랜트 공사 수주"])
      assert.equal(T.tgNoise(t), null, t);
  });
  test("주소 날짜가 그제 이전이면 지난 기사", () => {
    const now = Date.parse("2026-12-21T11:00:00+09:00");
    assert.equal(T.staleUrl("https://www.sentv.co.kr/article/view/sentv202612180162", now), true);
    assert.equal(T.staleUrl("https://www.thebell.co.kr/free/content/ArticleView.asp?key=202612111521080760108972", now), true);
    assert.equal(T.staleUrl("https://www.newspim.com/news/view/20261221000227", now), false);
    assert.equal(T.staleUrl("https://www.etnews.com/20261220000048", now), false);
    assert.equal(T.staleUrl("https://www.mt.co.kr/stock/2026/12/21/2026122109061775362", now), false);
    assert.equal(T.staleUrl("https://www.kjdaily.com/article.php?aid=1797779170695825276", now), false);
  });
  test("상장 첫날 공모가 대비 급등은 시장 알림 아님", () => {
    assert.equal(T.liveMarket("인터엑스, 코스닥 상장 첫 날 공모가 대비 150% 이상 상승", Date.parse("2026-12-21T09:08:00+09:00")), false);
  });
  test("중동역은 지정학 아님", () => {
    assert.notEqual(T.sectorOf("DL이앤씨, 부천 중동역서측 도심복합사업 수주…7595억 규모"), "지정학·유가");
  });
});

test("12-26 점검: 관세사(자격증) 기사는 관세·통상이 아님, 진짜 관세 기사는 그대로", () => {
  const theme = THEMES.find((x) => x.name === "관세·통상"), at = (i, title) => ({ title, url: `https://www.mk.co.kr/${i}`, t: kst("2026-12-24T17:16") });
  const titles = (l) => cluster(l, theme).length;
  assert.equal(titles([at(1, "[단독] 국가자격시험 ‘AI 부정 의심’ 8901명…관세사 수석도 수사의뢰")]), 0);
  assert.equal(titles([at(2, "[단독] 美 반도체 관세 25% 부과"), at(3, "[단독] 관세사회, 관세 인하 대응 설명회")]), 2);
});

describe("marketTheme 업종이 아니라 시장의 테마(12-27 사용자 \"이건로봇기사지\")", () => {
  const atlas = "아틀라스, 텀블링 안하고 작업한다…현대차 다시 'CES 랠리'[종목현미경...";
  test("AI가 자동차라 해도 아틀라스 기사는 로봇", () => assert.equal(T.marketTheme(atlas, "자동차"), "로봇"));
  test("규칙 분류(sectorOf)도 로봇", () => assert.equal(T.sectorOf(atlas), "로봇"));
  test("현대모비스, HL만도가 주인공이면 로봇", () => {
    assert.equal(T.marketTheme("[특징주] 현대모비스, 자사주 소각", "2차전지·전기차"), "로봇");
    assert.equal(T.marketTheme("HL만도, 전기차 부품 수주", "자동차"), "로봇");
  });
  test("차 자체 얘기는 자동차 그대로", () => {
    for (const t of ["현대차, 국내 첫 저상형 수소광역버스 출시", "기아 미국 11월 판매 역대 최다…현대차와 차별화", "테슬라 로보택시 등록 2295대…사이버캡 공급 확대"]) assert.equal(T.marketTheme(t, "자동차"), "자동차", t);
  });
  test("다른 테마는 안 건드림", () => assert.equal(T.marketTheme("오픈AI 브라우저 아틀라스 공개", "AI·데이터센터"), "AI·데이터센터"));
});
