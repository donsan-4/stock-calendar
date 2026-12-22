// 지수·수급: 선물 수급은 계약 수 없이 억원만(표·그래프·말풍선 같은 단위) (12-23 사용자)
//  숫자는 모두 가짜
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve } from "./server.mjs";

const DAY = "2026-12-22";
// [계약, 억원]: 계약 수가 화면에 새면 바로 보이게 부호까지 다르게
const FUT = { K200F: { p: [-11, 455], f: [-22, 1927], o: [33, -2140] }, STKF: { p: [-44, 60], f: [-55, 70], o: [66, -130] } };
const inv = { p: [5000, 5100, 100], f: [5000, 4910, -90], o: [5000, 4990, -10] };
const snap = (t) => ({ t, idx: { KOSPI: [4000, -1, -40], KOSDAQ: [900, -1, -9] }, inv: { KOSPI: inv, KOSDAQ: inv }, fut: FUT });
let S, browser;
before(async () => { S = serve(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); S?.close(); });

test("코스피200 선물·주식선물 모두 억원 한 줄, 말풍선도 억원", async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 900 }, serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message || e)));
  await page.clock.install({ time: new Date(`${DAY}T13:00:40+09:00`).getTime() });
  await page.route("**/*", (r) => (r.request().url().startsWith("http://127.0.0.1") ? r.continue() : r.fulfill({ status: 404, body: "" })));
  await page.goto(`${S.base}/?splash=0&note=kr`);
  await page.click('#tabbar button[data-tab="index"]');
  await page.evaluate((d) => { window.dsMovers = () => Promise.resolve(null); window.dispatchEvent(new CustomEvent("kis-data", { detail: d })); }, { date: DAY, snaps: ["09:00", "11:00", "13:00"].map(snap) });
  const want = { K200F: ["+455", "+1,927", "−2,140"], STKF: ["+60", "+70", "−130"] };
  for (const k of ["K200F", "STKF"]) {
    await page.click(`#ix [data-ixf="${k}"]`);
    const card = page.locator("#ix .ix-card", { has: page.locator('.ix-plot[data-k="fut"]') });
    assert.equal(await card.locator(".ix-unit").textContent(), "억원");
    assert.equal(await card.locator(".ix-r:not(.hd)").count(), 1);
    assert.deepEqual(await card.locator(".ix-r.net b").allTextContents(), want[k]);
    await card.locator(".ix-plot").hover();
    const tip = await card.locator(".ix-tip").textContent();
    assert.ok(tip.includes("억원") && want[k].every((v) => tip.includes(v)), tip);
    assert.ok(!(await card.textContent()).includes("계약"));
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});
