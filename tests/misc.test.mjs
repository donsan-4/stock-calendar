// 그 밖의 규칙: 미장 뉴스(usnews) · 텔방 알림 문구(tgsite) · 과거 테마(themehist) · 지난 뉴욕 마감 기사 거르기(newspick) · 매니저 학습(curator)
import { test, describe, mock } from "node:test";
import assert from "node:assert/strict";
import { kst } from "./_helpers.mjs";
import { groupOf, pick as usPick } from "../tools/usnews.mjs";
import { contentMsg, eventsMsg } from "../tools/tgsite.mjs";
import { scoreThemes } from "../tools/themehist.mjs";
import { dropStaleWraps } from "../tools/newspick.mjs";
import { hostOf, tokens, trainCurator, sameNews } from "../tools/curator.mjs";

describe("usnews 미장 뉴스", () => {
  test("groupOf: 시장·연준·종목", () => { assert.equal(groupOf("뉴욕증시 혼조 마감"), "mkt"); assert.equal(groupOf("파월, 금리 인하 시사"), "fed"); assert.equal(groupOf("엔비디아 신제품"), "stk"); });
  const now = kst("2026-12-21T08:00");
  const r = (h, title, url = "https://www.hankyung.com/" + h) => ({ t: now - h * 3600e3, title, url });
  test("20시간 안·미국 기사만, 최신순, 같은 소식은 묶어 기사 수(k)", () => {
    const out = usPick([r(1, "엔비디아, 신형 칩 공개"), r(2, "엔비디아, 신형 칩 공개했다", "https://www.mk.co.kr/2"), r(3, "코스피 상승 마감"), r(21, "나스닥 급락"), r(4, "[포토] 테슬라"), r(5, "테슬라 로보택시 확대")], now);
    assert.deepEqual(out.map((x) => x.title), ["엔비디아, 신형 칩 공개", "테슬라 로보택시 확대"]);
    assert.equal(out[0].k, 2); assert.equal(out[0].src, "한국경제"); assert.equal(out[0].g, "stk");
  });
  test("미래 10분 넘는 기사는 뺌", () => assert.deepEqual(usPick([{ t: now + 11 * 60e3, title: "나스닥 급등", url: "u" }], now), []));
  test("최대 45건", () => assert.equal(usPick(Array.from({ length: 60 }, (_, i) => r(i / 10, `엔비디아 소식 번호 ${i} 가나다라마바사 ${"x".repeat(i)}`)), now).length <= 45, true));
});

describe("tgsite 텔방 알림 문구", () => {
  test("eventsMsg: 내일 hot 일정 + FOMC·TSMC·CPI 자동, hot:false 는 뺌", () => {
    const m = eventsMsg([{ date: "2026-12-22", title: "美 CPI", time: "22:30" }, { date: "2026-12-22", title: "FOMC", hot: false }, { date: "2026-12-22", title: "삼성 행사", hot: true }, { date: "2026-12-22", title: "일반" }, { date: "2026-12-23", title: "CPI" }], "2026-12-22");
    assert.match(m, /내일 12\.22\(화\) 핵심 일정/); assert.match(m, /美 CPI \(22:30\)/); assert.match(m, /삼성 행사/);
    assert.ok(!m.includes("FOMC")); assert.ok(!m.includes("일반")); assert.match(m, /#events\/2026-12-22/);
  });
  test("eventsMsg: 없으면 null", () => { assert.equal(eventsMsg([], "2026-12-22"), null); assert.equal(eventsMsg(null, "2026-12-22"), null); });
  test("eventsMsg: 제목 HTML 이스케이프", () => assert.match(eventsMsg([{ date: "d", title: "<b>FOMC</b>" }], "d"), /&lt;b&gt;FOMC/));
  describe("contentMsg (오늘 = 2026-12-21)", () => {
    const fake = () => mock.timers.enable({ apis: ["Date"], now: kst("2026-12-21T16:00") });
    test("새 회차면 알림, 장후는 p 꼬리", () => {
      fake();
      try {
        const m = contentMsg([{ date: "2026-12-21", label: "장후", title: "로봇 대장 상한가" }, { date: "2026-12-21", label: "장전" }], [{ date: "2026-12-21", label: "장전" }]);
        assert.ok(m); assert.match(m, /1분 시황 올라왔어요/); assert.match(m, /d=261221[ap]/);
      } finally { mock.timers.reset(); }
    });
    test("이미 알린 회차·미래 회차·사흘 넘은 회차는 null", () => {
      fake();
      try {
        assert.equal(contentMsg([{ date: "2026-12-21", label: "장전" }], [{ date: "2026-12-21", label: "장전" }]), null);
        assert.equal(contentMsg([{ date: "2026-12-22", label: "장전" }], []), null);
        assert.equal(contentMsg([{ date: "2026-12-17", label: "장전" }], []), null);
        assert.equal(contentMsg(null, null), null);
      } finally { mock.timers.reset(); }
    });
  });
});

describe("themehist.scoreThemes 과거 기사로 종목 테마", () => {
  const now = Date.now(), D = 864e5;
  const it = (title, daysAgo) => ({ title, t: now - daysAgo * D });
  test("기사 3점 미만이면 null", () => assert.equal(scoreThemes("에이엘로봇", [it("에이엘로봇, 로봇 신제품", 10)]), null));
  test("[특징주]·최근 1년 기사에 가중치", () => {
    const r = scoreThemes("에이엘로봇", [it("[특징주] 에이엘로봇, 휴머노이드 로봇 수주", 10), it("에이엘로봇 로봇 사업 확대", 20)]);
    assert.ok(r); assert.equal(typeof r.th, "string"); assert.ok(r.score >= 3);
  });
  test("특징주 모음·여러 종목 나열 기사는 뺌", () => assert.equal(scoreThemes("가나로봇", [it("오늘의 특징주 가나로봇 로봇", 1), it("다라·가나로봇 로봇 강세", 1), it("[특징주] 다라, 가나로봇 로봇", 1)]), null));
  test("종목 이름 속 낱말(엣지파운드리의 파운드리)은 테마로 안 셈", () => {
    const r = scoreThemes("엣지파운드리", [it("[특징주] 엣지파운드리 급등", 1), it("[특징주] 엣지파운드리 상승", 2), it("[특징주] 엣지파운드리 신고가", 3)]);
    assert.ok(!r || !/파운드리/.test(r.th));
  });
});

describe("newspick.dropStaleWraps 지난 뉴욕 마감 기사 빼기(12-17 반대 방향 기사가 맨 위)", () => {
  test("가장 최근 마감 기사보다 12시간 넘게 앞선 마감 기사는 뺌", () => {
    const out = dropStaleWraps([{ title: "뉴욕증시 하락 마감", t: "2026-12-20T06:00" }, { title: "뉴욕증시 반등 마감", t: "2026-12-21T06:10" }, { title: "제룡전기 수주", t: "2026-12-19T06:00" }]);
    assert.deepEqual(out.map((x) => x.title), ["뉴욕증시 반등 마감", "제룡전기 수주"]);
  });
  test("12시간 안이면 둘 다 둠", () => assert.equal(dropStaleWraps([{ title: "나스닥 상승", t: "2026-12-21T00:00" }, { title: "다우 하락", t: "2026-12-21T06:00" }]).length, 2));
  test("전망·편입 기사는 마감 기사로 안 봄", () => assert.equal(dropStaleWraps([{ title: "나스닥 상승 전망", t: "2026-12-18T00:00" }, { title: "나스닥 상승 마감", t: "2026-12-21T06:00" }]).length, 2));
  test("마감 기사가 없으면 그대로", () => { const x = [{ title: "a", t: "2026-12-21T06:00" }]; assert.equal(dropStaleWraps(x), x); });
});

describe("curator 매니저 선택 학습", () => {
  test("hostOf: 네이버 기사 번호 → 언론사, 짧은 주소는 모름", () => {
    assert.equal(hostOf("https://n.news.naver.com/mnews/article/421/0001"), "news1.kr");
    assert.equal(hostOf("https://naver.me/abc"), null); assert.equal(hostOf(""), null);
    assert.equal(hostOf("https://www.hankyung.com/a"), "hankyung.com");
  });
  test("tokens: 금액·퍼센트·단독·언론사 표시", () => {
    const t = tokens("[단독] 제룡전기 1조 수주, 30% 증가", "https://www.hankyung.com/a");
    for (const k of ["h:hankyung.com", "w:#금액", "w:#퍼센트", "f:단독", "w:제룡전기", "b:제룡"]) assert.ok(t.has(k), k);
  });
  test("sameNews: 비슷한 제목", () => { assert.equal(sameNews({ title: "제룡전기 美 변압기 수주" }, { title: "제룡전기, 美 변압기 수주…" }), true); assert.equal(sameNews({ title: "가나다라" }, { title: "마바사아" }), false); });
  test("학습 자료가 모자라면(고른 20·안 고른 50 미만) null", () => assert.equal(trainCurator([{ title: "a" }], [{ title: "b" }]), null));
  test("고른 기사와 닮은 기사에 더 높은 점수", () => {
    const pos = Array.from({ length: 25 }, (_, i) => ({ title: `제룡전기${i} 변압기 수주 ${i}억`, url: "https://www.hankyung.com/" + i }));
    const neg = Array.from({ length: 60 }, (_, i) => ({ title: `연예 소식 아이돌 컴백 ${i}호`, url: "https://ent.example/" + i }));
    const f = trainCurator(pos, neg);
    assert.equal(typeof f, "function");
    assert.ok(f("효성 변압기 수주 500억", "https://www.hankyung.com/z") > f("아이돌 컴백 무대", "https://ent.example/z"));
  });
});

test("12-26 점검: 본문을 못 읽은 티가 나는 미장 브리핑은 거름", async () => {
  const { META } = await import("../tools/usflash.mjs");
  for (const b of ["미중 무역 휴전 연장 소식에 증시가 지지를 받고 있습니다. 기사 제목에 적힌 내용은 이것이 전부입니다.", "업체를 기소할 예정입니다. 기사 본문은 추가 세부 내용을 제공하지 않았습니다."]) assert.ok(META.test(b), b);
  assert.ok(!META.test("출하량을 50%로 제한합니다. 기사 작성 시점까지 서명은 보도되지 않았습니다."));
  assert.ok(!META.test("두 회사 모두 출시 일정은 발표하지 않았습니다."));
});
