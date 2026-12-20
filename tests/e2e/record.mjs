// 녹화: 지금 실제 자료(중계 서버·GitHub 자료 브랜치)를 받아 tests/e2e/.raw/ 에 저장(저장소엔 안 올림)
//  node tests/e2e/record.mjs && node tests/e2e/make-fixtures.mjs   → 시세 원자료는 이름·코드를 가짜로 바꾸고 줄여서 fixtures/ 로   (네트워크 필요. 화면을 바꿨는데 E2E가 옛 자료 때문에 안 맞을 때만 다시 녹화)
//  녹화한 순간의 한국 시각을 index.json 에 남기고, E2E는 그 시각으로 시계를 고정해 돌림
import { chromium } from "playwright";
import { writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { serve, keyOf, isLive, saveFixture, RAW } from "./server.mjs";

rmSync(RAW, { recursive: true, force: true });
const S = serve();
const now = Date.now();
const index = { at: now, kst: new Date(now + 9 * 3600e3).toISOString().slice(0, 16), files: {} };
const browser = await chromium.launch();
const pending = [];
for (const vp of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
  for (const note of ["kr", "us"]) {
    const page = await browser.newPage({ viewport: vp, serviceWorkers: "block" });
    await page.clock.install({ time: now });
    page.on("response", (r) => {
      const u = r.url();
      if (!isLive(u) || index.files[keyOf(u)]) return;
      pending.push(r.body().then((b) => saveFixture(index, keyOf(u), r.status(), b, RAW)).catch(() => {}));
    });
    await page.goto(`${S.base}/?splash=0&note=${note}`, { waitUntil: "load" });
    await page.waitForTimeout(5000);
    for (const t of await page.$$eval("#tabbar button[data-tab]", (bs) => bs.filter((b) => b.offsetParent).map((b) => b.dataset.tab))) {
      await page.click(`#tabbar button[data-tab="${t}"]`).catch(() => {});
      await page.waitForTimeout(2000);
    }
    await page.close();
  }
}
await Promise.all(pending);
await browser.close();
S.close();
writeFileSync(join(RAW, "index.json"), JSON.stringify(index, null, 1));
console.log(`녹화 ${Object.keys(index.files).length}개 · 한국 ${index.kst}`);
