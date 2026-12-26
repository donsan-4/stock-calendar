// 국장 휴장일(12-25 사용자 "휴장이라 해줘"): 휴장일에도 수집이 돌아 직전 거래일 시세가 오늘 날짜로 쌓임 → '장중' 대신 '휴장'. 시세는 모두 가짜
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve } from "./server.mjs";

const row = (i, rate, amt, hi) => [`9${String(i).padStart(5, "0")}`, `가짜종목${i}`, rate, amt, hi];
const S0 = [row(1, 22, 8500, 29), row(2, 13, 9100, 18), row(3, 16, 1700, 18), row(4, 3, 1200, 5)];
const file = (date, ts) => ({ date, source: "키움", unit: "억", snaps: ts.map((t) => ({ t, s: S0, up: S0, dn: [], view: S0 })) });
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

async function look(now, date, ts) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const f = file(date, ts), md = { "intraday/latest.json": f, "intraday/kis-latest.json": f, [`intraday/${date}.json`]: f, "intraday/2026-12-24.json": file("2026-12-24", ["09:20", "12:00", "15:30"]) };
  await ctx.addInitScript((m) => { window.__MD = m; }, md);
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message || e)));
  await page.clock.install({ time: new Date(`${now}:30+09:00`).getTime() });
  await page.route("**/*", (r) => {
    const u = r.request().url();
    if (/\/relay\.js(\?|$)/.test(u)) return r.fulfill({ status: 200, contentType: "text/javascript", body: STUB });
    return u.startsWith("http://127.0.0.1") ? r.continue() : r.fulfill({ status: 404, body: "" });
  });
  await page.goto(`${S.base}/?splash=0&note=kr`);
  const at = async (tab, sel) => { await page.click(`#tabbar button[data-tab="${tab}"]`); await page.waitForSelector(sel, { timeout: 15000 }); if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/${now.slice(0, 10)}-${tab}.png` }); };
  const out = {};
  await at("brief", "#flow .fl-st");
  Object.assign(out, await page.evaluate(() => ({ st: document.querySelector("#flow .fl-st").textContent, time: document.querySelector("#flow .fl-time").textContent.trim(), flowDot: !!document.querySelector("#flow .fl-live"), stale: !!document.querySelector("#flow .fl-stale") })));
  await at("leaders", "#viewRank .vr-t");
  await page.waitForSelector(".rl-tt", { timeout: 15000 });
  await page.waitForFunction(() => document.querySelector("#rcDate")?.value && document.getElementById("rcClk")?.textContent, null, { timeout: 15000 });
  Object.assign(out, await page.evaluate(() => ({ vr: document.querySelector("#viewRank .vr-t").textContent, vrDot: !!document.querySelector("#viewRank .fl-live"), rl: document.querySelector(".rl-tt").textContent, rlDot: !document.querySelector(".rl-dot").hidden, race: document.getElementById("rcDate").value })));
  await ctx.close();
  assert.deepEqual(errors, []);
  return out;
}
test("휴장일 장중 시각: 오늘 날짜로 쌓인 파일이어도 '휴장'과 직전 거래일", async () => {
  const o = await look("2026-12-25T09:27", "2026-12-25", ["09:20", "09:27"]);
  assert.deepEqual(o, { st: "휴장", time: "12.24(목)", flowDot: false, stale: false, vr: "휴장12.24", vrDot: false, rl: o.rl, rlDot: false, race: "2026-12-24" });
  assert.match(o.rl, /^휴장12\.24/);
});
test("거래일 장중은 그대로 '장중'과 시각, 실시간 점", async () => {
  const o = await look("2026-12-28T09:27", "2026-12-28", ["09:20", "09:27"]);
  assert.deepEqual(o, { st: "장중", time: "09:27", flowDot: true, stale: false, vr: "09:27", vrDot: true, rl: "09:27", rlDot: true, race: "2026-12-28" });
});

// 당일뉴스 자료는 자동 작업이 계속 바꾸므로, 토요일 뉴스가 올라오기 전(sat=false)과 뒤(sat=true)를 자료에서 직접 만들어 둘 다 봄
for (const sat of [false, true]) test(`성탄절 다음 날(토, 토요일 당일뉴스 ${sat ? "있음" : "없음"}): 시황 디테일은 12.24, 당일뉴스에서 주도테마로 가도 마지막 장마감이 보임`, async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const page = await ctx.newPage(), errors = [], miss = [];
  page.on("pageerror", (e) => errors.push(String(e.message || e)));
  await page.clock.install({ time: new Date("2026-12-26T13:20:00+09:00").getTime() });
  await page.route("**/*", (r) => {
    const u = r.request().url();
    if (/\/relay\.js(\?|$)/.test(u)) return r.fulfill({ status: 200, contentType: "text/javascript", body: STUB.replace("window.dsMovers = (p) => get(p);", "window.dsMovers = (p) => { (window.__ask ||= []).push(p); return get(p); };") });
    return u.startsWith("http://127.0.0.1") ? r.continue() : r.fulfill({ status: 404, body: "" });
  });
  await page.route(/\/data\/autonews\.js(\?|$)/, async (r) => {
    const res = await r.fetch(), d = '"2026-12-26"';
    return r.fulfill({ response: res, body: await res.text() + (sat ? `\n;window.AUTONEWS[${d}] ||= window.AUTONEWS["2026-12-25"];` : `\n;delete window.AUTONEWS[${d}];`) });
  });
  await page.goto(`${S.base}/?splash=0&note=kr`);
  // 뒤에 새 당일뉴스가 쌓여도 '성탄절이 마지막 뉴스 날'인 그날 화면이 되게 12-26 이후 자료는 화면이 알아서 안 씀(todayStr)
  await page.waitForSelector("#brief .br-date");
  assert.match(await page.textContent("#brief .br-date"), /12\.24\(목\)/);
  await page.click('#tabbar button[data-tab="news"]');
  assert.match(await page.textContent("#detail .d-head"), sat ? /12\.26\(토\)/ : /12\.25\(금\)\s*휴장일/);
  await page.click('#tabbar button[data-tab="leaders"]');
  await page.waitForTimeout(300);
  const d = await page.textContent("#detail");
  assert.match(d, /12\.24\(목\)/); assert.match(d, /아주IB투자/); assert.doesNotMatch(d, /leaders\.js|기록이 없는/);
  assert.deepEqual((await page.evaluate(() => window.__ask || [])).filter((p) => /movers\/.*2026-12-25/.test(p)), []);
  await ctx.close();
  assert.deepEqual(errors, []);
});
