// 화면 끝까지 시험(E2E): 실제 index.html 을 헤드리스 크롬으로 띄워 탭을 차례로 눌러 봄
// 바깥 자료는 녹화본(fixtures, 종목 이름·코드는 가짜)으로 바꿔 끼우고 시계를 녹화 시각에 멈춰서 매번 같은 화면
// 실행: node --test "tests/e2e/*.e2e.mjs"   (playwright 필요)
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve, replay, loadIndex } from "./server.mjs";

const IX = loadIndex();
const VIEWS = { 모바일: { width: 390, height: 844, isMobile: true, hasTouch: true }, PC: { width: 1280, height: 900 } };
const TABS = ["brief", "index", "news", "leaders", "events"];
let S, browser;
before(async () => { S = serve(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); S?.close(); });

async function open(view, theme) {
  const ctx = await browser.newContext({ viewport: { width: view.width, height: view.height }, isMobile: !!view.isMobile, hasTouch: !!view.hasTouch, serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addInitScript((t) => { try { localStorage.setItem("sc:theme", JSON.stringify(t)); localStorage.setItem("sc:themeUs", JSON.stringify(t)); } catch {} }, theme);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message || e)));
  await page.clock.install({ time: IX.at });
  await replay(page, IX);
  await page.goto(`${S.base}/?splash=0&note=kr`);
  await page.waitForSelector("#tabbar button[data-tab]", { timeout: 15000 });
  await page.waitForTimeout(2500);
  return { ctx, page, errors };
}
const text = (page, sel) => page.evaluate((s) => document.querySelector(s)?.innerText || "", sel);
async function tab(page, t) { await page.click(`#tabbar button[data-tab="${t}"]`); await page.waitForTimeout(700); }
const lum = (page) => page.evaluate(() => {
  const c = getComputedStyle(document.body).backgroundColor.match(/\d+/g).map(Number);
  return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
});

assert.ok(IX, "tests/e2e/fixtures/index.json 없음: node tests/e2e/record.mjs && node tests/e2e/make-fixtures.mjs");

for (const [vn, view] of Object.entries(VIEWS)) for (const theme of ["light", "dark"]) {
  describe(`${vn} ${theme === "dark" ? "다크" : "라이트"}`, () => {
    let P;
    before(async () => { P = await open(view, theme); });
    after(async () => { await P?.ctx.close(); });

    test("바탕색이 테마대로", async () => {
      const L = await lum(P.page);
      if (theme === "dark") assert.ok(L < 0.35, `다크인데 밝음 ${L}`); else assert.ok(L > 0.75, `라이트인데 어두움 ${L}`);
    });
    test("아래(PC는 위) 탭 5개 순서", async () => {
      const ids = await P.page.$$eval("#tabbar button[data-tab]", (b) => b.map((x) => x.dataset.tab));
      assert.deepEqual(ids, TABS);
    });
    test("1분시황: 거래대금 TOP10 롤링·1분 시황·종목압축·지수", async () => {
      await tab(P.page, "brief");
      assert.equal(await P.page.locator("#ticker .tk-it").count(), 10, "거래대금 TOP10 줄 10개 아님");
      const br = await text(P.page, "#brief");
      for (const w of ["돈의 양", "돈의 방향", "돈의 심리"]) assert.match(br, new RegExp(w), `1분시황에 ${w} 줄 없음`);
      const fl = await text(P.page, "#flow");
      assert.match(fl, /1초 종목압축/);
      assert.match(fl, /2,000억|1,500억/);
      const mk = await text(P.page, "#market");
      assert.match(mk, /코스피/); assert.match(mk, /코스닥/);
    });
    test("종목압축 머리 누르면 접고 펴기", async () => {
      const head = P.page.locator("#flow .fl-head").first();
      const was = await P.page.$eval("#flow", (e) => e.innerHTML.length);
      await head.click(); await P.page.waitForTimeout(300);
      const now = await P.page.$eval("#flow", (e) => e.innerHTML.length);
      const cls1 = await P.page.$eval("#flow .fl-head", (e) => (e.closest(".open") ? 1 : 0) + (e.classList.contains("open") ? 2 : 0));
      await head.click(); await P.page.waitForTimeout(300);
      const cls2 = await P.page.$eval("#flow .fl-head", (e) => (e.closest(".open") ? 1 : 0) + (e.classList.contains("open") ? 2 : 0));
      assert.ok(cls1 !== cls2 || was !== now, "눌러도 바뀌는 게 없음");
    });
    test("1분시황 접힌 칸: 자세히 누르면 펼치고 다시 접기", async () => {
      const vis = (sel) => P.page.evaluate((q) => [...document.querySelectorAll(q)].some((e) => e.offsetWidth > 0), sel);
      for (const [btn, sel] of [["#brief [data-fold='mx']", "#brief .mx-fng:not([data-lv])"], ["#flow [data-flmore]", "#flow .fl-note > span:first-child"]]) {
        assert.equal(await vis(sel), false, `${sel} 처음부터 보임`);
        await P.page.locator(btn).click(); await P.page.waitForTimeout(200);
        assert.equal(await vis(sel), true, `${btn} 눌러도 안 펼쳐짐`);
        await P.page.locator(btn).click(); await P.page.waitForTimeout(200);
        assert.equal(await vis(sel), false, `${btn} 다시 눌러도 안 접힘`);
      }
    });
    test("1분시황 글씨 위계: 섹션 제목 > 묶음 제목 > 내용 > 곁가지, 칸마다 같은 값", async () => {
      const m = await P.page.evaluate(() => {
        const g = (q) => [...document.querySelectorAll(q)].filter((e) => e.offsetWidth).map((e) => { const c = getComputedStyle(e); return { f: `${c.fontSize}/${c.fontWeight}`, x: Math.round(e.getBoundingClientRect().left) }; });
        return { t1: g("#market .mk-head .eyebrow, #brief .br-head h2, #brief .br-sec h3 > span:first-child, #flow .fl-head h2, #usmk .mc-head h3, #macro .mc-head h3"),
          t2: g("#brief .mx-k, #brief .br-rh .br-tm, #flow .fl-tm:not(.etc)"), t3: g("#brief .mx-t, #brief .br-et mark, #brief .br-t, #flow .fl-stk, #usmk .us-nm"), t4: g("#brief .br-d, #brief .br-amt, #flow .fl-a, #macro .mc-name") };
      });
      const sizes = Object.entries(m).filter(([, v]) => v.length).map(([k, v]) => { const u = [...new Set(v.map((x) => x.f))]; assert.equal(u.length, 1, `${k} 단계 글씨가 칸마다 다름: ${u}`); return parseFloat(u[0]); });
      for (let i = 1; i < sizes.length; i++) assert.ok(sizes[i - 1] > sizes[i], `위계 뒤집힘 ${sizes}`);
      if (view.isMobile) assert.equal(new Set(m.t1.map((x) => x.x)).size, 1, `섹션 제목 왼쪽 끝이 다름: ${m.t1.map((x) => x.x)}`);
    });
    test("국장·미장 버튼: 지금 보는 쪽만 색이 참", async () => {
      const bg = await P.page.evaluate(() => [".ns-a", ".ns-b"].map((q) => getComputedStyle(document.querySelector(`#noteSw ${q}`)).backgroundColor));
      assert.notEqual(bg[0], "rgba(0, 0, 0, 0)"); assert.equal(bg[1], "rgba(0, 0, 0, 0)");
    });
    test("지수·수급: 차트와 투자자별 순매수", async () => {
      await tab(P.page, "index");
      const t = await text(P.page, "#ix");
      for (const w of ["코스피", "외국인", "기관"]) assert.match(t, new RegExp(w));
      assert.ok(await P.page.locator("#ix svg").count() >= 1, "지수 그래프 없음");
    });
    test("당일뉴스: 재료 성격 칩 3개·기사 링크·칩 켜고 끄기", async () => {
      await tab(P.page, "news");
      const chips = P.page.locator("#detail [data-snpf]");
      assert.equal(await chips.count(), 3);
      assert.ok(await P.page.locator("#detail a[href^='http']").count() >= 5, "기사 링크 5개 미만");
      const f = P.page.locator("#detail [data-snpf='f']").first();
      const a0 = await f.getAttribute("aria-pressed");
      await f.click(); await P.page.waitForTimeout(300);
      const a1 = await P.page.locator("#detail [data-snpf='f']").first().getAttribute("aria-pressed");
      assert.notEqual(a0, a1, "신선 칩 눌러도 그대로");
      await P.page.locator("#detail [data-snpf='f']").first().click(); await P.page.waitForTimeout(300);
    });
    test("주도테마: 실시간 조회순위·레이더", async () => {
      await tab(P.page, "leaders");
      assert.ok(await P.page.locator("#viewRank li").count() >= 10, "조회순위 10개 미만");
      assert.ok(await P.page.locator("#rdLive").count() === 1, "실시간 주도테마 칸 없음");
      assert.ok(await P.page.locator("#rcLive").count() === 1, "실시간 주도주 칸 없음");
    });
    test("일정이슈: 중요도 줄·한 달 펼치기", async () => {
      await tab(P.page, "events");
      assert.match(await text(P.page, "#detail"), /중요도/);
      const cells = () => P.page.locator("#detail .ag-strip .as-d").count();
      const c0 = await cells();
      assert.equal(c0, 14, `2주 달력 칸 ${c0}개`);
      const btn = P.page.locator("#detail [data-agfull]").first();
      if (await btn.count()) {
        await btn.click(); await P.page.waitForTimeout(400);
        assert.ok((await cells()) > c0, `한 달 펼쳐도 칸 수 그대로 ${c0}`);
        const back = P.page.locator("#detail [data-agfull]").first();
        if (await back.count()) { await back.click(); await P.page.waitForTimeout(300); }
      } else assert.fail("한 달 펼치기 버튼 없음");
    });
    test("미장노트 전환하고 돌아오기", async () => {
      await P.page.click("#noteSw"); await P.page.waitForTimeout(1500);
      assert.equal(await P.page.evaluate(() => document.documentElement.dataset.note || new URL(location).searchParams.get("note")), "us");
      for (const t of TABS) {
        const b = P.page.locator(`#tabbar button[data-tab="${t}"]`);
        await b.click(); await P.page.waitForTimeout(500);
        const n = await P.page.evaluate((t) => document.querySelector(`#usnote [data-p="${t}"]`)?.innerText.length || 0, t);
        assert.ok(n > 100, `미장노트 ${t} 칸이 비어 있음(${n}자)`);
      }
      await P.page.click("#noteSw"); await P.page.waitForTimeout(1500);
      assert.equal(await P.page.evaluate(() => document.documentElement.dataset.note || new URL(location).searchParams.get("note")), "kr");
    });
    test("자바스크립트 오류 없음", () => {
      assert.deepEqual(P.errors, []);
    });
  });
}
