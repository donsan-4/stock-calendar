// '지금 이슈'(12-29): 처음 온 방문자에게도 테마사전 위 한 줄과 전체 순위가 보이고, 자료가 오래되거나 없으면 줄이 없음
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve, replay, loadIndex } from "./server.mjs";

const IX = loadIndex(), AT = "2026-12-29T10:00:00+09:00", T = Date.parse(AT);
let S, browser;
before(async () => { S = serve(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); S?.close(); });

const item = (i, x = {}) => ({ id: `i${i}`, r: `이슈 ${i} 짧은 제목`, t: `이슈 ${i} 결과까지 적은 조금 긴 제목이에요`, w: "무슨 일인지 두 줄로 풀어 쓴 설명이에요. 시장에서는 이런 영향을 봐요.", th: "로봇", q: 1, s: ["가나다"], c: 20 - i, m: [0, 2, -1, "new"][i % 4], n: [[`기사 <b>${i}</b>`, "연합뉴스", T - 6e5, "https://www.yna.co.kr/1"], ["나쁜 주소", "x", T, "javascript:alert(1)"]], ...x });
async function open(path, { at = T - 6e4 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const page = await ctx.newPage(), errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  await page.clock.install({ time: new Date(AT) });
  await replay(page, IX);
  await page.route(/issue-data/, (r) => { return r.fulfill({ json: { t: T - 6e4, at, win: 2, items: Array.from({ length: 12 }, (_, i) => item(i + 1)) } }); });
  await page.goto(`${S.base}/${path}`);
  return { ctx, page, errs };
}
const leaders = async (page) => { await page.evaluate(() => (location.hash = "#leaders")); await page.locator('[data-section="leaders"]').locator("visible=true").first().click(); await page.waitForSelector("#detail > .td-chip"); };

test("처음 온 방문자: 테마사전 바로 위에서 이슈가 하나씩 넘어감", async () => {
  const { ctx, page, errs } = await open("?splash=0&note=kr");
  await leaders(page);
  await page.waitForSelector("#detail > .is-chip + .td-chip");
  const cur = () => page.locator(".is-it.on em").textContent();
  assert.equal(await page.locator(".is-it").count(), 10);
  const a = await cur(); await page.clock.runFor(3300); assert.notEqual(await cur(), a);
  assert.equal(await page.locator(".is-chip").count(), 1);
  assert.deepEqual(errs, []); await ctx.close();
});
test("묶은 지 오래되면 주도테마 탭에도 줄이 없음", async () => {
  const { ctx, page } = await open("?splash=0&note=kr", { at: T - 91 * 6e4 });
  await leaders(page); await page.clock.runFor(2000);
  assert.equal(await page.locator(".is-chip").count(), 0); await ctx.close();
});
test("전체 순위: 설명은 늘 보이고 기사는 눌러서, 좁은 화면에서도 안 넘침", async () => {
  const { ctx, page, errs } = await open("issues.html");
  await page.waitForSelector(".is-row");
  assert.equal(await page.locator(".is-row").count(), 12); assert.ok(await page.locator(".is-w").first().isVisible());
  const b = page.locator(".is-ft").first(), box = page.locator(".is-op").first();
  assert.ok(!(await box.isVisible())); await b.click(); assert.ok(await box.isVisible());
  assert.equal(await box.locator("a").nth(0).locator("b").count(), 0, "제목 속 태그가 살아 있음"); assert.equal(await box.locator("a").nth(1).getAttribute("href"), "#");
  for (const width of [320, 390, 1200]) { await page.setViewportSize({ width, height: 844 }); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px 넘침`); }
  assert.deepEqual(errs, []); await ctx.close();
});
test("묶은 지 90분이 넘으면 숨김", async () => {
  const { ctx, page } = await open("issues.html", { at: T - 91 * 6e4 });
  await page.waitForSelector("#isNone:not([hidden])"); assert.equal(await page.locator(".is-row:visible").count(), 0); await ctx.close();
});
