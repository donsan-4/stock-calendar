// 지수 값 바로잡기(tools/ixfix.mjs)
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { freshQuote, useYahoo, prevFromBars, pickPrev, gapDays, fillDaily, flat, prevFromDaily } from "../tools/ixfix.mjs";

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

describe("fillDaily (일봉에 하루가 통째로 빠짐 → 이틀 치 등락률)", () => {
  const off = -5 * 3600, day = (d, c, v = 100) => [sec(`${d}T14:30:00Z`), c, v];
  const daily = (rows, meta = "2026-12-23T21:00:00Z") => ({ meta: { gmtoffset: off, regularMarketTime: sec(meta), regularMarketPrice: 97 }, timestamp: rows.map((x) => x[0]), indicators: { quote: [{ open: rows.map((x) => x[1]), close: rows.map((x) => x[1]), volume: rows.map((x) => x[2]) }], adjclose: [{ adjclose: rows.map((x) => x[1] && x[1] / 2) }] } });
  const m15 = { meta: { gmtoffset: off }, timestamp: ["2026-12-21T20:45:00Z", "2026-12-22T14:30:00Z", "2026-12-22T20:45:00Z", "2026-12-23T20:45:00Z"].map(sec), indicators: { quote: [{ open: [100, 99, 95.5, 96], close: [100, 98, 95, 97], volume: [5, 30, 40, 9] }] } };
  const pct = (r) => { const c = r.indicators.quote[0].close.filter((x) => x != null); return Math.round((c.at(-1) / c.at(-2) - 1) * 1e4) / 100; };
  test("12-24 실제 모양: 12-22가 없으면 -3%, 채우면 +2.11%", () => {
    const r = daily([day("2026-12-18", 101), day("2026-12-21", 100), day("2026-12-23", 97)]);
    assert.equal(pct(r), -3);
    const f = fillDaily(r, m15);
    assert.equal(pct(f), 2.11); assert.equal(f.timestamp.length, 4);
    assert.equal(f.indicators.quote[0].volume[2], 70); assert.equal(f.indicators.quote[0].open[2], 99); assert.equal(f.indicators.adjclose[0].adjclose[2], 47.5);
    assert.deepEqual(gapDays(f), []);
  });
  test("그날 칸은 있는데 종가가 비어도 채우고, 칸이 겹치지 않음", () => { const f = fillDaily(daily([day("2026-12-21", 100), day("2026-12-22", null), day("2026-12-23", 97)]), m15); assert.equal(pct(f), 2.11); assert.equal(f.timestamp.length, 3); });
  test("마지막 봉과 현재가 날짜 사이가 빠져도 찾음", () => assert.equal(gapDays(daily([day("2026-12-21", 100)])).length, 1));
  test("빠진 날 없음, 주말, 성탄절은 그대로", () => {
    const r = daily([day("2026-12-18", 1), day("2026-12-21", 2), day("2026-12-22", 3), day("2026-12-23", 4)]);
    assert.deepEqual(gapDays(r), []); assert.equal(fillDaily(r, m15), r);
    assert.deepEqual(gapDays(daily([day("2026-12-24", 1), day("2026-12-28", 2)], "2026-12-28T21:00:00Z")), []);
  });
  test("평일 휴장(15분봉도 없음)은 채우지 않음", () => { const r = daily([day("2026-12-16", 1), day("2026-12-18", 2), day("2026-12-21", 3), day("2026-12-22", 3), day("2026-12-23", 4)]); assert.equal(gapDays(r).length, 1); assert.equal(fillDaily(r, m15), r); });
});

describe("휴장, 주말에 등락률이 0.00%로 굳음 (12-26)", () => {
  const daily = (bars, cur) => ({ meta: { regularMarketPrice: 14.82, regularMarketTime: sec(cur), gmtoffset: -6 * 3600 }, timestamp: bars.map((b) => sec(b[0])), indicators: { quote: [{ close: bars.map((b) => b[1]) }] } });
  const at = "2026-12-24T18:15:00Z";
  test("성탄절 연휴 VIX: 빈 휴장일 봉은 건너뛰고 12-23 종가", () => assert.equal(prevFromDaily(daily([["2026-12-22T14:30:00Z", 17.35], ["2026-12-23T14:30:00Z", 15.68], ["2026-12-24T14:30:00Z", 14.82], ["2026-12-25T14:30:00Z", null]], at), T(at)), 15.68));
  test("앞 거래일이 빠졌거나 그날 봉이 없으면 null", () => {
    assert.equal(prevFromDaily(daily([["2026-12-22T14:30:00Z", 17.35], ["2026-12-24T14:30:00Z", 14.82]], at), T(at)), null);
    assert.equal(prevFromDaily(daily([["2026-12-22T14:30:00Z", 17.35], ["2026-12-23T14:30:00Z", 15.68]], at), T(at)), null);
    assert.equal(prevFromDaily(null, T(at)), null);
  });
  test("전일 종가와 현재가가 같을 때만", () => { assert.equal(flat({ price: 14.82, prev: 14.82 }), true); assert.equal(flat({ price: 14.82, prev: 15.68 }), false); assert.equal(flat({ price: null, prev: null }), false); });
});
