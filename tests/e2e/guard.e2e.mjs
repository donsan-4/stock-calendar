// 깨진 주소·저장소 막힘·해외 시간대·입력 중 갱신·장중 끊김에도 화면이 멀쩡한지(12-22 버그 점검). 시세는 모두 가짜
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve, replay, loadIndex } from "./server.mjs";

const IX = loadIndex();
let S, browser;
before(async () => { S = serve(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); S?.close(); });

async function open({ hash = "", note = "kr", tz = "Asia/Seoul", at = IX.at, init, route } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", locale: "ko-KR", timezoneId: tz });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message || e)));
  await page.clock.install({ time: at });
  await replay(page, IX);
  if (route) await route(page);
  await page.goto(`${S.base}/?splash=0&note=${note}${hash}`);
  await page.waitForTimeout(2500);
  return { ctx, page, errors };
}
const tabs = (page) => page.locator("#tabbar button[data-tab]").count();
const detail = (page) => page.evaluate(() => document.querySelector("#detail")?.innerText.trim().length || 0);

describe("열 때 멈추지 않기", () => {
  for (const hash of ["#%", "#news/2026-13-45"]) test(`주소 끝이 ${hash}`, async () => {
    const { ctx, page, errors } = await open({ hash });
    assert.deepEqual(errors, []); assert.equal(await tabs(page), 5); assert.ok(await detail(page) > 20);
    await ctx.close();
  });
  test("브라우저 저장소가 막혀 있어도", async () => {
    const { ctx, page, errors } = await open({ init: () => Object.defineProperty(window, "localStorage", { get() { throw new DOMException("blocked", "SecurityError"); } }) });
    assert.deepEqual(errors, []); assert.equal(await tabs(page), 5); assert.ok(await detail(page) > 20);
    await ctx.close();
  });
  test("뉴욕에서 열어도 오늘은 한국 날짜", async () => {
    const at = new Date("2026-12-21T08:00:00+09:00").getTime();
    const { ctx, page } = await open({ tz: "America/New_York", at });
    assert.equal(await page.evaluate(() => window.dsToday()), "2026-12-21");
    await ctx.close();
  });
});

test("미장노트: 숫자를 넣는 중에 시세가 새로 와도 안 지워짐", async () => {
  const { ctx, page } = await open({ note: "us" });
  await page.click('#tabbar button[data-tab="index"]'); await page.waitForTimeout(500);
  const kept = await page.evaluate(() => {
    const i = [...document.querySelectorAll('#usnote input[type="number"]')].find((x) => x.offsetParent) || document.querySelector('#usnote input[type="number"]');
    if (!i) return "칸 없음";
    i.focus(); i.value = "123"; window.dispatchEvent(new Event("market-data"));
    return document.activeElement === i && i.isConnected ? i.value : "지워짐";
  });
  assert.equal(kept, "123");
  await ctx.close();
});

// 장중 11:00. 처음 두 번은 받고 그 뒤 1분은 통째로 끊김
test("실시간 주도테마: 1분 끊겨도 어제 화면으로 안 튀고 그대로", async () => {
  const DAY = "2026-12-18", OLD = "2026-12-17", at = new Date(`${DAY}T11:00:30+09:00`).getTime();
  const row = (i, rate, amt) => [`9${String(i).padStart(5, "0")}`, `가짜종목${i}`, rate, amt, rate + 1, 1, 0, 1000];
  const file = (date, t, n) => ({ date, source: "kis volume-rank", unit: "억", snaps: ["10:30", t].map((x) => ({ t: x, s: [row(n, 12, 3000), row(n + 1, 9, 2000)], up: [], dn: [], view: Array.from({ length: 20 }, (_, i) => row(n + i, 5, 900)) })) });
  const group = (n, name) => ({ groups: [{ name, w: "가짜 재료", stocks: [`가짜종목${n}`, `가짜종목${n + 1}`] }] });
  const MD = {
    "intraday/kis-latest.json": file(DAY, "11:00", 1), "intraday/kis-tail.json": file(DAY, "11:00", 1), "intraday/latest.json": file(DAY, "11:00", 1),
    [`intraday/radar-group-${DAY}.json`]: group(1, "로봇"), [`intraday/kis-${OLD}.json`]: file(OLD, "15:30", 50), [`intraday/radar-group-${OLD}.json`]: group(50, "보안"),
  };
  const stub = `(() => { const get = (p) => { const v = !window.__DOWN && window.__MD[p]; return v ? Promise.resolve(JSON.parse(JSON.stringify(v))) : Promise.reject(new Error("x")); };
    window.dsHead = window.dsMoversSha = () => Promise.resolve("stub"); window.dsFile = (b, p) => (b === "movers-data" ? get(p) : Promise.reject(new Error("404"))); window.dsMovers = get;
    window.dsList = (d) => Promise.resolve(Object.keys(window.__MD).map((k) => k.slice(d.length + 1))); })();`;
  const { ctx, page } = await open({ at, route: async (p) => { await p.addInitScript((m) => { window.__MD = m; }, MD); await p.route(/\/relay\.js/, (r) => r.fulfill({ contentType: "text/javascript", body: stub })); } });
  await page.click('#tabbar button[data-tab="leaders"]'); await page.waitForTimeout(2500);
  const cards = () => page.$$eval("#rdLive .rd-card", (c) => c.map((x) => x.dataset.th));
  const a = await cards();
  assert.ok(a.includes("로봇"), `처음 카드 ${a}`);
  await page.evaluate(() => { window.__DOWN = true; });
  await page.clock.runFor(61000); await page.waitForTimeout(1200);
  assert.deepEqual(await cards(), a);
  await ctx.close();
});
