// 주도테마 탭 '1초 종목압축' 자리(12-24 사용자 "얘도 다른데로 넣자", "접기에 넣던지"). 시세·장마감 기록 모두 가짜
//  1) 장 시작 전: 어제 종목압축은 접힌 '전일 주도테마·주도주' 안, 펼치면 보임. 1분시황 탭에는 그대로
//  2) 장중: 주도테마 탭엔 어제 것이 안 보이고, 1분시황 탭에 오늘 종목
//  3) 오늘 장마감 기록이 올라온 뒤: 접지 않고 주도테마 탭에 펼쳐짐
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve } from "./server.mjs";

const PREV = "2026-12-23", DAY = "2026-12-24";
const row = (i, rate, amt, hi) => [`9${String(i).padStart(5, "0")}`, `가짜종목${i}`, rate, amt, ...(hi != null ? [hi] : [])];
const S0 = [row(1, 22, 8500, 29), row(2, 13, 9100, 18), row(3, 6, 2500, 18), row(4, 3, 1200, 5)];
const file = (date, ts) => ({ date, source: "kis volume-rank", unit: "억", snaps: ts.map((t) => ({ t, s: S0, up: S0, dn: [], view: [] })) });
const rec = `{ mood: "가짜", comment: "가짜 한마디", sectors: [{ name: "로봇", reason: "가짜 재료", stocks: [{ name: "가짜종목1", rate: 22, amount: 8500, high: 29 }] }], themes: [{ name: "로봇", reason: "가짜", stocks: [1, 2, 3].map((i) => ({ name: "가짜종목" + i, rate: 22 })) }], features: [{ name: "가짜종목1", rate: 22, amount: 8500, reason: "가짜" }], highs: [] }`;
const STUB = `(() => {
  const get = (p) => { const v = (window.__MD || {})[p]; return v ? Promise.resolve(JSON.parse(JSON.stringify(v))) : Promise.reject(new Error("404 " + p)); };
  window.dsHead = () => Promise.resolve("stub"); window.dsMoversSha = () => Promise.resolve("stub");
  window.dsFile = (b, p) => b === "movers-data" ? get(p) : Promise.reject(new Error("404"));
  window.dsMovers = (p) => get(p);
  window.dsList = (dir) => Promise.resolve(Object.keys(window.__MD || {}).filter((k) => k.startsWith(dir + "/")).map((k) => k.slice(dir.length + 1)));
})();`;

let S, browser;
before(async () => { S = serve(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); S?.close(); });

async function open(hm, md, days) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addInitScript((m) => { window.__MD = m; try { localStorage.setItem("sc:theme", JSON.stringify("light")); } catch {} }, md);
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message || e)));
  await page.clock.install({ time: new Date(`${DAY}T${hm}:30+09:00`).getTime() });
  await page.route("**/*", (route) => {
    const u = route.request().url();
    if (/\/relay\.js(\?|$)/.test(u)) return route.fulfill({ status: 200, contentType: "text/javascript", body: STUB });
    if (/\/data\/leaders\.js(\?|$)/.test(u)) return route.fulfill({ status: 200, contentType: "text/javascript", body: `window.LEADERS = { ${days.map((d) => `"${d}": ${rec}`).join(", ")} };` });
    // 자동 채움(leaders-auto.js)에 시험 날짜가 실제로 들어오면(12-24 16시) 가짜 기록에 섞임 → 비움
    if (/\/data\/leaders-auto\.js(\?|$)/.test(u)) return route.fulfill({ status: 200, contentType: "text/javascript", body: "" });
    if (u.startsWith("http://127.0.0.1")) return route.continue();
    return route.fulfill({ status: 404, body: "" });
  });
  await page.goto(`${S.base}/?splash=0&note=kr`);
  await page.waitForSelector("#tabbar button[data-tab]", { timeout: 15000 });
  await page.click('#tabbar button[data-tab="leaders"]');
  await page.waitForTimeout(2500);
  return { ctx, page, errors };
}
const shot = async (page, n) => { if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/${n}.png`, fullPage: true }); };
const prevFile = file(PREV, ["10:00", "12:00", "15:30"]);

describe("주도테마 탭 1초 종목압축 자리", () => {
  test("장 시작 전 08:36: 전일 접힌 칸 안, 펼치면 보임, 1분시황엔 그대로", async () => {
    const { ctx, page, errors } = await open("08:36", { "intraday/kis-latest.json": prevFile, "intraday/kis-tail.json": prevFile, "intraday/kis-pre.json": file(DAY, ["08:20", "08:36"]), [`intraday/kis-${PREV}.json`]: prevFile }, [PREV]);
    assert.equal(await page.locator("#detail > #flowCopy").count(), 0, "접힌 칸 밖에 남아 있음");
    assert.equal(await page.locator("#detail .rl-prev > #flowCopy").count(), 1, "접힌 칸 안에 없음");
    assert.equal(await page.locator("#flowCopy").isVisible(), false, "접혀 있는데 보임");
    await shot(page, "pre-closed");
    await page.click("#detail .rl-prev > summary");
    assert.equal(await page.locator("#flowCopy .fl-list").isVisible(), true, "펼쳐도 안 보임");
    assert.match(await page.locator("#flowCopy").innerText(), /잡주 매매하지 맙시다/);
    await shot(page, "pre-open");
    await page.click('#tabbar button[data-tab="brief"]'); await page.waitForTimeout(500);
    assert.equal(await page.locator("#flow").isVisible(), true, "1분시황에서 사라짐");
    assert.deepEqual(errors, []); await ctx.close();
  });
  test("장중 10:00: 주도테마 탭엔 어제 것 없음, 1분시황엔 오늘 종목", async () => {
    const f = file(DAY, ["09:30", "10:00"]);
    const { ctx, page, errors } = await open("10:00", { "intraday/kis-latest.json": f, "intraday/kis-tail.json": f, [`intraday/kis-${PREV}.json`]: prevFile }, [PREV]);
    await shot(page, "live");
    assert.equal(await page.locator("#flowCopy").isVisible(), false);
    await page.click('#tabbar button[data-tab="brief"]'); await page.waitForTimeout(500);
    assert.match(await page.locator("#flow .fl-head").innerText(), /장중/);
    assert.deepEqual(errors, []); await ctx.close();
  });
  test("오늘 장마감 기록이 올라온 뒤 21:00: 접지 않고 펼쳐짐", async () => {
    const f = file(DAY, ["10:00", "12:00", "15:30"]);
    const { ctx, page, errors } = await open("21:00", { "intraday/kis-latest.json": f, "intraday/kis-tail.json": f }, [DAY, PREV]);
    await shot(page, "after");
    assert.equal(await page.locator("#detail > #flowCopy").isVisible(), true, "오늘 종목압축이 안 보임");
    assert.deepEqual(errors, []); await ctx.close();
  });
});
