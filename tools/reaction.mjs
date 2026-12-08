/* 재료 vs 주가 반응 기록 (내부 기록용 · 앱 화면에는 아직 안 붙임)
 * ------------------------------------------------------------
 * 매일 장 마감 뒤(평일 16:10 KST) 자동 실행. 최근 10일치 당일뉴스 기사마다
 *   · 날짜·시각, 테마, 사람이 고른 기사인지(manual) 자동 기사인지(auto)
 *   · 신선·연속·확장 라벨 두 가지
 *       label0 = 기사가 나온 그 시점에 알 수 있던 것만으로 매긴 라벨 (주가 반응·후속 기사 빼고) ← 통계는 이걸로
 *       label  = 지금 앱 화면에 보이는 라벨 (그날 주가 반응·후속 기사까지 반영)
 *     (화면 라벨에는 '이날 주가 반응'이 섞여 있어서, 그걸로 "라벨 붙은 기사가 올랐다"를 재면 답을 미리 보고 채점하는 셈)
 *   · 제목에 나온 상장사마다 반응일(d0)·다음 거래일(d1)의 시가·고가·종가 등락률(전일 종가 대비)·거래대금(억)
 * 을 짝지어 reaction-log 브랜치에 남깁니다.
 *   reaction/YYYY-MM-DD.json   하루치 (당일뉴스 날짜 기준)
 *   reaction.csv               전체 기록 한 줄 = 기사×종목 (구글시트·엑셀로 바로 열림)
 *
 * 반응일(d0) 정하는 법 (기사 발행 시각, 한국 시간)
 *   거래일 09:00 전  → 그날 (장전 기사)
 *   거래일 09:00~15:30 → 그날 (장중 기사 — 이미 움직인 뒤일 수 있음, timing으로 구분)
 *   15:30 뒤·휴일    → 다음 거래일 (장후 기사)
 *   시각을 모르면 당일뉴스 날짜의 장전 기사로 봄
 *
 * 시세: 네이버 일봉(fchart) — 시가·고가·저가·종가·거래량. 거래대금은
 *   키움 상위 종목 기록(movers-data)·주도주 기록(leaders.js)에 있으면 그 값(정확),
 *   없으면 거래량 × (고+저+종)/3 으로 어림(tvEst: true).
 * 시세 원자료는 저장하지 않고 등락률·거래대금 숫자만 남김. 결과는 참고 통계용(투자 권유 아님).
 *
 * 실행: node tools/reaction.mjs <기록 폴더(reaction-log 브랜치 worktree)> [--days 10]
 * ============================================================ */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DAY = 864e5, KST = 9 * 3600e3;
const kstDate = (ms) => new Date(ms + KST).toISOString().slice(0, 10);
const kstHM = (ms) => new Date(ms + KST).toISOString().slice(11, 16);
const NEWS_MAX = 40; // app.js 와 같게 (화면에 보이는 기사 수)
const CLOSE_HM = "15:30", FINAL_HM = "15:45"; // 이 시각 뒤에야 오늘 일봉을 확정값으로 봄

const loadWin = (file) => { const win = {}; if (fs.existsSync(file)) vm.runInNewContext(fs.readFileSync(file, "utf8"), { window: win }); return win; };
const SNP = (() => { const w = {}; vm.runInNewContext(fs.readFileSync(path.join(ROOT, "strength.js"), "utf8"), { window: w }); return w.SNP; })();

async function get(url, { tries = 3, timeout = 15000 } = {}) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(timeout), headers: { "User-Agent": "Mozilla/5.0" } });
      if (!r.ok) throw new Error(`${r.status}`);
      return r;
    } catch (e) { if (i + 1 >= tries) throw e; await new Promise((s) => setTimeout(s, 1000 * (i + 1))); }
  }
}

// ── 종목 이름 → 코드 (KRX 상장법인 목록, 실패하면 지난번 저장본) ──
const OUTLET_NAMES = new Set(["아시아경제", "한국경제", "이데일리", "머니투데이", "파이낸셜뉴스", "디지털타임스", "전자신문", "매일경제", "서울경제", "헤럴드경제", "연합뉴스", "연합뉴스TV", "한국경제TV", "SBS", "KBS", "MBC", "YTN", "조선일보", "중앙일보", "동아일보", "경향신문", "한겨레", "이투데이", "뉴시스", "뉴스1", "아주경제", "인포스탁", "에프앤가이드"]);
async function krxCodes(logDir) {
  const cache = path.join(logDir, "krx-codes.json");
  try {
    const res = await get("https://kind.krx.co.kr/corpgeneral/corpList.do?method=download&searchType=13", { timeout: 30000 });
    const html = new TextDecoder("euc-kr").decode(await res.arrayBuffer());
    const map = {};
    for (const row of html.split(/<tr>/i).slice(2)) {
      const tds = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1].replace(/<[^>]+>/g, "").trim());
      if (tds.length >= 3 && /^[0-9A-Z]{6}$/.test(tds[2])) map[tds[0]] = tds[2];
    }
    if (Object.keys(map).length < 1000) throw new Error("목록이 이상함");
    fs.writeFileSync(cache, JSON.stringify(map));
    return map;
  } catch (e) {
    console.warn("KRX 목록 실패 — 저장본 사용:", e.message);
    try { return JSON.parse(fs.readFileSync(cache, "utf8")); } catch { return {}; }
  }
}

// ── 일봉 (네이버 fchart: 날짜|시가|고가|저가|종가|거래량) ──
const candleCache = new Map();
async function candles(code) {
  if (candleCache.has(code)) return candleCache.get(code);
  let out = null;
  try {
    const xml = await (await get(`https://fchart.stock.naver.com/sise.nhn?symbol=${code}&timeframe=day&count=40&requestType=0`)).text();
    out = {};
    for (const m of xml.matchAll(/data="(\d{8})\|([\d.]+)\|([\d.]+)\|([\d.]+)\|([\d.]+)\|([\d.]+)"/g)) {
      const d = `${m[1].slice(0, 4)}-${m[1].slice(4, 6)}-${m[1].slice(6)}`;
      out[d] = { o: +m[2], h: +m[3], l: +m[4], c: +m[5], v: +m[6] };
    }
    if (!Object.keys(out).length) out = null;
  } catch (e) { console.warn(`[시세 실패] ${code}: ${e.message}`); }
  candleCache.set(code, out);
  return out;
}

const r1 = (x) => Math.round(x * 10) / 10;
// 그날 반응: 전일 종가 대비 시가·고가·종가 %, 거래대금(억)
function dayMove(C, days, d, exactTv) {
  const i = days.indexOf(d);
  if (i <= 0 || !C?.[d]) return null;
  let prev = null;
  for (let j = i - 1; j >= 0 && !prev; j--) prev = C[days[j]];
  if (!prev?.c) return null;
  const x = C[d], pc = prev.c;
  const tv = exactTv != null ? exactTv : r1((x.v * (x.h + x.l + x.c)) / 3 / 1e8);
  return { open: r1((x.o / pc - 1) * 100), high: r1((x.h / pc - 1) * 100), close: r1((x.c / pc - 1) * 100), tv: Math.round(tv), ...(exactTv == null ? { tvEst: true } : {}) };
}

// 관성: 재료 전 가격(반응일 전날 종가) 대비 며칠 동안 힘이 이어지는지
//   c1·c2·c3·c5 = 반응일(D0)부터 1·2·3·5거래일 뒤 종가 누적 %, max5 = D0~D5 중 가장 높았던 고가 누적 %,
//   hold5 = D5 종가가 D0 종가보다 몇 % (첫날 뒤에도 더 갔나 / 다 반납했나), tv = D0~D5 거래대금(억), tvKeep = D1~D3 평균 거래대금 ÷ D0
function inertia(C, days, base, tvOf) {
  const i = days.indexOf(base);
  if (i <= 0 || !C?.[base]) return null;
  let pre = null;
  for (let j = i - 1; j >= 0 && !pre; j--) pre = C[days[j]];
  if (!pre?.c) return null;
  const out = { tv: [] };
  let maxH = -Infinity;
  for (let k = 0; k <= 5; k++) {
    const d = days[i + k], x = d && C[d];
    if (!x) break;
    maxH = Math.max(maxH, x.h);
    const ex = tvOf(d);
    out.tv.push(Math.round(ex != null ? ex : (x.v * (x.h + x.l + x.c)) / 3 / 1e8));
    if ([1, 2, 3, 5].includes(k)) out[`c${k}`] = r1((x.c / pre.c - 1) * 100);
    if (k === 5) { out.max5 = r1((maxH / pre.c - 1) * 100); out.hold5 = r1((x.c / C[base].c - 1) * 100); out.done = true; }
  }
  if (out.tv.length >= 4 && out.tv[0] > 0) out.tvKeep = Math.round(((out.tv[1] + out.tv[2] + out.tv[3]) / 3 / out.tv[0]) * 100) / 100;
  return out;
}

// 시장 상태 (재료보다 시장이 먼저 — 하락장엔 좋은 재료도 안 통함): 코스피·코스닥 등락 %, 분위기
//   mood: 두 지수 평균 +0.7% 이상 상승장 / -0.7% 이하 하락장 / 그 사이 보합 (임시 기준, 나중에 시장 거래대금 기준으로 바꿀 수 있음)
function marketOf(IX, days, d, k = 0) {
  const i = days.indexOf(d);
  if (i <= 0) return null;
  const pct = (C) => { const a = C?.[days[i - 1]], b = C?.[days[i + k]]; return a?.c && b?.c ? r1((b.c / a.c - 1) * 100) : null; };
  const kospi = pct(IX.KOSPI), kosdaq = pct(IX.KOSDAQ);
  if (kospi == null && kosdaq == null) return null;
  if (k) return { kospi, kosdaq };
  const avg = ((kospi ?? kosdaq) + (kosdaq ?? kospi)) / 2;
  return { kospi, kosdaq, mood: avg >= 0.7 ? "상승장" : avg <= -0.7 ? "하락장" : "보합" };
}

// ── 그날 정확한 거래대금·등락률 (키움 상위 기록·주도주 기록) ──
async function movers(d) {
  try { return await (await get(`https://raw.githubusercontent.com/donsan-4/stock-calendar/movers-data/movers/${d}.json`, { tries: 1 })).json(); } catch { return null; }
}
function exactTvOf(M) {
  const tv = {};
  for (const r of [...(M?.top_rate || []), ...(M?.top_amount || [])]) if (r.code && r.amt_eok != null) tv[r.code] = r.amt_eok;
  return tv;
}

// ── 당일뉴스 (사람이 고른 기사 + 자동 기사, 앱과 같은 방식으로 합침) ──
const grams = (t) => { const c = String(t || "").replace(/\[[^\]]{1,12}\]|\([^)]{0,8}\)/g, " ").replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase(), s = new Set(); for (let i = 0; i < c.length - 1; i++) s.add(c.slice(i, i + 2)); return s; };
const sim = (A, B) => { if (!A.size || !B.size) return 0; let n = 0; for (const g of A) if (B.has(g)) n++; return n / Math.min(A.size, B.size); };
function mergedNews(P, A) {
  const out = {};
  for (const d of new Set([...Object.keys(P), ...Object.keys(A)])) {
    const mine = (P[d]?.news || []).map((n) => ({ ...n, source: "manual" }));
    const mg = mine.map((n) => grams(n.title));
    const seen = new Set(mine.map((n) => n.url));
    let shownAuto = 0;
    const auto = [];
    for (const n of A[d]?.news || []) {
      if (seen.has(n.url)) continue;
      const g = grams(n.title);
      if (mine.some((m, i) => sim(mg[i], g) >= 0.6)) continue; // 사람이 고른 같은 소식이 있으면 자동 기사는 화면에 안 나옴
      seen.add(n.url);
      auto.push({ ...n, source: "auto", shown: shownAuto++ < Math.max(0, NEWS_MAX - mine.length) });
    }
    out[d] = [...mine.map((n) => ({ ...n, shown: true })), ...auto];
  }
  return out;
}

function main_names(CODES, LEADERS) {
  const s = new Set(Object.keys(CODES));
  for (const d of Object.values(LEADERS)) for (const x of [...(d.sectors || []).flatMap((s) => s.stocks || []), ...(d.themes || []).flatMap((s) => s.stocks || []), ...(d.features || []), ...(d.highs || [])]) if (x?.name) s.add(x.name);
  return s;
}

// 발행 시각 → 반응일
function timingOf(iso, bucket, tradingDays, lastKnown) {
  const hasT = /T\d{2}:\d{2}/.test(iso || "");
  const d = (iso || "").slice(0, 10) || bucket;
  const hm = hasT ? iso.slice(11, 16) : "";
  const nextTrading = (x) => {
    for (const t of tradingDays) if (t > x) return t;
    // 아직 일봉이 없는 미래 거래일: 주말만 건너뜀 (공휴일은 나중 실행에서 바로잡힘)
    let ms = Date.parse(x + "T12:00:00Z") + DAY;
    while ([0, 6].includes(new Date(ms).getUTCDay())) ms += DAY;
    return new Date(ms).toISOString().slice(0, 10);
  };
  const isTrading = (x) => tradingDays.includes(x) || (x > lastKnown && ![0, 6].includes(new Date(x + "T12:00:00Z").getUTCDay()));
  if (!hasT) return { timing: "시각모름", base: isTrading(d) ? d : nextTrading(d) };
  if (!isTrading(d)) return { timing: "휴일", base: nextTrading(d) };
  if (hm < "09:00") return { timing: "장전", base: d };
  if (hm < CLOSE_HM) return { timing: "장중", base: d };
  return { timing: "장후", base: nextTrading(d) };
}

const tagsTxt = (tags) => tags.map((k) => SNP.NAMES[k]).join("·");
const csvCell = (v) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

async function main() {
  const args = process.argv.slice(2);
  const logDir = args.find((a) => !a.startsWith("--")) || path.join(ROOT, ".reaction-log");
  const nDays = +(args[args.indexOf("--days") + 1] || 0) || 16; // D+5 관성까지 채우려고 넉넉히
  fs.mkdirSync(path.join(logDir, "reaction"), { recursive: true });

  const now = Date.now(), today = kstDate(now), todayFinal = kstHM(now) >= FINAL_HM;
  const P = loadWin(path.join(ROOT, "data/premarket.js")).PREMARKET || {};
  const AU = loadWin(path.join(ROOT, "data/autonews.js")).AUTONEWS || {};
  const LEADERS = loadWin(path.join(ROOT, "data/leaders.js")).LEADERS || {};
  const CODES = loadWin(path.join(ROOT, "data/codes.js")).STOCK_CODES || {};
  const NEWS_DATES = loadWin(path.join(ROOT, "data/newsdates.js")).NEWS_DATES || {};
  const LABELS = loadWin(path.join(ROOT, "data/labels.js")).NEWS_LABELS || {};
  const NEWS = mergedNews(P, AU);
  const allDays = Object.keys(NEWS).sort();
  const from = kstDate(now - nDays * DAY);
  const targets = allDays.filter((d) => d >= from && d <= today);

  // 종목 사전: KRX 전체(3글자 이상) + 앱에서 쓰는 이름(2글자 포함)
  const KRX = await krxCodes(logDir);
  const codeOf = { ...KRX, ...CODES };
  const appNames = main_names(CODES, LEADERS);
  const matchNames = [...new Set([...Object.keys(KRX).filter((n) => n.length >= 3), ...appNames])]
    .filter((n) => n.length >= 2 && codeOf[n] && !OUTLET_NAMES.has(n)).sort((a, b) => b.length - a.length);
  const companiesOf = (title) => {
    const found = [];
    let rest = String(title).replace(/^\s*(\[[^\]]{1,12}\]\s*)+/, " ");
    // 다른 낱말 속 이름은 빼기(12-09: '하이닉스' 안의 '이닉스')
    const alone = (n) => { for (let i = rest.indexOf(n); i >= 0; i = rest.indexOf(n, i + 1)) if (!/[가-힣A-Za-z0-9]/.test(rest[i - 1] || "")) return true; return false; };
    for (const n of matchNames) if (rest.includes(n) && alone(n)) { found.push(n); rest = rest.split(n).join(" "); }
    return found.slice(0, 4);
  };
  console.log(`종목 사전 ${matchNames.length}개 (KRX ${Object.keys(KRX).length})`);

  // 거래일 목록: 삼성전자 일봉 날짜 (오늘은 장 마감 뒤에만)
  const ref = await candles("005930");
  if (!ref) throw new Error("기준 일봉(삼성전자)을 못 받음");
  const tradingDays = Object.keys(ref).sort().filter((d) => d < today || (d === today && todayFinal));
  const lastKnown = tradingDays[tradingDays.length - 1];
  console.log(`거래일 ${tradingDays[0]} ~ ${lastKnown}`);
  const nextOf = (d) => tradingDays.find((t) => t > d) || null;
  const IX = { KOSPI: await candles("KOSPI"), KOSDAQ: await candles("KOSDAQ") };
  if (!IX.KOSPI && !IX.KOSDAQ) console.warn("지수 일봉을 못 받음 — 시장 상태 없이 기록");

  const moversCache = {};
  const exactTv = async (d) => (moversCache[d] ??= exactTvOf(await movers(d)));

  for (const day of targets) {
    // 라벨 계산 문맥 (app.js snpOf 와 같게)
    const M = await movers(day);
    const names = new Set(appNames), moves = {};
    if (M) for (const r of [...(M.top_rate || []), ...(M.top_amount || [])]) { if (r.name?.length >= 3) names.add(r.name); if (r.ret != null) moves[r.name] = r.ret; }
    const Ld = LEADERS[day];
    if (Ld) for (const x of [...(Ld.sectors || []).flatMap((s) => s.stocks || []), ...(Ld.themes || []).flatMap((s) => s.stocks || []), ...(Ld.features || []), ...(Ld.highs || [])]) if (x?.name && x.rate != null && moves[x.name] == null) moves[x.name] = x.rate;
    const history = [], later = [];
    const hFrom = kstDate(Date.parse(day + "T00:00:00+09:00") - 7 * DAY), lTo = kstDate(Date.parse(day + "T00:00:00+09:00") + 3 * DAY);
    for (const d of allDays) for (const n of NEWS[d]) {
      if (d >= hFrom && d < day) history.push({ day: d, title: n.title || "", url: n.url });
      if (d > day && d <= lTo) later.push({ day: d, title: n.title || "", url: n.url });
    }
    const sortedNames = [...names].sort((a, b) => b.length - a.length);
    const ctxNow = { later, day, history, names: sortedNames, moves, interest: AU[day]?.interest || {}, labels: LABELS };
    const ctx0 = { ...ctxNow, later: [], moves: {} };

    const rows = [];
    for (const n of NEWS[day]) {
      const s0 = SNP.score(n, ctx0), s = SNP.score(n, ctxNow);
      const t = n.date || NEWS_DATES[n.url] || "";
      const { timing, base } = timingOf(t, day, tradingDays, lastKnown);
      const d1 = base ? nextOf(base) : null;
      const companies = [];
      for (const name of companiesOf(n.title)) {
        const code = codeOf[name];
        const C = await candles(code);
        const dd = [...new Set([...Object.keys(C || {}), ...tradingDays])].sort().filter((x) => tradingDays.includes(x));
        const m0 = base && tradingDays.includes(base) ? dayMove(C, dd, base, (await exactTv(base))[code]) : null;
        const m1 = d1 ? dayMove(C, dd, d1, (await exactTv(d1))[code]) : null;
        const tvs = {};
        for (const d of dd.slice(dd.indexOf(base), dd.indexOf(base) + 6)) tvs[d] = (await exactTv(d))[code];
        const inr = base && tradingDays.includes(base) ? inertia(C, dd, base, (d) => tvs[d]) : null;
        companies.push({ name, code, d0: m0, d1: m1, ...(inr ? { inertia: inr } : {}) });
      }
      rows.push({
        t: t || null, timing, base, next: d1,
        ...(base && tradingDays.includes(base) ? { mkt0: marketOf(IX, tradingDays, base), ...(tradingDays.indexOf(base) + 5 < tradingDays.length ? { mkt5: marketOf(IX, tradingDays, base, 5) } : {}) } : {}), source: n.source, shown: n.shown, theme: n.theme || "미분류", title: n.title, url: n.url,
        label0: { f: s0.f, c: s0.c, p: s0.p, tags: s0.tags }, label: { f: s.f, c: s.c, p: s.p, tags: s.tags, manual: s.manual }, market: s.market,
        ...(LABELS[n.url]?.good != null ? { human: LABELS[n.url].good ? "good" : "bad", humanNote: LABELS[n.url].note || "" } : {}),
        companies,
      });
    }
    const filled = rows.filter((r) => r.companies.some((c) => c.d0)).length;
    fs.writeFileSync(path.join(logDir, "reaction", `${day}.json`), JSON.stringify({
      date: day, made: `${today}T${kstHM(now)}`, note: "참고 통계용 기록 · 투자 권유 아님. label0=그 시점 라벨(통계용), label=현재 화면 라벨. d0/d1 = 반응일/다음 거래일, 전일 종가 대비 %, tv=거래대금(억). inertia = 재료 전 가격 대비 D+1·2·3·5 종가 누적 %(c1~c5)·D0~D5 최고 고가(max5)·D5 종가/D0 종가(hold5)·거래대금 흐름(tv, tvKeep=D1~D3 평균÷D0). mkt0 = 반응일 코스피·코스닥 %와 상승장/보합/하락장, mkt5 = D0~D5 지수 누적 %",
      count: rows.length, withCompany: rows.filter((r) => r.companies.length).length, withReaction: filled, news: rows,
    }, null, 1));
    console.log(`${day}: 기사 ${rows.length}건 · 종목 있는 기사 ${rows.filter((r) => r.companies.length).length}건 · 반응 붙음 ${filled}건`);
  }

  // 전체 CSV (기사×종목 한 줄, 종목 없는 기사도 한 줄)
  const head = ["date", "time", "timing", "source", "shown", "theme", "title", "url", "tags0", "n_tags0", "tags_now", "human", "market_news", "company", "code", "d0", "d0_open", "d0_high", "d0_close", "d0_tv", "d0_tv_est", "d1", "d1_high", "d1_close", "d1_tv", "c2", "c3", "c5", "max5", "hold5", "tv_keep", "tv_sum5", "mkt_mood", "kospi", "kosdaq", "kospi_5d", "kosdaq_5d"];
  const lines = [head.join(",")];
  for (const f of fs.readdirSync(path.join(logDir, "reaction")).filter((x) => /^\d{4}-\d{2}-\d{2}\.json$/.test(x)).sort()) {
    const J = JSON.parse(fs.readFileSync(path.join(logDir, "reaction", f), "utf8"));
    for (const r of J.news) {
      const base = [J.date, r.t ? r.t.slice(11, 16) : "", r.timing, r.source, r.shown ? 1 : 0, r.theme, r.title, r.url, tagsTxt(r.label0.tags), r.label0.tags.length, tagsTxt(r.label.tags), r.human || "", r.market ? 1 : 0];
      const cs = r.companies.length ? r.companies : [null];
      for (const c of cs) lines.push([...base, c?.name, c?.code, r.base, c?.d0?.open, c?.d0?.high, c?.d0?.close, c?.d0?.tv, c?.d0?.tvEst ? 1 : "", r.next, c?.d1?.high, c?.d1?.close, c?.d1?.tv,
        c?.inertia?.c2, c?.inertia?.c3, c?.inertia?.c5, c?.inertia?.max5, c?.inertia?.hold5, c?.inertia?.tvKeep, c?.inertia?.done ? c.inertia.tv.reduce((a, b) => a + b, 0) : "",
        r.mkt0?.mood, r.mkt0?.kospi, r.mkt0?.kosdaq, r.mkt5?.kospi, r.mkt5?.kosdaq].map(csvCell).join(","));
    }
  }
  fs.writeFileSync(path.join(logDir, "reaction.csv"), "﻿" + lines.join("\n") + "\n");
  console.log(`✓ reaction.csv ${lines.length - 1}줄`);
}

main().catch((e) => { console.error(e); process.exit(1); });
