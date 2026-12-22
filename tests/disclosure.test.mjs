// 공시 알리미(disclosure.mjs): 분류·수주 금액 읽기·텔방 보낼지·잡주 거르기·시장경보 기사
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { classify, parseContract, tgWorthy, tgText, junkReason, warnOf, RULES } from "../tools/disclosure.mjs";

const cat = (t) => classify(t)?.cat ?? null;

describe("classify 공시 제목 → 분류", () => {
  const cases = [
    ["단일판매ㆍ공급계약체결", "수주"],
    ["단일판매 · 공급계약체결(자율공시)", "수주"],
    ["단일판매ㆍ공급계약해지", "계약해지"],
    ["영업(잠정)실적(공정공시)", "실적"],
    ["매출액또는손익구조30%(대규모법인은15%)이상변동", "실적"],
    ["무상증자결정", "무상증자"],
    ["유무상증자결정", "유상증자"],
    ["주요사항보고서(유상증자결정)", "유상증자"],
    ["주요사항보고서(전환사채권발행결정)", "CB·BW"],
    ["주요사항보고서(신주인수권부사채권발행결정)", "CB·BW"],
    ["감자결정", "감자"],
    ["주요사항보고서(자기주식취득결정)", "자사주"],
    ["주식소각결정", "자사주"],
    ["주요사항보고서(자기주식처분결정)", "자사주처분"],
    ["공개매수신고서", "공개매수"],
    ["최대주주변경", "최대주주변경"],
    ["투자판단관련주요경영사항", "경영사항"],
    ["상장적격성 실질심사 사유발생", "거래정지·위험"],
    ["횡령ㆍ배임혐의발생", "거래정지·위험"],
    ["감사의견거절", "거래정지·위험"],
    ["투자경고종목지정", "시장경보"],
    ["투자위험종목지정", "시장경보"],
    ["단기과열종목지정", "시장경보"],
    ["투자주의환기종목지정", "시장경보"],
  ];
  for (const [t, c] of cases) test(`${t} → ${c}`, () => assert.equal(cat(t), c));

  test("경보 종류(warn)", () => {
    assert.equal(classify("투자경고종목지정").warn, "투자경고");
    assert.equal(classify("투자위험종목지정").warn, "투자위험");
    assert.equal(classify("단기과열종목지정").warn, "단기과열");
    assert.equal(classify("투자주의종목지정").warn, "투자주의");
  });
  test("경보 해제는 '해제'(방향 flat)", () => {
    const r = classify("투자경고종목지정해제");
    assert.equal(r.cat, "시장경보"); assert.equal(r.warn, "해제"); assert.equal(r.tone, "flat");
  });
  test("호재·악재 방향", () => {
    assert.equal(classify("단일판매ㆍ공급계약체결").tone, "up");
    assert.equal(classify("유상증자결정").tone, "down");
    assert.equal(classify("무상증자결정").tone, "up");
  });
  // 부정 케이스: 걸러야 하는 것
  const skip = [
    "[기재정정]단일판매ㆍ공급계약체결",
    "[첨부정정]유상증자결정",
    "[연장결정]무상증자결정",
    "관리종목지정해제",
    "주권매매거래정지(단일판매ㆍ공급계약 체결)",
    "주권매매거래정지(무상증자 결정)",
    "증권발행결과(자율공시)",
    "권리락",
    "발행가액확정",
    "유동성공급계약체결",
    "임원ㆍ주요주주특정증권등소유상황보고서",
    "",
    null,
    undefined,
  ];
  for (const t of skip) test(`거름: ${JSON.stringify(t)}`, () => assert.equal(classify(t), null));
  test("위험 사유 붙은 매매거래정지는 잡음", () => assert.equal(cat("주권매매거래정지(상장적격성 실질심사)"), "거래정지·위험"));
  test("제목 띄어쓰기 무시", () => assert.equal(cat("단일판매 ㆍ 공급 계약 체결"), "수주"));
  test("모든 규칙에 cat·tone 이 있음", () => { for (const r of RULES) { assert.ok(r.cat); assert.match(r.tone, /^(up|down|flat)$/); } });
});

describe("parseContract 수주 원문 표 읽기", () => {
  const doc = (rows) => `<table>${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join("")}</table>`;
  test("계약금액·최근 매출액·매출액 대비·상대·계약명", () => {
    const r = parseContract(doc([["1. 판매ㆍ공급계약 내용", "변압기 공급"], ["체결계약명", "초고압 변압기 공급"], ["2. 계약내역", ""], ["계약금액(원)", "12,345,678,900"], ["최근매출액(원)", "100,000,000,000"], ["매출액대비(%)", "12.35"], ["3. 계약상대방", "한국전력공사"], ["- 회사와의관계", "-"]]));
    assert.equal(r.amt, 12345678900); assert.equal(r.sales, 100000000000); assert.equal(r.ratio, 12.35);
    assert.equal(r.party, "한국전력공사"); assert.equal(r.what, "초고압 변압기 공급");
  });
  test("매출액 대비 칸이 없으면 계약금액 ÷ 매출액으로 계산(소수 1자리)", () => {
    const r = parseContract(doc([["계약금액(원)", "5,000,000,000"], ["최근 매출액(원)", "30,000,000,000"]]));
    assert.equal(r.ratio, 16.7);
  });
  test("확정 계약금액도 읽음", () => assert.equal(parseContract(doc([["확정 계약금액", "7,000,000,000"]])).amt, 7000000000));
  test("&nbsp; 섞여도 읽음", () => assert.equal(parseContract("<td>계약금액&nbsp;(원)</td><td>&nbsp;1,234,000</td>").amt, 1234000));
  test("숫자가 없으면 null(빈 원문)", () => {
    const r = parseContract("<html><body>내용 없음</body></html>");
    assert.equal(r.amt, null); assert.equal(r.sales, null); assert.equal(r.ratio, null); assert.equal(r.party, null); assert.equal(r.what, null);
  });
  test("세 자리 이하 숫자는 금액으로 안 봄", () => assert.equal(parseContract(doc([["계약금액(원)", "100"]])).amt, null));
});

describe("tgWorthy 텔방에 보낼 공시", () => {
  test("자회사 공시는 안 보냄", () => assert.equal(tgWorthy({ cat: "수주", amt: 1e10, ratio: 50, sub: true }), false));
  test("투자주의는 공시 페이지에만", () => assert.equal(tgWorthy({ cat: "시장경보", warn: "투자주의" }), false));
  test("투자경고는 보냄", () => assert.equal(tgWorthy({ cat: "시장경보", warn: "투자경고" }), true));
  test("수주 금액이 아직 없으면 기다림", () => assert.equal(tgWorthy({ cat: "수주", amt: null }), false));
  test("원문 끝내 못 읽었으면(nodetail) 금액 없이 보냄", () => assert.equal(tgWorthy({ cat: "수주", amt: null, nodetail: true }), true));
  test("매출 대비 10% 미만 수주는 안 보냄", () => assert.equal(tgWorthy({ cat: "수주", amt: 1e9, ratio: 9.9 }), false));
  test("매출 대비 정확히 10%는 보냄", () => assert.equal(tgWorthy({ cat: "수주", amt: 1e9, ratio: 10 }), true));
  test("비율 모르면 금액만으로 보냄", () => assert.equal(tgWorthy({ cat: "수주", amt: 1e9, ratio: null }), true));
  for (const [c, t] of [["공개매수", "공개매수결과보고서"], ["공개매수", "공개매수설명서"], ["최대주주변경", "최대주주등소유주식변동신고서(최대주주변경시)"]])
    test(`뒷서류는 공시 페이지에만: ${t}`, () => { assert.equal(cat(t), c); assert.equal(tgWorthy({ cat: c, title: t }), false); });
  for (const [c, t] of [["공개매수", "공개매수신고서"], ["최대주주변경", "최대주주변경"], ["최대주주변경", "최대주주변경을수반하는주식양수도계약체결"]])
    test(`새 소식은 보냄: ${t}`, () => assert.equal(tgWorthy({ cat: c, title: t }), true));
  test("일반 공시는 보냄", () => assert.equal(tgWorthy({ cat: "유상증자" }), true));
});

describe("tgText 텔방 문구", () => {
  test("수주: 금액(억)·매출 대비·상대·원문 링크", () => {
    const t = tgText({ cat: "수주", corp: "제룡전기", mkt: "코스닥", title: "단일판매ㆍ공급계약체결", amt: 123.4e8, ratio: 25.55, party: "美 전력사", no: "20261218000123" });
    assert.match(t, /<b>\[수주\] 제룡전기<\/b> <i>코스닥<\/i>/);
    assert.match(t, /계약 123억 · 매출 대비 25.6%/);
    assert.match(t, /상대: 美 전력사/);
    assert.match(t, /rcpNo=20261218000123/);
  });
  test("1조 넘는 금액은 조로", () => assert.match(tgText({ cat: "수주", corp: "가", title: "t", amt: 1.5e12, no: "1" }), /계약 1.5조/));
  test("시장경보는 ⚠️ + 경보 종류", () => assert.match(tgText({ cat: "시장경보", warn: "투자경고", corp: "가", title: "t", url: "https://x.kr/a" }), /^⚠️ <b>\[투자경고\] 가<\/b>/));
  test("기사 주소가 있으면 관련 기사 링크", () => assert.match(tgText({ cat: "시장경보", warn: "투자경고", corp: "가", title: "t", url: "https://x.kr/a" }), /관련 기사/));
  test("HTML 특수문자 이스케이프(주입 방지)", () => {
    const t = tgText({ cat: "실적", corp: "<script>", title: "A&B <b>", no: "1" });
    assert.ok(!t.includes("<script>")); assert.match(t, /&lt;script&gt;/); assert.match(t, /A&amp;B &lt;b&gt;/);
  });
  test("제목 앞 '주요사항보고서' 떼기", () => assert.ok(!tgText({ cat: "유상증자", corp: "가", title: "주요사항보고서(유상증자결정)", no: "1" }).includes("주요사항보고서")));
});

describe("junkReason 잡주 거르기", () => {
  test("위험 공시인데 시세 없으면 거름", () => assert.equal(junkReason({ cat: "거래정지·위험" }, null, false), "위험 공시·시세 없음"));
  test("위험 공시 + 평균 대금 300억 미만이면 거름", () => assert.match(junkReason({ cat: "거래정지·위험" }, { tv: 299.9, price: 5000 }, false), /위험 공시 회사/));
  test("위험 공시 + 평균 대금 300억이면 보냄", () => assert.equal(junkReason({ cat: "거래정지·위험" }, { tv: 300, price: 5000 }, false), null));
  test("최근 위험 공시 회사(risky)의 수주도 300억 기준", () => assert.ok(junkReason({ cat: "수주" }, { tv: 100, price: 5000 }, true)));
  test("일반 공시: 시세 못 받으면 보냄(좋은 공시 놓치지 않게)", () => assert.equal(junkReason({ cat: "수주" }, null, false), null));
  test("일반 공시: 평균 대금 30억 미만 거름", () => assert.equal(junkReason({ cat: "수주" }, { tv: 29, price: 5000 }, false), "평균 거래대금 29억"));
  test("일반 공시: 동전주(1,000원 미만) 거름", () => assert.equal(junkReason({ cat: "수주" }, { tv: 100, price: 999 }, false), "동전주 999원"));
  test("일반 공시: 경계값(30억·1,000원)은 보냄", () => assert.equal(junkReason({ cat: "수주" }, { tv: 30, price: 1000 }, false), null));
});

describe("warnOf 시장경보 자동 기사", () => {
  test("투자경고 지정예고", () => assert.deepEqual(warnOf("에이엘로봇, 투자경고종목 지정예고"), { corp: "에이엘로봇", warn: "투자경고", step: "지정예고" }));
  test("투자경고 지정", () => assert.deepEqual(warnOf("한국정보인증, 투자경고종목 지정"), { corp: "한국정보인증", warn: "투자경고", step: "지정" }));
  test("매매거래정지 예고는 '예고'(12-10 안랩 오표기 사고)", () => assert.equal(warnOf("안랩, 투자경고종목 매매거래정지 예고")?.step, "매매거래정지 예고"));
  test("매매거래정지", () => assert.equal(warnOf("드림시큐리티, 투자위험종목 지정…매매거래정지")?.step, "매매거래정지"));
  test("해제", () => assert.equal(warnOf("가온전선, 투자경고종목 지정 해제")?.step, "해제"));
  test("단기과열", () => assert.equal(warnOf("케이씨에스, 단기과열종목 지정")?.warn, "단기과열"));
  test("투자주의", () => assert.equal(warnOf("지니언스, 투자주의종목 지정")?.warn, "투자주의"));
  test("[머리] 붙은 기사도 회사명 읽음", () => assert.equal(warnOf("[공시] 우리로, 투자경고종목 지정예고")?.corp, "우리로"));
  test("'주가' 앞 회사명", () => assert.equal(warnOf("제룡전기 주가 투자경고종목 지정")?.corp, "제룡전기"));
  for (const t of ["투자경고 종목 왜 늘었나?", "투자경고종목 무더기 지정", "양자 관련주 투자경고종목 지정", "5개 종목 투자경고종목 지정", "[기자수첩] 투자경고종목 지정", "한국거래소, 투자경고종목 지정"]) {
    test(`거름: ${t}`, () => assert.equal(warnOf(t), null));
  }
  test("경보 낱말이 없으면 null", () => assert.equal(warnOf("삼성전자, 신제품 공개"), null));
  test("단계 낱말(지정·예고·해제·정지)이 없으면 null", () => assert.equal(warnOf("에이엘로봇, 투자경고종목 우려"), null));
});
