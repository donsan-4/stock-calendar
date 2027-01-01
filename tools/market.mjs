// 시장 지표(지수·선물·금리·유가·환율)를 받아 market.json 으로 저장합니다.
// GitHub Actions(.github/workflows/market.yml)가 5분마다 실행해 market-data 브랜치에 올립니다.
// 사용법: node market.mjs <출력 경로> [이전 market.json 경로]
import { readFile, writeFile } from "node:fs/promises";
import { mdJson } from "./md.mjs";
import { stateOf, backtest } from "./riskfilter.mjs";
import { forScreen, pickSource } from "./breadth.mjs";
import { usMarket } from "./usmarket.mjs";
import { usDv } from "./usdv.mjs";
import { usKr } from "./uskr.mjs";
import { usNewsEn } from "./usnewsen.mjs";
import { usBrief, usNewsSum } from "./usbrief.mjs";
import { econCal, econFlash } from "./econcal.mjs";
import { usFlash } from "./usflash.mjs";
import { usDiv } from "./usdiv.mjs";
import { etfExt, freshQuote, useYahoo, prevFromBars, pickPrev, dayKey, gapDays, fillDaily, flat, prevFromDaily } from "./ixfix.mjs";

// sym: Yahoo Finance 심볼, inv: 클릭 시 열리는 인베스팅닷컴 페이지, kind: 표시 방식
const ITEMS = [
  { id: "kospi", name: "코스피", sym: "^KS11", inv: "indices/kospi" },
  { id: "kosdaq", name: "코스닥", sym: "^KQ11", inv: "indices/kosdaq" },
  { id: "nqf", name: "나스닥선물", sym: "NQ=F", inv: "indices/nq-100-futures" },
  { id: "esf", name: "S&P선물", sym: "ES=F", inv: "indices/us-spx-500-futures" }, // 미장노트 지표 칸(12-11 사용자 "미선물 있어야 프리장 예상이 되지")
  { id: "us10y", name: "미국채10년", sym: "^TNX", inv: "rates-bonds/u.s.-10-year-bond-yield", kind: "yield" },
  { id: "wti", name: "WTI 유가", sym: "CL=F", inv: "commodities/crude-oil", kind: "usd" },
  { id: "gold", name: "금", sym: "GC=F", inv: "commodities/gold", kind: "usd" },
  { id: "usdkrw", name: "원/달러", sym: "KRW=X", inv: "currencies/usd-krw" },
  { id: "btc", name: "비트코인", sym: "BTC-USD", inv: "crypto/bitcoin/btc-usd", kind: "usd" },
  // 미장노트 지표 칸(12-25 사용자 "유료전환 이후에도 유지 가능한 화면으로", QQQ와 SPY 승인): 지수와 선물 대신 ETF. ext = 프리장, 애프터장 값
  { id: "qqq", name: "QQQ", sym: "QQQ", inv: "", kind: "usd", ext: true },
  { id: "spy", name: "SPY", sym: "SPY", inv: "", kind: "usd", ext: true },
  { id: "ixic", name: "나스닥", sym: "^IXIC", inv: "indices/nasdaq-composite" },
  { id: "spx", name: "S&P500", sym: "^GSPC", inv: "indices/us-spx-500" },
  { id: "dji", name: "다우", sym: "^DJI", inv: "indices/us-30" },
  { id: "sox", name: "SOX 반도체", sym: "^SOX", inv: "indices/phlx-semiconductor" },
  { id: "n225", name: "닛케이225", sym: "^N225", inv: "indices/japan-ni225" },
  { id: "hsi", name: "항셍", sym: "^HSI", inv: "indices/hang-sen-40" },
  { id: "sse", name: "상해종합", sym: "000001.SS", inv: "indices/shanghai-composite" },
  { id: "twii", name: "대만가권", sym: "^TWII", inv: "indices/taiwan-weighted" },
];

// 지표 띠에는 안 넣고 '매크로 한눈에'(당일뉴스 탭)에만 쓰는 지표
const EXTRA = [
  { id: "vix", name: "VIX", sym: "^VIX", inv: "indices/volatility-s-p-500" },
  { id: "ewy", name: "EWY", sym: "EWY", inv: "etfs/ishares-msci-south-korea-index", kind: "usd" },
  { id: "copper", name: "구리", sym: "HG=F", inv: "commodities/copper", kind: "usd" },
  { id: "dxy", name: "달러인덱스", sym: "DX-Y.NYB", inv: "indices/usdollar" },
  { id: "usdjpy", name: "엔/달러", sym: "JPY=X", inv: "currencies/usd-jpy" },
];

const HOSTS = ["query1.finance.yahoo.com", "query2.finance.yahoo.com"];
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const r4 = (n) => Math.round(n * 1e4) / 1e4;

// 일봉은 빠진 날을 채워서 돌려줌(ixfix.mjs fillDaily). 빠진 평일이 없으면 요청은 그대로 한 번
async function chart(sym, range = "1d", interval = "5m") {
  const r = await chartRaw(sym, range, interval);
  if (interval !== "1d" || !gapDays(r).length) return r;
  try { const f = fillDaily(r, await chartRaw(sym, "5d", "15m")); if (f !== r) console.warn(`[고침] ${sym}: 야후 일봉에 빠진 날을 15분봉으로 채움`); return f; }
  catch (e) { console.warn(`[실패] ${sym} 빠진 일봉: ${e.message}`); return r; }
}
async function chartRaw(sym, range, interval, pp = false) {
  let lastErr;
  for (const host of HOSTS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const url = `https://${host}/v8/finance/chart/${encodeURIComponent(sym)}?range=${range}&interval=${interval}&includePrePost=${pp}`;
        const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(15000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const j = await res.json();
        const r = j?.chart?.result?.[0];
        if (!r?.meta?.regularMarketPrice) throw new Error("빈 응답");
        return r;
      } catch (e) { lastErr = e; await new Promise((ok) => setTimeout(ok, 1500)); }
    }
  }
  throw lastErr;
}

function toItem(def, r) {
  const m = r.meta;
  const fq = freshQuote(r); // 야후 현재가가 전 거래일에 멈춰 있으면 마지막 봉으로(ixfix.mjs)
  if (fq) console.warn(`[고침] ${def.name}: 야후 현재가가 지난 거래일 값 → 마지막 봉`);
  const price = fq ? fq.price : m.regularMarketPrice;
  const prev = fq ? fq.prev : m.chartPreviousClose ?? m.previousClose;
  const closes = (r.indicators?.quote?.[0]?.close || []).filter((v) => v != null);
  // 스파크라인은 최대 48점으로 줄여서 저장
  const step = Math.max(1, Math.ceil(closes.length / 48));
  const spark = closes.filter((_, i) => i % step === 0 || i === closes.length - 1).map(r4);
  return {
    id: def.id, name: def.name, kind: def.kind || "index", inv: def.inv,
    price: r4(price), prev: prev != null ? r4(prev) : null,
    chg: prev != null ? r4(price - prev) : null,
    pct: prev ? Math.round(((price - prev) / prev) * 1e4) / 100 : null,
    time: fq ? fq.time : m.regularMarketTime ? m.regularMarketTime * 1000 : null,
    spark,
  };
}

const [out = "market.json", oldPath, kisPath, ...usRankPaths] = process.argv.slice(2);
let old = {};
if (oldPath) {
  try { for (const it of JSON.parse(await readFile(oldPath, "utf8")).items || []) old[it.id] = it; } catch {}
}

// 전일 종가 확인(ixfix.mjs prevFromBars): 지수마다 거래일에 한 번만 5일 15분봉을 더 받고, 그날은 맞춘 값(pv)을 다시 씀
const PREV_CHECK = new Set(["kospi", "kosdaq", "qqq", "spy", "ixic", "spx", "dji", "sox", "n225", "hsi", "sse", "twii"]);
async function fixPrev(it, def, meta) {
  if (!it.time) return;
  const d = dayKey(it.time, meta.gmtoffset), o = old[def.id]?.pv;
  try {
    const bar = o?.d === d ? o.p : prevFromBars(await chart(def.sym, "5d", "15m"), it.time);
    if (bar == null) return; // 바로 앞 거래일 봉이 없음 → 야후 값 그대로, 다음 판에 다시
    it.pv = { d, p: r4(bar) };
    const prev = pickPrev(it.prev, bar);
    if (prev === it.prev) return;
    console.warn(`[고침] ${def.name}: 전일 종가 ${it.prev} → ${r4(prev)}`);
    Object.assign(it, { prev: r4(prev), chg: r4(it.price - prev), pct: Math.round((it.price / prev - 1) * 1e4) / 100 });
  } catch (e) { console.warn(`[실패] ${def.name} 전일 종가 확인: ${e.message}`); }
}

// 휴장, 주말에 등락률이 0.00%로 굳는 것(ixfix.mjs prevFromDaily). 한 번 찾은 값은 현재가 시각이 그대로인 동안 다시 씀(요청 아낌)
async function fixFlat(it, def, was) {
  if (!flat(it) || !it.time || def.id === "btc") return;
  try {
    const p = was?.fl?.t === it.time ? was.fl.p : prevFromDaily(await chart(def.sym, "10d", "1d"), it.time);
    if (p == null) return;
    Object.assign(it, { fl: { t: it.time, p: r4(p) }, prev: r4(p), chg: r4(it.price - p), pct: Math.round((it.price / p - 1) * 1e4) / 100 });
  } catch (e) { console.warn(`[실패] ${def.name} 휴장 등락률: ${e.message}`); }
}

const items = [];
let ok = 0;
for (const def of ITEMS) {
  try {
    const r = await chart(def.sym), it = toItem(def, r);
    if (PREV_CHECK.has(def.id)) await fixPrev(it, def, r.meta);
    await fixFlat(it, def, old[def.id]);
    if (def.ext) try { const x = etfExt(await chartRaw(def.sym, "1d", "5m", true), it); if (x) it.ext = x; } catch (e) { console.warn(`[실패] ${def.name} 장외 값: ${e.message}`); }
    items.push(it);
    ok++;
  } catch (e) {
    console.warn(`[실패] ${def.name} (${def.sym}): ${e.message}`);
    if (old[def.id]) items.push({ ...old[def.id], stale: true }); // 실패하면 이전 값 유지
  }
}
if (!ok) { console.error("모든 지표 수집 실패"); process.exit(1); }

// 코스피·코스닥은 한투 지수(movers-data intraday/kis-tail.json, 1분마다)로 덮음 (12-10)
//  야후 한국 지수는 20분 늦고, 12-08·09 일봉이 빠져 전일 종가를 12-07 값으로 씀 → 12-10 장전 코스닥이 +2.45%로 틀렸음(실제 12-09 -0.67%)
//  한투는 장 시작 전(08:55~)엔 전일 종가에 0%만 줌 → 그땐 직전에 한투로 받은 어제 마감 값을 그대로 둠
if (kisPath) {
  try {
    const k = JSON.parse(await readFile(kisPath, "utf8"));
    const snap = (k.snaps || []).filter((s) => s.idx).at(-1);
    const tMs = snap && Date.parse(`${k.date}T${snap.t}:00+09:00`);
    for (const [id, mk] of snap && tMs ? [["kospi", "KOSPI"], ["kosdaq", "KOSDAQ"]] : []) {
      const v = snap.idx[mk];
      const it = items.find((x) => x.id === id);
      if (!it || !v?.[0]) continue;
      const [price, pct, diff] = v;
      let next = null;
      if (diff || pct) next = { price, prev: r4(price - diff), chg: diff, pct, time: tMs };
      else if (old[id]?.src === "kis" && Math.abs(old[id].price - price) < 0.01) next = { price, prev: old[id].prev, chg: old[id].chg, pct: old[id].pct, time: old[id].time };
      if (!next) continue;
      if (!it.stale && useYahoo(it.time, next.time)) continue; // 한투 수집이 30분 넘게 멈췄으면 야후 그대로(마감 값은 한투)
      Object.assign(it, next, { src: "kis" });
      delete it.stale;
    }
  } catch (e) { console.warn(`[실패] 한투 지수 덮기: ${e.message}`); }
}

const extra = [];
let oldExtra = {};
if (oldPath) { try { for (const it of JSON.parse(await readFile(oldPath, "utf8")).extra || []) oldExtra[it.id] = it; } catch {} }
for (const def of EXTRA) {
  try { const it = toItem(def, await chart(def.sym)); delete it.spark; await fixFlat(it, def, oldExtra[def.id]); extra.push(it); }
  catch (e) { console.warn(`[실패] ${def.name} (${def.sym}): ${e.message}`); if (oldExtra[def.id]) extra.push({ ...oldExtra[def.id], stale: true }); }
}

// 나스닥·S&P500 MDD: 최근 1년(52주) 일봉 종가 고점 대비 지금 몇 % 빠져 있나
for (const id of ["ixic", "spx"]) {
  const it = items.find((x) => x.id === id && !x.stale);
  if (!it) { if (old[id]?.mdd != null) { const o = items.find((x) => x.id === id); if (o) Object.assign(o, { hi: old[id].hi, hiTime: old[id].hiTime, mdd: old[id].mdd }); } continue; }
  try {
    const r = await chart(ITEMS.find((d) => d.id === id).sym, "1y", "1d");
    const ts = r.timestamp || [], cl = r.indicators?.quote?.[0]?.close || [];
    let hi = it.price, hiTime = it.time;
    cl.forEach((v, i) => { if (v != null && v > hi) { hi = v; hiTime = ts[i] * 1000; } });
    Object.assign(it, { hi: r4(hi), hiTime, mdd: Math.round((it.price / hi - 1) * 1e4) / 100 });
  } catch (e) {
    console.warn(`[실패] ${it.name} 52주 고점: ${e.message}`);
    if (old[id]?.hi) { const hi = Math.max(old[id].hi, it.price); Object.assign(it, { hi, hiTime: old[id].hiTime, mdd: Math.round((it.price / hi - 1) * 1e4) / 100 }); }
  }
}

// CNN 공포·탐욕 지수(숫자·단계만). CNN 페이지가 쓰는 공개 JSON. 막히거나 실패하면 이전 값 유지, 그것도 없으면 생략
let fng = null;
try {
  const res = await fetch("https://production.dataviz.cnn.io/index/fearandgreed/graphdata", {
    headers: { "User-Agent": UA, Accept: "application/json", Referer: "https://edition.cnn.com/", Origin: "https://edition.cnn.com" },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const j = await res.json();
  const f = j?.fear_and_greed;
  if (typeof f?.score !== "number") throw new Error("빈 응답");
  const t = Date.parse(f.timestamp);
  fng = { score: Math.round(f.score), rating: String(f.rating || ""), prev: typeof f.previous_close === "number" ? Math.round(f.previous_close) : null, time: Number.isFinite(t) ? t : null };
  // 풋콜 비율(CNN 공포탐욕 구성 지표: CBOE 풋/콜 5일 평균)
  const pcd = j?.put_call_options?.data;
  const pcl = Array.isArray(pcd) ? pcd[pcd.length - 1] : null;
  if (typeof pcl?.y === "number") fng.pc = Math.round(pcl.y * 100) / 100;
} catch (e) {
  console.warn(`[실패] CNN 공포탐욕지수: ${e.message}`);
  try { const o = JSON.parse(await readFile(oldPath, "utf8")).fng; if (o) fng = { ...o, stale: true }; } catch {}
}

// 돈의 양(1분 요약): 장마감 상위 종목 기록(movers-data, 한투 kis- 우선·키움 백업)에서 날짜별 거래대금 상위 40종목 합·5000억↑·2000억↑ 종목 수.
// 최근 21거래일만 두고, 새 날짜가 올라왔을 때만 다시 계산(평소엔 latest.json 한 번만 확인)
let money = null;
try { money = JSON.parse(await readFile(oldPath, "utf8")).money || null; } catch {}
try {
  const dayOf = (j) => {
    const a = (j.top_amount || []).map((r) => r.amt_eok || 0);
    const mk = j.market_amt_eok; // 코스피·코스닥 전체 거래대금(억, 2026-12-05부터 키움 수집기가 넣음)
    return { d: j.date, sum: Math.round(a.reduce((x, y) => x + y, 0)), n5k: a.filter((v) => v >= 5000).length, n2k: a.filter((v) => v >= 2000).length, ...(mk?.KOSPI ? { kospi: mk.KOSPI, kosdaq: mk.KOSDAQ } : {}) };
  };
  // 한투(kis-) 기록 우선, 없으면 키움 (2026-12-05 사용자)
  const getJ = (f) => mdJson("movers/" + f, "donsan-market").catch(() => null); // 비공개 저장소 우선(tools/md.mjs, 12-20)
  const ltK = await getJ("kis-latest.json"), ltW = await getJ("latest.json");
  const lt = ltK?.date && (!ltW?.date || ltK.date >= ltW.date) ? ltK : ltW;
  // 새 날짜가 왔거나, 시장 전체 거래대금이 새로 채워졌으면(옛 기록에 없던 값) 다시 계산
  const refill = !!lt?.market_amt_eok && money?.days?.at(-1)?.kospi == null;
  if (lt?.date && (money?.days?.at(-1)?.d !== lt.date || refill)) {
    // 평일만 골라 최근 35일을 훑음(휴장일은 파일이 없어 건너뜀). 이미 계산한 날은 다시 받지 않음
    const dates = [];
    for (let i = 34; i >= 0; i--) {
      const t = new Date(Date.parse(lt.date + "T00:00:00Z") - i * 864e5);
      if (t.getUTCDay() % 6) dates.push(t.toISOString().slice(0, 10));
    }
    const have = new Map((money?.days || []).map((x) => [x.d, x]));
    const days = [];
    for (const d of dates) {
      if (have.has(d) && !refill) { days.push(have.get(d)); continue; }
      const j = d === lt.date ? lt : ((await getJ(`kis-${d}.json`)) || (await getJ(d + ".json")));
      if (j?.date === d && j.top_amount?.length) days.push(dayOf(j));
    }
    if (days.length) money = { days: days.slice(-21) };
  }
} catch (e) { console.warn(`[실패] 거래대금 기록: ${e.message}`); }
// 시장 전체(코스피·코스닥) 거래대금 최근 130거래일 (60거래일 평균용)
//   2026-12-05 사용자 결정: 한투 거래대금 기준(kis-market_amt.json, GitHub 서버가 매일 15:45 이후 추가). 없으면 키움 market_amt.json
try {
  const j = (await mdJson("movers/kis-market_amt.json", "donsan-market")) || (await mdJson("movers/market_amt.json", "donsan-market"));
  const mk = (j?.days || []).filter((x) => x.d && x.kospi != null).slice(-130).map((x) => ({ d: x.d, kospi: x.kospi, kosdaq: x.kosdaq }));
  if (mk.length) money = { ...(money || {}), mkt: mk };
} catch (e) { console.warn(`[실패] 시장 거래대금: ${e.message}`); }

// 연준 순유동성(WALCL − TGA − 역레포, 주간)·하이일드 스프레드(일간): FRED 공개 CSV, 키 없이.
// 하루 몇 번만 바뀌므로 3시간에 한 번만 새로 받고, 그 사이엔 이전 값 그대로
let fred = null;
try { fred = JSON.parse(await readFile(oldPath, "utf8")).fred || null; } catch {}
if (!fred || !fred.at || Date.now() - fred.at > 3 * 3600e3 || (fred.netliq && fred.netliq.value < 0)) {
  const since = new Date(Date.now() - 120 * 864e5).toISOString().slice(0, 10);
  const KEY = process.env.FRED_API_KEY;
  const csv = async (id) => {
    if (KEY) { // 무료 API 키가 있으면 공식 API (GitHub 서버에서 그래프 CSV 주소는 응답이 없음)
      const r = await fetch(`https://api.stlouisfed.org/fred/series/observations?series_id=${id}&api_key=${KEY}&file_type=json&observation_start=${since}`, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`${id} API HTTP ${r.status}`);
      return ((await r.json()).observations || []).filter((o) => o.value !== "." && !isNaN(+o.value)).map((o) => [o.date, +o.value]);
    }
    const res = await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${since}`, {
      headers: { "User-Agent": UA, Accept: "text/csv,text/plain,*/*", "Accept-Language": "en-US,en;q=0.9", Referer: `https://fred.stlouisfed.org/series/${id}` },
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw new Error(`${id} HTTP ${res.status}`);
    return (await res.text()).trim().split("\n").slice(1).map((l) => l.split(",")).filter(([, v]) => v && v !== "." && !isNaN(+v)).map(([d, v]) => [d, +v]);
  };
  const next = { at: Date.now() };
  const errs = [];
  try {
    const [walcl, tga, rrp] = await Promise.all([csv("WALCL"), csv("WTREGEN"), csv("RRPONTSYD")]);
    const onOrBefore = (arr, d) => { let v = null; for (const [x, y] of arr) { if (x <= d) v = y; else break; } return v; };
    // WALCL·WTREGEN 백만달러, RRPONTSYD 십억달러 → 십억달러로 맞춤
    const pts = walcl.map(([d, w]) => { const t = onOrBefore(tga, d), r = onOrBefore(rrp, d); return t != null && r != null ? [d, Math.round((w - t) / 1000 - r)] : null; }).filter(Boolean);
    if (pts.length >= 2) { const [d, v] = pts[pts.length - 1], [, pv] = pts[pts.length - 2]; next.netliq = { date: d, value: v, chg: v - pv }; }
    else throw new Error("데이터 부족");
  } catch (e) { errs.push(`순유동성: ${e.message}`); console.warn(`[실패] 순유동성: ${e.message}`); if (fred?.netliq) next.netliq = { ...fred.netliq, stale: true }; }
  try {
    const hy = await csv("BAMLH0A0HYM2");
    if (hy.length >= 2) { const [d, v] = hy[hy.length - 1], [, pv] = hy[hy.length - 2]; next.hy = { date: d, value: v, chg: Math.round((v - pv) * 100) }; }
    else throw new Error("데이터 부족");
  } catch (e) { errs.push(`하이일드: ${e.message}`); console.warn(`[실패] 하이일드 스프레드: ${e.message}`); if (fred?.hy) next.hy = { ...fred.hy, stale: true }; }
  if (!next.netliq && !next.hy) next.at = fred?.at || 0; // 둘 다 실패면 다음 실행에 다시 시도
  if (errs.length && !KEY) { // 키 없이 API 주소가 닿는지만 확인(400이면 키만 있으면 됨)
    try { const r = await fetch("https://api.stlouisfed.org/fred/series?series_id=WALCL&file_type=json", { signal: AbortSignal.timeout(15000) }); errs.push(`API 키 없음(API 응답 ${r.status})`); } catch (e) { errs.push(`API도 응답 없음: ${e.message}`); }
  }
  if (errs.length) next.err = errs.join(" / ").slice(0, 300);
  fred = next.netliq || next.hy ? next : { ...(fred || {}), at: next.at, err: next.err };
}


// 시장 필터(하락장 리스크 경보, 12-07 사용자): 코스피·코스닥·나스닥·S&P500(나스닥선물 대신, 사용자) 일봉 → 20일선 아래 + 전고점 못 넘음이면 경보
//  일봉은 15분에 한 번만 새로 받고(base = 마지막 봉 뺀 종가들), 그 사이엔 지금 시세를 마지막 봉 자리에 넣어 다시 계산
//  하루 한 번(한국 날짜 바뀌면) 10년 일봉으로 백테스트 요약도 같이 저장 → 화면 툴팁·근거용
let filter = null;
try { filter = JSON.parse(await readFile(oldPath, "utf8")).filter || null; } catch {}
{
  const FIL = [["kospi", "^KS11"], ["kosdaq", "^KQ11"], ["ixic", "^IXIC"], ["spx", "^GSPC"], ["qqq", "QQQ"], ["spy", "SPY"]];
  const NOBT = new Set(["qqq", "spy"]); // 백테스트는 지수로만
  const kDay = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const BT_V = 3; // 백테스트 계산 방식 바뀌면 올림 → 그날 바로 다시 계산 (v2: 3·5·6·7·10% 기준 ddx 추가, v3: 나스닥선물 → S&P500)
  const fresh = filter?.at && Date.now() - filter.at < 15 * 60e3 && filter.bt?.v === BT_V;
  const base = fresh ? filter.base || {} : {};
  const bt = filter?.bt?.d === kDay && filter.bt.v === BT_V ? filter.bt : { d: kDay, v: BT_V, m: {} };
  const now = {};
  for (const [id, sym] of FIL) {
    try {
      const live = items.find((x) => x.id === id && !x.stale)?.price;
      if (!base[id]) {
        const r = await chart(sym, bt.m[id] || NOBT.has(id) ? "6mo" : "10y", "1d");
        const ts = r.timestamp || [], cl = r.indicators?.quote?.[0]?.close || [];
        const rows = ts.map((t, i) => [new Date((t + 9 * 3600) * 1000).toISOString().slice(0, 10), cl[i]]).filter((x) => x[1] != null);
        if (!bt.m[id] && !NOBT.has(id) && rows.length > 500) { const b = backtest(id, rows); bt.m[id] = { from: b.from, table: b.table, hold: b.hold, filt: b.filt, flips: b.flipsPerYear, eps: b.episodes.slice(-6) }; }
        const tail = rows.slice(-80);
        base[id] = { c: tail.slice(0, -1).map((x) => r4(x[1])), d: tail.slice(0, -1).map((x) => x[0]), last: tail.at(-1) };
      }
      const B = base[id];
      const c = [...B.c, live ?? B.last[1]], d = [...B.d, B.last[0]];
      const s = stateOf(c, d);
      if (s) now[id] = s;
    } catch (e) { console.warn(`[실패] 시장 필터 ${id}: ${e.message}`); if (filter?.now?.[id]) now[id] = { ...filter.now[id], stale: true }; }
  }
  if (Object.keys(now).length) filter = { at: fresh ? filter.at : Date.now(), base, now, bt };
}

// 마켓 브레드스(12-26 사용자): 20일선 위 종목 비율. 키움 서버가 장마감 뒤 하루 한 번 씀, 한투는 예비. 못 받으면 이전 값
let breadth = null;
try { breadth = JSON.parse(await readFile(oldPath, "utf8")).breadth || null; } catch {}
try { const src = pickSource(...await Promise.all(["breadth/latest.json", "breadth/kis-latest.json"].map((p) => mdJson(p, "donsan-market").catch(() => null)))), b = forScreen(src?.days); if (b) breadth = { ...b, ...(src.source === "kiwoom" ? { nx: 1 } : {}) }; } catch (e) { console.warn(`[실패] 브레드스: ${e.message}`); }

// 전일 미장: 강했던 섹터 3개 + 특징 종목 5개 (tools/usmarket.mjs, 미국 장 마감 뒤 30분마다 다시 계산)
let us = null;
try { us = JSON.parse(await readFile(oldPath, "utf8")).us || null; } catch {}
// 키움 미국 등락률·조회순위 티커(movers-data, 워크플로가 받아 둠) → 섹터 표 대상
const usWant = [];
for (const p of usRankPaths) { try { for (const r of JSON.parse(await readFile(p, "utf8")).rows || []) if (r[1]) usWant.push(String(r[1])); } catch {} }
const usKrPrev = us?.kr || null, usDvPrev = us?.dv || null;
try { us = await usMarket(chart, us, Date.now(), [...new Set(usWant)]); } catch (e) { console.warn(`[실패] 전일 미장: ${e.message}`); }
// 간밤 미장 돈 → 오늘 국장 테마(tools/uskr.mjs, 장전 1분 시황 재료)
if (us) { let kr = usKrPrev; try { kr = await usKr(chart, usKrPrev, us.d); } catch (e) { console.warn(`[실패] 미장→국장: ${e.message}`); } if (kr) us = { ...us, kr }; }
// 순위 줄에 붙는 마감 대금(tools/usdv.mjs, 12-30)
if (us) { let dv = usDvPrev; try { dv = await usDv(chart, usDvPrev, usWant); } catch (e) { console.warn(`[실패] 미장 대금: ${e.message}`); } if (dv) us = { ...us, dv }; }
// 미장노트 주요뉴스(12-10): 15분에 한 번 네이버 뉴스 검색 (키 없으면 이전 값)
let usnews = null;
try { usnews = JSON.parse(await readFile(oldPath, "utf8")).usnews || null; } catch {}
// 12-10 사용자 "해외 개별주·섹터 뉴스로, 아예 번역본으로" → 야후 RSS 영어 기사 + Claude 제목 번역(usnewsen.mjs). 한국 기사(usNews)는 안 씀
if (usnews?.src !== "en") usnews = null;
const newsWant = [];
for (const p of usRankPaths) { try { for (const r of (JSON.parse(await readFile(p, "utf8")).rows || []).slice(0, 12)) if (r[1] && !/ETF|ETN/i.test(`${r[2] || ""} ${r[3] || ""}`)) newsWant.push([String(r[1]), /[가-힣]/.test(r[2] || "") ? String(r[2]).replace(/\s*\(ADR\)/, "") : ""]); } catch {} }
for (const x of us?.stk || []) newsWant.push([x.s, ""]);
try { usnews = await usNewsEn(usnews, newsWant); } catch (e) { console.warn(`[실패] 미장 해외뉴스: ${e.message}`); }
// 1분미장 맨 위 시황 카드(12-10, usbrief.mjs): 30분마다, 시간대(장전·장중·마감)가 바뀌면 바로
let usbrief = null;
try { usbrief = JSON.parse(await readFile(oldPath, "utf8")).usbrief || null; } catch {}
let usnsum = null;
try { usnsum = JSON.parse(await readFile(oldPath, "utf8")).usnsum || null; } catch {}
usnsum = null; // 12-11 사용자 "돈산's Summary 빼자" → 만들지 않음(Claude 호출도 없음)
// 일정이슈 美 지표 실제·예상·이전(12-11, econcal.mjs)
let econ = null;
try { econ = JSON.parse(await readFile(oldPath, "utf8")).econ || null; } catch {}
try { econ = await econCal(econ); } catch (e) { console.warn(`[실패] 美 지표: ${e.message}`); }

// 주요뉴스 시간대별 브리핑(12-11, usflash.mjs): 한국 시각 매시 한 번
// 미장노트 ETF투자 '배당 달력'(12-15): 배당 ETF 배당락일, 지급일, 금액, 연 배당률. 12시간에 한 번
let usdiv = null;
try { usdiv = JSON.parse(await readFile(oldPath, "utf8")).usdiv || null; } catch {}
try { usdiv = await usDiv(usdiv); } catch (e) { console.warn(`[실패] 미장 배당: ${e.message}`); }
let usflash = null;
try { usflash = JSON.parse(await readFile(oldPath, "utf8")).usflash || null; } catch {}
try { usflash = await usFlash(usflash, { items: [...items, ...extra], us, usnews, chart }); } catch (e) { console.warn(`[실패] 미장 브리핑: ${e.message}`); }
try { usflash = econFlash(usflash, econ); } catch (e) { console.warn(`[실패] 美 지표 브리핑: ${e.message}`); } // 12-15 사용자 "PPI 리얼 중요한데 어디에도 없네": 발표 값 나오면 바로 브리핑 맨 위
// 1분미장 시황은 브리핑 뒤에: 매크로 속보 보관함(usflash.mq)을 받아 관전 포인트에 바로 넣음(12-11 사용자 "오늘 밤 관전 포인트도")
let FX = null; // 사람 손 정리(아래)가 살아 있으면 시황 카드는 새로 안 씀(덮일 글에 Claude를 쓰지 않게)
try { const fx = JSON.parse(await readFile(new URL("./usfix.json", import.meta.url), "utf8")); if (fx?.until && Date.now() < Date.parse(fx.until)) FX = fx; } catch (e) { if (e.code !== "ENOENT") console.warn(`[미장 손 정리] 못 읽음: ${e.message}`); }
if (!FX?.brief?.lines?.length) try { usbrief = await usBrief(usbrief, { items: [...items, ...extra], us, fng, filter, usnews, econ, macro: usflash?.mq || [] }); } catch (e) { console.warn(`[실패] 1분미장 시황: ${e.message}`); }
// 사람 손 정리(tools/usfix.json, 12-12 사용자 "시황글이랑 미장노트도 맞춰줘, 사람들이 볼 수도 있으니까"): until 전까지 시황 카드 문구를 이걸로 덮고,
//  브리핑 맨 위에 정리 한 건을 올리고, drop에 적힌 제목(이미 지난 소식)은 뺌. 자동 글은 제목만 읽어서 '통과'를 '착수'로 남기는 일이 있음
if (FX) {
  const fx = FX;
  if (fx.brief?.lines?.length) usbrief = { ...(usbrief || {}), at: Date.parse(fx.at), mode: "post", t: fx.brief.t || usbrief?.t || "간밤 미장 마감", lines: fx.brief.lines, src: "ed" };
  if (usflash?.list) {
    const drop = new Set(fx.drop || []), fAt = fx.flash ? Date.parse(fx.at) : 0;
    let list = usflash.list.filter((x) => !drop.has(x.t) && x.at !== fAt);
    if (fx.flash) list = [{ at: fAt, t: fx.flash.t, body: fx.flash.body, mode: "post", src: fx.flash.src || [], tn: 1, ed: 1 }, ...list].sort((x, y) => y.at - x.at).slice(0, 30);
    usflash = { ...usflash, list };
  }
  console.log(`[미장 손 정리] 적용(${fx.until}까지)`);
}
await writeFile(out, JSON.stringify({ updated: Date.now(), source: "Yahoo Finance", items, extra, ...(fng ? { fng } : {}), ...(fred ? { fred } : {}), ...(money ? { money } : {}), ...(filter ? { filter } : {}), ...(breadth ? { breadth } : {}), ...(us ? { us } : {}), ...(usnews ? { usnews: { ...usnews, list: (usnews.list || []).map(({ d, ...x }) => x) } } : {}), /* d(RSS 요약문)는 브리핑에만 쓰고 저장 안 함(본문 복사 X) */ ...(usbrief ? { usbrief } : {}), ...(usnsum ? { usnsum } : {}), ...(econ ? { econ } : {}), ...(usflash ? { usflash } : {}), ...(usdiv ? { usdiv } : {}) }, null, 1) + "\n");
console.log(`market.json 저장: ${ok}/${ITEMS.length}개 갱신`);
