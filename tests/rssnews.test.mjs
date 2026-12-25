// 언론사 RSS 비교(tools/rssnews.mjs)와 밤 네이버 호출 줄이기(tgnews.liveQueries)
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { kst } from "./_helpers.mjs";
import { when, parseFeed, decode, urlKey, merge, summary, FEEDS } from "../tools/rssnews.mjs";
import { liveQueries } from "../tools/tgnews.mjs";

describe("rssnews 읽기", () => {
  test("시간대 없는 시각은 한국 시각", () => assert.equal(when("2026-12-25 09:30:00"), kst("2026-12-25T09:30")));
  test("시간대 있는 시각은 그대로", () => assert.equal(when("Fri, 25 Dec 2026 09:30:00 +0900"), kst("2026-12-25T09:30")));
  test("CDATA·속성 있는 item, 시각 없는 기사는 버림", () => {
    const r = parseFeed(`<rss><item rdf:about="x"><title><![CDATA[A &amp; B]]></title><link>https://a.kr/1</link><pubDate>2026-12-25 09:30:00</pubDate></item><item><title>시각 없음</title><link>https://a.kr/2</link></item></rss>`);
    assert.deepEqual(r, [{ title: "A & B", url: "https://a.kr/1", t: kst("2026-12-25T09:30") }]);
  });
  test("euc-kr도 읽음", () => assert.match(decode(Buffer.concat([Buffer.from('<?xml version="1.0" encoding="euc-kr"?>'), Buffer.from([0xb0, 0xa1])])), /가$/));
  test("주소 비교: www와 추적 꼬리표 무시, 기사 번호는 구분", () => {
    assert.equal(urlKey("https://www.a.kr/v?id=1&utm_source=rss"), urlKey("http://a.kr/v?id=1"));
    assert.notEqual(urlKey("https://a.kr/v?id=1"), urlKey("https://a.kr/v?id=2"));
  });
  test("주소 목록에 중복 없음", () => assert.equal(new Set(FEEDS).size, FEEDS.length));
});
describe("rssnews 비교", () => {
  const t0 = kst("2026-12-28T10:00"), M = 60e3, a = (u, title, t, x = {}) => ({ url: `https://${u}`, title, t, src: u.split("/")[0], ...x });
  const A = "삼성중공업, LNG선 4척 1조원 수주 계약 체결", B = "한미반도체, 마이크론에 TC본더 대량 공급", C = "두산에너빌리티, 체코 원전 본계약 임박";
  test("같은 주소·비슷한 제목·없음을 나눠 셈", () => {
    const st = merge({}, [], [], t0);
    merge(st, [a("x.kr/1", A, t0 + M)], [], t0 + 2 * M);
    merge(st, [], [a("x.kr/1", A, t0 + M), a("y.kr/9", B, t0 + 2 * M), a("z.kr/3", C, t0 + 2 * M)], t0 + 4 * M, [{ url: "https://x.kr/1" }]);
    merge(st, [a("w.kr/5", B + " 시작", t0 + 3 * M), a("w.kr/6", "현대로템 폴란드 K2 전차 3차 계약 논의 착수", t0 + 3 * M)], [], t0 + 6 * M);
    const s = summary(st, "2026-12-28");
    assert.deepEqual([s.big, s.bigHit, s.sent, s.sentHit, s.rss, s.rssOnly], [3, 2, 1, 1, 3, 1]);
    assert.equal(s.lag, 0); // RSS가 2분 빠름(-2)과 2분 늦음(+2)의 가운데
    assert.deepEqual(s.miss, [["z.kr", 1]]);
  });
  test("비교 시작 전 기사는 안 셈, 4일 지난 기사는 지움", () => {
    const st = merge({}, [], [a("x.kr/1", A, t0 - 3600e3)], t0);
    assert.equal(st.nv.length, 0);
    merge(st, [a("x.kr/2", B, t0 + M)], [], t0 + M); merge(st, [], [], t0 + 5 * 864e5);
    assert.equal(st.rss.length, 0);
  });
  test("작은 언론사는 따로 셈", () => { const st = merge({}, [], [], t0); merge(st, [], [a("s.kr/1", A, t0 + M, { minor: true })], t0 + M); const s = summary(st, "2026-12-28"); assert.deepEqual([s.big, s.small], [0, 1]); });
});
describe("tgnews.liveQueries 밤 호출", () => {
  const all = [...new Set([0, 1, 2, 3, 4, 5].flatMap((t) => liveQueries(t, false)))];
  test("밤에도 세 번이면 모든 검색어를 다 봄", () => assert.deepEqual(new Set([0, 1, 2].flatMap((t) => liveQueries(t, true))), new Set(all)));
  test("핵심 검색어는 매번", () => { for (const t of [0, 1, 2, 3, 4, 5]) for (const q of ["속보", "트럼프", "뉴욕증시", "연준", "관세"]) assert.ok(liveQueries(t, true).includes(q), q); });
  test("한 번에 부르는 수가 예전(전부)의 60% 아래", () => { for (const t of [0, 1, 2]) assert.ok(liveQueries(t, true).length < all.length * 0.6); });
});
