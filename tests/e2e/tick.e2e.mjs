// 순간체결 급증(tick.html): 링크로 열기, 기준 바꾸기, 오늘 누적, 열쇠 없을 때. 자료는 모두 가짜
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve } from "./server.mjs";

const KEY = "ab".repeat(32), T0 = new Date("2026-12-28T10:05:00+09:00").getTime();
const ev = [
  [T0 - 400e3, "095820", "900001", 10000, 40000, 40000, 0], // 5분 넘음
  [T0 - 60e3, "100400", "900001", 10100, 40000, 40400, 0],
  [T0 - 50e3, "100410", "900002", 2000, 12000, 2400, 0], // 1만 주만 넘음
  [T0 - 40e3, "100420", "900002", 2010, 15000, 3015, 0],
  [T0 - 30e3, "100430", "900002", 2000, -20000, 4000, 0], // 매도
  [T0 - 20e3, "100440", "900003", 50000, 1200, 6000, 0], // 6천만원, 기본 기준엔 못 미침
];
const st = { 900001: ["종목일", 10100, 5.5, 812, 3.4], 900002: ["종목이", 2010, -2.1, 95, 21.3], 900003: ["종목삼", 50000, 0, 300, null] };
const tally = { 900001: ["종목일", 10100, 5.5, 812, { 34: [9, 2, 360000, 80000] }], 900002: ["종목이", 2010, -2.1, 95, { "02": [2, 0, 5400, 0], "03": [0, 1, 0, 4000] }] };
let S, browser;
before(async () => { S = serve(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); S?.close(); });

async function open({ hash = `#k=${KEY}`, shape = {} } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", ...shape });
  const page = await ctx.newPage(), errors = [], asked = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.clock.install({ time: T0 });
  await page.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (u.hostname === "127.0.0.1") return r.continue();
    const h = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" };
    if (u.pathname === "/v1/head") return r.fulfill({ headers: h, json: { b: { "trend-data": "b".repeat(40) }, p: { "movers-data": "a".repeat(40) } } });
    if (u.pathname.includes("radar-news-2026-12-28")) return r.fulfill({ headers: h, json: { 종목이: { title: "[특징주] 종목이 <b>강세</b>", link: "https://news.example/1", th: "로봇" } } });
    if (u.pathname !== "/v1/tick/get") return r.fulfill({ status: 404, body: "" });
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: h });
    asked.push(u.search);
    if (r.request().headers().authorization !== `Bearer ${KEY}`) return r.fulfill({ status: 401, headers: h, json: {} });
    const since = +u.searchParams.get("since");
    return r.fulfill({ headers: h, json: { day: "2026-12-28", now: T0, at: T0, seq: ev.at(-1)[0], end: false, st, info: { ws: "연결됨", on: 200, cap: 200 }, ev: ev.filter((e) => e[0] > since), ...(u.searchParams.get("day") ? { tally } : {}) } });
  });
  await page.goto(`${S.base}/tick.html${hash}`);
  await page.waitForTimeout(700);
  return { ctx, page, errors, asked };
}
const rank = (page) => page.$$eval("#rank li", (a) => a.map((x) => `${x.querySelector(".nm a")?.textContent} ${x.querySelector(".cnt")?.textContent}`));
const list = (page) => page.$$eval("#list tr", (a) => a.length);

test("링크로 열면 순위와 체결이 보이고, 주소에서 열쇠가 지워짐", async () => {
  const { ctx, page, errors, asked } = await open();
  assert.ok(!page.url().includes(KEY));
  assert.equal(await page.textContent("#state"), "실시간");
  assert.deepEqual(await rank(page), ["종목일 1번"], "처음 값: 대금 500억, 5%, 한 건 1억");
  await page.selectOption("#amt", "0"); assert.deepEqual(await rank(page), ["종목일 1번"]);
  await page.selectOption("#up", "0"); await page.selectOption("#qty", "10000"); await page.selectOption("#won", "30000");
  assert.deepEqual(await rank(page), ["종목이 2번", "종목일 1번"]);
  assert.match(await page.textContent("#rank li:first-child"), /평소의 21배.*로봇 \[특징주\] 종목이 <b>강세<\/b>/);
  assert.equal(await list(page), 4);
  await page.selectOption("#won", "5000");
  assert.deepEqual(await rank(page), ["종목이 2번", "종목일 1번", "종목삼 1번"]);
  await page.selectOption("#won", "30000"); await page.uncheck("#buy");
  assert.deepEqual(await rank(page), ["종목이 3번", "종목일 1번"]);
  await page.selectOption("#qty", "0");
  assert.deepEqual(await rank(page), ["종목일 1번"]);
  await page.click('[data-r="day"]'); await page.waitForTimeout(300);
  assert.deepEqual(await rank(page), ["종목일 11번"]);
  await page.selectOption("#qty", "20000"); // 금액 3억 또는 2만 주
  assert.deepEqual(await rank(page), ["종목일 11번", "종목이 1번"]);
  assert.ok(asked.some((q) => q.includes(`since=${ev.at(-1)[0]}`)), "두 번째부터는 새 것만");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.deepEqual(errors, []);
  await page.reload(); await page.waitForTimeout(500); // 기기에 기억
  assert.equal(await page.isVisible("#main"), true);
  await ctx.close();
});

test("열쇠가 없거나 틀리면 아무것도 안 보임", async () => {
  for (const hash of ["", `#k=${"cd".repeat(32)}`]) {
    const { ctx, page, asked } = await open({ hash });
    assert.equal(await page.isVisible("#main"), false); assert.equal(await page.isVisible("#lock"), true);
    if (!hash) assert.equal(asked.length, 0);
    await ctx.close();
  }
});
