// 투자자 수급표 이미지(텔방용, 12-10 사용자 "이쁘게 이미지로, 아주 잘 보이게, 개인 기관은 왼쪽").
// kis.mjs tgflow 가 불러 PNG 버퍼를 받음. 폰에서 한눈에: 글씨 크게, 순매수 빨강·순매도 파랑, 주체 이름은 왼쪽 첫 칸.
//   flowPng({ day:"2026-12-10", hm:"14:00", tag:"장중 잠정", cols:[{ name:"코스피", v:{ 개인:-7945, ... } }, ...] })
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const fontDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "node_modules/pretendard/dist/web/static/woff2");
const fontFace = () => [["Medium", 500], ["Bold", 700], ["ExtraBold", 800]].map(([n, w]) => {
  const b64 = fs.readFileSync(path.join(fontDir, `Pretendard-${n}.woff2`)).toString("base64");
  return `@font-face{font-family:P;font-weight:${w};src:url(data:font/woff2;base64,${b64}) format("woff2")}`;
}).join("");

const MAIN = ["개인", "외인", "기관"], SUB = ["금투", "투신", "연기금"];

export function flowHtml({ day, hm, tag, cols }) {
  const wd = "일월화수목금토"[new Date(day + "T00:00:00Z").getUTCDay()];
  const fmt = (x) => (x == null ? "-" : (x > 0 ? "+" : "") + x.toLocaleString("en-US"));
  const cls = (x) => (x == null || x === 0 ? "z" : x > 0 ? "up" : "dn");
  const row = (name, sub) => `<tr class="${sub ? "sub" : "main"}"><th>${name}</th>${cols.map((c) => `<td class="${cls(c.v[name])}">${fmt(c.v[name])}</td>`).join("")}</tr>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>${fontFace()}
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:P,sans-serif;background:#fff;color:#111;width:560px}
.card{padding:26px 26px 20px}
.top{display:flex;align-items:baseline;justify-content:space-between;border-bottom:4px solid #a8202f;padding-bottom:12px}
h1{font-size:30px;font-weight:800;letter-spacing:-.5px}
.when{font-size:22px;font-weight:700;color:#111}
.meta{display:flex;justify-content:space-between;font-size:15px;font-weight:500;color:#666;margin:10px 2px 6px}
.tag{color:#a8202f;font-weight:700}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
thead th{font-size:17px;font-weight:700;color:#555;text-align:right;padding:10px 8px 8px}
thead th:first-child{text-align:left}
tbody th{text-align:left;font-weight:800;color:#111;padding:0 8px;white-space:nowrap}
td{text-align:right;font-weight:800;padding:0 8px;white-space:nowrap}
tr.main th,tr.main td{font-size:27px;height:58px;border-top:1px solid #e6e6e6}
tr.sub th,tr.sub td{font-size:21px;height:46px;font-weight:700}
tr.sub th{color:#555;padding-left:22px}
tr.sub:first-of-type th,tr.first-sub th,tr.first-sub td{border-top:2px solid #cfcfcf}
.up{color:#d61f2c}.dn{color:#1f5fd6}.z{color:#999}
.foot{display:flex;justify-content:space-between;align-items:center;margin-top:14px;font-size:14px;color:#888;font-weight:500}
.brand{font-size:16px;color:#111;font-weight:800}.brand span{font-weight:500;color:#888}
</style></head><body><div class="card">
<div class="top"><h1>투자자 수급</h1><div class="when">${+day.slice(5, 7)}.${+day.slice(8, 10)}(${wd}) ${hm}</div></div>
<div class="meta"><span>순매수, 억원</span><span class="tag">${tag}</span></div>
<table><thead><tr><th></th>${cols.map((c) => `<th>${c.name}</th>`).join("")}</tr></thead><tbody>
${MAIN.map((n) => row(n)).join("")}
${SUB.map((n, i) => row(n, true).replace('class="sub"', i ? 'class="sub"' : 'class="sub first-sub"')).join("")}
</tbody></table>
<div class="foot"><span>선물은 코스피200 선물</span><span class="brand">돈산 <span>: 국장노트</span></span></div>
</div></body></html>`;
}

export async function flowPng(data) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 560, height: 400 }, deviceScaleFactor: 2 });
    await page.setContent(flowHtml(data));
    await page.evaluate(() => document.fonts.ready);
    return await page.locator(".card").screenshot({ type: "png" });
  } finally { await browser.close(); }
}

// 시험: node flowimg.mjs out.png
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const v = (a) => Object.fromEntries([...MAIN, ...SUB].map((k, i) => [k, a[i]]));
  const png = await flowPng({ day: "2026-12-10", hm: "15:12", tag: "장중 잠정", cols: [
    { name: "코스피", v: v([-7945, -3223, 1733, -5465, 896, 4792]) },
    { name: "코스닥", v: v([-522, -503, 1178, -450, 1552, 392]) },
    { name: "선물", v: v([368, 420, -889, -928, 179, -125]) },
  ] });
  fs.writeFileSync(process.argv[2] || "flow.png", png);
}
