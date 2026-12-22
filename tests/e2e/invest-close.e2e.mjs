// 지수·수급: 시각별 누적 표 — 장중엔 맨 위 순매수와 같은 줄을 빼고, 장이 끝나면 15시 30분 줄이 13시와 NXT 사이에 남음(12-22 사용자)
//  숫자는 모두 가짜
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve } from "./server.mjs";

const DAY = "2026-12-22";
const NET = { "09:00": [100, -90, -10], "10:00": [1000, -900, -100], "13:00": [3000, -2500, -500], "15:30": [3500, -3600, 50], "20:00": [3400, -3650, 200] };
const snap = (t) => { const [p, f, o] = NET[t], w = (n) => [5000, 5000 + n, n]; const v = { p: w(p), f: w(f), o: w(o) }; return { t, idx: { KOSPI: [4000, -1, -40], KOSDAQ: [900, -1, -9] }, inv: { KOSPI: v, KOSDAQ: v } }; };
let S, browser;
before(async () => { S = serve(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); S?.close(); });

async function table(times, now, nxt) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 900 }, serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message || e)));
  await page.clock.install({ time: new Date(`${DAY}T${now}:40+09:00`).getTime() });
  await page.route("**/*", (r) => (r.request().url().startsWith("http://127.0.0.1") ? r.continue() : r.fulfill({ status: 404, body: "" })));
  await page.goto(`${S.base}/?splash=0&note=kr`);
  await page.click('#tabbar button[data-tab="index"]');
  const kw = { date: DAY, made: now, snaps: times.concat(nxt ? ["20:00"] : []).map((t) => ({ t, u: { KOSPI: NET[t], KOSDAQ: NET[t] } })) };
  await page.evaluate(([d, k]) => { window.dsMovers = () => Promise.resolve(k); window.dispatchEvent(new CustomEvent("kis-data", { detail: d })); }, [{ date: DAY, snaps: times.map(snap) }, kw]);
  await page.waitForFunction(() => document.querySelector("#ix .ix-more summary")?.textContent.includes("KRX"));
  const out = await page.$$eval("#ix .ix-cpg .ix-r", (rs) => rs.map((r) => [r.querySelector("span").textContent, ...[...r.querySelectorAll("b")].map((b) => b.textContent)]));
  if (process.env.SHOT) await page.locator("#ix .ix-cpg").locator("..").screenshot({ path: `${process.env.SHOT}-${now.replace(":", "")}.png` });
  await ctx.close();
  assert.deepEqual(errors, []);
  return out;
}

test("장 끝난 뒤: 13시와 NXT 사이에 15시 30분 줄, ▲▼는 바로 윗줄 대비", async () => {
  const t = await table(["09:00", "10:00", "13:00", "15:30"], "23:06", true);
  assert.deepEqual(t.map((r) => r[0]), ["10시까지", "13시까지", "15시 30분까지", "NXT 20:00"]);
  assert.deepEqual(t[2].slice(1), ["+3,500▲500", "−3,600▼1,100", "+50▲550"]);
  assert.deepEqual(t[3].slice(1), ["+3,400▼100", "−3,650▼50", "+200▲150"]);
});

test("장중: 맨 위 순매수와 같은 숫자가 되는 줄은 그대로 뺌", async () => {
  const t = await table(["09:00", "10:00", "13:00"], "13:00", false);
  assert.deepEqual(t.map((r) => r[0]), ["10시까지"]);
});
