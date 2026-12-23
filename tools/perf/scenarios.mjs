// 돈산 통합·성능 테스트 (12-20 사용자 "performance·load·stress·integration test, 병목 찾고 버벅이면 개선, 컨트롤타워에 반영")
//
// 무엇: 진짜 사용자처럼 헤드리스 크롬으로 화면을 열고 누르면서
//   · 통합 테스트: 각 화면이 자료까지 제대로 채워지는지(빈 칸·JS 오류·실패한 요청)
//   · 성능 테스트: 느린 폰(CPU 4배 느리게) 기준 첫 화면·탭 전환·스크롤이 얼마나 걸리는지, 버벅임(50ms 넘는 긴 작업) 합계,
//                  어떤 요청(API·파일)이 느린지, 어떤 코드(파일·함수)가 CPU를 많이 쓰는지
// 실행: node tools/perf/scenarios.mjs [--base https://donsan.kr] [--out perf.json]
//   --base 없으면 저장소 폴더를 직접 띄움(PR 검사용). 자료(시세·뉴스)는 늘 실제 서버에서 받음
// 결과: --out JSON(컨트롤타워가 읽음, .github/workflows/perf.yml 이 perf-data 브랜치에 올림) + 화면 출력 요약. 통합 테스트가 하나라도 실패하면 종료 코드 1
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join, extname } from "node:path";
import { chromium } from "playwright";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg("--out", "");
let BASE = arg("--base", "");
const CPU = +arg("--cpu", 4);

// 기준(느린 폰 = CPU 4배 느림). 넘으면 노랑, 2배 넘으면 빨강
export const LIMITS = { load: 3000, tab: 300, tbt: 600, req: 1500 };

let server = null;
if (!BASE) {
  const ROOT = process.cwd();
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp", ".webmanifest": "application/manifest+json" };
  server = createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    const f = join(ROOT, p);
    if (!f.startsWith(ROOT) || !existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": TYPES[extname(f)] || "application/octet-stream" });
    res.end(readFileSync(f));
  }).listen(0);
  BASE = `http://localhost:${server.address().port}`;
}

const px = process.env.HTTPS_PROXY ? new URL(process.env.HTTPS_PROXY) : null; // Claude 작업 환경용(Actions 에선 없음)
const browser = await chromium.launch(px ? { proxy: { server: `${px.protocol}//${px.host}`, bypass: "localhost,127.0.0.1" }, args: ["--ignore-certificate-errors"] } : {});

const results = [];
const slowReqs = new Map(); // 주소(꼬리표 뺀) → 가장 느린 ms
const cpuFiles = new Map(), cpuFns = new Map();

async function page(opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.pc ? { width: 1280, height: 900 } : { width: 390, height: 844 }, isMobile: !opts.pc, hasTouch: !opts.pc, serviceWorkers: "block", ignoreHTTPSErrors: !!px });
  if (px) await ctx.route("https://cdn.jsdelivr.net/**", (r) => r.fulfill({ body: "", contentType: "text/css" })); // 작업 환경에선 글꼴 CDN 막힘
  const p = await ctx.newPage();
  const cdp = await ctx.newCDPSession(p);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: opts.pc ? 1 : CPU });
  const st = { errs: [], failed: [], reqs: [] };
  p.on("pageerror", (e) => st.errs.push(String(e.message).slice(0, 160)));
  p.on("dialog", (d) => d.dismiss());
  p.on("requestfailed", (r) => { const u = r.url(); if (!/goatcounter|gc\.zgo\.at|jsdelivr/.test(u) && r.failure()?.errorText !== "net::ERR_ABORTED") st.failed.push(`${r.failure()?.errorText} ${u.slice(0, 120)}`); });
  p.on("requestfinished", (r) => {
    const t = r.timing(); const ms = Math.round(t.responseEnd);
    const u = r.url().replace(/[?#].*$/, "").replace(/[0-9a-f]{40}/g, "<번호>").replace(/\d{4}-\d{2}-\d{2}/g, "<날짜>");
    if (ms > 0) { st.reqs.push([u, ms]); if (!slowReqs.has(u) || slowReqs.get(u) < ms) slowReqs.set(u, ms); }
  });
  // '오늘' 날짜 파일이 아직 없는 404(휴장일·장 전)는 정상 → 헛요청으로만 셈
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  st.miss = [];
  p.on("response", (r) => { const u = r.url(); if (r.status() < 400 || /goatcounter|gc\.zgo\.at|favicon/.test(u)) return; if (r.status() === 404 && u.includes(today)) st.miss.push(u.slice(0, 120)); else st.failed.push(`${r.status()} ${u.slice(0, 120)}`); });
  await p.addInitScript(() => {
    window.__lt = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration)); }).observe({ type: "longtask", buffered: true });
    try { localStorage.setItem("sc:splash", new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)); } catch {}
  });
  return { p, cdp, st, close: () => ctx.close() };
}
const lt = (p) => p.evaluate(() => { const a = window.__lt; window.__lt = []; return a; });
const tbtOf = (a) => a.reduce((s, d) => s + Math.max(0, d - 50), 0);
const frame = (p) => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const txtLen = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return e ? (e.innerText || "").replace(/\s+/g, "").length : -1; }, sel);

function add(r) {
  results.push(r);
  const mark = r.ok ? "✓" : "✗";
  console.log(`${mark} ${r.name}: ${r.ms != null ? r.ms + "ms" : ""}${r.tbt != null ? ` · 버벅임 ${r.tbt}ms` : ""}${r.checks?.filter((c) => !c.ok).map((c) => ` · 실패: ${c.name}`).join("") || ""}`);
}
const check = (name, ok, v) => ({ name, ok: !!ok, v });

function cpuFrom(profile) {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  profile.samples.forEach((id, i) => {
    const n = byId.get(id), ms = (profile.timeDeltas[i] || 0) / 1000;
    const f = n.callFrame.url.split("/").pop().split("?")[0];
    if (!f) return;
    cpuFiles.set(f, (cpuFiles.get(f) || 0) + ms);
    const k = `${f} ${n.callFrame.functionName || "(이름 없음)"}:${n.callFrame.lineNumber + 1}`;
    cpuFns.set(k, (cpuFns.get(k) || 0) + ms);
  });
}

// ── 1. 국장노트 첫 화면 + 탭 전환 + 스크롤 (느린 폰) ──
{
  const { p, cdp, st, close } = await page();
  await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 500 }); await cdp.send("Profiler.start");
  const t0 = Date.now();
  await p.goto(`${BASE}/`, { waitUntil: "load", timeout: 60000 });
  const load = Date.now() - t0;
  await p.waitForTimeout(5000); // 실시간 자료·미리 계산까지
  const nav = await p.evaluate(() => { const fcp = performance.getEntriesByName("first-contentful-paint")[0]; return { fcp: fcp ? Math.round(fcp.startTime) : null }; });
  const a = await lt(p);
  const body = await txtLen(p, "body");
  add({ id: "kr-load", name: "국장노트 첫 화면(느린 폰)", ms: load, fcp: nav.fcp, tbt: tbtOf(a), longMax: Math.max(0, ...a),
    ok: !st.errs.length && body > 800, checks: [check("JS 오류 없음", !st.errs.length, st.errs[0]), check("본문이 채워짐", body > 800, body)] });

  // 12-23 사용자 "다음부터 그런 실수 안 하게": 마지막 장마감 주도테마 카드에 남의 종목·안 맞는 기사가 들어올 뻔했는지(app.js rxCheck). 걸린 것은 화면에서 이미 빠짐
  const rx = await p.evaluate(() => (window.rxCheck ? window.rxCheck() : null)).catch((e) => ({ err: String(e.message).slice(0, 160) }));
  const arts = (rx?.themes || []).flatMap((t) => t.arts);
  add({ id: "kr-theme", name: "주도테마 묶음·기사 점검", day: rx?.day, skip: rx?.skip || [], themes: rx?.themes || [],
    ok: !!rx && !rx.err && new Set(arts).size === arts.length, checks: [check("점검이 돎", !!rx && !rx.err, rx?.err), check("같은 기사가 두 번 안 나옴", new Set(arts).size === arts.length)] });

  const TABS = [["brief", "1분시황", "#tabbar [data-tab=brief]"], ["index", "지수·수급"], ["news", "당일뉴스"], ["leaders", "주도테마"], ["events", "일정이슈"]];
  for (const [tab, name] of TABS) {
    await lt(p);
    const s = await p.evaluate(() => performance.now());
    await p.click(`#tabbar [data-tab="${tab}"]`);
    await frame(p);
    const ms = Math.round((await p.evaluate(() => performance.now())) - s);
    await p.waitForTimeout(1500);
    const b = await lt(p);
    const sel = await p.evaluate((t) => document.querySelector(`#tabbar [data-tab="${t}"]`)?.getAttribute("aria-current"), tab);
    const main = await txtLen(p, "main") ;
    add({ id: `kr-tab-${tab}`, name: `탭 전환: ${name}`, ms, tbt: tbtOf(b), longMax: Math.max(0, ...b),
      ok: sel === "true" || sel === "page", checks: [check("탭이 눌림", sel === "true" || sel === "page", sel), check("내용 있음", main !== 0, main)] });
  }
  // 당일뉴스 스크롤 버벅임
  await p.click(`#tabbar [data-tab="news"]`); await p.waitForTimeout(800); await lt(p);
  for (let i = 0; i < 12; i++) { await p.mouse.wheel(0, 700); await p.waitForTimeout(120); }
  const sc = await lt(p);
  add({ id: "kr-scroll", name: "당일뉴스 스크롤", tbt: tbtOf(sc), longMax: Math.max(0, ...sc), ok: true, checks: [] });
  // 미장노트로 바꾸기
  await p.evaluate(() => window.scrollTo(0, 0)); await lt(p);
  const s2 = await p.evaluate(() => performance.now());
  const sw = await p.$("#noteSw");
  if (sw) { await sw.click(); await frame(p); }
  const ms2 = Math.round((await p.evaluate(() => performance.now())) - s2);
  await p.waitForTimeout(2500);
  const b2 = await lt(p);
  const us = await p.evaluate(() => document.documentElement.dataset.note || "");
  add({ id: "us-switch", name: "미장노트로 바꾸기", ms: ms2, tbt: tbtOf(b2), longMax: Math.max(0, ...b2), ok: !!sw && !st.errs.length, checks: [check("전환 버튼 있음", !!sw), check("JS 오류 없음", !st.errs.length, st.errs[0]), check("미장 표시", us === "us", us)] });

  const { profile } = await cdp.send("Profiler.stop");
  cpuFrom(profile);
  add({ id: "kr-net", name: "국장노트 요청", ok: st.failed.length === 0, miss: st.miss.length, reqs: st.reqs.length, checks: [check("실패한 요청 없음", !st.failed.length, st.failed.slice(0, 5).join(" | ")), check(`오늘 파일 없음(정상) ${st.miss.length}건`, true)] });
  await close();
}

// ── 2. 다른 화면들 첫 화면 ──
for (const [id, path, name, sel, min] of [
  ["radar", "/radar.html", "실시간 레이더", "body", 200],
  ["race", "/race.html", "실시간 주도주", "body", 100],
  ["disc", "/disclosure.html", "주요 공시", "body", 200],
  ["trend", "/trend.html", "뉴스 관심도", "body", 200],
  ["themes", "/themes.html", "테마사전", "#tdMap", 100],
  ["pc", "/", "국장노트 PC", "body", 800],
]) {
  const { p, st, close } = await page({ pc: id === "pc" });
  const t0 = Date.now();
  let err = null;
  await p.goto(`${BASE}${path}`, { waitUntil: "load", timeout: 60000 }).catch((e) => (err = e.message));
  const ms = Date.now() - t0;
  await p.waitForTimeout(4000);
  const a = await lt(p);
  const n = await txtLen(p, sel);
  add({ id: `page-${id}`, name: `${name} 첫 화면${id === "pc" ? "" : "(느린 폰)"}`, ms, tbt: tbtOf(a), longMax: Math.max(0, ...a),
    ok: !err && !st.errs.length && n >= min, checks: [check("열림", !err, err), check("JS 오류 없음", !st.errs.length, st.errs[0]), check("내용 있음", n >= min, n), check("실패한 요청 없음", !st.failed.length, st.failed.slice(0, 3).join(" | "))] });
  await close();
}
await browser.close();
if (server) server.close();

// ── 결과 ──
const slow = [...slowReqs].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([u, ms]) => ({ u, ms }));
const cpu = { files: [...cpuFiles].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([f, ms]) => ({ f, ms: Math.round(ms) })), fns: [...cpuFns].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([f, ms]) => ({ f, ms: Math.round(ms) })) };
const out = { at: Date.now(), base: BASE.startsWith("http://localhost") ? "저장소(PR)" : BASE, cpuRate: CPU, limits: LIMITS, results, slow, cpu, ok: results.every((r) => r.ok) };
console.log("\n느린 요청 TOP"); slow.slice(0, 8).forEach((x) => console.log(`  ${x.ms}ms ${x.u}`));
console.log("CPU 많이 쓰는 코드(느린 폰 기준, 국장노트 한 바퀴)"); cpu.fns.forEach((x) => console.log(`  ${x.ms}ms ${x.f}`));
if (OUT) writeFileSync(OUT, JSON.stringify(out, null, 1));
if (!out.ok) { console.log("\n통합 테스트 실패 있음"); process.exit(1); }
