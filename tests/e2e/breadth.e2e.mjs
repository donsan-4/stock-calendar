// 1분시황 '시장 체력(20일선 위 종목 비율)'(비율과 수, 12-26): 자세히를 펼치면 시장 필터 바로 아래, 좁은 폰에서도 안 넘침, 자료가 없으면 줄도 없음
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve, replay, loadIndex } from "./server.mjs";

const IX = loadIndex();
let S, browser;
before(async () => { S = serve(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); S?.close(); });

const B = { d: "2026-12-24", nx: 1, kospi: { p: 72.6, up: 568, n: 782, chg: -3.7 }, kosdaq: { p: 46.5, up: 786, n: 1691, chg: 6.4 } };
async function open(width, breadth, down = false) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul", deviceScaleFactor: process.env.SHOT ? 2 : 1, colorScheme: process.env.DARK ? "dark" : "light" });
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message || e)));
  await page.clock.install({ time: IX.at });
  await replay(page, IX);
  await page.route(/market\.json/, async (route) => {
    const k = Object.keys(IX.files).find((x) => /\/market\.json/.test(x));
    const { readFileSync } = await import("node:fs");
    const j = JSON.parse(readFileSync(new URL(`./fixtures/${IX.files[k].file}`, import.meta.url), "utf8"));
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...j, ...(breadth ? { breadth } : {}), ...(down ? { filter: { ...j.filter, now: Object.fromEntries(Object.entries(j.filter.now).map(([k, v]) => [k, { ...v, gap: -11.3, state: "down" }])) } } : {}) }) });
  });
  await page.goto(`${S.base}/?splash=0&note=kr`);
  await page.waitForSelector("#brief .mx-rows", { timeout: 15000 });
  await page.waitForTimeout(2000);
  return { ctx, page, errors };
}

for (const w of [390, 360, 320]) test(`폭 ${w}: 시장 필터 아래에 뜨고 안 넘침`, async () => {
  const { ctx, page, errors } = await open(w, B);
  await page.click('#brief [data-fold="mx"]');
  const r = await page.evaluate(() => {
    const el = document.querySelector("#brief .mx-wd"), box = el.getBoundingClientRect();
    const rg = document.createRange(); rg.selectNodeContents(el.querySelector(".mx-k")); const lab = Math.max(...[...rg.getClientRects()].map((q) => q.right)), val = el.querySelector(".mx-v").getBoundingClientRect().left;
    return { hit: lab > val + 0.5, t: el.innerText.replace(/\s+/g, " "), prev: el.previousElementSibling?.innerText || "", over: [...el.querySelectorAll("*")].some((e) => e.getBoundingClientRect().right > box.right + 0.5), neg: [...el.querySelectorAll(".neg")].map((e) => e.innerText) };
  });
  if (process.env.SHOT) await page.locator("#brief .mx").screenshot({ path: `${process.env.SHOT}/${w}.png` });
  assert.match(r.t, /시장 체력 \(20일선 위 종목 비율\).*코스피 73%\s*▼4\s*568개.*코스닥 47%\s*▲6\s*786개.*넥장 종가/);
  assert.match(r.prev, /시장 필터/);
  assert.equal(r.over, false, "칸 밖으로 넘침");
  assert.equal(r.hit, false, "라벨과 값이 겹침");
  assert.equal(r.neg.length, 1); assert.match(r.neg[0], /코스닥/);
  assert.deepEqual(errors, []);
  await ctx.close();
});
test("자료가 없으면 줄이 안 생김", async () => {
  const { ctx, page, errors } = await open(390, null);
  assert.equal(await page.locator("#brief .mx-wd").count(), 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});
// 12-30 전체점검: 코스피 20일선 이탈 줄이 뜬 날 '돈산 원칙' 글이 칸을 밀어 폰 화면이 461px 로 넓어지고 아래 탭이 화면 밖으로 나감
for (const w of [430, 390, 360, 320]) test(`폭 ${w}: 20일선 이탈 줄이 떠도 화면이 옆으로 안 넘침`, async () => {
  const { ctx, page } = await open(w, B, true);
  const chk = () => page.evaluate(() => ({ iw: innerWidth, sw: document.documentElement.scrollWidth, tab: Math.round(document.querySelector('#tabbar [data-tab="events"]').getBoundingClientRect().right) }));
  await page.waitForSelector("#brief .rk-p", { state: "attached" });
  if (process.env.SHOT) await page.locator("#brief .mx").screenshot({ path: `${process.env.SHOT}/down-${w}.png` });
  for (const step of ["접힘", "펼침"]) {
    const r = await chk();
    assert.ok(r.iw <= w && r.sw <= w && r.tab <= w, `${step} ${JSON.stringify(r)}`);
    if (step === "접힘") await page.click('#brief [data-fold="mx"]');
  }
  if (process.env.SHOT) await page.locator("#brief .mx").screenshot({ path: `${process.env.SHOT}/down-${w}-open.png` });
  await ctx.close();
});
