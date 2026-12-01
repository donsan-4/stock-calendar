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
const MARK = `<svg viewBox="0 0 32 32" fill="none" stroke="#d9b96a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M6 22l6.5-7 4.5 4.5L26 9"/><circle cx="26" cy="9" r="2.2" fill="#d9b96a" stroke="none"/></svg>`;

function ogHtml(ds, L) {
  const [y, m, d] = ds.split("-").map(Number);
  const dow = DOW[new Date(y, m - 1, d).getDay()];
  const secs = L.sectors.slice(0, 3);
  const n = secs.length;
  const rate = (r) => r == null ? "" : r >= 29.5 ? `<span class="rt lim">상한가</span>` : `<span class="rt ${r < 0 ? "neg" : ""}">${r > 0 ? "+" : ""}${r.toFixed(2)}%</span>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>${fontFace}
  *{box-sizing:border-box;margin:0;padding:0}
  body{width:1200px;height:630px;font-family:P,sans-serif;color:#fff;letter-spacing:-.02em;overflow:hidden;
    background:radial-gradient(900px 500px at 90% -10%,rgba(217,185,106,.22),transparent 60%),radial-gradient(700px 500px at -10% 110%,rgba(19,146,106,.35),transparent 60%),#0b1a15}
  .wrap{position:absolute;inset:0;padding:54px 64px 46px;display:flex;flex-direction:column}
  .top{display:flex;align-items:center;gap:16px}
  .mark{width:58px;height:58px;border-radius:16px;background:#12271f;border:1.5px solid rgba(217,185,106,.4);display:grid;place-items:center}
  .mark svg{width:34px;height:34px}
  .brand{font-size:30px;font-weight:800}
  .brand small{display:block;font-size:14px;font-weight:700;letter-spacing:.18em;color:#d9b96a;margin-bottom:2px}
  .date{margin-left:auto;font-size:26px;font-weight:800;padding:12px 24px;border-radius:999px;background:rgba(255,255,255,.08);border:1.5px solid rgba(255,255,255,.14);display:flex;align-items:center;gap:12px}
  .date i{width:12px;height:12px;border-radius:50%;background:#3fc495;box-shadow:0 0 0 5px rgba(63,196,149,.2)}
  h1{margin:40px 0 24px;font-size:50px;font-weight:900;letter-spacing:-.045em}
  h1 em{font-style:normal;color:#e9cf8c}
  .cards{flex:1;display:grid;grid-template-columns:repeat(${n},1fr);gap:20px;min-height:0}
  .c{position:relative;border-radius:22px;padding:26px 28px;background:linear-gradient(160deg,rgba(255,255,255,.1),rgba(255,255,255,.035));border:1.5px solid rgba(255,255,255,.12);overflow:hidden;display:flex;flex-direction:column}
  .c::before{content:"";position:absolute;left:0;top:0;right:0;height:6px;background:linear-gradient(90deg,var(--c),transparent 90%)}
  .c::after{content:"";position:absolute;right:-70px;top:-70px;width:240px;height:240px;border-radius:50%;background:radial-gradient(closest-side,color-mix(in srgb,var(--c) 45%,transparent),transparent);opacity:.6}
  .rk{font-size:17px;font-weight:800;letter-spacing:.14em;color:color-mix(in srgb,var(--c) 60%,#fff)}
  .nm{font-size:${n === 1 ? 64 : n === 2 ? 52 : 42}px;font-weight:900;letter-spacing:-.045em;line-height:1.1;margin:6px 0 16px;position:relative}
  ul{list-style:none;display:flex;flex-direction:column;gap:9px;position:relative}
  li{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:${n === 3 ? 23 : 26}px;font-weight:800;padding:10px 16px;border-radius:12px;background:rgba(255,255,255,.07)}
  li span:first-child{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
  .rt{color:#ff7c82;font-size:.86em;flex:0 0 auto}
  .rt.neg{color:#7aa7ff}
  .rt.lim{color:#fff;background:#f0444c;padding:3px 10px;border-radius:8px;font-size:.74em}
  .foot{margin-top:22px;display:flex;justify-content:space-between;font-size:19px;font-weight:700;color:rgba(255,255,255,.5)}
  .foot b{color:rgba(255,255,255,.8)}
  </style></head><body><div class="wrap">
    <div class="top"><div class="mark">${MARK}</div><div class="brand"><small>DONSAN · K-MARKET</small>돈산 국장 캘린더</div>
      <div class="date"><i></i>${m}.${String(d).padStart(2, "0")} (${dow}) 장마감</div></div>
    <h1><em>${m}월 ${d}일</em> 주도섹터 · 주도주</h1>
    <div class="cards">${secs.map((s, i) => `<div class="c" style="--c:${sectorColor(s.name)}">
      <span class="rk">0${i + 1}</span><div class="nm">${esc(s.name)}</div>
      <ul>${s.stocks.slice(0, 3).map((x) => `<li><span>${esc(x.name)}</span>${rate(x.rate)}</li>`).join("")}</ul></div>`).join("")}</div>
    <div class="foot"><span>매일 장마감 후 업데이트 · 증시 일정·재료 캘린더</span><b>donsan-4.github.io/stock-calendar</b></div>
  </div></body></html>`;
}

function iconHtml(size, { maskable = false, apple = false } = {}) {
  const pad = maskable ? 0.2 : apple ? 0.14 : 0.12;
  const r = maskable || apple ? 0 : size * 0.22;
  return `<!doctype html><html><head><style>*{margin:0}body{width:${size}px;height:${size}px;background:transparent}
  .i{width:100%;height:100%;border-radius:${r}px;background:radial-gradient(${size}px ${size}px at 85% 0%,rgba(217,185,106,.3),transparent 60%),#0b1a15;display:grid;place-items:center}
  svg{width:${(1 - pad * 2) * 100}%;height:${(1 - pad * 2) * 100}%}</style></head><body><div class="i">${MARK}</div></body></html>`;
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

function stockNames(LEADERS) {
  const names = new Set();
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
  const shot = async (html, w, h, out, transparent = false) => {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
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
    await browser.close();
    return;
  }

  const LEADERS = loadWin(rel("data/leaders.js")).LEADERS || {};
  const dates = Object.keys(LEADERS).sort();
  const latest = dates[dates.length - 1];

  // 1) 종목코드
  const codesFile = rel("data/codes.js");
  const codes = { ...(loadWin(codesFile).STOCK_CODES || {}) };
  try {
    const krx = await fetchKrxCodes();
    let added = 0;
    for (const n of stockNames(LEADERS)) if (krx[n] && codes[n] !== krx[n]) { codes[n] = krx[n]; added++; }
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
    const desc = `${m}/${d} 주도섹터: ${LEADERS[latest].sectors.map((s) => `${s.name}(${s.stocks.slice(0, 2).map((x) => x.name).join("·")})`).join(", ")} · 증시 일정·재료 캘린더`;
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
