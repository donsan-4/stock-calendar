// 실시간 주도주: 지금 등락률이 5% 미만이면 순위에서 빠지고 8%를 다시 넘으면 돌아옴(12-22 사용자, +1.7% 종목이 대금만으로 2등이던 것)
//  시세는 모두 가짜
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve } from "./server.mjs";

const DAY = "2026-12-22";
const snap = (t, b, d) => ({ t, s: [["900001", "가짜일등", 22, 2100, 24], ["900002", "가짜대금", b, 4600, 9], ["900003", "가짜상승", 11, 1200, 13], ["900004", "가짜버팀", d, 700, 9]] });
//  가짜대금: 9% → 6%(남지만 8% 이상 종목 뒤로) → 1.7%(빠짐) → 6%(아직 빠짐) → 8.5%(돌아옴)
const ALL = [snap("10:00", 9, 9), snap("10:01", 6, 6), snap("10:02", 1.7, 5), snap("10:03", 6, 5), snap("10:04", 8.5, 5)];
const STUB = `(() => {
  const get = (p) => { const v = window.__MD[p]; return v ? Promise.resolve(JSON.parse(JSON.stringify(v))) : Promise.reject(404); };
  window.dsHead = window.dsMoversSha = () => Promise.resolve("stub");
  window.dsFile = (b, p) => b === "movers-data" ? get(p) : Promise.reject(404);
  window.dsMovers = get; window.dsList = () => Promise.resolve([]);
})();`;
let S, browser;
before(async () => { S = serve(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); S?.close(); });

async function board(snaps, m) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addInitScript((x) => { window.__MD = { "intraday/latest.json": x, "intraday/kw-tail.json": x }; }, { date: DAY, unit: "억", snaps });
  const page = await ctx.newPage();
  await page.clock.install({ time: new Date(`${DAY}T10:04:40+09:00`).getTime() });
  await page.route("**/*", (route) => {
    const u = route.request().url();
    if (/\/relay\.js(\?|$)/.test(u)) return route.fulfill({ status: 200, contentType: "text/javascript", body: STUB });
    return u.startsWith("http://127.0.0.1") ? route.continue() : route.fulfill({ status: 404, body: "" });
  });
  await page.goto(`${S.base}/race.html`);
  await page.waitForSelector("#rcTrk .lane");
  const r = await page.evaluate(() => [...document.querySelectorAll("#rcTrk .lane")].filter((l) => l.style.opacity !== "0").sort((p, q) => parseFloat(p.style.top) - parseFloat(q.style.top)).map((l) => l.querySelector(".pill").textContent.match(/가짜../)[0]));
  await ctx.close();
  return r;
}
test("순위: 15%+1,500억 넘은 종목 먼저(그 안은 대금 순), 그다음 8% 이상 중 대금 순", async () => {
  const s = [["900011", "가짜상한", 29, 1800, 29.9], ["900012", "가짜대형", 9, 6000, 10], ["900013", "가짜에피", 12, 1300, 14], ["900014", "가짜위성", 17, 1020, 23], ["900015", "가짜큰돈", 16, 2500, 17]];
  assert.deepEqual(await board([{ t: "10:03", s }, { t: "10:04", s }]), ["가짜큰돈", "가짜상한", "가짜대형", "가짜에피", "가짜위성"]);
});

// 12-28 15:13 사용자 "이거 제대로 작동하는 거 맞냐": 고가 19%를 찍고 8.2%로 내려온 인터엑스가 12.2% 안랩보다 위(고가 기준이라 맞음, 문구에 '당일 고가'를 적음)
test("15%는 지금이 아니라 당일 고가 기준", async () => {
  const s = [["900031", "가짜고가", 8.2, 1584, 19], ["900032", "가짜대금", 12.2, 4472, 12.9]];
  assert.deepEqual(await board([{ t: "10:03", s }, { t: "10:04", s }]), ["가짜고가", "가짜대금"]);
});

test("2등에서 밀린 종목은 바로 3등으로(순위표에서 사라지지 않음, 12-22 14:23)", async () => {
  const mk = (t, r) => ({ t, s: [["900021", "가짜일등", 26, 2300, 28], ["900022", "가짜엔키", r, 4900, 10], ["900023", "가짜에피", 12, 1300, 14], ["900024", "가짜위성", 17, 1020, 23], ["900025", "가짜넥스", 19, 730, 26], ["900026", "가짜마크", 10, 600, 12], ["900027", "가짜여섯", 9, 550, 10]] });
  const calm = ["09:50", "09:55", "10:00", "10:03"].map((t) => mk(t, 6));
  assert.deepEqual(await board([...calm, mk("10:04", 8.5)]), ["가짜일등", "가짜엔키", "가짜에피", "가짜위성", "가짜넥스"]);
});

test("5% 미만이면 순위에서 빠지고, 5~8%는 있던 종목만 남고, 8% 넘으면 돌아옴", async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const f = { date: DAY, unit: "억", snaps: ALL };
  await ctx.addInitScript((x) => { window.__MD = { "intraday/latest.json": x, "intraday/kw-tail.json": x }; }, f);
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message || e)));
  await page.clock.install({ time: new Date(`${DAY}T10:04:40+09:00`).getTime() });
  await page.route("**/*", (route) => {
    const u = route.request().url();
    if (/\/relay\.js(\?|$)/.test(u)) return route.fulfill({ status: 200, contentType: "text/javascript", body: STUB });
    return u.startsWith("http://127.0.0.1") ? route.continue() : route.fulfill({ status: 404, body: "" });
  });
  await page.goto(`${S.base}/race.html`);
  await page.waitForSelector("#rcTrk .lane");
  const at = (m) => page.evaluate((v) => {
    const a = document.getElementById("rcAt"); a.value = v; a.dispatchEvent(new Event("input"));
    return [...document.querySelectorAll("#rcTrk .lane")].filter((l) => l.style.opacity !== "0").sort((p, q) => parseFloat(p.style.top) - parseFloat(q.style.top)).map((l) => l.querySelector(".pill").textContent.match(/가짜../)[0]);
  }, m);
  assert.deepEqual(await at(601), ["가짜일등", "가짜상승", "가짜대금", "가짜버팀"]);
  assert.deepEqual(await at(602), ["가짜일등", "가짜상승", "가짜버팀"]);
  assert.deepEqual(await at(603), ["가짜일등", "가짜상승", "가짜버팀"]);
  assert.equal((await at(604))[1], "가짜대금");
  assert.deepEqual(errors, []);
  await ctx.close();
});
