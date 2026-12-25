import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { ttm, fundamentals, ratios, business, plain, pickFiling } from "../tools/secinfo.mjs";
import { pickVal } from "../tools/usdesc.mjs";
import { etfExt } from "../tools/ixfix.mjs";

const row = (start, end, val, filed = end, form = "10-Q") => ({ start, end, val, filed, form });
const Y = row("2025-01-01", "2025-12-31", 100, "2026-02-10", "10-K"), C = row("2026-01-01", "2026-09-30", 90), P = row("2025-01-01", "2025-09-30", 70);

describe("ttm 최근 12개월 합", () => {
  test("1년 치 + 올해 누적 - 작년 누적", () => assert.deepEqual(ttm([Y, C, P]), { v: 120, end: "2026-09-30" }));
  test("분기 한 칸짜리가 섞여도 누적으로 셈", () => assert.equal(ttm([Y, C, P, row("2026-07-01", "2026-09-30", 33), row("2025-07-01", "2025-09-30", 20)]).v, 120));
  test("사업보고서 직후엔 1년 치 그대로", () => assert.equal(ttm([Y, P]).v, 100));
  test("정정 공시가 있으면 나중 값", () => assert.equal(ttm([Y, { ...Y, val: 110, filed: "2026-05-01" }]).v, 110));
  test("작년 같은 기간이 없거나 새 분기 누적이 없으면 안 셈", () => { assert.equal(ttm([Y, C]), null); assert.equal(ttm([Y, row("2026-07-01", "2026-09-30", 33)]), null); });
  test("1년 치가 없으면 안 셈", () => { assert.equal(ttm([C, P]), null); assert.equal(ttm(null), null); });
});

const now = Date.parse("2026-12-25T00:00:00Z"), usd = (r) => ({ units: { USD: r } });
const facts = (form = "10-Q") => ({ facts: { "us-gaap": { NetIncomeLoss: usd([Y, C, P].map((x) => ({ ...x, form: form === "10-Q" ? x.form : form }))), Revenues: usd([Y, C, P].map((x) => ({ ...x, val: x.val * 10 }))), StockholdersEquity: usd([{ end: "2026-09-30", val: 500, filed: "2026-11-01", form }]) }, dei: { EntityCommonStockSharesOutstanding: { units: { shares: [{ end: "2026-10-20", val: 60, filed: "2026-11-01", form }] } } } } });
describe("fundamentals, ratios", () => {
  test("시총 ÷ 순이익, 자본, 매출", () => assert.deepEqual(ratios(fundamentals(facts(), now), 20), { pe: 10, pb: 2.4, ps: 1, mc: 0 }));
  test("해외 기업(20-F)은 빈 값", () => { const f = fundamentals(facts("20-F"), now); assert.equal(f.sh, null); assert.equal(ratios(f, 20), null); });
  test("오래된 공시는 안 씀", () => assert.equal(fundamentals(facts(), now + 200 * 864e5).ni, null));
  test("적자, 자본 잠식은 빈칸", () => { const v = ratios({ ni: -5, eq: -1, rev: 100, sh: 10 }, 10); assert.equal(v.pe, null); assert.equal(v.pb, null); assert.equal(v.ps, 1); });
  test("빈 자료", () => assert.deepEqual(fundamentals({}, now), { ni: null, rev: null, eq: null, sh: null }));
  test("ADS거나 알던 시총과 세 배 넘게 다르면 빈칸", () => {
    const f = { ni: 1e8, eq: 1e8, rev: 1e8, sh: 1e8 };
    assert.equal(pickVal(f, 10, { mc: 1100 }).pe, 10); assert.equal(pickVal(f, 10, { ads: 1 }).pe, null); assert.equal(pickVal(f, 10, { mc: 200 }).pe, null); assert.equal(pickVal(null, 10).pe, null);
  });
});

describe("사업 설명 뽑기", () => {
  const long = "We design robots that move boxes in warehouses. ".repeat(20);
  test("차례는 건너뛰고 본문, 다음 항목 앞에서 멈춤", () => {
    const t = plain(`<p>Item 1. Business</p><p>3</p><p>Item 1A. Risk Factors</p><p>9</p><p>Item&nbsp;1. Business</p><p>Forward-looking statements notice.</p><p>Overview</p><p>${long}</p><p>Item 1A. Risk Factors</p><p>Secret risk</p>`);
    const b = business(t, "10-K");
    assert.match(b, /^Overview We design robots/); assert.doesNotMatch(b, /Secret|Forward/);
  });
  test("본문이 없으면 빈 글", () => assert.equal(business("Item 1. Business\n3\nItem 1A. Risk Factors", "10-K"), ""));
  test("사업보고서가 먼저, 없으면 상장 서류", () => {
    const r = (form) => ({ form, accessionNumber: form.map((_, i) => `0001-26-00${i}`), primaryDocument: form.map((_, i) => `d${i}.htm`) });
    assert.equal(pickFiling(r(["8-K", "S-1", "10-K"])).doc, "d2.htm"); assert.equal(pickFiling(r(["8-K", "424B4"])).form, "424B4"); assert.equal(pickFiling(r(["8-K"])), null);
  });
});

describe("etfExt 프리장, 애프터장 값", () => {
  const off = -5 * 3600, at = (s) => Date.parse(s), r = (rows) => ({ meta: { gmtoffset: off }, timestamp: rows.map((x) => at(x[0]) / 1000), indicators: { quote: [{ close: rows.map((x) => x[1]) }] } });
  const it = { price: 100, time: at("2026-12-23T21:00:00Z") };
  test("다음 날 아침은 프리장", () => assert.deepEqual(etfExt(r([["2026-12-24T09:05:00Z", 101], ["2026-12-24T09:10:00Z", null]]), it), { p: 101, pct: 1, t: at("2026-12-24T09:05:00Z"), s: "pre" }));
  test("같은 날 저녁은 애프터장", () => assert.equal(etfExt(r([["2026-12-23T22:00:00Z", 99]]), it).s, "post"));
  test("정규장 봉, 마감 전 봉, 빈 자료는 없음", () => { assert.equal(etfExt(r([["2026-12-24T15:00:00Z", 101]]), it), null); assert.equal(etfExt(r([["2026-12-23T20:55:00Z", 101]]), it), null); assert.equal(etfExt({}, it), null); });
});
