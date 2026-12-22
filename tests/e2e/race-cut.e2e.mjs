// 실시간 주도주: 돌파 알림 줄·경기 기록 글자가 좁은 폰에서 잘리지 않는지(12-22 사용자 캡처)
//  시세는 모두 가짜(종목 이름·코드·숫자)
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve } from "./server.mjs";

const DAY = "2026-12-21";
const NAMES = ["가짜상장주", "가짜에셋벤처투자", "가짜보안"];
const snap = (t, k) => ({ t, s: [["900001", NAMES[0], 150, 900 + k * 600, 208.2], ["900002", NAMES[1], 24, 800 + k * 610, 26.1], ["900003", NAMES[2], 21, 520 + k * 50, 23.1]] });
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

describe("실시간 주도주: 글자 잘림", () => {
  for (const width of [320, 360, 411]) test(`${width}px 폭에서 알림 줄·경기 기록이 끝까지 보임`, async () => {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul" });
    await ctx.addInitScript((f) => { window.__MD = { "intraday/latest.json": f, "intraday/kw-tail.json": f }; }, FILE);
    const page = await ctx.newPage();
    await page.clock.install({ time: new Date(`${DAY}T09:24:00+09:00`).getTime() });
    await page.route("**/*", (route) => {
      const u = route.request().url();
      if (/\/relay\.js(\?|$)/.test(u)) return route.fulfill({ status: 200, contentType: "text/javascript", body: STUB });
      return u.startsWith("http://127.0.0.1") ? route.continue() : route.fulfill({ status: 404, body: "" });
    });
    await page.goto(`${S.base}/race.html`);
    await page.waitForSelector("#rcToast.on");
    const r = await page.evaluate(() => {
      const t = document.getElementById("rcToast"), log = document.getElementById("rcLog"), right = log.getBoundingClientRect().right;
      return {
        toast: t.textContent, cut: t.scrollWidth - t.clientWidth,
        log: log.textContent,
        out: [...log.querySelectorAll(".ev, .ev *")].filter((e) => e.getBoundingClientRect().right > right + 0.5 || (e.className === "ev" && e.scrollWidth > e.clientWidth)).map((e) => e.textContent),
      };
    });
    assert.match(r.toast, /20%\+2,000억 돌파.*억$/);
    assert.ok(r.cut <= 0, `알림 줄이 ${r.cut}px 잘림: ${r.toast}`);
    assert.match(r.log, /20%\+2,000억 돌파/);
    assert.deepEqual(r.out, [], "경기 기록이 칸 밖으로 나감");
    await ctx.close();
  });
});
