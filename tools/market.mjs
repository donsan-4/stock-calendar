// 시장 지표(지수·선물·금리·유가·환율)를 받아 market.json 으로 저장합니다.
// GitHub Actions(.github/workflows/market.yml)가 5분마다 실행해 market-data 브랜치에 올립니다.
// 사용법: node market.mjs <출력 경로> [이전 market.json 경로]
import { readFile, writeFile } from "node:fs/promises";

// sym: Yahoo Finance 심볼, inv: 클릭 시 열리는 인베스팅닷컴 페이지, kind: 표시 방식
const ITEMS = [
  { id: "kospi", name: "코스피", sym: "^KS11", inv: "indices/kospi" },
  { id: "kosdaq", name: "코스닥", sym: "^KQ11", inv: "indices/kosdaq" },
  { id: "nqf", name: "나스닥선물", sym: "NQ=F", inv: "indices/nq-100-futures" },
  { id: "us10y", name: "미국채10년", sym: "^TNX", inv: "rates-bonds/u.s.-10-year-bond-yield", kind: "yield" },
  { id: "wti", name: "WTI 유가", sym: "CL=F", inv: "commodities/crude-oil", kind: "usd" },
  { id: "gold", name: "금", sym: "GC=F", inv: "commodities/gold", kind: "usd" },
  { id: "usdkrw", name: "원/달러", sym: "KRW=X", inv: "currencies/usd-krw" },
  { id: "btc", name: "비트코인", sym: "BTC-USD", inv: "crypto/bitcoin/btc-usd", kind: "usd" },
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
  { id: "dxy", name: "달러인덱스", sym: "DX-Y.NYB", inv: "indices/usdollar" },
  { id: "usdjpy", name: "엔/달러", sym: "JPY=X", inv: "currencies/usd-jpy" },
];

const HOSTS = ["query1.finance.yahoo.com", "query2.finance.yahoo.com"];
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const r4 = (n) => Math.round(n * 1e4) / 1e4;

async function chart(sym, range = "1d", interval = "5m") {
  let lastErr;
  for (const host of HOSTS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const url = `https://${host}/v8/finance/chart/${encodeURIComponent(sym)}?range=${range}&interval=${interval}&includePrePost=false`;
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
  const price = m.regularMarketPrice;
  const prev = m.chartPreviousClose ?? m.previousClose;
  const closes = (r.indicators?.quote?.[0]?.close || []).filter((v) => v != null);
  // 스파크라인은 최대 48점으로 줄여서 저장
  const step = Math.max(1, Math.ceil(closes.length / 48));
  const spark = closes.filter((_, i) => i % step === 0 || i === closes.length - 1).map(r4);
  return {
    id: def.id, name: def.name, kind: def.kind || "index", inv: def.inv,
    price: r4(price), prev: prev != null ? r4(prev) : null,
    chg: prev != null ? r4(price - prev) : null,
    pct: prev ? Math.round(((price - prev) / prev) * 1e4) / 100 : null,
    time: m.regularMarketTime ? m.regularMarketTime * 1000 : null,
    spark,
  };
}

const [out = "market.json", oldPath] = process.argv.slice(2);
let old = {};
if (oldPath) {
  try { for (const it of JSON.parse(await readFile(oldPath, "utf8")).items || []) old[it.id] = it; } catch {}
}

const items = [];
let ok = 0;
for (const def of ITEMS) {
  try {
    items.push(toItem(def, await chart(def.sym)));
    ok++;
  } catch (e) {
    console.warn(`[실패] ${def.name} (${def.sym}): ${e.message}`);
    if (old[def.id]) items.push({ ...old[def.id], stale: true }); // 실패하면 이전 값 유지
  }
}
if (!ok) { console.error("모든 지표 수집 실패"); process.exit(1); }

const extra = [];
let oldExtra = {};
if (oldPath) { try { for (const it of JSON.parse(await readFile(oldPath, "utf8")).extra || []) oldExtra[it.id] = it; } catch {} }
for (const def of EXTRA) {
  try { const it = toItem(def, await chart(def.sym)); delete it.spark; extra.push(it); }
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

// 돈의 양(1분 요약): 키움 15:50 상위 종목 기록(movers-data)에서 날짜별 거래대금 상위 40종목 합·5000억↑·2000억↑ 종목 수.
// 최근 21거래일만 두고, 새 날짜가 올라왔을 때만 다시 계산(평소엔 latest.json 한 번만 확인)
let money = null;
try { money = JSON.parse(await readFile(oldPath, "utf8")).money || null; } catch {}
try {
  const RAW = "https://raw.githubusercontent.com/donsan-4/stock-calendar/movers-data/movers/";
  const dayOf = (j) => {
    const a = (j.top_amount || []).map((r) => r.amt_eok || 0);
    const mk = j.market_amt_eok; // 코스피·코스닥 전체 거래대금(억, 2026-12-05부터 키움 수집기가 넣음)
    return { d: j.date, sum: Math.round(a.reduce((x, y) => x + y, 0)), n5k: a.filter((v) => v >= 5000).length, n2k: a.filter((v) => v >= 2000).length, ...(mk?.KOSPI ? { kospi: mk.KOSPI, kosdaq: mk.KOSDAQ } : {}) };
  };
  const lt = await (await fetch(RAW + "latest.json", { signal: AbortSignal.timeout(15000) })).json();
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
      try { const r = d === lt.date ? null : await fetch(RAW + d + ".json", { signal: AbortSignal.timeout(15000) }); const j = r ? (r.ok ? await r.json() : null) : lt; if (j?.date === d && j.top_amount?.length) days.push(dayOf(j)); } catch {}
    }
    if (days.length) money = { days: days.slice(-21) };
  }
} catch (e) { console.warn(`[실패] 거래대금 기록: ${e.message}`); }
// 시장 전체(코스피·코스닥) 거래대금 최근 130거래일: 키움 수집기가 올리는 movers/market_amt.json (60거래일 평균용)
try {
  const r = await fetch("https://raw.githubusercontent.com/donsan-4/stock-calendar/movers-data/movers/market_amt.json", { signal: AbortSignal.timeout(15000) });
  const j = r.ok ? await r.json() : null;
  const mk = (j?.days || []).filter((x) => x.d && x.kospi != null).slice(-130).map((x) => ({ d: x.d, kospi: x.kospi, kosdaq: x.kosdaq }));
  if (mk.length) money = { ...(money || {}), mkt: mk };
} catch (e) { console.warn(`[실패] 시장 거래대금: ${e.message}`); }

await writeFile(out, JSON.stringify({ updated: Date.now(), source: "Yahoo Finance", items, extra, ...(fng ? { fng } : {}), ...(money ? { money } : {}) }, null, 1) + "\n");
console.log(`market.json 저장: ${ok}/${ITEMS.length}개 갱신`);
