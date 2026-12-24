// 실시간 주도테마 되감기 막대가 08:00(NXT 프리)부터 시작하는지(12-24 사용자 "이거 8시부터 되게"). 시세는 모두 가짜
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve } from "./server.mjs";

const PREV = "2026-12-23", DAY = "2026-12-24";
const rows = (k) => [["900001", "가짜종목1", 3 + k, 300 * k], ["900002", "가짜종목2", 2 + k, 200 * k], ["900003", "가짜종목3", 1.5, 90 * k]];
const krx = (d) => ({ date: d, source: "kis volume-rank", unit: "억", snaps: ["09:00", "09:30", "10:00", "10:30"].map((t, i) => ({ t, s: rows(4 + i), up: [], dn: [], view: [] })) });
const pre = (d) => ({ date: d, market: "NXT 프리마켓", open: true, unit: "억", snaps: ["08:00", "08:20", "08:40", "08:54"].map((t, i) => ({ t, s: i ? rows(i) : [["900003", "가짜종목3", 1.5, 5]] })) });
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

async function open(md, url = "/?splash=0&note=kr") {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addInitScript((m) => { window.__MD = m; }, { "themes-auto.json": { 가짜종목1: { th: "로봇", fix: true }, 가짜종목2: { th: "로봇", fix: true } }, ...md });
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message || e)));
  await page.clock.install({ time: new Date(`${DAY}T10:30:40+09:00`).getTime() });
  await page.route("**/*", (route) => {
    const u = route.request().url();
    if (/\/relay\.js(\?|$)/.test(u)) return route.fulfill({ status: 200, contentType: "text/javascript", body: STUB });
    if (u.startsWith("http://127.0.0.1")) return route.continue();
    return route.fulfill({ status: 404, body: "" });
  });
  await page.goto(S.base + url);
  if (url.startsWith("/?")) {
    await page.waitForSelector("#tabbar button[data-tab]", { timeout: 15000 });
    await page.click('#tabbar button[data-tab="leaders"]');
    await page.waitForSelector("#rdLive .rl-at", { timeout: 15000 });
  }
  await page.waitForTimeout(800);
  return { ctx, page, errors };
}
const seek = async (page, i, sel = "#rdLive .rl-at") => { await page.evaluate(([v, q]) => { const s = document.querySelector(q); s.value = v; s.dispatchEvent(new Event("input", { bubbles: true })); }, [i, sel]); await page.waitForTimeout(300); };
const tt = (page) => page.locator("#rdLive .rl-tt").innerText();

describe("실시간 주도테마 되감기 08:00부터", () => {
  test("오늘: 왼쪽 끝 08:00, 09:00 눈금, 08시대는 NXT 표시와 카드, 끝은 지금", async () => {
    const { ctx, page, errors } = await open({ "intraday/kis-latest.json": krx(DAY), "intraday/kis-tail.json": krx(DAY), "intraday/kis-pre.json": pre(DAY) });
    assert.equal(await page.locator("#rdLive .rl-t0").innerText(), "08:00");
    assert.match(await tt(page), /^10:30$/);
    assert.equal(await page.locator("#rdLive .rl-tk button").first().innerText(), "09:00");
    const mid = await page.evaluate(() => ["#rdLive .rl-t0", "#rdLive .rl-at", "#rdLive .rl-play"].map((q) => { const b = document.querySelector(q).getBoundingClientRect(); return b.top + b.height / 2; }));
    assert.ok(Math.max(...mid) - Math.min(...mid) <= 1, `시각·막대·버튼 수평이 안 맞음 ${mid}`);
    await seek(page, 500);
    assert.match(await tt(page), /NXT\s*08:20/);
    assert.match(await page.locator("#rdLive .rd-grid").innerText(), /로봇[\s\S]*가짜종목1/);
    await seek(page, 480); // 막 열린 시각이라 카드가 없어도 칸은 남아 있어야 다시 밀 수 있음
    await page.clock.runFor(130000); await page.waitForTimeout(500);
    assert.match(await tt(page), /08:00/);
    assert.equal(await page.locator("#rdLive .rl-at").isVisible(), true);
    await page.locator("#rdLive .rl-tk button").first().click(); await page.waitForTimeout(300);
    assert.equal((await tt(page)).trim(), "09:00");
    assert.deepEqual(errors, []); await ctx.close();
  });
  test("네 번째 카드까지 한 화면(360x740): 멈췄을 때도 재생 중에도(12-24 사용자)", async () => {
    const T = [["로봇", "가"], ["조선", "나"], ["원전", "다"], ["수소", "라"]], th = {}, st = [];
    T.forEach(([n, c], i) => { for (let k = 0; k < 5; k++) { const nm = `시험${c}${k}`; th[nm] = { th: n, fix: true }; st.push([`9${i}000${k}`, nm, 12 - k, 1500 - i * 200 - k * 50, 14 - k, 2, 1, 10000]); } });
    const f = { ...krx(DAY), snaps: krx(DAY).snaps.map((x) => ({ ...x, s: st })) };
    const { ctx, page } = await open({ "themes-auto.json": th, "intraday/kis-latest.json": f, "intraday/kis-tail.json": f, "intraday/kis-pre.json": pre(DAY) });
    await page.setViewportSize({ width: 360, height: 740 });
    const over = () => page.evaluate(() => { const r = document.querySelector("#rdLive").getBoundingClientRect(), c = [...document.querySelectorAll("#rdLive .rd-card")].slice(0, 4).map((x) => x.getBoundingClientRect().bottom); return { n: c.length, h: Math.max(...c) - r.top, room: document.querySelector("#tabbar").getBoundingClientRect().top }; });
    const a = await over(); assert.equal(a.n, 4); assert.ok(a.h <= a.room, `멈춤 ${a.h} > ${a.room}`);
    await seek(page, 600); await page.locator("#rdLive .rl-play").click(); await page.clock.runFor(300);
    const b = await over(); assert.equal(b.n, 4); assert.ok(b.h <= b.room, `재생 ${b.h} > ${b.room}`);
    await ctx.close();
  });
  test("다시보기 시계: 자료가 뜸해도 1분씩 고르게 흐름(12-24 사용자 뚝뚝 끊김)", async () => {
    const { ctx, page } = await open({ "intraday/kis-latest.json": krx(DAY), "intraday/kis-tail.json": krx(DAY), "intraday/kis-pre.json": pre(DAY) });
    await page.locator("#rdLive .rl-play").click();
    const seen = [];
    for (let i = 0; i < 60; i++) { await page.clock.runFor(34); const m = (await tt(page)).match(/(\d\d):(\d\d)/), v = +m[1] * 60 + +m[2]; if (v !== seen.at(-1)) seen.push(v); }
    const gap = Math.max(...seen.slice(1).map((v, i) => v - seen[i]));
    assert.ok(seen.length > 15 && gap <= 2, `시계가 한 번에 ${gap}분씩 건너뜀: ${seen}`);
    await ctx.close();
  });
  test("다시보기: 08:00부터 흐르고, 멈추면 그 자리, 다시 누르면 이어져서 끝나면 실시간으로 돌아와 새 자료를 받음", async () => {
    const { ctx, page, errors } = await open({ "intraday/kis-latest.json": krx(DAY), "intraday/kis-tail.json": krx(DAY), "intraday/kis-pre.json": pre(DAY) });
    const btn = page.locator("#rdLive .rl-play");
    assert.equal(await btn.innerText(), "▶ 다시보기");
    await btn.click(); await page.waitForTimeout(200);
    assert.match(await tt(page), /08:0[0-5]/); assert.equal(await btn.innerText(), "■ 멈춤"); // 시계가 1분씩 흐르므로 누른 직후 몇 분은 지나 있음
    await page.clock.runFor(2600);
    await btn.click(); // 누르는 사이에도 재생은 흐르므로 멈춘 뒤의 시각을 기준으로 봄
    const t1 = await tt(page); assert.match(t1, /08:(20|40)/); assert.equal(await btn.innerText(), "▶ 다시보기");
    await page.clock.runFor(10000);
    assert.equal(await tt(page), t1, "멈췄는데 계속 흐름");
    const shown = await page.locator("#rdLive .rd-grid").innerText(); await seek(page, 495); await seek(page, t1.includes("08:20") ? 500 : 520);
    assert.equal(await page.locator("#rdLive .rd-grid").innerText(), shown, "멈춘 화면 숫자가 그 시각 실제 값과 다름(움직이던 중간 값이 남음)");
    await btn.click(); await page.waitForTimeout(100);
    assert.equal(await tt(page), t1, "멈춘 자리에서 안 이어짐");
    const more = krx(DAY); more.snaps.push({ ...more.snaps.at(-1), t: "10:31" });
    await page.evaluate((f) => { window.__MD["intraday/kis-latest.json"] = f; window.__MD["intraday/kis-tail.json"] = f; }, more);
    await page.clock.runFor(30000); await page.waitForTimeout(500);
    assert.equal(await btn.innerText(), "▶ 다시보기");
    await page.clock.runFor(130000); await page.waitForTimeout(800);
    assert.equal((await tt(page)).trim(), "10:31", "다시보기 뒤 실시간으로 안 돌아옴");
    assert.deepEqual(errors, []); await ctx.close();
  });
  test("12-22 멈춤 문제 되풀이 방지: 주도테마·주도주 다시보기를 같이 눌러도, 재생 중 다른 앱에 갔다 와도 끝나면 둘 다 1분마다 새 자료", async () => {
    const f = (n) => { const k = krx(DAY); for (let i = 1; i <= n; i++) k.snaps.push({ ...k.snaps.at(-1), t: `10:${30 + i}` }); return k; };
    const put = (page, k) => page.evaluate((v) => { for (const n of ["kis-latest", "kis-tail", "latest", "kw-tail"]) window.__MD[`intraday/${n}.json`] = v; }, k);
    const md = Object.fromEntries(["kis-latest", "kis-tail", "latest", "kw-tail"].map((n) => [`intraday/${n}.json`, krx(DAY)]));
    const { ctx, page, errors } = await open({ ...md, "intraday/kis-pre.json": pre(DAY) });
    const hide = (on) => page.evaluate((v) => { Object.defineProperty(document, "hidden", { configurable: true, get: () => v }); Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (v ? "hidden" : "visible") }); document.dispatchEvent(new Event("visibilitychange")); }, on);
    for (let round = 0; round < 2; round++) {
      await page.locator("#rdLive .rl-play").click(); await page.locator("#rcPlay").click();
      await page.clock.runFor(2000); await hide(true); await page.clock.runFor(5000); await hide(false);
      await put(page, f(round * 2 + 1));
      await page.clock.runFor(45000); await page.waitForTimeout(300);
      assert.equal(await page.locator("#rdLive .rl-play").innerText(), "▶ 다시보기"); assert.equal(await page.locator("#rcPlay").innerText(), "▶ 다시보기");
      await put(page, f(round * 2 + 2));
      await page.clock.runFor(125000); await page.waitForTimeout(500);
      const want = `10:${32 + round * 2}`;
      assert.equal((await tt(page)).trim(), want, "주도테마가 다시보기 뒤 멈춤");
      assert.match(await page.locator("#rcClk").innerText(), new RegExp(want), "주도주가 다시보기 뒤 멈춤");
    }
    assert.deepEqual(errors, []); await ctx.close();
  });
  test("지난 날 다시보기: 끝나면 그날 마지막 화면, 오늘로 바꾸면 다시 실시간", async () => {
    const { ctx, page, errors } = await open({ "intraday/kis-latest.json": krx(DAY), "intraday/kis-tail.json": krx(DAY), "intraday/kis-pre.json": pre(DAY), [`intraday/kis-${PREV}.json`]: krx(PREV), [`intraday/kis-pre-${PREV}.json`]: pre(PREV) });
    await page.selectOption("#rdLive .rl-day", PREV); await page.waitForTimeout(800);
    await page.locator("#rdLive .rl-play").click(); await page.clock.runFor(30000); await page.waitForTimeout(300);
    assert.match(await tt(page), /10:30/); assert.equal(await page.locator("#rdLive .rl-play").innerText(), "▶ 다시보기");
    await page.locator("#rdLive .rl-play").click(); await page.clock.runFor(1000); // 재생 중에 날짜를 바꿔도
    await page.selectOption("#rdLive .rl-day", DAY); await page.waitForTimeout(800);
    assert.equal((await tt(page)).trim(), "10:30"); assert.equal(await page.locator("#rdLive .rl-play").innerText(), "▶ 다시보기");
    assert.deepEqual(errors, []); await ctx.close();
  });
  test("다시보기 중 다른 탭에 갔다 와도, 막대를 직접 밀어도 엉키지 않음", async () => {
    const { ctx, page, errors } = await open({ "intraday/kis-latest.json": krx(DAY), "intraday/kis-tail.json": krx(DAY), "intraday/kis-pre.json": pre(DAY) });
    const btn = page.locator("#rdLive .rl-play");
    await btn.click(); await page.waitForTimeout(100); await seek(page, 575);
    assert.equal(await btn.innerText(), "▶ 다시보기"); await page.clock.runFor(5000);
    assert.equal((await tt(page)).trim(), "09:30");
    await btn.click();
    await page.click('#tabbar button[data-tab="brief"]'); await page.clock.runFor(8000);
    await page.click('#tabbar button[data-tab="leaders"]'); await page.clock.runFor(3000); await page.waitForTimeout(800);
    assert.equal(await btn.innerText(), "▶ 다시보기"); assert.equal((await tt(page)).trim(), "10:30");
    assert.deepEqual(errors, []); await ctx.close();
  });
  test("지난 날: 날짜별 프리 사본이 있으면 08:00부터, 없으면 09:00부터", async () => {
    const base = { "intraday/kis-latest.json": krx(DAY), "intraday/kis-tail.json": krx(DAY), "intraday/kis-pre.json": pre(DAY), [`intraday/kis-${PREV}.json`]: krx(PREV) };
    for (const [md, t0] of [[{ ...base, [`intraday/kis-pre-${PREV}.json`]: pre(PREV) }, "08:00"], [base, "09:00"]]) {
      const { ctx, page, errors } = await open(md);
      await page.selectOption("#rdLive .rl-day", PREV); await page.waitForTimeout(800);
      assert.equal(await page.locator("#rdLive .rl-t0").innerText(), t0);
      assert.deepEqual(errors, []); await ctx.close();
    }
  });
  test("전체 화면(radar.html)도 08:00부터", async () => {
    const { ctx, page, errors } = await open({ "intraday/kis-latest.json": krx(DAY), "intraday/kis-pre.json": pre(DAY) }, "/radar.html");
    await seek(page, 1, "#rdAt");
    assert.match(await page.locator("#rdT").innerText(), /08:20/);
    assert.match(await page.locator("#rdGrid").innerText(), /로봇/);
    assert.deepEqual(errors, []); await ctx.close();
  });
});
