// 美 지표 일정·실제 값(tools/econcal.mjs) — 실업수당이 빠지거나 확정 GDP가 빈칸으로 남지 않는지
import { test, describe, afterEach } from "node:test";
import assert from "node:assert/strict";
import { pick, econFlash, etMs, fredActual, soon, econCal } from "../tools/econcal.mjs";

const ev = (title, impact, o = {}) => ({ title, country: "USD", date: "2026-12-31T08:30:00-05:00", impact, forecast: "188K", previous: "181K", ...o });
const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; delete process.env.FRED_API_KEY; });
// 연은 자료 흉내: { 시리즈: { 날짜: [[달, 값], …] } }
const fred = (S) => { globalThis.fetch = async (u) => { const q = new URL(u).searchParams, o = S[q.get("series_id")]?.[q.get("realtime_start")] || []; return { ok: true, json: async () => ({ observations: o.map(([date, value]) => ({ date, value: String(value) })) }) }; }; };

describe("일정 고르기", () => {
  test("실업수당은 원본 중요도가 낮아도 중요로", () => assert.deepEqual(pick([ev("Unemployment Claims", "Low")]), [{ d: "2026-12-31", t: "08:30", n: "Unemployment Claims", i: "H", a: null, f: "188K", p: "181K" }]));
  test("다른 낮은 지표, 다른 나라 실업수당은 그대로 뺌", () => assert.deepEqual(pick([ev("Chicago PMI", "Low"), ev("Unemployment Claims", "Low", { country: "CAD" })]), []));
});
describe("실제 값", () => {
  const claims = { d: "2026-12-31", t: "08:30", n: "Unemployment Claims", i: "H", a: null, f: "188K", p: "181K" };
  const gdp = { d: "2026-12-23", t: "08:30", n: "Final GDP q/q", i: "H", a: null }, at = etMs(gdp.d, gdp.t), Q = "2026-07-01";
  const same = { A191RL1Q225SBEA: { "2026-12-22": [[Q, 4.3]], "2026-12-23": [[Q, 4.3]] } };
  test("실업수당 188K, 새 주가 없으면 빈칸", async () => {
    fred({ ICSA: { "2026-12-30": [["2026-12-19", 181000]], "2026-12-31": [["2026-12-26", 188000], ["2026-12-19", 182000]] } });
    assert.equal(await fredActual({ ...claims }, "k"), "188K");
    fred({ ICSA: { "2026-12-30": [["2026-12-19", 181000]], "2026-12-31": [["2026-12-19", 181000]] } });
    assert.equal(await fredActual({ ...claims }, "k"), null);
  });
  test("확정 GDP가 잠정치와 같아도 같은 보도자료가 올라왔으면 채움", async () => {
    fred({ ...same, GDP: { "2026-12-22": [[Q, 100.1]], "2026-12-23": [[Q, 100.2]] } });
    assert.equal(await fredActual({ ...gdp }, "k", at + 36e5), "4.3%");
    assert.equal(await fredActual({ ...gdp }, "k", at + 6e5), null); // 발표 직후엔 기다림
    fred({ ...same, GDP: { "2026-12-22": [[Q, 100.1]], "2026-12-23": [[Q, 100.1]] } });
    assert.equal(await fredActual({ ...gdp }, "k", at + 36e5), null); // 아직 안 올라옴
  });
  test("발표 뒤 1시간은 10분을 안 기다리고 채움, 노동통계국 지표는 제외", async () => {
    const now = etMs(claims.d, claims.t) + 6 * 60e3;
    assert.equal(soon(claims, now), true);
    assert.equal(soon(claims, now - 7 * 60e3), false);
    assert.equal(soon({ ...claims, n: "CPI m/m" }, now), false);
    process.env.FRED_API_KEY = "k";
    fred({ ICSA: { "2026-12-30": [["2026-12-19", 181000]], "2026-12-31": [["2026-12-26", 188000]] } });
    const r = await econCal({ at: now - 6e5, fa: now - 3e5, list: [claims] }, now);
    assert.equal(r.list[0].a, "188K");
    assert.equal(r.fa, now - 3e5);
  });
  test("속보 문장", () => assert.equal(econFlash(null, { list: [{ ...claims, a: "188K" }] }, etMs(claims.d, claims.t) + 6e5).list[0].body, "미국 신규 실업수당 청구가 188K로 예상(188K)과 같았고 이전 값은 181K였습니다."));
});
