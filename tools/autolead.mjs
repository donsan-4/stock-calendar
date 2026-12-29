// 장마감 주도테마·주도주 자동 채움 (12-11 사용자 "전일 주도테마 업데이트 안 돼 있다")
//  data/leaders.js(사람 기록)에 그날이 없으면 → 장마감 전 종목 목록(movers-data movers/kis-날짜.json, 없으면 키움 날짜.json)으로
//  주도 규칙(거래대금 2,000억↑ + 고가 +15%↑, 12-09 사용자)에 맞는 종목을 테마별로 묶어 data/leaders-auto.js 에 씀.
//  화면은 leaders-auto.js 가 LEADERS 에 '없는 날만' 채움 → 사람이 leaders.js 에 쓰면 그게 늘 우선.
//  대금은 장중 파일 마감 스냅샷의 KRX+NXT 통합 값(autolead-rows.mjs)
//  테마: 그날 사람 지정(SECTOR_TODAY) > 사람 정정(SECTOR_FIX) > 그날 [특징주] 뉴스 테마(radar-news) > 최근 30일 장마감 기록 > 과거 테마 표 > 뉴스 자동 > 업종 표 > 이름 단서
//
//  node tools/autolead.mjs          → 계산해서 바뀌었으면 main 에 올림(GH_TOKEN 필요) + Pages 다시 배포
//  node tools/autolead.mjs dry      → 올리지 않고 결과만 출력 (dry 날짜 → 그 날짜를 사람 기록이 있어도 계산해 봄)
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { makeThemeOf } from "./themeof.mjs";
import { mdJson } from "./md.mjs";
import { closeRows, closeSnap, dayTheme, rankLeads, themeAmts } from "./autolead-rows.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO = process.env.GITHUB_REPOSITORY || "donsan-4/stock-calendar";
const GH = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || "";
const DRY = process.argv[2] === "dry";
const FORCE_DAY = DRY ? process.argv[3] || null : null;
const OUT = "data/leaders-auto.js";
const AMT_MIN = 2000, HIGH_MIN = 15, KEEP_DAYS = 7;

const ghH = () => ({ ...(GH ? { authorization: `Bearer ${GH}` } : {}), "x-github-api-version": "2022-11-28", "user-agent": "donsan-autolead" });
async function ghRaw(p, ref) {
  // API(토큰) → 안 되면 raw 주소
  if (GH) { const r = await fetch(`https://api.github.com/repos/${REPO}/contents/${p}?ref=${ref}`, { headers: { ...ghH(), accept: "application/vnd.github.raw" } }).catch(() => null); if (r?.ok) return r.text(); if (r?.status === 404) return null; }
  const r = await fetch(`https://raw.githubusercontent.com/${REPO}/${ref}/${p}?t=${Date.now()}`).catch(() => null);
  return r?.ok ? r.text() : null;
}
const json = async (p, ref = "movers-data") => { if (ref === "movers-data") return mdJson(p, "donsan-autolead"); const t = await ghRaw(p, ref); try { return t ? JSON.parse(t) : null; } catch { return null; } };
function runJs(src) { const window = {}; vm.runInNewContext(src || "", { window }); return window; }
// main 최신(이어달리기 중 사람이 머지한 leaders.js 반영), 못 받으면 체크아웃된 파일
async function mainJs(p) { const t = await ghRaw(p, "main"); return runJs(t ?? (fs.existsSync(path.join(ROOT, p)) ? fs.readFileSync(path.join(ROOT, p), "utf8") : "")); }

const kst = new Date(Date.now() + 9 * 3600e3);
const today = kst.toISOString().slice(0, 10), hm = kst.toISOString().slice(11, 16);
const days = [];
for (let i = 0, t = new Date(today); days.length < KEEP_DAYS && i < 14; i++, t = new Date(t - 864e5)) {
  const d = t.toISOString().slice(0, 10), dow = t.getUTCDay();
  if (dow === 0 || dow === 6) continue;
  if (d === today && hm < "15:45") continue; // 장 마감 전
  days.push(d);
}

const W = { ...(await mainJs("data/leaders.js")), ...(await mainJs("data/sectormap.js")), ...(await mainJs("data/themes-hist.js")) };
const LEADERS = W.LEADERS || {};
const AUTO = (await json("themes-auto.json")) || {};
const { themeOf } = makeThemeOf(W, AUTO, today);
const cleanTitle = (s) => (s || "").replace(/^\s*\[[^\]]{1,12}\]\s*/, "").replace(/\s+/g, " ").trim();
const r2 = (v) => Math.round(v * 100) / 100;

async function build(d) {
  let M = await json(`movers/kis-${d}.json`);
  if (M?.date !== d) M = await json(`movers/${d}.json`);
  if (M?.date !== d) return null;
  const news = (await json(`intraday/radar-news-${d}.json`)) || {};
  const snap = closeSnap(await json(`intraday/kis-${d}.json`), d);
  if (!snap) console.error(`${d} 마감 스냅샷 없음 → KRX 대금으로 계산`);
  const todayTh = W.SECTOR_TODAY?.[d], todayW = W.SECTOR_TODAY_W?.[d] || {};
  // 상장 첫날(±30% 넘음)·ETF류는 뺌
  const rows = closeRows(M, snap).filter((r) => r.ret != null && Math.abs(r.ret) <= 30.5 && !/KODEX|TIGER|ACE|RISE|SOL|KBSTAR|HANARO|PLUS|ETN|스팩/.test(r.name))
    .map((r) => ({ name: r.name, rate: r2(r.ret), high: r.high_ret != null ? r2(r.high_ret) : undefined, amount: Math.round(r.amt_eok), th: dayTheme(todayTh, r.name, themeOf(r.name, news)), nx: news[r.name] }));
  const isLead = (x) => x.amount >= AMT_MIN && (x.high ?? x.rate) >= HIGH_MIN;
  const groups = new Map();
  for (const x of rows) if (x.th && x.rate > 0) { if (!groups.has(x.th)) groups.set(x.th, []); groups.get(x.th).push(x); }
  const reasonOf = (g) => {
    const w = todayW[g[0]?.th]?.w; // 그날 사람이 쓴 재료 줄
    if (w) return w;
    const t = g.filter((x) => x.nx?.title && /특징주/.test(x.nx.title) && cleanTitle(x.nx.title) !== x.name).sort((a, b) => b.amount - a.amount)[0];
    return t ? `${cleanTitle(t.nx.title)} (자동)` : "장마감 거래대금 기준 자동 정리";
  };
  const toStock = (x) => ({ name: x.name, rate: x.rate, ...(x.high != null ? { high: x.high } : {}), amount: x.amount });
  let secs = [...groups.entries()].filter(([, g]) => g.some(isLead)).map(([name, g]) => {
    const leads = g.filter(isLead).sort((a, b) => b.amount - a.amount);
    const rest = g.filter((x) => !isLead(x) && x.amount >= 1000 && x.rate >= 5).sort((a, b) => b.amount - a.amount);
    return { name, reason: reasonOf(g), stocks: [...leads, ...rest].slice(0, 4).map(toStock), _sum: leads.reduce((s, x) => s + x.amount, 0) };
  }).sort((a, b) => b._sum - a._sum);
  // 주도 규칙을 채운 종목이 없는 날: 돈 몰린 테마 2개만(주도 번호는 화면에서 안 붙음)
  if (!secs.length) secs = [...groups.entries()].map(([name, g]) => {
    const s = g.filter((x) => x.amount >= 500 && x.rate >= 5).sort((a, b) => b.amount - a.amount);
    return { name, reason: reasonOf(s), stocks: s.slice(0, 4).map(toStock), _sum: s.reduce((a, x) => a + x.amount, 0) };
  }).filter((s) => s.stocks.length).sort((a, b) => b._sum - a._sum).slice(0, 2);
  secs.forEach((s) => delete s._sum);
  rankLeads(secs, isLead);
  const features = rows.filter((x) => x.rate >= 10 && x.amount >= 300).sort((a, b) => b.rate - a.rate).slice(0, 15)
    .map((x) => ({ name: x.name, rate: x.rate, amount: x.amount, ...(x.nx?.title && /특징주/.test(x.nx.title) && cleanTitle(x.nx.title) !== x.name ? { reason: cleanTitle(x.nx.title) } : {}) }));
  return { auto: true, src: M.source || "", sectors: secs, ...(features.length ? { features } : {}) };
}

const out = {};
for (const d of days) {
  if (LEADERS[d] && d !== FORCE_DAY) continue; // 사람 기록이 있으면 건드리지 않음
  const e = await build(d);
  if (e?.sectors?.length) out[d] = e;
}
if (FORCE_DAY && !out[FORCE_DAY]) { const e = await build(FORCE_DAY); if (e) out[FORCE_DAY] = e; }

// 사람 표의 특징테마 종목 대금(LEADERS_AMT): 최근 날은 새로 계산, 그 전 날은 이미 쓴 값 유지. 못 받으면 옛 값 그대로
const prevSrc = await ghRaw(OUT, "main");
const AMTS = { ...(runJs(prevSrc).LEADERS_AMT || {}) };
for (const d of days) {
  if (!LEADERS[d]?.themes?.length) continue;
  const M = await json(`movers/kis-${d}.json`), snap = closeSnap(await json(`intraday/kis-${d}.json`), d);
  if (!snap) continue;
  AMTS[d] = themeAmts(LEADERS[d], closeRows(M?.date === d ? M : null, snap));
}
const amtJs = Object.keys(AMTS).sort().reverse().map((d) => ` ${JSON.stringify(d)}: ${JSON.stringify(AMTS[d])}`).join(",\n");

const body = `/* 자동 생성(tools/autolead.mjs) — 손으로 고치지 마세요. 사람 기록은 data/leaders.js (그날이 있으면 그게 우선)
 * 장마감 전 종목 목록(한투, 없으면 키움)에서 거래대금 ${AMT_MIN.toLocaleString()}억↑ + 고가 +${HIGH_MIN}%↑ 종목을 테마별로 묶은 것 */
(function () {
  var A = ${JSON.stringify(out, null, 1)};
  var L = window.LEADERS || (window.LEADERS = {});
  for (var d in A) if (!L[d]) L[d] = A[d];
  // 사람 표 특징테마 종목의 마감 대금(KRX+NXT 통합, 억) — 특징주 표에 없는 종목만
  window.LEADERS_AMT = {
${amtJs}
  };
})();
`;
if (DRY) { console.log(JSON.stringify(out, null, 1)); process.exit(0); }
if (prevSrc === body) { console.log("변동 없음", Object.keys(out).join(",") || "(자동 채울 날 없음)"); process.exit(0); }
if (!GH) { fs.writeFileSync(path.join(ROOT, OUT), body); console.log("파일만 씀(GH_TOKEN 없음)"); process.exit(0); }
for (let i = 0; i < 4; i++) {
  const g = await fetch(`https://api.github.com/repos/${REPO}/contents/${OUT}?ref=main`, { headers: ghH() });
  const sha = g.ok ? (await g.json()).sha : undefined;
  const r = await fetch(`https://api.github.com/repos/${REPO}/contents/${OUT}`, {
    method: "PUT", headers: { ...ghH(), "content-type": "application/json" },
    body: JSON.stringify({ message: `장마감 주도테마 자동 채움 ${Object.keys(out).join(",") || "(비움)"}`, branch: "main", content: Buffer.from(body).toString("base64"), ...(sha ? { sha } : {}) }),
  });
  if (r.ok) {
    console.log("올림:", Object.keys(out).join(",") || "(비움)");
    await fetch(`https://api.github.com/repos/${REPO}/pages/builds`, { method: "POST", headers: ghH() }).catch(() => {});
    process.exit(0);
  }
  if (r.status !== 409 && r.status !== 422) throw new Error(`업로드 실패 HTTP ${r.status} ${await r.text()}`);
  await new Promise((s) => setTimeout(s, 1500 * (i + 1)));
}
throw new Error("업로드 충돌 반복");
