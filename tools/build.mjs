/* ============================================================
 * 링크 미리보기 이미지 · 종목코드 · 앱 아이콘 생성기
 * ------------------------------------------------------------
 *  cd tools && npm install && node build.mjs          ← og.png + data/codes.js + index.html 메타 갱신
 *  node build.mjs --icons                              ← 앱 아이콘(icons/*.png) 다시 만들기
 *
 * GitHub Actions(.github/workflows/build.yml)가 data/ 가 바뀔 때마다 자동 실행합니다.
 * 크롬 경로는 CHROME_PATH 환경변수로 지정 (없으면 playwright 기본 경로).
 * ============================================================ */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://donsan-4.github.io/stock-calendar/";
const rel = (...p) => path.join(ROOT, ...p);
const DOW = ["일", "월", "화", "수", "목", "금", "토"];

const loadWin = (file) => {
  const win = {};
  if (fs.existsSync(file)) vm.runInNewContext(fs.readFileSync(file, "utf8"), { window: win });
  return win;
};

// ── 폰트 (Pretendard, npm 패키지에서 base64로 인라인) ──
const fontDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "node_modules/pretendard/dist/web/static/woff2");
const fontFace = [["Medium", 500], ["Bold", 700], ["ExtraBold", 800], ["Black", 900]].map(([n, w]) => {
  const b64 = fs.readFileSync(path.join(fontDir, `Pretendard-${n}.woff2`)).toString("base64");
  return `@font-face{font-family:P;font-weight:${w};src:url(data:font/woff2;base64,${b64}) format("woff2")}`;
}).join("");

const SECTOR_COLORS = {
  "로봇": "#f97316", "양자·보안": "#7c3aed", "반도체": "#2563eb", "전력설비": "#0d9488", "전선/전력설비": "#0d9488",
  "증권": "#db2777", "남북경협": "#65a30d", "2차전지": "#16a34a", "바이오": "#e11d48", "방산": "#475569", "조선": "#0891b2",
};
const PALETTE = ["#f97316", "#7c3aed", "#2563eb", "#0d9488", "#db2777", "#65a30d", "#0891b2", "#ca8a04", "#e11d48", "#4f46e5"];
const sectorColor = (name) => {
  if (SECTOR_COLORS[name]) return SECTOR_COLORS[name];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// ── 브랜드 마크: 흰 바탕 위 빨간 우상향 라인 (국장 관례: 빨강 = 상승) ──
// detail=false 면 작은 크기(파비콘)용으로 면 채움 없이 굵은 선만.
export const markSvg = ({ detail = true, id = "m" } = {}) => `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" fill="none">
  <defs>
    <linearGradient id="${id}s" x1="10" y1="48" x2="52" y2="14" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#f2525b"/><stop offset="1" stop-color="#c8102e"/></linearGradient>
    <linearGradient id="${id}a" x1="0" y1="16" x2="0" y2="54" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#e0313a" stop-opacity=".22"/><stop offset="1" stop-color="#e0313a" stop-opacity="0"/></linearGradient>
  </defs>
  ${detail ? `<path d="M11 54V46l12-12.5 9 7.5L50 19.5V54z" fill="url(#${id}a)"/><path d="M11 54h42" stroke="#d9dde0" stroke-width="1.6" stroke-linecap="round"/>` : ""}
  <path d="M11 ${detail ? 46 : 47}l12-12.5 9 7.5L51 18.5" stroke="url(#${id}s)" stroke-width="${detail ? 5 : 6.6}" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M40.5 17.5H52v11.5" stroke="url(#${id}s)" stroke-width="${detail ? 5 : 6.6}" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

function ogHtml(ds, L) {
  const [y, m, d] = ds.split("-").map(Number);
  const dow = DOW[new Date(y, m - 1, d).getDay()];
  const secs = L.sectors.slice(0, 3);
  const n = secs.length;
  const rate = (r) => r == null ? "" : r >= 29.5 ? `<span class="rt lim">상한가</span>` : `<span class="rt ${r < 0 ? "neg" : ""}">${r > 0 ? "+" : ""}${r.toFixed(2)}%</span>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>${fontFace}
  *{box-sizing:border-box;margin:0;padding:0}
  body{width:1200px;height:630px;font-family:P,sans-serif;color:#0f1512;letter-spacing:-.02em;overflow:hidden;position:relative;
    background:radial-gradient(800px 420px at 100% 0%,#fdf1f1,transparent 60%),linear-gradient(180deg,#ffffff,#f6f7f8)}
  .deco{position:absolute;right:-20px;bottom:-10px;width:760px;height:400px;opacity:.9}
  .wrap{position:absolute;inset:0;padding:50px 64px 44px;display:flex;flex-direction:column}
  .top{display:flex;align-items:center;gap:16px}
  .mark{width:60px;height:60px;border-radius:17px;background:#fff;border:1px solid #e4e7ea;box-shadow:0 8px 20px -10px rgba(20,30,40,.25);display:grid;place-items:center}
  .mark svg{width:42px;height:42px}
  .brand{font-size:29px;font-weight:800;letter-spacing:-.035em}
  .brand small{display:block;font-size:13px;font-weight:700;letter-spacing:.22em;color:#8a9399;margin-bottom:3px}
  .date{margin-left:auto;font-size:24px;font-weight:800;padding:12px 22px;border-radius:999px;background:#fff;border:1px solid #e4e7ea;box-shadow:0 6px 18px -12px rgba(20,30,40,.3);display:flex;align-items:center;gap:12px;color:#2a3330}
  .date i{width:11px;height:11px;border-radius:50%;background:#e0313a;box-shadow:0 0 0 5px rgba(224,49,58,.14)}
  h1{margin:36px 0 24px;font-size:50px;font-weight:900;letter-spacing:-.05em;line-height:1.1}
  h1 em{font-style:normal;color:#d01f2e}
  h1 span{color:#9aa2a7;font-weight:300;margin:0 6px}
  .cards{flex:1;display:grid;grid-template-columns:repeat(${n},1fr);gap:18px;min-height:0;position:relative}
  .c{position:relative;border-radius:22px;padding:24px 26px;background:rgba(255,255,255,.94);border:1px solid #e3e6e9;box-shadow:0 22px 44px -26px rgba(20,30,40,.35),0 2px 6px rgba(20,30,40,.04);overflow:hidden;display:flex;flex-direction:column}
  .c::before{content:"";position:absolute;left:0;top:0;right:0;height:4px;background:linear-gradient(90deg,var(--c),color-mix(in srgb,var(--c) 0%,transparent) 80%)}
  .rs{font-size:${n === 3 ? 17 : 19}px;font-weight:500;color:#6b757a;line-height:1.45;margin:-6px 0 16px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .rk{font-size:15px;font-weight:800;letter-spacing:.16em;color:#9aa2a7;display:flex;align-items:center;gap:8px}
  .rk i{width:8px;height:8px;border-radius:50%;background:var(--c)}
  .nm{font-size:${n === 1 ? 60 : n === 2 ? 50 : 40}px;font-weight:900;letter-spacing:-.05em;line-height:1.1;margin:8px 0 16px}
  ul{list-style:none;display:flex;flex-direction:column;gap:8px;margin-top:auto}
  li{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:${n === 3 ? 22 : 25}px;font-weight:800;padding:10px 15px;border-radius:12px;background:#f4f6f7;color:#1b2320}
  li span:first-child{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
  .rt{color:#d81f2c;font-size:.86em;flex:0 0 auto}
  .rt.neg{color:#1f5fd6}
  .rt.lim{color:#fff;background:linear-gradient(180deg,#f0444c,#cf1b2a);padding:3px 10px;border-radius:8px;font-size:.72em}
  .foot{margin-top:20px;display:flex;justify-content:space-between;font-size:18px;font-weight:700;color:#8a9399;position:relative}
  .foot b{color:#3b4541}
  </style></head><body>
  <svg class="deco" viewBox="0 0 760 400" fill="none"><defs><linearGradient id="dg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e0313a" stop-opacity=".09"/><stop offset="1" stop-color="#e0313a" stop-opacity="0"/></linearGradient></defs>
    <path d="M0 360 L140 300 L240 330 L380 220 L470 250 L620 120 L760 60 V400 H0Z" fill="url(#dg)"/>
    <path d="M0 360 L140 300 L240 330 L380 220 L470 250 L620 120 L760 60" stroke="#e0313a" stroke-opacity=".22" stroke-width="3" stroke-linejoin="round"/></svg>
  <div class="wrap">
    <div class="top"><div class="mark">${markSvg({ id: "og" })}</div><div class="brand"><small>DONSAN · K-MARKET</small>돈산 국장 캘린더</div>
      <div class="date"><i></i>${m}.${String(d).padStart(2, "0")} (${dow}) 장마감</div></div>
    <h1><em>${m}월 ${d}일</em> 주도섹터<span>·</span>주도주</h1>
    <div class="cards">${secs.map((s, i) => `<div class="c" style="--c:${sectorColor(s.name)}">
      <span class="rk"><i></i>0${i + 1}</span><div class="nm">${esc(s.name)}</div>${s.reason ? `<p class="rs">${esc(s.reason)}</p>` : ""}
      <ul>${s.stocks.slice(0, 3).map((x) => `<li><span>${esc(x.name)}</span>${rate(x.rate)}</li>`).join("")}</ul></div>`).join("")}</div>
    <div class="foot"><span>매일 장마감 후 업데이트 · 증시 일정·재료 캘린더</span><b>donsan-4.github.io/stock-calendar</b></div>
  </div></body></html>`;
}

// 앱 아이콘: 흰 바탕(은은한 펄 그라데이션) + 빨간 우상향 마크
function iconHtml(size, { maskable = false, apple = false, small = false } = {}) {
  const pad = maskable ? 0.22 : apple ? 0.17 : small ? 0.06 : 0.15;
  const rounded = !(maskable || apple);
  const r = rounded ? size * 0.225 : 0;
  return `<!doctype html><html><head><style>*{margin:0}body{width:${size}px;height:${size}px;background:transparent}
  .i{width:100%;height:100%;box-sizing:border-box;border-radius:${r}px;display:grid;place-items:center;
    background:radial-gradient(${size * 0.9}px ${size * 0.7}px at 80% 10%,#fff3f3,transparent 70%),linear-gradient(180deg,#ffffff,#f1f3f5);
    ${rounded && !small ? `box-shadow:inset 0 0 0 ${Math.max(1, size / 192)}px #e3e6e9;` : ""}}
  svg{width:${(1 - pad * 2) * 100}%;height:${(1 - pad * 2) * 100}%}</style></head><body><div class="i">${markSvg({ detail: !small, id: "i" })}</div></body></html>`;
}

// ── 종목코드: KRX 상장법인 목록(KIND)에서 이름 → 코드 ──
async function fetchKrxCodes() {
  const res = await fetch("https://kind.krx.co.kr/corpgeneral/corpList.do?method=download&searchType=13", { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error("KIND " + res.status);
  const html = new TextDecoder("euc-kr").decode(await res.arrayBuffer());
  const map = {};
  for (const row of html.split(/<tr>/i).slice(2)) {
    const tds = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1].replace(/<[^>]+>/g, "").trim());
    if (tds.length >= 3 && /^[0-9A-Z]{6}$/.test(tds[2])) map[tds[0]] = tds[2];
  }
  if (Object.keys(map).length < 1000) throw new Error("KIND 목록이 이상함");
  return map;
}

function stockNames(LEADERS, PREMARKET = {}) {
  const names = new Set();
  // 장전뉴스 관련주 (종목명 문자열)
  for (const P of Object.values(PREMARKET)) {
    P.themes?.forEach((t) => { t.stocks?.forEach((n) => names.add(n)); t.subs?.forEach((u) => u.stocks?.forEach((n) => names.add(n))); });
  }
  for (const L of Object.values(LEADERS)) {
    L.sectors?.forEach((s) => s.stocks?.forEach((x) => names.add(x.name)));
    L.themes?.forEach((t) => t.stocks?.forEach((x) => names.add(x.name)));
    L.features?.forEach((x) => names.add(x.name));
    L.highs?.forEach((x) => names.add(x.name));
  }
  return names;
}

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  const shot = async (html, w, h, out, transparent = false, scale = 1) => {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
    await page.setContent(html, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: out, omitBackground: transparent });
    await page.close();
    console.log("✓", path.relative(ROOT, out));
  };

  if (process.argv.includes("--icons")) {
    fs.mkdirSync(rel("icons"), { recursive: true });
    await shot(iconHtml(192), 192, 192, rel("icons/icon-192.png"), true);
    await shot(iconHtml(512), 512, 512, rel("icons/icon-512.png"), true);
    await shot(iconHtml(512, { maskable: true }), 512, 512, rel("icons/maskable-512.png"));
    await shot(iconHtml(180, { apple: true }), 180, 180, rel("icons/apple-touch-icon.png"));
    await shot(iconHtml(128, { small: true }), 128, 128, rel("icons/favicon-32.png"), true, 0.25); // 아주 작은 창은 캡처가 멈춰서 축소 캡처
    fs.writeFileSync(rel("icons/favicon.svg"), markSvg({ detail: false, id: "f" }).replace("<defs>", `<rect width="64" height="64" rx="14" fill="#fff"/><defs>`));
    console.log("✓ icons/favicon.svg");
    await browser.close();
    return;
  }

  const LEADERS = loadWin(rel("data/leaders.js")).LEADERS || {};
  const PREMARKET = fs.existsSync(rel("data/premarket.js")) ? (loadWin(rel("data/premarket.js")).PREMARKET || {}) : {};
  const dates = Object.keys(LEADERS).sort();
  const latest = dates[dates.length - 1];

  // 1) 종목코드
  const codesFile = rel("data/codes.js");
  const codes = { ...(loadWin(codesFile).STOCK_CODES || {}) };
  try {
    const krx = await fetchKrxCodes();
    let added = 0;
    for (const n of stockNames(LEADERS, PREMARKET)) if (krx[n] && codes[n] !== krx[n]) { codes[n] = krx[n]; added++; }
    console.log(`✓ 종목코드 ${added}개 추가/수정 (총 ${Object.keys(codes).length})`);
  } catch (e) {
    console.warn("! 종목코드 갱신 건너뜀:", e.message);
  }
  const sorted = Object.fromEntries(Object.entries(codes).sort(([a], [b]) => a.localeCompare(b, "ko")));
  fs.writeFileSync(codesFile, `/* 종목명 → 종목코드 (tools/build.mjs 가 KRX 목록에서 자동 생성 · 직접 추가해도 됨)\n * 여기 없는 종목은 네이버 검색으로 연결됩니다. */\nwindow.STOCK_CODES = ${JSON.stringify(sorted, null, 2)};\n`);

  // 2) 링크 미리보기 이미지
  if (latest) {
    await shot(ogHtml(latest, LEADERS[latest]), 1200, 630, rel("og.png"));
    const [, m, d] = latest.split("-").map(Number);
    const desc = `${m}/${d} 주도섹터: ${LEADERS[latest].sectors.map((s) => `${s.name}(${s.stocks.slice(0, 2).map((x) => x.name).join("·")})`).join(", ")} · 증시 일정·재료 · 장전뉴스`;
    let html = fs.readFileSync(rel("index.html"), "utf8");
    html = html
      .replace(/(<meta property="og:image" content=")[^"]*(")/, `$1${SITE}og.png?v=${latest}$2`)
      .replace(/(<meta name="twitter:image" content=")[^"]*(")/, `$1${SITE}og.png?v=${latest}$2`)
      .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${esc(desc)}$2`);
    fs.writeFileSync(rel("index.html"), html);
    console.log("✓ index.html 미리보기 메타 →", latest);
  }
  await browser.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
