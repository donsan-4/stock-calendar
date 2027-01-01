// 장전 예상체결 등락률이 테마 카드에 안 섞이고, 조회순위엔 '예상'으로 뜨는지(12-28 사용자 "엔키 프리장 안되는데 왜 플러스1이냐"). 시세는 모두 가짜
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve } from "./server.mjs";

const DAY = "2026-12-24";
const rows = (k) => [["900001", "가짜종목1", 3 + k, 300 * k], ["900002", "가짜종목2", 2 + k, 200 * k], ["900003", "가짜종목3", 1.5, 90 * k]];
const pre = (d) => ({ date: d, market: "NXT 프리마켓", open: true, unit: "억", snaps: ["08:00", "08:20", "08:40", "08:54"].map((t, i) => ({ t, s: i ? rows(i) : [["900003", "가짜종목3", 1.5, 5]] })) });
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

async function open(md, url = "/?splash=0&note=kr") {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addInitScript((m) => { window.__MD = m; }, { "themes-auto.json": { 가짜보안1: { th: "보안", fix: true }, 가짜보안2: { th: "보안", fix: true }, 가짜종목1: { th: "로봇", fix: true }, 가짜종목2: { th: "로봇", fix: true } }, ...md });
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message || e)));
  await page.clock.install({ time: new Date(`${DAY}T08:53:40+09:00`).getTime() });
  await page.route("**/*", (route) => {
    const u = route.request().url();
    if (/\/relay\.js(\?|$)/.test(u)) return route.fulfill({ status: 200, contentType: "text/javascript", body: STUB });
    if (u.startsWith("http://127.0.0.1")) return route.continue();
    return route.fulfill({ status: 404, body: "" });
  });
  await page.goto(S.base + url);
  if (url.startsWith("/?")) {
    await page.waitForSelector("#tabbar button[data-tab]", { timeout: 15000 });
    await page.click('#tabbar button[data-tab="leaders"]');
    await page.waitForSelector("#rdLive .rd-card", { timeout: 15000 });
  }
  await page.waitForTimeout(800);
  return { ctx, page, errors };
}

const V = [["900001", "가짜종목1", 6, 0], ["900008", "가짜보안1", 0, 0], ["900009", "가짜보안2", 0, 0]];
const kwPre = { date: DAY, source: "kiwoom", snaps: [{ t: "08:53", view: V }] };
const kisView = (vexp) => ({ date: DAY, source: "kis hts-top-view", snaps: [{ t: "08:53", view: V.map((r) => [r[0], r[1], r[2] || null, 0]), vexp }] });

describe("장전 예상체결", () => {
  test("NXT에서 거래 안 된 종목: 카드엔 없고, 조회순위엔 회색 '예상'", async () => {
    const { ctx, page, errors } = await open({ "intraday/kis-pre.json": pre(DAY), "intraday/kw-pre.json": kwPre, "intraday/kis-view.json": kisView([["900008", 1.09, 102000], ["900009", 1.07, 75800]]) });
    assert.match(await page.locator("#viewRank").innerText(), /가짜보안1\s*예상\s*\+1\.1%/);
    assert.equal(await page.locator("#viewRank .vr-r.est").count(), 2);
    const cards = await page.locator("#rdLive").innerText();
    assert.match(cards, /가짜종목1/);
    assert.doesNotMatch(cards, /가짜보안/);
    assert.deepEqual(errors, []); await ctx.close();
  });
});
