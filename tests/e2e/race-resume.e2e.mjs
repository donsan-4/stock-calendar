// 실시간 주도주: 화면이 멈춘 시각에 굳지 않는지(12-22 13:19 폰 캡처, 12:40에 멈춤. 수집·중계는 정상이었음)
//  ① 다시보기가 끝까지 가면 다시 실시간으로 따라가야 함  ② 폰을 껐다 켜거나 다른 앱에서 돌아오면 1분 기다리지 않고 바로 받아야 함
//  시세는 모두 가짜
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve } from "./server.mjs";

const DAY = "2026-12-22", AT = new Date(`${DAY}T12:40:40+09:00`).getTime();
const snap = (t, a) => ({ t, s: [["900001", "가짜종목1", 12, a, 18], ["900002", "가짜종목2", 9, a * 0.6, 11]] });
const day = (ts) => ({ date: DAY, unit: "억", snaps: ts.map((t, i) => snap(t, 800 + i * 100)) });
const STUB = `(() => {
  const get = (p) => { const v = (window.__MD || {})[p]; return v ? Promise.resolve(JSON.parse(JSON.stringify(v))) : Promise.reject(404); };
  window.dsHead = window.dsMoversSha = () => Promise.resolve("stub");
  window.dsFile = (b, p) => b === "movers-data" ? get(p) : Promise.reject(404);
  window.dsMovers = get;
  window.dsList = () => Promise.resolve(["${DAY}.json"]);
})();`;

let S, browser;
before(async () => { S = serve(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); S?.close(); });

async function open() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const f = day(["12:20", "12:30", "12:40"]);
  await ctx.addInitScript((md) => { window.__MD = md; }, { "intraday/latest.json": f, "intraday/kw-tail.json": f });
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message || e)));
  await page.clock.install({ time: AT });
  await page.route("**/*", (route) => {
    const u = route.request().url();
    if (/\/relay\.js(\?|$)/.test(u)) return route.fulfill({ status: 200, contentType: "text/javascript", body: STUB });
    if (u.startsWith("http://127.0.0.1")) return route.continue();
    return route.fulfill({ status: 404, body: "" });
  });
  await page.goto(`${S.base}/race.html`);
  await page.waitForFunction(() => document.getElementById("rcClk").textContent === "12:40");
  return { ctx, page, errors };
}
const clk = (page) => page.evaluate(() => document.getElementById("rcClk").textContent);
const arrive = (page, ts) => page.evaluate((t) => { window.__MD["intraday/latest.json"] = window.__MD["intraday/kw-tail.json"] = t; }, day(ts));
const setHidden = (page, on) => page.evaluate((h) => {
  Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
  document.dispatchEvent(new Event("visibilitychange"));
}, on);

describe("실시간 주도주: 멈춘 시각에 굳지 않음(12-22)", () => {
  test("다시보기가 끝나면 다시 실시간으로 이어짐", async () => {
    const { ctx, page, errors } = await open();
    await page.click("#rcPlay");
    await page.clock.runFor(50000);
    assert.match(await page.textContent("#rcPlay"), /다시보기/, "다시보기가 안 끝남");
    await arrive(page, ["12:20", "12:30", "12:40", "13:19"]);
    await page.clock.runFor(2 * 60000); await page.waitForTimeout(500);
    assert.equal(await clk(page), "13:19");
    assert.deepEqual(errors, []);
    await ctx.close();
  });
  test("다른 앱에 갔다 돌아오면 1분 기다리지 않고 바로 최신", async () => {
    const { ctx, page, errors } = await open();
    await setHidden(page, true);
    await arrive(page, ["12:20", "12:30", "12:40", "13:19"]);
    await page.clock.runFor(2 * 60000); await page.waitForTimeout(300);
    assert.equal(await clk(page), "12:40", "숨은 동안엔 안 받음");
    await setHidden(page, false);
    await page.waitForTimeout(500);
    assert.equal(await clk(page), "13:19");
    assert.deepEqual(errors, []);
    await ctx.close();
  });
  test("시간 막대로 지난 시각을 보는 중이면 돌아와도 그 시각 그대로", async () => {
    const { ctx, page } = await open();
    await page.evaluate(() => { const a = document.getElementById("rcAt"); a.value = 750; a.dispatchEvent(new Event("input")); });
    await setHidden(page, true); await arrive(page, ["12:20", "12:30", "12:40", "13:19"]); await setHidden(page, false);
    await page.waitForTimeout(500);
    assert.equal(await page.textContent("#rcAtT"), "12:30");
    await ctx.close();
  });
});
