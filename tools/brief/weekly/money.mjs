// 주간 "이번 주 돈의 흐름" 자료 뽑기
//   node tools/brief/weekly/money.mjs 2026-12-28 2026-12-29 2026-12-30 [--prev 2026-12-21,2026-12-22] [--tmp /tmp/week]
// 종목은 앱 주도테마 카드(15:49)와 같게 고르고, 대금만 하루 전체 KRX+NXT 통합으로 바꿔 합침:
//   intraday/<날짜>.json 마지막 줄(키움 19:50) → 없으면 kis-after-<날짜>.json(20:00) → 그래도 없으면 15:49 값
// 시장 거래대금(코스피·코스닥)은 1분 시황과 같이 KRX 정규장(movers/kis-<날짜>.json market_amt_eok)
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm"; import { execFileSync } from "node:child_process"; import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ""; };
const isD = (s) => /^\d{4}-\d\d-\d\d$/.test(s);
const days = process.argv.slice(2, process.argv.includes("--prev") ? process.argv.indexOf("--prev") : undefined).filter(isD), prev = arg("--prev").split(",").filter(isD), TMP = arg("--tmp") || "/tmp/week";
if (!days.length) { console.error("사용: money.mjs <거래일...> [--prev 지난주거래일,…]"); process.exit(1); }
fs.mkdirSync(TMP, { recursive: true });

function get(p) {
  const f = path.join(TMP, p.replace(/\//g, "_"));
  if (!fs.existsSync(f)) {
    try { fs.writeFileSync(f, execFileSync("bash", [path.join(ROOT, "tools/mdget.sh"), p], { maxBuffer: 64e6, stdio: ["ignore", "pipe", "ignore"] })); } catch { fs.rmSync(f, { force: true }); return null; }
  }
  try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; }
}

// 앱과 같은 차례로 자료·radar.js 읽기 (radar.html 의 script 목록)
const W = {}; W.window = W; W.console = console; const ctx = vm.createContext(W);
const files = [...fs.readFileSync(path.join(ROOT, "radar.html"), "utf8").matchAll(/<script[^>]+src="([^"?]+)/g)].map((m) => m[1]).filter((f) => /^data\/|^radar\.js$/.test(f));
for (const f of files) { try { vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx, { filename: f }); } catch (e) { console.error("못 읽음", f, e.message); } }
if (!W.LEADERS) vm.runInContext(fs.readFileSync(path.join(ROOT, "data/leaders.js"), "utf8"), ctx);
W.THEMES_AUTO = get("themes-auto.json");

const jo = (v) => (v >= 10000 ? `${(v / 10000).toFixed(2)}조` : `${Math.round(v)}억`);
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const mkt = (ds) => ds.map((d) => ({ d, m: get(`movers/kis-${d}.json`) })).map(({ d, m }) => (m?.date === d && m.market_amt_eok ? { d, kospi: m.market_amt_eok.KOSPI, kosdaq: m.market_amt_eok.KOSDAQ } : { d }));

console.log("== 시장 거래대금(KRX 정규장)");
for (const [n, ds] of [["지난주", prev], ["이번 주", days]]) {
  if (!ds.length) continue;
  const r = mkt(ds), ok = r.filter((x) => x.kospi);
  console.log(n, r.map((x) => `${x.d.slice(5)} ${x.kospi ? `${jo(x.kospi)}/${jo(x.kosdaq)}` : "없음"}`).join("  "), ok.length ? `평균 코스피 ${jo(avg(ok.map((x) => x.kospi)))} 코스닥 ${jo(avg(ok.map((x) => x.kosdaq)))} (${ok.length}일)` : "");
}

const full = {}, byDay = {};
for (const d of days) {
  const f = get(`intraday/kis-${d}.json`); if (!f) { console.log("==", d, "kis 자료 없음"); continue; }
  W.RADAR_THEME = get(`intraday/radar-theme-${d}.json`) || {}; W.RADAR_GROUP = get(`intraday/radar-group-${d}.json`);
  const r = W.Radar.build(f, W, get(`intraday/radar-news-${d}.json`), "15:49");
  const last = (p) => new Map((get(p)?.snaps?.at(-1)?.s || []).map((x) => [x[1], x]));
  const kw = last(`intraday/${d}.json`), af = last(`intraday/kis-after-${d}.json`);
  const amt = (x) => Math.max(kw.get(x.name)?.[3] ?? af.get(x.name)?.[3] ?? 0, x.amt || 0);
  full[d] = { kw, af, close: new Map(f.snaps.filter((s) => s.t <= "15:49").at(-1).s.map((x) => [x[1], x])) };
  console.log(`\n== ${d}  삼전닉스 등 대형 반도체 ${r.mega ? jo(r.mega.sum) : "-"}`, `지수 ${JSON.stringify(f.snaps.at(-1).idx || "")}`.slice(0, 200));
  byDay[d] = {};
  for (const t of [...r.themes, ...r.minor]) {
    const s = t.stocks.reduce((q, x) => q + amt(x), 0), base = t.stocks.reduce((q, x) => q + (x.amt || 0), 0);
    byDay[d][t.name] = Math.round(s + Math.max(0, t.sum - base)); // 카드 밖으로 밀렸어도 합계에 남긴 종목(t.sum)까지
    console.log(`${t.name} ${jo(byDay[d][t.name])} | ${t.stocks.map((x) => `${x.name} ${x.rate}% ${Math.round(amt(x))}`).join(", ")}`);
  }
  console.log("개별", r.solo.map((x) => `${x.name} ${x.rate}% ${Math.round(amt(x))}`).join(", "));
  console.log("신규상장", (r.ipo || []).map((x) => `${x.name} ${x.rate}% ${Math.round(amt(x))}`).join(", ") || "-");
  // 주도주 후보: 대금 2천억↑, 고가 15%↑
  console.log("대금 2천억↑ 고가 15%↑", [...full[d].close.values()].filter((x) => x[4] >= 15 && x[3] >= 2000).map((x) => `${x[1]} ${x[2]}% 고가 ${x[4]}% ${Math.round(Math.max(kw.get(x[1])?.[3] || 0, x[3]))}`).join(", ") || "-");
}

console.log("\n== 테마 x 요일 (하루 전체 대금 합, 억)");
const names = [...new Set(Object.values(byDay).flatMap((x) => Object.keys(x)))], tot = (n) => days.reduce((q, d) => q + (byDay[d]?.[n] || 0), 0);
for (const n of names.sort((a, b) => tot(b) - tot(a)).slice(0, 14)) console.log(n, JSON.stringify(days.map((d) => byDay[d]?.[n] ?? null)), `합 ${jo(tot(n))}`);

console.log("\n== 요일별 주도주(leaders.js)와 다음 날");
days.forEach((d, i) => {
  const L = W.LEADERS?.[d]; if (!L) return console.log(d, "leaders.js 에 없음(자동 정리 날)");
  for (const s of L.sectors) for (const x of s.stocks) {
    const nx = days[i + 1] && full[days[i + 1]], c = nx && nx.close.get(x.name);
    console.log(d, s.name, x.name, `${x.rate}%`, `대금 ${Math.round(full[d]?.kw.get(x.name)?.[3] || x.amount)}억`, nx ? `다음 날 ${c ? `${c[2]}% ${Math.round(nx.kw.get(x.name)?.[3] || c[3])}억` : "순위 밖"}` : "", "|", s.reason);
  }
});
