// 간밤 미장 돈 → 국장 테마(tools/uskr.mjs)
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { flows, dayStat, usKr, PAIRS } from "../tools/uskr.mjs";

const all = (pct, vol) => Object.fromEntries(PAIRS[0].s.map((s) => [s, { pct, dv: vol * 100, avg: 100 }]));
describe("flows 신호 문턱(+3%, S&P보다 +2%p, 대금 1.5배)", () => {
  test("셋 다 넘으면 신호", () => { const f = flows(all(6.3, 2.4), 0.6); assert.equal(f.length, 1); assert.equal(f[0].t, "우주항공"); assert.equal(f[0].vol, 2.4); });
  test("많이 올라도 대금이 안 붙으면 아님", () => assert.equal(flows(all(6, 1.4), 0).length, 0));
  test("대금만 붙고 덜 오르면 아님", () => assert.equal(flows(all(2.9, 3), 0).length, 0));
  test("시장 전체가 같이 오른 날은 아님", () => assert.equal(flows(all(3.5, 2), 1.6).length, 0));
  test("자료가 3종목 미만이면 판단 안 함", () => assert.equal(flows({ RKLB: { pct: 9, dv: 300, avg: 100 }, ASTS: { pct: 9, dv: 300, avg: 100 } }, 0).length, 0));
});

// 2026-12-21(월)까지 30거래일 일봉, 마지막 날 +10%·거래량 3배
const T = []; for (let t = Date.parse("2026-12-21T14:30:00Z"); T.length < 30; t -= 864e5) if (![0, 6].includes(new Date(t).getUTCDay())) T.unshift(t / 1000);
const bar = () => ({ meta: {}, timestamp: [...T], indicators: { quote: [{ close: T.map((_, i) => (i === 29 ? 110 : 100)), volume: T.map((_, i) => (i === 29 ? 300 : 100)) }] } });
describe("dayStat", () => {
  test("등락률과 평소 대금", () => { const x = dayStat(bar(), "2026-12-21"); assert.equal(Math.round(x.pct), 10); assert.equal(x.dv, 33000); assert.equal(x.avg, 10000); });
  test("그날 봉이 없으면 null", () => assert.equal(dayStat(bar(), "2026-12-22"), null));
  test("마감 직후 빈 종가는 meta로 채움", () => {
    const r = bar(); r.indicators.quote[0].close[29] = null;
    r.meta = { regularMarketTime: Date.parse("2026-12-21T21:00:00Z") / 1000, regularMarketPrice: 105, regularMarketVolume: 200 };
    assert.equal(Math.round(dayStat(r, "2026-12-21").pct), 5);
  });
});
describe("usKr 받기", () => {
  const night = Date.parse("2026-12-21T22:00:00Z");
  test("신호와 받은 종목 수", async () => { const r = await usKr(async (s) => { const b = bar(); if (s === "SPY") b.indicators.quote[0].close[29] = 100.5; return b; }, null, "2026-12-21", night); assert.equal(r.d, "2026-12-21"); assert.equal(r.f.length, PAIRS.length); });
  test("같은 날은 다시 안 받음, 정규장 중에도 그대로", async () => {
    const boom = async () => assert.fail("부르면 안 됨"), p = { v: 2, d: "2026-12-21", at: 0, n: 999, f: [] };
    assert.equal(await usKr(boom, p, "2026-12-21", night), p);
    assert.equal(await usKr(boom, p, "2026-12-22", Date.parse("2026-12-22T15:00:00Z")), p);
  });
  test("S&P를 못 받으면 이전 값", async () => assert.equal(await usKr(async () => { throw new Error("x"); }, null, "2026-12-21", night), null));
});
