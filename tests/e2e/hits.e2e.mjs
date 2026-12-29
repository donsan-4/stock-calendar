// 무엇을 눌렀나 세기(hits.js): 자리·종목·테마·이슈 이름이 방문당 한 번 가는지, 나중에 그린 버튼도 세는지, 검색창에 친 글자는 안 가는지
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve, replay, loadIndex } from "./server.mjs";

const IX = loadIndex();
let S, browser;
before(async () => { S = serve(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); S?.close(); });
async function open(path, at = IX.at, extra) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const page = await ctx.newPage(), errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  await page.clock.install({ time: new Date(at) });
  await replay(page, IX);
  // 방문 통계 스크립트 흉내: 보낸 것을 모으고, 진짜처럼 처음 한 번만 data-goatcounter-click 을 닮
  await page.route(/gc\.zgo\.at/, (r) => r.fulfill({ contentType: "text/javascript", body: `window.goatcounter=window.goatcounter||{};window.GC=[];goatcounter.count=(v)=>GC.push(v.path);
    addEventListener("load",()=>document.querySelectorAll("[data-goatcounter-click]").forEach((e)=>{e.dataset.goatcounterBound="true";e.addEventListener("click",()=>GC.push(e.dataset.goatcounterClick))}));` }));
  await extra?.(page);
  await page.addInitScript(() => addEventListener("click", (e) => { if (e.target.closest?.("a")) e.preventDefault(); })); // 바깥으로 나가지 않게
  await page.goto(`${S.base}/${path}`);
  return { page, errs, ctx, gc: (re) => page.evaluate((s) => window.GC.filter((p) => new RegExp(s).test(p)), re.source) };
}
const click = (page, sel) => page.locator(sel).first().evaluate((e) => e.click());

test("메인: 누른 자리와 종목·테마 이름, 같은 것은 한 번만", async () => {
  const { page, errs, ctx, gc } = await open("?splash=0&note=kr");
  await page.locator('#tabbar button[data-tab="leaders"]').click();
  await page.waitForSelector("#viewRank a.vr-stk"); await page.waitForSelector("#rdLive .rd-card a.stk"); await page.waitForSelector("#detail > .td-chip");
  const n = (await page.locator("#viewRank a.vr-stk").first().textContent()).trim();
  await click(page, "#viewRank a.vr-stk"); await click(page, "#viewRank a.vr-stk");
  assert.deepEqual(await gc(/^hit-viewrank-stock$/), ["hit-viewrank-stock"]); assert.deepEqual(await gc(/^stock-/), [`stock-${n}`]);
  const th = await page.locator("#viewRank [data-vrpick]").first().getAttribute("data-vrpick");
  await click(page, "#viewRank [data-vrpick]"); assert.ok((await gc(/^theme-/)).includes(`theme-${th}`));
  await click(page, "#rdLive .rd-card a.stk"); assert.equal((await gc(/^hit-radar-stock$/)).length, 1);
  await click(page, "#detail > .td-chip"); assert.deepEqual(await gc(/^leaders-themes$/), ["leaders-themes"], "나중에 그린 버튼을 안 셈");
  await page.locator('#tabbar button[data-tab="news"]').click(); await page.waitForSelector(".pm-news a");
  await click(page, ".pm-news a"); assert.equal((await gc(/^hit-news-link$/)).length, 1);
  await click(page, ".tg-mini"); assert.equal((await gc(/^out-telegram-m$/)).length, 1, "원래 세던 버튼을 두 번 셈");
  assert.deepEqual(errs, []); await ctx.close();
});
test("테마사전: 고른 이름만 세고 친 글자는 안 보냄", async () => {
  const { page, errs, ctx, gc } = await open("themes.html");
  await page.fill("#tdQ", "로보"); await page.waitForSelector("#tdSug button"); const n = await page.locator("#tdSug button").first().getAttribute("data-n");
  await click(page, "#tdSug button");
  assert.ok((await gc(/^(theme|stock)-/)).some((p) => p.endsWith(`-${n}`))); assert.ok(!(await gc(/./)).some((p) => /-로보$/.test(p)));
  await page.clock.runFor(11000); assert.deepEqual(await gc(/^stay-page-/), ["stay-page-themes-10s"]);
  assert.deepEqual(errs, []); await ctx.close();
});
test("지금 이슈: 펼친 이슈 제목을 셈(접을 때는 아님)", async () => {
  const T = Date.parse("2026-12-29T10:00:00+09:00"), it = (i) => ({ id: `i${i}`, r: `짧은 ${i}`, t: `이슈 제목 ${i}`, w: "설명", th: "로봇", s: ["가나다"], c: 9, m: 0, n: [["기사", "연합뉴스", T, "https://www.yna.co.kr/1"]] });
  const { page, errs, ctx, gc } = await open("issues.html", T, async (p) => {
    await p.addInitScript(() => localStorage.setItem("ds:issue", "1"));
    await p.route(/issue-data/, (r) => r.fulfill({ json: { t: T, at: T, win: 2, items: [1, 2, 3].map(it) } }));
  });
  await page.waitForSelector(".is-row");
  await click(page, ".is-ft"); await click(page, ".is-ft"); await click(page, ".is-op a"); await click(page, ".is-st a");
  assert.deepEqual(await gc(/^issue-/), ["issue-이슈 제목 1"]); assert.deepEqual(await gc(/^hit-issues-/), ["hit-issues-btn", "hit-issues-link", "hit-issues-stock"]);
  assert.deepEqual(await gc(/^stock-/), ["stock-가나다"]); assert.deepEqual(errs, []); await ctx.close();
});
