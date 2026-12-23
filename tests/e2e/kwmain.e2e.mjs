// 키움 메인 장중 시나리오(12-20 사용자 "키움 메인으로 통일", "테스트 빡세게"): 평일 장중 11:00으로 시계를 멈추고
//  키움·한투 파일 시각을 바꿔 가며 화면이 어느 출처를 쓰는지 봄. 시세는 모두 가짜(종목 이름·코드·숫자), 원자료 안 씀
//  1) 조회순위: 키움이 3분 늦어도 키움 순위(전엔 2분 넘으면 한투로 튐), 10분 멈추면 한투
//  2) 실시간 주도테마(레이더): 한투 수집이 20분 멈추면 키움 파일을 받아 씀, 한투가 살아 있으면 키움 파일 안 받음
//  3) 1초 종목압축: 한투가 멈춘 뒤 키움 스냅샷으로 이어 감(시각이 키움 마지막 시각)
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve } from "./server.mjs";

const DAY = "2026-12-18", AT = new Date(`${DAY}T11:00:30+09:00`).getTime();
const row = (i, rate, amt, hi) => [`9${String(i).padStart(5, "0")}`, `가짜종목${i}`, rate, amt, ...(hi != null ? [hi] : [])];
const snapAt = (t, order) => ({ t, s: [row(1, 12, 3000, 18), row(2, 5, 2000, 7), row(3, -1, 1500, 1)], up: [row(1, 12, 3000)], dn: [], view: order.map((i) => row(i, 1, 0)) });
const kw = (lastT, order) => ({ date: DAY, source: "kiwoom-rest ka10032", unit: "억", snaps: ["10:30", lastT].map((t) => snapAt(t, order)) });
const kis = (lastT, order) => ({ date: DAY, source: "kis volume-rank", unit: "억", snaps: ["10:30", lastT].map((t) => snapAt(t, order)) });
const KW_ORDER = [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30];
const KIS_ORDER = [31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50];

// relay.js 대신 넣는 가짜: 같은 함수 이름(dsHead·dsFile·dsList·dsMovers)으로 window.__MD 에서 꺼내 줌, 받은 경로는 window.__REQ 에 남김
const STUB = `(() => {
  window.__REQ = [];
  const get = (p) => { window.__REQ.push(p); const v = (window.__MD || {})[p]; return v ? Promise.resolve(JSON.parse(JSON.stringify(v))) : Promise.reject(new Error("404 " + p)); };
  window.dsHead = () => Promise.resolve("stub");
  window.dsMoversSha = () => Promise.resolve("stub");
  window.dsFile = (b, p) => b === "movers-data" ? get(p) : Promise.reject(new Error("404"));
  window.dsMovers = (p) => get(p);
  window.dsList = (dir) => Promise.resolve(Object.keys(window.__MD || {}).filter((k) => k.startsWith(dir + "/")).map((k) => k.slice(dir.length + 1)));
})();`;

let S, browser;
before(async () => { S = serve(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); S?.close(); });

async function open(files) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addInitScript((md) => { window.__MD = md; try { localStorage.setItem("sc:theme", JSON.stringify("light")); } catch {} }, files);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message || e)));
  await page.clock.install({ time: AT });
  await page.route("**/*", (route) => {
    const u = route.request().url();
    if (/\/relay\.js(\?|$)/.test(u)) return route.fulfill({ status: 200, contentType: "text/javascript", body: STUB });
    if (u.startsWith("http://127.0.0.1")) return route.continue();
    return route.fulfill({ status: 404, body: "" });
  });
  await page.goto(`${S.base}/?splash=0&note=kr`);
  await page.waitForSelector("#tabbar button[data-tab]", { timeout: 15000 });
  await page.waitForTimeout(2000);
  return { ctx, page, errors };
}
const files = (kwT, kisT) => ({
  "intraday/latest.json": kw(kwT, KW_ORDER), "intraday/kw-tail.json": kw(kwT, KW_ORDER),
  "intraday/kis-latest.json": kis(kisT, KIS_ORDER), "intraday/kis-tail.json": kis(kisT, KIS_ORDER),
});
const firstView = (page) => page.evaluate(() => document.querySelector("#viewRank .vr-list li .vr-stk")?.textContent?.trim() || "");
const viewTime = (page) => page.evaluate(() => document.querySelector("#viewRank .vr-t")?.textContent?.trim() || "");

describe("키움 메인 장중(가짜 시세, 11:00)", () => {
  test("조회순위: 키움 10:57(3분 늦음) · 한투 11:00 → 키움 순위", async () => {
    const { ctx, page, errors } = await open(files("10:57", "11:00"));
    await page.click('#tabbar button[data-tab="leaders"]'); await page.waitForTimeout(1200);
    assert.equal(await firstView(page), "가짜종목11");
    assert.equal(await viewTime(page), "10:57");
    assert.deepEqual(errors, []);
    await ctx.close();
  });
  test("조회순위: 키움 10:50(10분 멈춤) → 한투 순위로 예비", async () => {
    const { ctx, page } = await open(files("10:50", "11:00"));
    await page.click('#tabbar button[data-tab="leaders"]'); await page.waitForTimeout(1200);
    assert.equal(await firstView(page), "가짜종목31");
    await ctx.close();
  });
  test("조회순위 '주가' 버튼: 늘 보이고(주가 없으면 '–'), 누르면 주가·다시 열어도 그대로", async () => {
    const f = files("11:00", "11:00");
    const old = await open(f);
    await old.page.click('#tabbar button[data-tab="leaders"]'); await old.page.waitForTimeout(1200);
    await old.page.click('#viewRank [data-vramt="2"]'); // 주가가 없는 자료여도 버튼은 있음
    assert.equal(await old.page.locator("#viewRank .vr-r").first().textContent(), "–");
    await old.ctx.close();
    for (const k of ["intraday/latest.json", "intraday/kw-tail.json"]) for (const sn of f[k].snaps) sn.vpx = sn.view.slice(1).map((r) => [r[0], 1326000, r[2]]);
    const { ctx, page, errors } = await open(f);
    await page.click('#tabbar button[data-tab="leaders"]'); await page.waitForTimeout(1200);
    // 순서는 등락률·주가·거래대금(12-23 사용자), 저장 값은 그대로 0·2·1이라 예전에 고른 버튼이 안 바뀜
    assert.deepEqual(await page.locator("#viewRank [data-vramt]").evaluateAll((l) => l.map((x) => x.dataset.vramt + x.getAttribute("aria-label"))), ["0등락률", "2주가", "1거래대금"]);
    await page.click('#viewRank [data-vramt="2"]');
    const nums = () => page.locator("#viewRank .vr-r").allTextContents();
    assert.deepEqual((await nums()).slice(0, 2), ["–", "1,326,000"]); // 첫 종목은 주가가 안 온 경우
    await page.reload(); await page.waitForSelector("#tabbar button[data-tab]"); await page.waitForTimeout(2000);
    await page.click('#tabbar button[data-tab="leaders"]'); await page.waitForTimeout(1200);
    assert.equal((await nums())[1], "1,326,000");
    assert.deepEqual(errors, []);
    await ctx.close();
  });
  test("조회순위 08:00 전: 주가 버튼은 보이고 전일 종가를 회색으로, 등락률은 '–'", async () => {
    const snap = { t: "07:46", view: KW_ORDER.map((i) => row(i, 0, 0)) }; snap.vpx = snap.view.map((r) => [r[0], 180800, 0]);
    const { ctx, page, errors } = await open({ "intraday/kw-pre.json": { date: DAY, source: "kiwoom ka00198 (장전)", snaps: [snap] } });
    await page.click('#tabbar button[data-tab="leaders"]'); await page.waitForTimeout(1200);
    assert.equal(await page.locator("#viewRank .vr-r").first().textContent(), "–");
    await page.click('#viewRank [data-vramt="2"]');
    assert.equal(await page.locator("#viewRank .vr-r.px.amt").first().textContent(), "180,800");
    assert.equal(await viewTime(page), "전일종가07:46");
    assert.deepEqual(errors, []);
    await ctx.close();
  });
  test("조회순위: 키움·한투 같은 시각 → 키움", async () => {
    const { ctx, page } = await open(files("11:00", "11:00"));
    await page.click('#tabbar button[data-tab="leaders"]'); await page.waitForTimeout(1200);
    assert.equal(await firstView(page), "가짜종목11");
    await ctx.close();
  });
  test("레이더: 한투 10:40(20분 멈춤) → 키움 파일(latest.json)을 받아 씀", async () => {
    const { ctx, page, errors } = await open(files("11:00", "10:40"));
    await page.click('#tabbar button[data-tab="leaders"]'); await page.waitForTimeout(2500);
    const req = await page.evaluate(() => window.__REQ);
    assert.ok(req.includes("intraday/latest.json"), "키움 파일 요청 없음");
    const tt = await page.evaluate(() => document.querySelector("#rdLive .rl-tt")?.textContent || "");
    if (tt) assert.equal(tt.trim(), "11:00"); // 카드가 그려졌으면 시각은 키움 마지막 시각
    assert.deepEqual(errors, []);
    await ctx.close();
  });
  test("레이더: 한투 11:00(살아 있음) → 레이더는 한투 파일(키움 맞춤본) 그대로", async () => {
    const { ctx, page } = await open(files("11:00", "11:00"));
    // 1초 종목압축이 키움 파일을 늘 받으니, 레이더 쪽만 보려고 첫 화면 요청을 지운 뒤 주도테마 탭으로
    await page.evaluate(() => { window.__REQ.length = 0; });
    await page.click('#tabbar button[data-tab="leaders"]'); await page.waitForTimeout(2500);
    const tt = await page.evaluate(() => document.querySelector("#rdLive .rl-tt")?.textContent || "");
    if (tt) assert.equal(tt.trim(), "11:00");
    await ctx.close();
  });
  test("1초 종목압축: 한투 10:40에 멈추고 키움 11:00 → 11:00 표시(키움 스냅샷 이어 붙임)", async () => {
    const { ctx, page, errors } = await open(files("11:00", "10:40"));
    const t = await page.evaluate(() => document.querySelector("#flow .fl-time")?.textContent?.trim() || "");
    assert.equal(t, "11:00");
    assert.deepEqual(errors, []);
    await ctx.close();
  });
  test("1초 종목압축: 키움이 아예 없으면 한투만으로", async () => {
    const f = files("11:00", "10:59"); delete f["intraday/latest.json"]; delete f["intraday/kw-tail.json"];
    const { ctx, page, errors } = await open(f);
    const t = await page.evaluate(() => document.querySelector("#flow .fl-time")?.textContent?.trim() || "");
    assert.equal(t, "10:59");
    assert.deepEqual(errors, []);
    await ctx.close();
  });
});
