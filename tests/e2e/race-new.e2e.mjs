// 실시간 주도주: 상장 첫날 종목은 1·2등 다툼·기록·테마 돈에서 빠지고 맨 아랫줄 '신규'로만(12-22 사용자 "빼는 게 낫겠다, 아니면 5~6등 끝자락에")
//  시세는 모두 가짜(종목 이름·코드·숫자)
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve } from "./server.mjs";

const DAY = "2026-12-21";
// [코드, 이름, 등락률, 대금, 고가] — 상장주는 등락률이 +25%까지 내려와도 고가(+208%)로 첫날임을 앎
const REG = ["가", "나", "다", "라", "마", "바"].map((n, i) => ["90001" + i, "가짜종목" + n, 20 - i, 1900 - i * 100, 21 - i]);
const snap = (t, k) => ({ t, s: [["900001", "가짜상장주", [150, 80, 25][k], 3000 + k * 900, 208.2], ...REG.map((r) => [r[0], r[1], r[2], r[3] + k * 60, r[4]])] });
const FILE = { date: DAY, source: "kiwoom-rest ka10032", unit: "억", snaps: ["09:05", "09:15", "09:23"].map(snap) };
const STUB = `(() => {
  const get = (p) => { const v = window.__MD[p]; return v ? Promise.resolve(JSON.parse(JSON.stringify(v))) : Promise.reject(new Error("404 " + p)); };
  window.dsHead = window.dsMoversSha = () => Promise.resolve("stub");
  window.dsFile = (b, p) => b === "movers-data" ? get(p) : Promise.reject(new Error("404"));
  window.dsMovers = get;
  window.dsList = () => Promise.resolve([]);
})();`;

let S, browser;
before(async () => { S = serve(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); S?.close(); });

describe("실시간 주도주: 상장 첫날 종목", () => {
  test("순위·기록·테마 돈에서 빠지고 5등 아래 '신규' 줄에만 보임", async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul" });
    await ctx.addInitScript((f) => { window.__MD = { "intraday/latest.json": f, "intraday/kw-tail.json": f }; }, FILE);
    const page = await ctx.newPage();
    await page.clock.install({ time: new Date(`${DAY}T09:24:00+09:00`).getTime() });
    await page.route("**/*", (route) => {
      const u = route.request().url();
      if (/\/relay\.js(\?|$)/.test(u)) return route.fulfill({ status: 200, contentType: "text/javascript", body: STUB });
      return u.startsWith("http://127.0.0.1") ? route.continue() : route.fulfill({ status: 404, body: "" });
    });
    await page.goto(`${S.base}/race.html`);
    await page.waitForSelector("#rcTrk .lane.new");
    const r = await page.evaluate(() => {
      const box = document.getElementById("rcTrk").getBoundingClientRect(), tx = (id) => document.getElementById(id).textContent;
      const lanes = [...document.querySelectorAll("#rcTrk .lane")].filter((l) => l.style.opacity !== "0").sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top));
      return {
        vs: tx("rcVs"), log: tx("rcLog"), theme: tx("rcThb"), toast: tx("rcToast"),
        lanes: lanes.map((l) => l.querySelector(".lrk").textContent + " " + l.querySelector(".pill").textContent),
        out: lanes.some((l) => l.querySelector(".pill").getBoundingClientRect().bottom > box.bottom + 0.5),
      };
    });
    assert.match(r.vs, /1등.*가짜종목가.*2등.*가짜종목나/s);
    for (const k of ["vs", "log", "theme", "toast"]) assert.doesNotMatch(r[k], /상장/, k);
    assert.equal(r.lanes.length, 6);
    assert.match(r.lanes[4], /^05 가짜종목마/);
    assert.match(r.lanes[5], /^신규 가짜상장주/);
    assert.equal(r.out, false, "신규 줄이 경기장 밖으로 나감");
    await ctx.close();
  });
});
