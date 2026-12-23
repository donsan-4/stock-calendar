// 지수 값 바로잡기(tools/ixfix.mjs)
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { freshQuote, useYahoo, prevFromBars, pickPrev } from "../tools/ixfix.mjs";

const T = (s) => Date.parse(s), sec = (s) => T(s) / 1000;
const chart = (meta, bars, off = -5 * 3600) => ({ meta: { regularMarketPrice: 7349.16, regularMarketTime: sec(meta), gmtoffset: off, chartPreviousClose: 7301.33 }, timestamp: bars.map((b) => sec(b[0])), indicators: { quote: [{ close: bars.map((b) => b[1]) }] } });

describe("freshQuote (야후 현재가가 지난 거래일에 멈춤)", () => {
  test("12-23 실제: 봉은 12-22, 현재가는 12-21 → 봉 값, 전일 = 12-21 마감", () => {
    const q = freshQuote(chart("2026-12-21T21:00:00Z", [["2026-12-22T14:30:00Z", 7304.86], ["2026-12-22T20:55:00Z", 7315.88], ["2026-12-22T21:00:00Z", null]]));
    assert.equal(q.price, 7315.88); assert.equal(q.prev, 7349.16); assert.equal(q.time, T("2026-12-22T20:55:00Z"));
    assert.ok((q.price / q.prev - 1) * 100 < -0.4);
  });
  test("같은 날이면 손대지 않음", () => assert.equal(freshQuote(chart("2026-12-22T21:00:00Z", [["2026-12-22T20:55:00Z", 7315]])), null));
  test("주말 건너뛴 월요일도 바로 다음 거래일", () => assert.equal(freshQuote(chart("2026-12-18T21:00:00Z", [["2026-12-21T15:00:00Z", 7310]])).prev, 7349.16));
  test("성탄절 건너뛴 월요일도 바로 다음 거래일", () => assert.equal(freshQuote(chart("2026-12-24T18:00:00Z", [["2026-12-28T15:00:00Z", 7310]])).prev, 7349.16));
  test("이틀 넘게 멈췄으면 전일 종가를 모름 → null", () => assert.equal(freshQuote(chart("2026-12-21T05:30:00Z", [["2026-12-23T05:00:00Z", 37349]], 8 * 3600)).prev, null));
  test("봉이 없거나 모두 빈 값이면 null", () => { assert.equal(freshQuote(chart("2026-12-21T21:00:00Z", [])), null); assert.equal(freshQuote(chart("2026-12-21T21:00:00Z", [["2026-12-22T15:00:00Z", null]])), null); assert.equal(freshQuote({ meta: {} }), null); });
});

describe("useYahoo (코스피·코스닥 한투 마감 값 지키기)", () => {
  const k = T("2026-12-22T15:49:00+09:00");
  test("마감 뒤 야후가 20:05로 찍어도 한투", () => assert.equal(useYahoo(T("2026-12-22T20:05:00+09:00"), k), false));
  test("다음 날 장중엔 야후(한투가 안 들어올 때)", () => assert.equal(useYahoo(T("2026-12-23T09:40:00+09:00"), k), true));
  test("장중에 한투가 30분 넘게 멈추면 야후", () => assert.equal(useYahoo(T("2026-12-22T11:00:00+09:00"), T("2026-12-22T10:20:00+09:00")), true));
  test("30분 안이면 한투, 야후 시각이 없어도 한투", () => { assert.equal(useYahoo(T("2026-12-22T10:50:00+09:00"), T("2026-12-22T10:20:00+09:00")), false); assert.equal(useYahoo(null, k), false); });
});

describe("전일 종가 확인 (야후 일봉에 하루가 빠짐)", () => {
  const HK = 8 * 3600, now = T("2026-12-23T08:08:00Z");
  const bars = [["2026-12-21T07:45:00Z", 22214.8], ["2026-12-22T07:45:00Z", 22228], ["2026-12-22T08:00:00Z", null], ["2026-12-23T01:30:00Z", 22532], ["2026-12-23T07:45:00Z", 22593]];
  test("항셍 12-23: 야후 전일이 이틀 앞 값이면 12-22 마지막 봉으로 → +1.6%", () => {
    const p = pickPrev(22006.6, prevFromBars(chart("2026-12-23T08:08:00Z", bars, HK), now));
    assert.equal(p, 22228); assert.equal(((22593.49 / p - 1) * 100).toFixed(1), "1.6");
  });
  test("차이가 0.25% 안이면 야후 공식 종가 그대로", () => assert.equal(pickPrev(22230.68, 22228), 22230.68));
  test("바로 앞 거래일 봉이 없으면 손대지 않음", () => {
    const b = prevFromBars(chart("2026-12-23T08:08:00Z", [bars[0], bars[3]], HK), now);
    assert.equal(b, null); assert.equal(pickPrev(22006.6, b), 22006.6);
  });
  test("야후 전일이 비어 있으면 봉으로 채움", () => assert.equal(pickPrev(null, 38667), 38667));
});
