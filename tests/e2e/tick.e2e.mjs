// 순간체결 급증(tick.html): 링크로 열기, 기준 바꾸기, 오늘 누적, 열쇠 없을 때. 자료는 모두 가짜
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { chromium } from "playwright";
import { serve } from "./server.mjs";

const KEY = "ab".repeat(32), T0 = new Date("2026-12-28T10:05:00+09:00").getTime();
const ev = [
  [T0 - 400e3, "095820", "900001", 10000, 40000, 40000, 0, 5, 700], // 5분 넘음
  [T0 - 60e3, "100400", "900001", 10100, 40000, 40400, 0, 5.5, 812],
  [T0 - 55e3, "100405", "005930", 180000, 30000, 540000, 0, 6, 9000], // 삼성전자는 안 보임
  [T0 - 50e3, "100410", "900002", 2000, 60000, 12000, 0, -2, 90],
  [T0 - 40e3, "100420", "900002", 2010, 75000, 15075, 0, -2.1, 92],
  [T0 - 30e3, "100430", "900002", 2000, -100000, 20000, 0, -2.1, 95], // 매도
];
const st = { 900001: ["종목일", 10100, 5.5, 812, 3.4], 900002: ["종목이", 2010, -2.1, 95, 21.3], 900003: ["종목삼", 50000, 0, 300, null] };
const tally = { 900001: ["종목일", 10100, 5.5, 812, { 2: [9, 2, 360000, 80000] }], 900002: ["종목이", 2010, -2.1, 95, { 1: [2, 0, 27075, 0] }] };
const pos = (t) => (t / 3600 <= 11 ? (t / 3600 - 8) * 2 : t / 3600 - 5); // 다시보기 막대 자리
// 다시보기: 09:10 은 아직 300억이라 기준 밖, 10:00:30 부터 뜸
const PARTS = {
  "0900": { names: { 900009: "옛종목", 900008: "둘째" }, est: ["900009"], ev: [["091000", "900009", 1000, 200000, 20000, 0, 6.1, 300]] },
  1900: { names: {}, est: [], ev: [["195900", "900008", 5000, 1, 1, 0, 7, 900]] },
  1000: { names: { 900009: "옛종목", 900008: "둘째", 900006: "로봇가", 900007: "로봇나" }, est: ["900009"], ev: [["100020", "000660", 1000000, 1000, 100000, 0, 6, 9000], ["100030", "900009", 1100, 200000, 22000, 0, 9.5, 700], ["100100", "900008", 5000, 100000, 50000, 0, 7, 900], ["100200", "900009", 1100, -200000, 22000, 0, 9, 710], ["100210", "900008", 4800, -10000, 4800, 0, 4.6, 905], ["101500", "900006", 3000, 200000, 160000, 0, 3, 100], ["101512", "900007", 3000, 150000, 45000, 0, 2.5, 80], ["103000", "900009", 1200, 100000, 12000, 0, 15, 800]] },
};
// 첫 돈과 성적표: [코드, 이름, 뜬 시각, 뜰 때, 10초 억, 하루 억, 최고, 최고 시각, 마지막]
const FIRST = [["900001", "종목일", "100450", 5.5, 15.6, 812, 7.1, "100455", 6.2, 34.2], ["900002", "종목이", "093000", 4, 20, 400, 9, "094000", 8]].sort((a, b) => (a[2] < b[2] ? -1 : 1));
const CARDS = { "2026-12-24": [["900009", "옛종목", "100030", 9.5, 16.2, 700, 12.3, "104000", -1.5, 31]] };
let S, browser;
before(async () => { S = serve(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); S?.close(); });

async function open({ hash = `#k=${KEY}`, shape = {}, first = [], cards = {}, more = {} } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", ...shape });
  const page = await ctx.newPage(), errors = [], asked = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.clock.install({ time: T0 });
  await page.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (u.hostname === "127.0.0.1") return r.continue();
    const h = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" };
    if (u.pathname === "/v1/head") return r.fulfill({ headers: h, json: { b: { "trend-data": "b".repeat(40) }, p: { "movers-data": "a".repeat(40) } } });
    if (u.pathname.includes("radar-news-2026-12-28")) return r.fulfill({ headers: h, json: { 종목이: { title: "[특징주] 종목이 <b>강세</b>", link: "https://news.example/1", th: "로봇" } } });
    if (r.request().method() === "GET" && r.request().headers().authorization === `Bearer ${KEY}`) {
      if (u.pathname === "/v1/tick/days") return r.fulfill({ headers: h, json: { "2026-12-24": { "0900": 9, 1000: 9, 1900: 9 } } });
      if (u.pathname === "/v1/tick/cards") return r.fulfill({ headers: h, json: cards });
      if (u.pathname === "/v1/tick/part") return r.fulfill({ headers: h, body: gzipSync(JSON.stringify(PARTS[u.searchParams.get("p")])) });
    }
    if (u.pathname.includes("radar-news-2026-12-24")) return r.fulfill({ headers: h, json: { 옛종목: { title: "늦게 난 기사", link: "https://news.example/2", pub: "2026-12-24T10:20" } } });
    if (u.pathname.includes("/kis-2026-12-24.json")) return r.fulfill({ headers: h, json: { date: "2026-12-24", snaps: [{ t: "09:30", s: [["1", "아무개", 1, 1]], idx: { KOSPI: [5000, 1.2, 60], KOSDAQ: [700, -0.3, -2] } }, { t: "10:20", s: [["900006", "로봇가", 5, 900, 5], ["900007", "로봇나", 4, 500, 4], ["1", "아무개", 1, 1]], idx: { KOSPI: [5000, 0.5, 60], KOSDAQ: [700, 0.1, 1] } }] } });
    if (u.pathname.includes("radar-group-")) return r.fulfill({ headers: h, json: { t: "15:00", groups: [{ name: "로봇", w: "", stocks: ["로봇가", "로봇나", "종목일", "로봇다", "로봇라"] }] } });
    if (u.pathname.startsWith("/v1/tick/") && r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: h });
    if (u.pathname !== "/v1/tick/get") return r.fulfill({ status: 404, body: "" });
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: h });
    asked.push(u.search);
    if (r.request().headers().authorization !== `Bearer ${KEY}`) return r.fulfill({ status: 401, headers: h, json: {} });
    const since = +u.searchParams.get("since");
    return r.fulfill({ headers: h, json: { day: "2026-12-28", now: T0, at: T0, seq: ev.at(-1)[0], end: false, st, first, ...more, info: { ws: "연결됨", on: 200, cap: 200 }, ev: ev.filter((e) => e[0] > since), ...(u.searchParams.get("day") ? { tally } : {}) } });
  });
  await page.goto(`${S.base}/tick.html${hash}`);
  await page.waitForTimeout(700);
  return { ctx, page, errors, asked };
}
const list = (page) => page.$$eval("#list li:not(.empty)", (a) => a.map((x) => ["time", ".nm a", ".cnt"].map((q) => x.querySelector(q).textContent).join(" ")));
const ten = (page) => page.$$eval("#ten li:not(.empty)", (a) => a.map((x) => `${x.querySelector(".nm a").textContent} ${x.querySelector(".cnt").textContent}`));

test("링크로 열면 순위와 체결이 보이고, 주소에서 열쇠가 지워짐", async () => {
  const { ctx, page, errors, asked } = await open();
  assert.ok(!page.url().includes(KEY));
  assert.equal(await page.textContent("#state"), "실시간");
  assert.deepEqual(await list(page), ["10:04:00 종목일 4억", "09:58:20 종목일 4억"], "큰 체결 하나에 한 줄, 새 것이 위"); assert.equal(await page.textContent("#listS"), "3억 이상, 누적대금"); assert.equal(await page.textContent("#tenS"), "15억 이상");
  assert.equal(await page.textContent("#crit"), "기준: 오늘 500억, +5%, 1초 3억 넘게 산 돈", "처음 값");
  assert.equal(await page.$$eval(".folds details[open]", (x) => x.length), 0, "처음엔 다 접힘"); assert.equal(await page.isVisible("#foot"), false);
  await page.click("#crit"); await page.selectOption("#won", "10000"); assert.deepEqual(await list(page), ["10:04:00 종목일 4억", "09:58:20 종목일 4억"], "잡주는 금액을 낮춰도 안 뜸");
  await page.selectOption("#amt", "0"); await page.selectOption("#up", "0"); assert.deepEqual(await page.$$eval("#list li", (a) => a.map((x) => x.textContent)), ["10:04:20종목이-2.10%로봇1.5억92억", "10:04:10종목이-2.00%로봇1.2억90억", "10:04:00종목일+5.50%로봇4억812억", "09:58:20종목일+5.00%로봇4억700억"]);
  await page.uncheck("#buy"); assert.equal((await list(page))[0], "10:04:30 종목이 2억", "판 돈까지"); await page.waitForTimeout(1500);
  assert.ok(asked.some((q) => q.includes(`since=${ev.at(-1)[0]}`)), "두 번째부터는 새 것만");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.deepEqual(errors, []);
  await page.reload(); await page.waitForTimeout(500); // 기기에 기억
  assert.equal(await page.isVisible("#main"), true);
  await ctx.close();
});

test("10초 순위, 첫 돈, 성적표", async () => {
  const { ctx, page, errors } = await open({ first: FIRST, cards: CARDS });
  assert.deepEqual(await ten(page), ["종목일 34억", "종목이 20억"], "새 것부터, 조용하면 지난 것도 남음"); assert.deepEqual(await page.$$eval("main h2", (a) => a.map((x) => x.textContent)), ["테마 돈쏠림", "10초 돈쏠림", "1초 돈쏠림"], "사용자가 정한 순서");
  assert.match(await page.textContent("#ten li"), /^종목일\+5\.50%34억\d+초 전$/, "테마 글씨 없이"); assert.deepEqual(await page.$eval("#ten li a", (a) => [a.className, a.title]), ["hl", "로봇"], "테마는 이름에 칠한 색으로"); assert.equal(await page.$$eval(".tn", (a) => a.length), 0, "위 칸에 있는 테마는 이름을 다시 안 적음"); assert.equal(await page.isVisible("#ten .hot.pop"), true); assert.equal(await page.title(), "종목일 10초 34억");
  assert.equal(await page.textContent("#cardN"), "오늘 10초 15억 넘은 종목 2개");
  assert.match(await page.textContent("#bursts"), /^로봇34\.2억(지금|\d\d:\d\d)종목일/, "한 종목만 세게 터져도 테마가 뜸");
  await page.waitForTimeout(3500); assert.equal(await page.$$eval("#bursts .pop", (x) => x.length), 0, "새로 뜰 때만 번쩍임");
  await page.click("#card summary"); await page.waitForSelector("#cardL tr"); // 펼침 알림(toggle)은 누른 뒤 조금 늦게 옴
  const rows = () => page.$$eval("#cardL tr", (a) => a.map((x) => [...x.children].map((y) => y.textContent).join(" ")));
  assert.deepEqual(await rows(), ["09:30 종목이 +4.0% +9.0%09:40 +8.0%", "10:04 종목일 +5.5% +7.1%10:04 +6.2%"]);
  assert.equal(await page.textContent("#cardS"), "2종목 중 1종목은 10시 전에 떴어요"); assert.equal(await page.textContent("#cardE"), "지금");
  await page.selectOption("#cardDay", "2026-12-24");
  assert.deepEqual(await rows(), ["10:00 옛종목 +9.5% +12.3%10:40 -1.5%"]); assert.equal(await page.textContent("#cardE"), "마감");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await page.click("#replay"); await page.waitForTimeout(800); // 다시보기
  const at = async (t) => { await page.$eval("#rpAt", (x, v) => { x.value = v; x.dispatchEvent(new Event("input", { bubbles: true })); }, pos(t)); return ten(page); };
  assert.deepEqual(await at(36020), [], "뜨기 전에는 안 보임"); assert.equal(await page.isVisible("#card"), false, "앞일이 보이는 성적표를 숨김");
  assert.deepEqual(await at(36040), ["옛종목 16억"]); assert.equal(await page.isVisible("#ten .hot"), true);
  assert.deepEqual(await at(36180), ["옛종목 31억"], "1분이 지나도 같은 자리에"); assert.equal(await page.isVisible("#ten .hot"), false);
  assert.deepEqual(await at(36700), ["옛종목 31억"], "조용하면 남겨 둠"); assert.equal(await page.isVisible("#ten .past"), true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("성적표는 두 번 뜬 종목을 한 번만 셈", async () => {
  const { ctx, page, errors } = await open({ first: [["900001", "종목일", "092000", 4, 16, 300, 7.1, "100455", 6.2, 20], ...FIRST], shape: { viewport: { width: 360, height: 740 } } });
  assert.deepEqual(await ten(page), ["종목일 34억", "종목이 20억"]);
  assert.equal(await page.textContent("#cardN"), "오늘 10초 15억 넘은 종목 2개", "종목 수는 한 번만 셈");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
  await page.locator("#ten").screenshot({ path: process.env.SHOT || "/dev/null", type: "png" });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("10초 돈쏠림 줄: 또 터지면 맨 위로, 그 10초 움직임, 일봉 자리", async () => {
  const past = (a, d) => Array.from({ length: 60 }, (_, i) => { const c = a + d * i; return [c - d, c + 20, c - 20, c]; });
  const hot = [["000660", "SK하이닉스", "100425", 5, 200, 9000, 1, 0, null], ["900001", "종목일", "095900", 4, 40, 700, 0.5, 1, [1500, 1600, 1490, 1590]], ["900002", "종목이", "100400", 9, 16, 400, -2.03, 2, [1000, 1200, 990, 1150]], ["900003", "종목삼", "100410", 5, 22, 300, 0.04, -1, null], ["900001", "종목일", "100420", 5.5, 16.1, 812, 1.55, 1, [1500, 1700, 1490, 1690], 3], ["900004", "종목사", "093000", 5, 99, 300, 1, 0, null]];
  const { ctx, page, errors } = await open({ first: FIRST, more: { hot, days: { 900001: [1560, past(1000, 10)], 900002: [4000, past(2000, -15)] } }, shape: { viewport: { width: 360, height: 740 } } });
  assert.deepEqual(await ten(page), ["종목일 16억+1.6%", "종목삼 22억0.0%", "종목이 16억-2.0%", "종목사 99억"], "종목마다 마지막 줄만, 새 것부터");
  assert.match(await page.textContent("#ten li"), /3번째 \d+초 전$/, "오늘 몇 번째 터졌나");
  assert.deepEqual(await page.$$eval("#ten li", (a) => a.map((x) => [x.classList.contains("sold"), x.querySelector(".cd")?.getAttribute("class")])), [[false, "cd"], [false, undefined], [true, "cd"], [false, undefined]]);
  assert.deepEqual(await page.$$eval("#ten .cd", (a) => a.map((x) => [x.querySelectorAll(".u:not(.now), .d:not(.now)").length, x.querySelectorAll(".now").length, x.querySelectorAll(".top").length])), [[60, 1, 1], [60, 1, 0]], "먼 고점은 점선을 안 그림");
  assert.equal(await page.isVisible("#cdH"), true); assert.equal(await page.title(), "종목일 10초 16억");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("테마 칸의 종목을 옆으로 밀면 다음 세 개", async () => {
  const more = { st: { ...st, 900011: ["로봇가", 1, 3, 900, null], 900012: ["로봇나", 1, 3, 800, null], 900013: ["로봇다", 1, 3, 700, null], 900014: ["로봇라", 1, 3, 600, null] } };
  const { ctx, page, errors } = await open({ first: FIRST, more, shape: { viewport: { width: 412, height: 800 }, hasTouch: true, isMobile: true } });
  const names = () => page.$$eval("#bursts .bl:first-child .bn > *", (a) => a.map((x) => x.textContent)), cdp = await ctx.newCDPSession(page);
  await page.click("#who");
  const box = await (await page.$("#bursts .bn")).boundingBox(), y = box.y + 20;
  const swipe = async (from, to, hold = 0) => {
    const touch = (type, x) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: x == null ? [] : [{ x, y }] });
    await touch("touchStart", from);
    for (let i = 1; i <= 5; i++) await touch("touchMove", from + ((to - from) * i) / 5);
    if (hold) await page.waitForTimeout(hold);
    await touch("touchEnd");
  };
  assert.deepEqual(await names(), ["종목일", "로봇가", "로봇나"], "터진 종목 먼저, 그다음 거래대금 순");
  assert.equal(await page.$$eval("#bursts .bl:first-child .ds i", (a) => a.map((x) => x.className).join()), "on,");
  await swipe(box.x + 90, box.x + 20, 1500); assert.deepEqual(await names(), ["로봇다", "로봇라", "종목이"], "누른 채 화면이 새로 와도 이어짐");
  await page.waitForTimeout(1500); assert.deepEqual((await names())[0], "로봇다", "다시 그려도 그 장 그대로");
  await swipe(box.x + 90, box.x + 20); assert.equal((await names())[0], "로봇다", "마지막 장");
  await swipe(box.x + 20, box.x + 90); assert.equal((await names())[0], "종목일");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 412);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("열쇠가 없거나 틀리면 아무것도 안 보임", async () => {
  for (const hash of ["", `#k=${"cd".repeat(32)}`]) {
    const { ctx, page, asked } = await open({ hash });
    assert.equal(await page.isVisible("#main"), false); assert.equal(await page.isVisible("#lock"), true);
    if (!hash) assert.equal(asked.length, 0);
    await ctx.close();
  }
});

test("다시보기: 그 시각까지의 체결만 보이고, 실시간으로 돌아오면 이어짐", async () => {
  const { ctx, page, errors } = await open();
  const at = async (t) => { await page.$eval("#rpAt", (x, v) => { x.value = v; x.dispatchEvent(new Event("input", { bubbles: true })); }, pos(t)); return list(page); };
  const sec = (h, m, s = 0) => h * 3600 + m * 60 + s;
  await page.click("#crit"); await page.selectOption("#won", "10000");
  await page.click("#replay"); await page.waitForTimeout(800);
  assert.equal(await page.textContent("#state"), "12월 24일 다시보기");
  assert.equal(await page.textContent("#rpPlay"), "■", "열면 바로 재생");
  assert.equal(await page.$eval("#rpSp", (x) => x.selectedOptions[0].textContent), "3분 복기");
  assert.deepEqual(await page.$$eval("#rpSp option", (x) => x.map((o) => o.textContent)), ["1분 복기", "3분 복기", "5분 복기", "10분 복기", "실제 속도"]);
  await page.waitForTimeout(1500);
  assert.notEqual(await page.textContent("#rpT"), "09:10", "시각이 흐름");
  assert.deepEqual(await at(sec(9, 11)), [], "대금이 아직 300억");
  assert.deepEqual(await at(sec(10, 3)), ["10:01:00 둘째 5억", "10:00:30 옛종목 2.2억"], "종목이 그 뒤 5% 밑으로 내려와도 뜬 줄은 남음"); assert.equal(await page.$eval("#list", (x) => x.style.minHeight), "", "빈 자리를 남기지 않음");
  assert.deepEqual(await at(sec(10, 0, 40)), ["10:00:30 옛종목 2.2억"], "뒤로 감아도 맞음");
  assert.deepEqual(await at(sec(10, 30)), ["10:30:00 옛종목 1.2억", "10:01:00 둘째 5억", "10:00:30 옛종목 2.2억"], "조용해도 마지막 몇 줄은 남음"); assert.deepEqual(await page.$$eval("#list li", (a) => a.map((x) => x.classList.contains("past"))), [false, true, true], "10분 지난 것은 흐리게");
  assert.equal(await page.textContent("#rpH"), "8시309시3010시3011시12시1시2시3시4시5시6시7시8시", "11시까지 30분, 그 뒤 1시간");
  await page.click('#rpH [aria-label="10:30"]'); assert.equal(await page.textContent("#rpT"), "10:30", "눈금을 누르면 그 시각으로");
  await page.selectOption("#rpSp", "1"); assert.equal(await page.textContent("#rpT"), "10:30:00", "실제 속도는 초까지");
  await page.click("#rpPlay"); await page.waitForTimeout(2500); assert.match(await page.textContent("#rpT"), /^10:30:0[1-4]$/, "초가 흐름");
  await page.setViewportSize({ width: 360, height: 800 }); assert.ok(await page.$eval("#rp", (x) => { const y = [...x.children].slice(0, 4).map((c) => c.getBoundingClientRect().top); return Math.max(...y) - Math.min(...y) < 14; }), "좁은 폰에서도 한 줄"); await page.setViewportSize({ width: 390, height: 844 });
  await page.click("#rpPlay"); await page.selectOption("#rpSp", "240"); assert.equal(await page.textContent("#rpT"), "10:30");
  assert.match(await page.textContent("#foot"), /추정/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  // 테마 돈쏠림: 500억, 5% 기준과 상관없이 같은 테마 두 종목이 같이 터진 때
  await at(sec(10, 19)); assert.equal(await page.textContent("#bursts"), "로봇20.5억10:15로봇가로봇나", "테마마다 한 칸"); assert.equal(await page.isVisible("#bursts .bn"), false, "종목은 접어 둠"); await page.click("#who"); assert.equal(await page.isVisible("#bursts .bn"), true);
  assert.equal(await page.$eval("#bursts .bl", (x) => { const [n, s, w] = [".bn", ".sub", ".bn em"].map((q) => x.querySelector(q).getBoundingClientRect()); return n.top >= s.bottom - 2 && w.right <= x.getBoundingClientRect().right; }), true, "종목 이름이 금액 아래에 다 보임");
  await at(sec(10, 15, 11)); assert.match(await page.textContent("#bursts"), /아직 한 테마/);
  await at(sec(10, 15, 20)); assert.equal(await page.isVisible(".bl.hot"), true); assert.equal(await page.getAttribute("#bursts .bars", "title"), "10분 동안 20.5억"); assert.deepEqual(await page.$$eval("#bursts .bars i", (a) => a.map((x) => x.className)), [...Array(9).fill("zero"), ""], "1분씩 10칸, 마지막이 최근 1분");
  assert.equal(await page.textContent("#idx"), "코스피+1.20%코스닥-0.30%", "그 시각 지수"); assert.equal(await page.isVisible(".bl.pop"), true, "새로 뜨면 번쩍임");
  await at(sec(11, 30)); assert.equal(await page.textContent("#bursts"), "1위로봇1,400억로봇가로봇나", "실시간 주도테마 순위와 거래대금 그대로"); assert.equal(await page.$$eval("#bursts .sub, #bursts button", (a) => a.length), 0, "막 터진 게 없으면 + 없이");
  await page.click("#sound"); assert.equal(await page.getAttribute("#sound", "aria-pressed"), "true"); assert.equal(await page.getAttribute("#sound", "title"), "소리 켜짐");
  await page.click("#replay"); await page.waitForTimeout(500);
  assert.equal(await page.textContent("#state"), "실시간");
  assert.deepEqual(await list(page), ["10:04:00 종목일 4억", "09:58:20 종목일 4억"]);
  assert.equal(await page.isVisible("#rp"), false);
  assert.deepEqual(errors, []);
  await ctx.close();
});
