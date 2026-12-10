// 사이트가 실제로 뜨는지 검사 (PR마다 .github/workflows/smoke.yml 에서 실행)
//  12-07 PR #290이 index.html에서 app.js 줄을 지워 본문이 통째로 빈 화면 → 다시 안 나게
//  1) index.html이 부르는 로컬 스크립트 파일이 다 있는지 + 꼭 있어야 할 스크립트가 빠지지 않았는지
//  2) 모바일·PC 화면으로 띄워서 JS 오류 없음 + 본문 글자가 충분히 그려졌는지
//  3) 아래 탭 5개를 하나씩 눌러서 눌리는지(고른 탭 표시가 바뀌는지)
// 실행: node tools/smoke.mjs  (playwright 필요, 저장소 루트에서)
import { readFileSync, existsSync } from "node:fs";
import { createServer } from "node:http";
import { join, extname } from "node:path";
import { chromium } from "playwright";

const ROOT = process.cwd();
const fails = [];
const fail = (m) => { fails.push(m); console.log("✗ " + m); };

// 1) 스크립트 줄 검사
const html = readFileSync(join(ROOT, "index.html"), "utf8");
const srcs = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]).filter((s) => !/^(https?:)?\/\//.test(s)).map((s) => s.split("?")[0]);
for (const s of srcs) if (!existsSync(join(ROOT, s))) fail(`index.html이 부르는 파일이 없음: ${s}`);
const MUST = ["app.js", "market.js", "invest.js", "seen.js", "lesson.js", "strength.js", "data/leaders.js", "data/events.js", "data/premarket.js"];
for (const s of MUST) if (!srcs.includes(s)) fail(`index.html에서 <script src="${s}"> 줄이 빠짐`);

// 2·3) 브라우저로 띄우기
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp", ".webmanifest": "application/manifest+json" };
const server = createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  const f = join(ROOT, p);
  if (!f.startsWith(ROOT) || !existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": TYPES[extname(f)] || "application/octet-stream" });
  res.end(readFileSync(f));
}).listen(0);
const BASE = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch();
for (const [name, vp] of [["모바일", { width: 390, height: 844 }], ["PC", { width: 1280, height: 900 }]]) {
  const page = await browser.newPage({ viewport: vp, serviceWorkers: "block" });
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("dialog", (d) => d.dismiss());
  await page.goto(`${BASE}/?splash=0&note=kr`, { waitUntil: "load", timeout: 30000 }); // 밤 22시~7시엔 미장노트가 먼저 열려서 국장노트로 고정
  await page.waitForTimeout(2500);
  const len = await page.evaluate(() => document.body.innerText.replace(/\s+/g, "").length);
  console.log(`${name}: 본문 ${len}자`);
  if (len < 600) fail(`${name}: 본문이 거의 비어 있음(${len}자) — 헤더·푸터만 뜨는 빈 화면`);
  const tabs = await page.$$eval("#tabbar button[data-tab]", (bs) => bs.filter((b) => b.offsetParent).map((b) => b.dataset.tab));
  if (name === "모바일" && tabs.length < 5) fail(`${name}: 아래 탭이 ${tabs.length}개뿐`);
  for (const t of tabs) {
    await page.click(`#tabbar button[data-tab="${t}"]`, { timeout: 5000 }).catch((e) => fail(`${name}: '${t}' 탭 클릭 실패 ${e.message.split("\n")[0]}`));
    await page.waitForTimeout(400);
    const on = await page.$eval(`#tabbar button[data-tab="${t}"]`, (b) => b.getAttribute("aria-current"));
    if (on !== "true" && on !== "page") fail(`${name}: '${t}' 탭을 눌러도 안 바뀜`);
  }
  // 미장노트(12-10): 헤더 전환 버튼으로 바꾸면 미장 화면이 보이고 국장 탭은 숨는지
  await page.click("#noteSw", { timeout: 5000 }).catch((e) => fail(`${name}: 미장노트 전환 버튼 클릭 실패 ${e.message.split("\n")[0]}`));
  await page.click('#noteMenu [data-note-to="us"]', { timeout: 5000 }).catch((e) => fail(`${name}: 미장노트 메뉴 클릭 실패 ${e.message.split("\n")[0]}`));
  await page.waitForTimeout(400);
  const us = await page.evaluate(() => ({ note: document.documentElement.dataset.note, shown: !!document.getElementById("usnote")?.offsetParent }));
  if (us.note !== "us" || !us.shown) fail(`${name}: 미장노트로 안 바뀜`);
  for (const t of tabs) {
    await page.click(`#tabbar button[data-tab="${t}"]`, { timeout: 5000 }).catch((e) => fail(`${name}: 미장노트 '${t}' 탭 클릭 실패 ${e.message.split("\n")[0]}`));
    await page.waitForTimeout(300);
    const vis = await page.$eval(`#usnote [data-p="${t}"]`, (el) => !!el.offsetParent && el.innerText.trim().length > 0).catch(() => false);
    if (!vis) fail(`${name}: 미장노트 '${t}' 탭 화면이 비어 있음`);
  }
  for (const e of errs) fail(`${name}: JS 오류 ${e}`);
  await page.close();
}
await browser.close();
server.close();

if (fails.length) { console.log(`\n실패 ${fails.length}건`); process.exit(1); }
console.log("\n✓ 사이트 정상(스크립트·본문·탭)");
