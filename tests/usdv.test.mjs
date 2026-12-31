// 미장 순위 줄 '마감 대금'(tools/usdv.mjs): 진행 중인 오늘 봉을 쓰지 않는지, 날짜가 바뀔 때 섞이지 않는지
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { lastClosed, todaySum, usDv } from "../tools/usdv.mjs";

const T = (s) => Date.parse(s) / 1000;
const bar = (rows, end, meta = {}) => ({ timestamp: rows.map((r) => T(`${r[0]}T09:30:00-05:00`)), indicators: { quote: [{ close: rows.map((r) => r[1]), volume: rows.map((r) => r[2]) }] }, meta: { currentTradingPeriod: { regular: { end: T(end) } }, ...meta } });
const R = [["2026-12-28", 100, 2e6], ["2026-12-29", 110, 1e6]];

describe("lastClosed", () => {
  const r = bar(R, "2026-12-29T16:00:00-05:00");
  test("장중엔 전일 하루치", () => assert.deepEqual(lastClosed(r, Date.parse("2026-12-29T11:00:00-05:00")), { d: "2026-12-28", v: 200 }));
  test("마감 직후 15분은 아직 전일", () => assert.equal(lastClosed(r, Date.parse("2026-12-29T16:10:00-05:00")).d, "2026-12-28"));
  test("마감 15분 뒤부터 그날치", () => assert.deepEqual(lastClosed(r, Date.parse("2026-12-29T16:20:00-05:00")), { d: "2026-12-29", v: 110 }));
  test("조기 마감일(13시)도 마감 뒤 바로", () => assert.equal(lastClosed(bar(R, "2026-12-29T13:00:00-05:00"), Date.parse("2026-12-29T13:20:00-05:00")).d, "2026-12-29"));
  test("마감 뒤 마지막 봉이 비면 meta 값", () => assert.deepEqual(lastClosed(bar([R[0], ["2026-12-29", null, null]], "2026-12-29T16:00:00-05:00", { regularMarketTime: T("2026-12-29T16:00:00-05:00"), regularMarketPrice: 120, regularMarketVolume: 1e6 }), Date.parse("2026-12-29T18:00:00-05:00")), { d: "2026-12-29", v: 120 }));
  test("주말엔 금요일", () => assert.equal(lastClosed(bar([["2026-12-18", 10, 1e6]], "2026-12-21T16:00:00-05:00"), Date.parse("2026-12-20T12:00:00-05:00")).d, "2026-12-18"));
});

describe("장중 오늘 누적", () => {
  const live = (over = {}) => ({ ...bar(R, "2026-12-29T16:00:00-05:00"), meta: { currentTradingPeriod: { regular: { start: T("2026-12-29T09:30:00-05:00"), end: T("2026-12-29T16:00:00-05:00") } }, regularMarketTime: T("2026-12-29T11:00:00-05:00"), regularMarketPrice: 110, regularMarketVolume: 5e5, ...over } });
  const at = (h) => Date.parse(`2026-12-29T${h}:00-05:00`);
  test("정규장 중엔 현재가 x 오늘 거래량", () => assert.equal(todaySum(live(), at("11:00")), 55));
  test("프리장, 마감 15분 뒤엔 없음", () => { assert.equal(todaySum(live(), at("08:00")), null); assert.equal(todaySum(live(), at("16:20")), null); });
  test("오늘 아직 거래가 없는 종목은 전일 값을 쓰지 않음", () => assert.equal(todaySum(live({ regularMarketTime: T("2026-12-28T16:00:00-05:00") }), at("11:00")), null));
  test("장중엔 이미 받은 종목도 다시 받고, 마감 값은 전일 그대로", async () => {
    const out = await usDv(async () => live(), { d: "2026-12-28", m: { NVDA: 200 } }, ["NVDA"], at("11:00"));
    assert.deepEqual(out, { d: "2026-12-28", m: { NVDA: 200 }, now: { d: "2026-12-29", at: at("11:00"), m: { NVDA: 55 } } });
  });
  test("마감하면 now 는 사라지고 그날 하루치로", async () => {
    const out = await usDv(async () => live({ regularMarketVolume: 1e6 }), { d: "2026-12-28", m: { NVDA: 200 }, now: { d: "2026-12-29", at: 1, m: { NVDA: 55 } } }, ["NVDA"], at("16:20"));
    assert.deepEqual(out, { d: "2026-12-29", m: { NVDA: 110 } });
  });
});

describe("usDv", () => {
  const now = Date.parse("2026-12-29T11:00:00-05:00"), ok = bar(R, "2026-12-29T16:00:00-05:00");
  test("같은 날은 새 종목만 받음", async () => {
    const asked = [];
    const out = await usDv(async (s) => { asked.push(s); return ok; }, { d: "2026-12-28", m: { NVDA: 5 } }, ["NVDA", "MU"], now);
    assert.deepEqual(asked, ["SPY", "MU"]);
    assert.deepEqual(out, { d: "2026-12-28", m: { NVDA: 5, MU: 200 } });
  });
  test("날이 바뀌면 지난 값은 버림", async () => assert.deepEqual(await usDv(async () => ok, { d: "2026-12-24", m: { NVDA: 5 } }, ["MU"], now), { d: "2026-12-28", m: { MU: 200 } }));
  test("날이 바뀐 판에 거의 다 실패하면 지난 표 그대로", async () => {
    const prev = { d: "2026-12-24", m: { NVDA: 5 } };
    assert.equal(await usDv(async (s) => { if (s === "SPY") return ok; throw new Error("x"); }, prev, ["NVDA", "MU"], now), prev);
  });
  test("그날 봉이 없는 종목(신규상장)은 빈칸", async () => {
    const fresh = bar([["2026-12-29", 10, 1e6]], "2026-12-29T16:00:00-05:00");
    assert.deepEqual((await usDv(async (s) => (s === "SPY" ? ok : fresh), null, ["NEW"], now)).m, { NEW: null });
  });
});
