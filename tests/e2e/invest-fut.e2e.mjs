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

test("선물 마감(15:45) 값까지: 큰 숫자·그래프 끝·말풍선이 마지막 값, 현물은 15:30 그대로", async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 900 }, serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message || e)));
  await page.clock.install({ time: new Date(`${DAY}T16:00:40+09:00`).getTime() });
  await page.route("**/*", (r) => (r.request().url().startsWith("http://127.0.0.1") ? r.continue() : r.fulfill({ status: 404, body: "" })));
  await page.goto(`${S.base}/?splash=0&note=kr`);
  await page.click('#tabbar button[data-tab="index"]');
  const f = (n) => ({ K200F: { p: [1, 100], f: [2, n], o: [3, -200] }, STKF: { p: [1, 10], f: [2, n / 10], o: [3, -20] } });
  const at = (t, n) => ({ ...snap(t), fut: f(n) });
  const load = (snaps) => page.evaluate((d) => { window.dsMovers = () => Promise.resolve(null); window.dispatchEvent(new CustomEvent("kis-data", { detail: d })); }, { date: DAY, snaps });
  const card = (k) => page.locator("#ix .ix-card", { has: page.locator(`.ix-plot[data-k="${k}"]`) });
  const ends = (k) => card(k).locator(".ix-ax").allTextContents();
  // 장중(15:20): 선물도 현물과 같은 축
  await load([at("09:00", 10), at("13:00", 2000), at("15:20", 2600)]);
  assert.deepEqual(await ends("fut"), await ends("inv"));
  await load([at("09:00", 10), at("13:00", 2000), at("15:30", 2700), at("15:35", 2630), at("15:44", 2630), at("15:45", -500), at("15:47", -510)]);
  assert.deepEqual(await card("fut").locator(".ix-r.net b").allTextContents(), ["+100", "−510", "−200"]);
  assert.ok((await ends("fut")).includes("15:45"));
  assert.ok((await ends("inv")).includes("15:30"));
  assert.equal(await page.locator("#ix .ix-time").textContent(), "15:35 기준");
  const plot = card("fut").locator(".ix-plot"), b = await plot.boundingBox();
  await plot.hover({ position: { x: b.width - 4, y: 40 } });
  const tip = await plot.locator(".ix-tip").textContent();
  assert.ok(tip.includes("15:47") && tip.includes("−510"), tip);
  assert.ok((await card("inv").locator(".ix-tip").textContent()).startsWith("15:30"));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("코스닥 탭은 코스닥150 선물: 코스피200 값이 안 보이고, 빠진 분·없는 날에도 안 깨짐", async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 900 }, serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message || e)));
  await page.clock.install({ time: new Date(`${DAY}T13:00:40+09:00`).getTime() });
  await page.route("**/*", (r) => (r.request().url().startsWith("http://127.0.0.1") ? r.continue() : r.fulfill({ status: 404, body: "" })));
  await page.goto(`${S.base}/?splash=0&note=kr`);
  await page.click('#tabbar button[data-tab="index"]');
  const load = (snaps) => page.evaluate((d) => { window.dsMovers = () => Promise.resolve(null); window.dispatchEvent(new CustomEvent("kis-data", { detail: d })); }, { date: DAY, snaps });
  const K150F = { p: [7, 78], f: [8, 1052], o: [-9, -1106] };
  const card = page.locator("#ix .ix-card", { has: page.locator('.ix-plot[data-k="fut"]') });
  const nums = () => card.locator(".ix-r.net b").allTextContents();
  const btns = () => page.locator("#ix [data-ixf]").allTextContents();
  // 12:00 한 번은 코스닥150만 못 받은 분
  await load(["09:00", "11:00", "12:00", "13:00"].map((t) => ({ ...snap(t), fut: t === "12:00" ? FUT : { ...FUT, K150F } })));
  assert.deepEqual(await nums(), ["+455", "+1,927", "−2,140"]);
  await page.click('#ix [data-ixm="KOSDAQ"]');
  assert.deepEqual(await btns(), ["코스닥150 선물", "주식선물 전체"]);
  assert.deepEqual(await nums(), ["+78", "+1,052", "−1,106"]);
  await card.locator(".ix-plot").hover();
  assert.ok((await card.locator(".ix-tip").textContent()).includes("+1,052"));
  // 고른 선물 종류는 시장을 바꿔도 이어짐
  await page.click('#ix [data-ixf="STKF"]');
  assert.deepEqual(await nums(), ["+60", "+70", "−130"]);
  await page.click('#ix [data-ixm="KOSPI"]');
  assert.deepEqual(await nums(), ["+60", "+70", "−130"]);
  await page.click('#ix [data-ixf="K200F"]');
  // 코스닥150이 아예 없는 옛 자료: 코스피200으로 대신하지 않고 주식선물만
  await page.click('#ix [data-ixm="KOSDAQ"]');
  await load(["09:00", "13:00"].map(snap));
  assert.deepEqual(await btns(), ["주식선물 전체"]);
  assert.deepEqual(await nums(), ["+60", "+70", "−130"]);
  assert.deepEqual(errors, []);
  await ctx.close();
});
