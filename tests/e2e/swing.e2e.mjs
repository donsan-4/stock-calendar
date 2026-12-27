// 돈냄새 스윙(swing.html, 12-27): 돈 들어온 테마가 위, 나머지는 접힘, 누르면 종목, 좁은 폰에서도 안 넘침, 자료가 없으면 안내
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve } from "./server.mjs";

let S, browser;
before(async () => { S = serve(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); S?.close(); });

const days = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2026, 11, 5 + i)).toISOString().slice(0, 10));
const th = (n, hit, x = 1) => ({ n, amt: Array(20).fill(5000), x: days.map((_, i) => (hit.includes(i) ? 2.8 : x)), ch: Array(20).fill(1.2), hit, at: hit.at(-1) ?? 19, cnt: 20, wide: 12, st: [["000001", "가나다라마바사아자차카", 3.1, 13634, 9.8], ["000002", "나", 0.8, 234, -3.9]] });
const F = { date: days[19], days, mkt: Array(20).fill(1), themes: [th("옛날", [2]), th("조용", []), th("퓨리오사AI, 리벨리온", [12]), th("원전", [13, 18])] };
const AHEAD = { "원전": [{ w: "진행 중", t: "늦게 끝나는 이슈", end: "2099-02-01" }, { w: "1월", t: "먼저 오는 일정", end: "2099-01-01", src: "https://example.com/a" }, { w: "지난달", t: "지난 일정", end: "2020-01-01" }] };
async function open(width, file) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, serviceWorkers: "block" }), page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message || e)));
  await page.route((u) => u.origin !== new URL(S.base).origin, (r) => r.abort());
  await page.addInitScript((f) => Object.defineProperty(window, "dsMovers", { get: () => () => (f ? Promise.resolve(f) : Promise.reject(new Error("x"))), set() {} }), file);
  await page.route("**/data/theme-ahead.js*", (r) => r.fulfill({ contentType: "text/javascript", body: `window.THEME_AHEAD = ${JSON.stringify(AHEAD)}` }));
  await page.goto(`${S.base}/swing.html`);
  return { ctx, page, errors };
}

for (const w of [390, 320]) test(`폭 ${w}: 순서, 펼치기, 안 넘침`, async () => {
  const { ctx, page, errors } = await open(w, F);
  await page.waitForSelector("#swHot .sw-row");
  assert.deepEqual(await page.locator("#swHot .sw-nm").allInnerTexts(), ["원전2주에 2번", "퓨리오사AI, 리벨리온"]);
  assert.equal(await page.locator("#swRest .sw-row").count(), 2);
  assert.equal(await page.locator("#swMore").getAttribute("open"), null);
  assert.deepEqual(await page.locator("#swHot summary .sw-ah").allInnerTexts(), ["1월 먼저 오는 일정"]); // 지난 것과 일정 없는 테마는 줄 없음
  await page.locator("#swHot summary").first().click();
  assert.deepEqual(await page.locator("#swHot .sw-st .sw-ah").allInnerTexts(), ["앞일정 기사 보기", "진행 중 늦게 끝나는 이슈"]);
  assert.match(await page.locator("#swHot .sw-st").first().innerText(), /20종목 중 12종목[\s\S]*3\.1배[\s\S]*1\.4조[\s\S]*\+9\.8%/);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll(".sw-wrap *")].some((e) => e.getBoundingClientRect().right > innerWidth + 0.5)), false);
  assert.deepEqual(errors, []);
  await ctx.close();
});
test("자료가 없으면 안내만", async () => {
  const { ctx, page, errors } = await open(390, null);
  await page.waitForFunction(() => /아직 자료가 없어요/.test(document.querySelector("#swMsg").textContent));
  assert.deepEqual(errors, []); await ctx.close();
});
