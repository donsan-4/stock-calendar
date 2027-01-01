// 실시간 주도주(race.html·앱 칸 공용 race-page.js): 경기 전에 열어 둔 화면이 오늘 경기로 넘어가는지
//  12-21 사용자 "실시간 주도주 이거 왜 안돌아" → 08:58에 열면 지난 경기(금)를 띄우고, 그 뒤 오늘 자료가 생겨도
//  다시 열기 전까지 금요일에 멈춰 있었음. 시세는 모두 가짜(종목 이름·코드·숫자), 원자료 안 씀
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve } from "./server.mjs";

const PREV = "2026-12-18", DAY = "2026-12-21", at = (hm, d = DAY) => new Date(`${d}T${hm}:40+09:00`).getTime(), AT = at("08:58"), EARLY = at("07:50");
const row = (i, rate, amt, hi) => [`9${String(i).padStart(5, "0")}`, `가짜종목${i}`, rate, amt, hi];
const snap = (t, a) => ({ t, s: [row(1, 12, a, 18), row(2, 9, a * 0.6, 11), row(3, 1, 400, 2)] });
const day = (date, ts) => ({ date, source: "kiwoom-rest ka10032", unit: "억", snaps: ts.map((t, i) => snap(t, 800 + i * 200)) });

const STUB = `(() => {
  const get0 = (p) => { const v = (window.__MD || {})[p]; return v ? Promise.resolve(JSON.parse(JSON.stringify(v))) : Promise.reject(new Error("404 " + p)); };
  const get = (p) => (window.__DELAY ? new Promise((ok) => setTimeout(ok, window.__DELAY)).then(() => get0(p)) : get0(p));
  window.dsHead = () => Promise.resolve("stub");
  window.dsMoversSha = () => Promise.resolve("stub");
  window.dsFile = (b, p) => b === "movers-data" ? get(p) : Promise.reject(new Error("404"));
  window.dsMovers = (p) => get(p);
  window.dsList = (dir) => Promise.resolve(Object.keys(window.__MD || {}).filter((k) => k.startsWith(dir + "/")).map((k) => k.slice(dir.length + 1)));
})();`;

let S, browser;
before(async () => { S = serve(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); S?.close(); });

async function open(url, delay = 0, time = EARLY) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const prev = day(PREV, ["09:00", "09:30", "10:00"]);
  // 경기 전: 오늘 파일은 아직 금요일 것(키움 서버가 08:00~ 정규장 자료를 안 씀)
  if (delay) await ctx.addInitScript((ms) => { window.__DELAY = ms; }, delay);
  await ctx.addInitScript((md) => { window.__MD = md; }, { "intraday/latest.json": prev, "intraday/kw-tail.json": prev, [`intraday/${PREV}.json`]: prev });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message || e)));
  await page.clock.install({ time });
  await page.route("**/*", (route) => {
    const u = route.request().url();
    if (/\/relay\.js(\?|$)/.test(u)) return route.fulfill({ status: 200, contentType: "text/javascript", body: STUB });
    if (u.startsWith("http://127.0.0.1")) return route.continue();
    return route.fulfill({ status: 404, body: "" });
  });
  await page.goto(`${S.base}/${url}`);
  await page.waitForTimeout(1500);
  return { ctx, page, errors };
}
const state = (page) => page.evaluate(() => ({ d: document.getElementById("rcDate").value, empty: document.getElementById("rcEmpty").hidden, clk: document.getElementById("rcClk").textContent }));
// 오늘 경기 자료가 올라옴 → 1분 갱신 두 번(09:00·09:01 언저리)
async function todayArrives(page, d = DAY) {
  const today = day(d, ["09:00", "09:01", "09:02"]);
  await page.evaluate((t) => { window.__MD["intraday/latest.json"] = t; window.__MD["intraday/kw-tail.json"] = t; }, today);
  await page.clock.runFor(4 * 60000);
  await page.waitForTimeout(800);
}

describe("실시간 주도주: 경기 전에 연 화면", () => {
  test("07:50에 열면 지난 경기, 오늘 자료가 생기면 다시 안 열어도 오늘로", async () => {
    const { ctx, page, errors } = await open("race.html");
    let s = await state(page);
    assert.equal(s.d, PREV); assert.equal(s.empty, false);
    await todayArrives(page);
    s = await state(page);
    assert.equal(s.d, DAY, "오늘 경기로 안 넘어감");
    assert.equal(s.empty, true, "'경기 전' 안내가 남아 있음");
    assert.deepEqual(errors, []);
    await ctx.close();
  });
  test("12-24: 07:55 전엔 지난 경기, 07:55부터 오늘 빈 화면으로 저절로 바뀌고 첫 자료가 오면 08:00 기록부터", async () => {
    const { ctx, page, errors } = await open("race.html");
    const tx = (id) => page.evaluate((i) => document.getElementById(i).innerText, id);
    await page.clock.runFor(3 * 60000); await page.waitForTimeout(500); // 07:53
    let s = await state(page);
    assert.equal(s.d, PREV); assert.equal(s.clk, "10:00"); assert.match(await tx("rcEmpty"), /아래는 지난 거래일 순위/);
    await page.clock.runFor(3 * 60000); await page.waitForTimeout(800); // 07:56
    s = await state(page);
    assert.equal(s.d, DAY, "07:55가 지났는데 지난 경기 그대로"); assert.match(s.clk, /^07:5[5-9]$/);
    assert.match(await tx("rcEmpty"), /^오늘 순위는 08:00\(NXT 프리\)부터 나와요\.$/);
    assert.match(await tx("rcA"), /대기 중/); assert.match(await tx("rcB"), /대기 중/);
    assert.doesNotMatch(await page.evaluate(() => document.querySelector(".rc-wrap").innerText), /가짜종목/, "지난 경기 종목이 남아 있음");
    assert.equal(await page.evaluate(() => document.getElementById("rcEnd").hidden), true);
    await page.evaluate((p) => { window.__MD["intraday/kis-pre.json"] = p; }, { date: DAY, open: true, snaps: [{ t: "08:00", s: [row(7, 16, 700)] }] });
    await page.clock.runFor(5 * 60000); await page.waitForTimeout(800);
    s = await state(page);
    assert.equal(s.empty, true, "대기 안내가 남아 있음"); assert.equal(s.clk, "08:00");
    assert.match(await tx("rcA"), /가짜종목7/); assert.match(await tx("rcLog"), /08:00가짜종목7 \+16/);
    assert.deepEqual(errors, []);
    await ctx.close();
  });
  test("12-24: 07:57에 새로 열어도 오늘 빈 화면, 08:00 지나 자료가 늦으면 '기다리는 중'", async () => {
    const { ctx, page, errors } = await open("race.html", 0, at("07:57"));
    let s = await state(page);
    assert.equal(s.d, DAY); assert.equal(s.clk, "07:57");
    await page.clock.runFor(5 * 60000); await page.waitForTimeout(800);
    s = await state(page);
    assert.equal(s.d, DAY); assert.equal(s.clk, "08:00");
    assert.match(await page.evaluate(() => document.getElementById("rcEmpty").textContent), /기다리는 중/);
    assert.deepEqual(errors, []);
    await ctx.close();
  });
  test("12-24: 휴장일(성탄절)·주말엔 07:55가 지나도 지난 경기 그대로", async () => {
    for (const d of ["2026-12-25", "2026-12-26"]) {
      const { ctx, page, errors } = await open("race.html", 0, at("07:50", d));
      await page.clock.runFor(15 * 60000); await page.waitForTimeout(800);
      const s = await state(page);
      assert.equal(s.d, PREV); assert.equal(s.clk, "10:00");
      assert.match(await page.evaluate(() => document.getElementById("rcEmpty").textContent), /쉬는 날/);
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  });
  test("12-24: 표에 없는 휴장일은 수집기가 open:false 를 적으면 지난 경기로 돌아옴", async () => {
    const { ctx, page, errors } = await open("race.html", 0, at("07:57"));
    assert.equal((await state(page)).d, DAY);
    await page.evaluate((d) => { window.__MD["intraday/kis-pre.json"] = { date: d, open: false, snaps: [] }; }, DAY);
    await page.clock.runFor(3 * 60000); await page.waitForTimeout(800);
    const s = await state(page);
    assert.equal(s.d, PREV); assert.equal(s.clk, "10:00");
    assert.deepEqual(errors, []);
    await ctx.close();
  });
  test("08:00 NXT 프리(한투 kis-pre)부터 오늘 경기: 프리 500억+8% 종목이 1등, 09:00 키움 자료로 이어짐", async () => {
    const { ctx, page, errors } = await open("race.html");
    const pre = { date: DAY, source: "kis volume-rank NXT", market: "NXT 프리마켓", unit: "억", snaps: ["08:00", "08:20", "08:40"].map((t, i) => ({ t, s: [row(7, 5 + i * 4, 200 + i * 700), row(8, 1, 900)] })) };
    await page.evaluate((p) => { window.__MD["intraday/kis-pre.json"] = p; }, pre);
    await page.clock.runFor(2 * 60000); await page.waitForTimeout(800);
    let s = await state(page);
    assert.equal(s.d, DAY, "프리 자료가 있는데 오늘로 안 넘어감");
    assert.equal(s.empty, true);
    assert.equal(s.clk, "08:40");
    assert.match(await page.evaluate(() => document.getElementById("rcA").innerText), /가짜종목7/);
    await todayArrives(page);
    s = await state(page);
    assert.equal(s.clk, "09:02");
    assert.equal(await page.evaluate(() => document.getElementById("rcAt").min), "480");
    assert.deepEqual(errors, []);
    await ctx.close();
  });
  test("12-22: 시작 안내는 08:00, 첫 자료가 오면 입장 종목이 없어도 오늘 화면(지난 결과 숨김), 08:00 값부터 바로 기록", async () => {
    const { ctx, page, errors } = await open("race.html");
    const msg = () => page.evaluate(() => document.getElementById("rcEmpty").textContent);
    assert.match(await msg(), /08:00\(NXT 프리\)부터 나와요/);
    assert.equal(await page.evaluate(() => document.getElementById("rcEnd").hidden), false);
    const pre = (snaps) => page.evaluate((p) => { window.__MD["intraday/kis-pre.json"] = p; }, { date: DAY, unit: "억", snaps });
    await pre([{ t: "08:00", s: [row(8, 1, 900)] }]);
    await page.clock.runFor(2 * 60000); await page.waitForTimeout(800);
    const s = await state(page);
    assert.equal(s.d, DAY); assert.equal(s.empty, true); assert.equal(s.clk, "08:00");
    assert.equal(await page.evaluate(() => document.getElementById("rcEnd").hidden), true, "지난 경기 결과가 남아 있음");
    assert.match(await page.evaluate(() => document.getElementById("rcA").innerText), /대기 중/);
    assert.match(await page.evaluate(() => document.getElementById("rcThb").innerText), /500억 \+ 8% 넘은 종목 없음/);
    await pre([{ t: "08:00", s: [row(8, 1, 900)] }, { t: "08:01", s: [row(7, 16, 700)] }, { t: "08:03", s: [row(7, 21, 900)] }]);
    await page.clock.runFor(2 * 60000); await page.waitForTimeout(800);
    assert.equal((await state(page)).d, DAY);
    const log = await page.evaluate(() => document.getElementById("rcLog").innerText);
    assert.match(log, /08:01가짜종목7 \+16/); assert.match(log, /08:03가짜종목7 \+21/);
    assert.deepEqual(errors, []);
    await ctx.close();
  });
  test("자료 받는 사이 칸이 빠져도(앱이 탭을 다시 그림) JS 오류 없음", async () => {
    const { ctx, page, errors } = await open("race.html", 2000);
    await page.evaluate(() => document.querySelector(".rc-wrap").remove()); // 첫 자료가 오기 전에 칸이 빠짐
    await page.clock.runFor(30000); await page.waitForTimeout(800);
    assert.deepEqual(errors, []);
    await ctx.close();
  });
  test("사용자가 지난 날짜를 직접 고르면 오늘로 끌고 가지 않음", async () => {
    const { ctx, page } = await open(`race.html?d=${PREV}`);
    await todayArrives(page);
    assert.equal((await state(page)).d, PREV);
    await ctx.close();
  });
  test("중계가 끊긴 채 열면 빈 칸을 숨기고, 이어지면 1분 안 기다리고 바로 뜸(12-22 아침)", async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul" });
    const page = await ctx.newPage(), errors = [], SHA = "b".repeat(40), H = { "access-control-allow-origin": "*" };
    let down = true;
    page.on("pageerror", (e) => errors.push(String(e.message || e)));
    await page.clock.install({ time: AT });
    const prev = day(PREV, ["09:00", "09:30", "10:00"]), pre = { date: DAY, snaps: [{ t: "08:00", s: [row(7, 11, 700)] }] };
    await page.route("**/*", (route) => {
      const u = route.request().url();
      if (u.startsWith("http://127.0.0.1")) return route.continue();
      if (!/workers\.dev/.test(u)) return route.fulfill({ status: 404, body: "" });
      if (down) return route.abort();
      if (/v1\/head/.test(u)) return route.fulfill({ headers: H, json: { b: { "movers-data": "a".repeat(40) }, p: { "movers-data": SHA } } });
      if (/v1\/ls/.test(u)) return route.fulfill({ headers: H, json: [`${PREV}.json`] });
      if (/kis-pre/.test(u)) return route.fulfill({ headers: H, json: pre });
      if (/latest|tail|2026-12-18\.json/.test(u) && !/radar/.test(u)) return route.fulfill({ headers: H, json: prev });
      return route.fulfill({ status: 404, headers: H, body: "{}" });
    });
    await page.goto(`${S.base}/race.html`);
    await page.waitForTimeout(1500);
    const vs = () => page.evaluate(() => document.getElementById("rcVs").offsetParent !== null);
    assert.equal(await vs(), false, "빈 VS 칸이 보임");
    assert.match(await page.evaluate(() => document.getElementById("rcEmpty").textContent), /다시 받는 중/);
    down = false;
    await page.clock.runFor(13000); await page.waitForTimeout(1200);
    assert.equal((await state(page)).d, DAY); assert.equal(await vs(), true);
    assert.match(await page.evaluate(() => document.getElementById("rcA").innerText), /가짜종목7/);
    assert.deepEqual(errors, []);
    await ctx.close();
  });
});
