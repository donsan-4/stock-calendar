// 미장노트로 열면 안 보이는 국장 자료(장중 시세, 카드 그림)를 안 받고, 국장으로 바꾸면 바로 받아 그리는지(12-31 속도). 시세는 모두 가짜
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve } from "./server.mjs";

const DAY = "2026-12-24";
const rows = (k) => [["900001", "가짜종목1", 3 + k, 300 * k], ["900002", "가짜종목2", 2 + k, 200 * k], ["900003", "가짜종목3", 1.5, 90 * k]];
const krx = { date: DAY, source: "kis volume-rank", unit: "억", snaps: ["09:00", "09:30", "10:00", "10:30"].map((t, i) => ({ t, s: rows(4 + i), up: [], dn: [], view: [] })) };
const MD = { "intraday/kis-latest.json": krx, "intraday/kis-tail.json": krx, "themes-auto.json": { 가짜종목1: { th: "로봇", fix: true }, 가짜종목2: { th: "로봇", fix: true } } };
const STUB = `(() => {
  window.__got = [];
  const get = (p) => { window.__got.push(p); const v = window.__MD[p]; return v ? Promise.resolve(JSON.parse(JSON.stringify(v))) : Promise.reject(new Error("404 " + p)); };
  window.dsHead = window.dsMoversSha = () => Promise.resolve("stub");
  window.dsFile = (b, p) => b === "movers-data" ? get(p) : (window.__got.push(b + ":" + p), Promise.reject(new Error("404")));
  window.dsMovers = (p) => get(p); window.dsList = () => Promise.resolve([]);
})();`;
let S, browser;
before(async () => { S = serve(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); S?.close(); });

test("미장노트: 국장 시세와 카드 그림을 안 받다가, 국장으로 바꾸면 카드와 실시간 주도테마가 뜸", async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addInitScript((m) => { window.__MD = m; }, MD);
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message || e)));
  await page.clock.install({ time: new Date(`${DAY}T10:30:40+09:00`).getTime() });
  await page.route("**/*", (route) => {
    const u = route.request().url();
    if (/\/relay\.js(\?|$)/.test(u)) return route.fulfill({ status: 200, contentType: "text/javascript", body: STUB });
    if (u.startsWith("http://127.0.0.1")) return route.continue();
    return route.fulfill({ status: 404, body: "" });
  });
  await page.goto(S.base + "/?splash=0&note=us");
  await page.waitForSelector("#usnBrief .usn-st");
  await page.waitForTimeout(3500);
  const us = await page.evaluate(() => ({ got: window.__got, cards: document.querySelectorAll("#lesson img").length, radar: !!window.Radar, race: !!window.raceBoot }));
  assert.deepEqual(us.got.filter((p) => /^intraday\/(kis|kw|latest)/.test(p)), []);
  assert.deepEqual([us.cards, us.radar, us.race], [0, false, false]);
  assert.ok(us.got.includes("market-data:market.json"));
  // 자료가 오기 전에도 한 화면 높이라 푸터가 첫 화면에 안 보임(밀림 막기)
  assert.ok(await page.evaluate(() => document.querySelector(".foot").getBoundingClientRect().top >= innerHeight));

  await page.click("#noteSw");
  await page.waitForFunction(() => document.documentElement.dataset.note === "kr");
  await page.waitForFunction(() => document.querySelectorAll("#lesson img").length > 0);
  await page.click('#tabbar button[data-tab="leaders"]');
  await page.waitForSelector("#rdLive .rl-at", { timeout: 15000 });
  await page.waitForSelector("#rcLive #rcTrk", { timeout: 15000, state: "attached" });
  assert.match(await page.locator("#rdLive .rl-body").innerText(), /로봇/);
  assert.deepEqual(errors, []);
  await ctx.close();
});
