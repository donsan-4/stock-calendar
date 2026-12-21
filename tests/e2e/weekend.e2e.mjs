// 주말 1분시황 '이번 주 주도테마'(월~금 버튼): 토·일에 나오고, 금요일에 켜 둔 앱을 주말에 다시 봐도 나와야 함
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve, replay, loadIndex } from "./server.mjs";

const IX = loadIndex();
let S, browser;
before(async () => { S = serve(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); S?.close(); });

async function open(at) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const page = await ctx.newPage();
  await page.clock.install({ time: new Date(at) });
  await replay(page, IX);
  await page.goto(`${S.base}/?splash=0&note=kr`);
  await page.waitForSelector("#lesson .ls-acts", { timeout: 15000 });
  return { ctx, page };
}

for (const [n, at] of [["토요일", "2026-12-19T12:00:00+09:00"], ["일요일", "2026-12-20T23:00:00+09:00"]]) {
  test(`${n}: 월~금 버튼이 나오고 누르면 그날 주도테마`, async () => {
    const { ctx, page } = await open(at);
    const days = page.locator(".ls-week [data-wkday]");
    assert.deepEqual(await days.evaluateAll((b) => b.map((x) => x.dataset.wkday)), ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]);
    for (let i = 0; i < 5; i++) {
      await days.nth(i).click();
      assert.equal(await days.nth(i).getAttribute("aria-pressed"), "true");
      const want = await days.nth(i).evaluate((b) => window.LEADERS[b.dataset.wkday].sectors.map((s) => s.name));
      assert.deepEqual(await page.locator(".ls-wkday .ls-wd-h b").allTextContents(), want);
      assert.ok((await page.locator(".ls-wkday li").count()) > 0, "주도주 없음");
    }
    await ctx.close();
  });
}

test("금요일에 켜 둔 앱을 토요일에 다시 보면 새로 불러와서 나옴", async () => {
  const { ctx, page } = await open("2026-12-18T20:00:00+09:00");
  assert.equal(await page.locator(".ls-week").count(), 0, "평일인데 나옴");
  await page.clock.setSystemTime(new Date("2026-12-19T12:00:00+09:00"));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForSelector(".ls-week [data-wkday]", { timeout: 10000 });
  await ctx.close();
});

test("같은 날 다시 보면 새로 불러오지 않음", async () => {
  const { ctx, page } = await open("2026-12-18T17:00:00+09:00");
  await page.evaluate(() => { window.__same = 1; });
  await page.clock.setSystemTime(new Date("2026-12-18T20:00:00+09:00"));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => window.__same), 1);
  await ctx.close();
});
