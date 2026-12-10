// 전일 미장(12-08 사용자·스레드 독자 요청): 강했던 섹터 3개 + 특징 종목 5개
//  · 섹터: 미국 섹터·테마 ETF 일봉 등락률 상위 3개 (Yahoo Finance 차트, market.mjs 와 같은 소스)
//  · 특징 종목: 대형주 위주 X, 그날 진짜 특징적으로 움직인 종목 = 크게 오르고(+7%↑) 돈(거래대금)이 많이 몰린 종목
//      잡주 제외: 주가 $5↑ · 시총 $3억↑ · 거래대금 $1.5억↑ → 거래대금 큰 순 5개
//      소스: 나스닥 공개 스크리너(미국 전 종목) → 안 되면 Yahoo 공개 스크리너(상승률·거래량 상위) → 둘 다 안 되면 이전 값
//  미국 정규장(09:30~16:10 ET) 중엔 다시 계산하지 않고 전일 값 그대로(장중 값이 '전일 미장'으로 보이지 않게), 그 밖엔 30분에 한 번
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

// [심볼, 이름] — 국장 테마와 바로 이어 볼 수 있게 섹터 ETF + 테마 ETF 섞음
export const US_SECTORS = [
  ["XLK", "기술"], ["SMH", "반도체"], ["IGV", "소프트웨어"], ["XLC", "커뮤니케이션"], ["XLY", "경기소비재"],
  ["XLF", "금융"], ["XLE", "에너지"], ["XLV", "헬스케어"], ["XBI", "바이오"], ["XLI", "산업재"],
  ["ITA", "방산·항공"], ["XLB", "소재"], ["XLP", "필수소비재"], ["XLU", "유틸리티"], ["XLRE", "리츠"],
  ["URA", "원전·우라늄"], ["TAN", "태양광"], ["LIT", "2차전지"], ["BOTZ", "로봇·AI"], ["QTUM", "양자"],
  ["UFO", "우주"], ["IBIT", "비트코인"], ["XHB", "건설·주택"], ["JETS", "항공"],
];
export const PICK = { pct: 7, price: 5, mcap: 3e8, dv: 1.5e8, n: 5 };

const etParts = (t) => {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(t));
  const g = (k) => p.find((x) => x.type === k)?.value;
  return { wd: g("weekday"), d: `${g("year")}-${g("month")}-${g("day")}`, hm: +g("hour") % 24 * 100 + +g("minute") };
};
export const inUsSession = (t = Date.now()) => { const e = etParts(t); return !["Sat", "Sun"].includes(e.wd) && e.hm >= 930 && e.hm < 1610; };

// 업종 한글(12-08 사용자 "뭐하는 종목인지 뭔 섹터인지"): 나스닥 스크리너 industry(영문) → 짧은 한글. 못 찾으면 sector 한글
const IND_KO = [
  [/biotech|biological products/i, "바이오"],
  [/pharmaceutical|drug/i, "제약"],
  [/medical\/dental|medical specialities|medical electronics|surgical|ophthalmic/i, "의료기기"],
  [/hospital|medical\/nursing|health/i, "의료서비스"],
  [/semiconductor/i, "반도체"],
  [/software|EDP services|computer communications/i, "소프트웨어"],
  [/computer manufacturing|computer peripheral|office equipment/i, "컴퓨터·하드웨어"],
  [/electronic components|electrical products|electronics distribution|electronic|electric(al)? equip/i, "전자부품"],
  [/radio and television|telecommunications equipment/i, "통신장비"],
  [/telecommunications|cable/i, "통신"],
  [/banks|savings institutions/i, "은행"],
  [/investment bankers|brokers|finance\/investors|investment managers/i, "증권·투자"],
  [/finance: consumer|finance companies|credit/i, "금융서비스"],
  [/insurance/i, "보험"],
  [/real estate|REIT/i, "부동산·리츠"],
  [/oilfield|oil & gas production|integrated oil|oil refining|petroleum|natural gas(?! distribution)/i, "석유·가스"],
  [/electric utilities|power generation|natural gas distribution|water supply/i, "전력·유틸리티"],
  [/coal/i, "석탄"],
  [/precious metals|gold|silver|mining|metal fabrications/i, "금속·광산"],
  [/steel|aluminum|iron/i, "철강"],
  [/chemical|plastic|agricultural chemicals/i, "화학"],
  [/aerospace|military|ordnance|defense/i, "항공우주·방산"],
  [/industrial machinery|machinery|tools|pollution control|engineering/i, "산업기계"],
  [/auto|motor vehicles|automotive/i, "자동차·부품"],
  [/homebuilding|construction|building/i, "건설"],
  [/airlines/i, "항공사"],
  [/trucking|railroads|marine|transportation|air freight|delivery/i, "운송·물류"],
  [/restaurant/i, "외식"],
  [/recreational games|toys|sporting goods/i, "게임·완구"],
  [/movies|entertainment|amusement|broadcasting|publishing|advertising|newspapers/i, "미디어·엔터"],
  [/hotels|resorts|casino/i, "호텔·카지노"],
  [/food|beverage|meat|farming|packaged|tobacco|beer|wine/i, "식음료"],
  [/retail|department|clothing|apparel|catalog|stores|shoe/i, "유통·패션"],
  [/business services|commercial services|professional services|consulting/i, "비즈니스 서비스"],
];
const SEC_KO = { technology: "기술", telecommunications: "통신", "health care": "헬스케어", finance: "금융", "real estate": "부동산", "consumer discretionary": "경기소비재", "consumer staples": "필수소비재", industrials: "산업재", "basic materials": "소재", energy: "에너지", utilities: "유틸리티" };
export function indKo(sym, industry, sector) {
  const s = String(industry || "");
  for (const [re, ko] of IND_KO) if (s && re.test(s)) return ko;
  return SEC_KO[String(sector || "").toLowerCase()] || "";
}

async function getJson(url, headers = {}) {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json", ...headers }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

// 이름 꼬리 정리: "Foo Inc. Common Stock" → "Foo"
const cleanName = (s) => String(s || "").replace(/\s+(Class [A-C] )?(Common Stock|Ordinary Shares|American Depositary Shares|ADS|Common Shares|Shares).*$/i, "").replace(/,?\s+(Inc\.?|Corp\.?|Corporation|Holdings?,? Inc\.?|Ltd\.?|plc|N\.V\.|S\.A\.|Co\.)$/i, "").trim().slice(0, 40);

async function fromYahoo() {
  const out = new Map();
  for (const id of ["day_gainers", "most_actives"]) {
    for (const host of ["query1", "query2"]) {
      try {
        const j = await getJson(`https://${host}.finance.yahoo.com/v1/finance/screener/predefined/saved?scrIds=${id}&count=250&formatted=false&lang=en-US&region=US`);
        for (const q of j?.finance?.result?.[0]?.quotes || []) {
          if (q.quoteType && q.quoteType !== "EQUITY") continue;
          out.set(q.symbol, { s: q.symbol, n: cleanName(q.shortName || q.longName), p: q.regularMarketPrice, pct: q.regularMarketChangePercent, v: q.regularMarketVolume, mc: q.marketCap, av: q.averageDailyVolume3Month, t: q.regularMarketTime ? q.regularMarketTime * 1000 : null });
        }
        break;
      } catch (e) { console.warn(`[미장] Yahoo ${id} ${host}: ${e.message}`); }
    }
  }
  return [...out.values()];
}

async function fromNasdaq() {
  const j = await getJson("https://api.nasdaq.com/api/screener/stocks?tableonly=true&download=true", { Origin: "https://www.nasdaq.com", Referer: "https://www.nasdaq.com/" });
  const num = (x) => +String(x ?? "").replace(/[$,%\s]/g, "");
  return (j?.data?.rows || []).map((r) => ({ s: r.symbol, n: cleanName(r.name), p: num(r.lastsale), pct: num(r.pctchange), v: num(r.volume), mc: num(r.marketCap), ind: r.industry, sec: r.sector }));
}

// rows → 특징 종목 5개
export function pickStocks(rows) {
  const ok = rows
    .filter((r) => r.s && !/[\^.]/.test(r.s) && r.p >= PICK.price && r.pct >= PICK.pct && r.v > 0 && (r.mc == null || !r.mc || r.mc >= PICK.mcap))
    .map((r) => ({ ...r, dv: r.p * r.v }))
    .filter((r) => r.dv >= PICK.dv)
    .sort((a, b) => b.dv - a.dv)
    .slice(0, PICK.n);
  return ok.map((r) => ({
    s: r.s, n: r.n, ...(indKo(r.s, r.ind, r.sec) ? { k: indKo(r.s, r.ind, r.sec) } : {}), ...(r.ind ? { ie: String(r.ind).slice(0, 60) } : {}), p: Math.round(r.p * 100) / 100, pct: Math.round(r.pct * 100) / 100,
    dv: Math.round(r.dv / 1e6), // 백만달러
    ...(r.mc ? { mc: Math.round(r.mc / 1e6) } : {}),
    ...(r.av ? { vx: Math.round((r.v / r.av) * 10) / 10 } : {}), // 3개월 평균 거래량 대비 몇 배
  }));
}

// 섹터 ETF 24개 일봉 → 그날 등락률 (d = 가장 최근 거래일)
async function sectorPct(chart, live = false) {
  const sec = [];
  let d = null;
  for (const [sym, name] of US_SECTORS) {
    try {
      const r = await chart(sym, "5d", "1d");
      const ts = r.timestamp || [], cl = r.indicators?.quote?.[0]?.close || [];
      const rows = ts.map((t, i) => [t, cl[i]]).filter((x) => x[1] != null);
      if (rows.length < 2) continue;
      let [t1, c1] = rows.at(-1), [, c0] = rows.at(-2);
      let day = etParts(t1 * 1000).d;
      // 장중(live): 진행 중인 오늘 봉은 종가가 비어 있을 수 있어 meta 현재가로 (오늘 봉이 빠졌으면 마지막 봉 = 전일 종가)
      const px = r.meta?.regularMarketPrice, mt = r.meta?.regularMarketTime;
      if (live && typeof px === "number" && px > 0 && mt) {
        const mday = etParts(mt * 1000).d;
        if (mday > day) { c0 = c1; c1 = px; day = mday; } else if (mday === day) c1 = px;
      }
      if (!d || day > d) d = day;
      sec.push({ s: sym, n: name, pct: Math.round((c1 / c0 - 1) * 1e4) / 100, day });
    } catch (e) { console.warn(`[미장] 섹터 ${sym}: ${e.message}`); }
  }
  // 그날 거래된 ETF만(하루 밀린 값 섞이지 않게), 등락률 큰 순
  const all = sec.filter((x) => x.day === d).sort((a, b) => b.pct - a.pct).map(({ day, ...x }) => x);
  return { d, all };
}

// 섹터 표(12-10 사용자 "국장 테마별처럼 미장은 섹터별로"): 키움 등락률·조회순위에 나온 티커의 한글 섹터 → us.ind {티커: 섹터}
//  나스닥 스크리너 industry로 정하고, 지난 값에 이어 붙여 최근 800개만 유지 (키움엔 섹터가 없음)
export function indMap(rows, want, prev = {}) {
  const w = new Set(want || []), out = { ...(prev || {}) };
  for (const r of rows || []) if (w.has(r.s)) { const k = indKo(r.s, r.ind, r.sec); if (k) { delete out[r.s]; out[r.s] = k; } }
  const ks = Object.keys(out);
  return ks.length > 800 ? Object.fromEntries(ks.slice(-800).map((k) => [k, out[k]])) : out;
}

async function pickAll(want = [], prevInd = {}) {
  let stk = [], src = "";
  // 나스닥 스크리너 = 미국 전 종목(중소형 포함) 우선. Yahoo 상승률 스크리너는 시총 $20억↑만 담겨 백업
  let mv = [], gn = [], ind = prevInd || {};
  try { const rows = await fromNasdaq(); stk = pickStocks(rows); mv = pickMovers(rows); gn = pickGainers(rows); ind = indMap(rows, [...want, ...gn.map((g) => g[0])], prevInd); src = stk.length ? "nasdaq" : ""; } catch (e) { console.warn(`[미장] 나스닥 스크리너: ${e.message}`); }
  if (!stk.length) { try { const rows = await fromYahoo(); stk = pickStocks(rows); if (!mv.length) mv = pickMovers(rows); if (!gn.length) gn = pickGainers(rows); src = stk.length ? "yahoo" : ""; } catch (e) { console.warn(`[미장] Yahoo 스크리너: ${e.message}`); } }
  return { stk, src, mv, gn, ind };
}

// 미장노트(12-10): 지수 6개월 일봉(지수 탭 차트) + '돈의 양' = 나스닥·S&P500 거래량 / 직전 60거래일 평균 (국장과 같은 기준 1.2배↑ 많음, 0.8배↓ 적음)
export const US_IX = [["ixic", "^IXIC", "나스닥"], ["spx", "^GSPC", "S&P500"], ["sox", "^SOX", "SOX 반도체"], ["dji", "^DJI", "다우"]];
async function ixHist(chart) {
  const vol = {}, hist = {};
  for (const [id, sym] of US_IX) {
    try {
      const r = await chart(sym, "6mo", "1d");
      const ts = r.timestamp || [], q = r.indicators?.quote?.[0] || {};
      const rows = ts.map((t, i) => [etParts(t * 1000).d, q.close?.[i], q.volume?.[i]]).filter((x) => x[1] != null);
      if (rows.length < 21) continue;
      hist[id] = { d: rows.map((x) => x[0]), c: rows.map((x) => Math.round(x[1] * 100) / 100) };
      if (id === "ixic" || id === "spx") {
        const vr = rows.filter((x) => x[2] > 0);
        if (vr.length < 21) continue;
        const [d1, , v1] = vr.at(-1), base = vr.slice(-61, -1).map((x) => x[2]);
        const avg = base.reduce((a, b) => a + b, 0) / base.length;
        vol[id] = { d: d1, v: v1, r: Math.round((v1 / avg) * 100) / 100 };
      }
    } catch (e) { console.warn(`[미장] 지수 일봉 ${sym}: ${e.message}`); }
  }
  return { vol: Object.keys(vol).length ? vol : null, hist: Object.keys(hist).length ? hist : null };
}

// 미장노트 주도테마 탭: +5%↑ · $5↑ · 시총 $3억↑ · 거래대금 $5천만↑ 상위 40개 → 화면에서 업종(k)별로 묶어 돈 몰린 순
export function pickMovers(rows) {
  return rows
    .filter((r) => r.s && !/[\^.]/.test(r.s) && r.p >= 5 && r.pct >= 5 && r.v > 0 && (!r.mc || r.mc >= PICK.mcap))
    .map((r) => ({ ...r, dv: r.p * r.v }))
    .filter((r) => r.dv >= 5e7)
    .sort((a, b) => b.dv - a.dv)
    .slice(0, 40)
    .map((r) => [r.s, r.n, indKo(r.s, r.ind, r.sec) || "기타", Math.round(r.pct * 10) / 10, Math.round(r.dv / 1e6)]);
}

// 미장노트 지수·ETF 탭(12-10 사용자 "ETF 지수 적립식 니즈 엄청 큼"): 대표 ETF 1년 일봉 → 고점 대비, 1개월·1년 수익률, 1년 매달 적립식 수익률
//  수익률·적립식은 수정종가(adjclose, 분배금 재투자 가정), 가격·고점은 종가. 참고용 과거 통계
// ETF투자 대표 ETF(12-10 사용자 "지수추종·배당·금·원자재·채권·커버드콜로 나눠서 좌우로"): [티커, 한글 이름, 분류]. 분류 순서 = 화면 탭 순서(usnote.js ETF_G)
export const US_ETF = [
  ["SPY", "S&P500", "ix"], ["VOO", "S&P500", "ix"], ["QQQ", "나스닥100", "ix"], ["QQQM", "나스닥100", "ix"], ["DIA", "다우30", "ix"], ["IWM", "러셀2000 중소형", "ix"],
  ["SCHD", "미국 배당성장", "div"], ["VYM", "고배당", "div"], ["DGRO", "배당성장", "div"], ["SPYD", "S&P500 고배당", "div"],
  ["GLD", "금 현물", "gold"], ["IAU", "금 현물", "gold"], ["GLDM", "금 현물 저보수", "gold"], ["GDX", "금광 기업", "gold"],
  ["SLV", "은 현물", "cmd"], ["USO", "원유(WTI 선물)", "cmd"], ["CPER", "구리 선물", "cmd"], ["DBC", "원자재 종합", "cmd"],
  ["TLT", "미국채 20년+", "bond"], ["IEF", "미국채 7~10년", "bond"], ["SHY", "미국채 1~3년", "bond"], ["SGOV", "미국채 0~3개월", "bond"], ["BND", "미국 채권 종합", "bond"], ["TMF", "미국채 20년+ 3배", "bond"],
  ["JEPI", "S&P500 커버드콜 월배당", "cc"], ["JEPQ", "나스닥100 커버드콜 월배당", "cc"], ["QYLD", "나스닥100 커버드콜", "cc"], ["XYLD", "S&P500 커버드콜", "cc"],
  ["SOXX", "반도체", "sec"], ["SMH", "반도체", "sec"], ["XLK", "기술", "sec"], ["XLV", "헬스케어", "sec"], ["XLF", "금융", "sec"], ["XLE", "에너지", "sec"],
  ["TQQQ", "나스닥100 3배", "lev"], ["UPRO", "S&P500 3배", "lev"], ["SOXL", "반도체 3배", "lev"], ["SQQQ", "나스닥100 하락 3배", "lev"], ["SOXS", "반도체 하락 3배", "lev"],
  ["IBIT", "비트코인 현물", "coin"], ["FBTC", "비트코인 현물", "coin"], ["ETHA", "이더리움 현물", "coin"],
  ["VEA", "선진국(미국 제외)", "glob"], ["VWO", "신흥국", "glob"], ["EWY", "한국", "glob"], ["EWJ", "일본", "glob"], ["INDA", "인도", "glob"], ["FXI", "중국 대형주", "glob"],
];
export function etfStats(r) {
  const ts = r.timestamp || [], cl = r.indicators?.quote?.[0]?.close || [], ac = r.indicators?.adjclose?.[0]?.adjclose || cl;
  const rows = ts.map((t, i) => [etParts(t * 1000).d, cl[i], ac[i] ?? cl[i]]).filter((x) => x[1] != null && x[2] != null);
  if (rows.length < 30) return null;
  const last = rows.at(-1), r2 = (x) => Math.round(x * 1000) / 10;
  const hi = Math.max(...rows.map((x) => x[1]));
  const back = (n) => rows[Math.max(0, rows.length - 1 - n)];
  // 적립식: 최근 12개월 각 달 첫 거래일에 같은 금액 매수
  const firsts = [];
  for (const x of rows) { const m = x[0].slice(0, 7); if (!firsts.length || firsts.at(-1)[0].slice(0, 7) !== m) firsts.push(x); }
  const buys = firsts.slice(-12);
  const units = buys.reduce((a, x) => a + 1 / x[2], 0);
  return {
    d: last[0], p: Math.round(last[1] * 100) / 100,
    pct: r2(last[2] / rows.at(-2)[2] - 1), m1: r2(last[2] / back(21)[2] - 1), y1: r2(last[2] / rows[0][2] - 1),
    dd: r2(last[1] / hi - 1), dca: buys.length >= 6 ? r2((units * last[2]) / buys.length - 1) : null, nb: buys.length, // n(이름)을 덮지 않게 nb (12-10 "SPY 12"로 보이던 것)
  };
}
// ETF가 33개라 매번 다 받지 않음: 같은 미국 날짜(d)로 이미 받은 건 그대로 쓰고, 없거나 지난 것만 새로 받음
async function etfAll(chart, prev = [], d = "") {
  const old = new Map((prev || []).map((e) => [e.s, e]));
  const out = [];
  for (const [sym, name, g] of US_ETF) {
    const o = old.get(sym);
    if (o && d && o.d === d) { out.push({ ...o, n: name, g }); continue; }
    try { const st = etfStats(await chart(sym, "1y", "1d")); if (st) out.push({ s: sym, n: name, g, ...st }); else if (o) out.push({ ...o, n: name, g }); }
    catch (e) { console.warn(`[미장] ETF ${sym}: ${e.message}`); if (o) out.push({ ...o, n: name, g }); }
  }
  return out;
}

// 미장노트 주도섹터 '등락률 순위'(12-10 사용자 "등락률 개큰 잡주들 소팅, 미장에서도 단타"): 주가 $1↑ · 거래대금 $300만↑ 중 등락률 상위 20
export function pickGainers(rows) {
  return rows
    .filter((r) => r.s && !/[\^.]/.test(r.s) && r.p >= 1 && r.pct > 0 && r.v > 0)
    .map((r) => ({ ...r, dv: r.p * r.v }))
    .filter((r) => r.dv >= 3e6)
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 20)
    .map((r) => [r.s, r.n, indKo(r.s, r.ind, r.sec) || "", Math.round(r.pct * 10) / 10, Math.round(r.dv / 1e5) / 10, Math.round(r.p * 100) / 100]);
}

// 레버리지 롱숏 쏠림(12-10 사용자 "내러티브·센티를 뭘로 보나" → 센티 첫 번째): 3배 롱·숏 ETF 거래대금 중 롱 비중
//  r = 오늘(마지막 봉) 롱 비중 %, avg = 직전 20거래일 평균 % → 평소보다 롱/숏 어느 쪽으로 몰렸나
export const US_LEV = [["반도체", "SOXL", "SOXS"], ["나스닥", "TQQQ", "SQQQ"]];
export function levShare(L, S) {
  const m = new Map(S.map((x) => [x[0], x[1]]));
  const rows = L.filter((x) => m.has(x[0]) && x[1] > 0 && m.get(x[0]) > 0).map((x) => [x[0], x[1], m.get(x[0])]);
  if (rows.length < 6) return null;
  const sh = rows.map((x) => (x[1] / (x[1] + x[2])) * 100), last = rows.at(-1), base = sh.slice(-21, -1);
  return { d: last[0], lv: Math.round(last[1] / 1e5) / 10, sv: Math.round(last[2] / 1e5) / 10, r: Math.round(sh.at(-1)), avg: Math.round(base.reduce((a, b) => a + b, 0) / base.length) };
}
async function levAll(chart) {
  const dv = async (sym) => {
    const r = await chart(sym, "3mo", "1d");
    const ts = r.timestamp || [], q = r.indicators?.quote?.[0] || {};
    return ts.map((t, i) => [etParts(t * 1000).d, (q.close?.[i] || 0) * (q.volume?.[i] || 0)]).filter((x) => x[1] > 0);
  };
  const out = [];
  for (const [k, l, s] of US_LEV) {
    try { const x = levShare(await dv(l), await dv(s)); if (x) out.push({ k, l, s, ...x }); }
    catch (e) { console.warn(`[미장] 레버리지 ${l}/${s}: ${e.message}`); }
  }
  return out;
}

// chart: market.mjs 의 Yahoo 차트 함수, prev: 이전 market.json 의 us
//  us = 전일(마지막으로 마감한 날) 값: 장 마감 뒤 30분마다 다시 계산, 정규장 중엔 그대로
//  us.live = 미장노트(12-10)용 장중 값: 미국 정규장 중 10분마다 섹터 등락·특징 종목 다시 계산 (지연 시세)
async function indOnly(prev, want, now = Date.now()) {
  try { const rows = await fromNasdaq(); return { ...prev, ind: indMap(rows, want, prev.ind), indAt: now }; } catch (e) { console.warn(`[미장] 섹터 표: ${e.message}`); return { ...prev, indAt: now }; }
}

// ETF투자 '바이더딥'(12-10 사용자 카드 선택): 지수가 사상 최고 종가 대비 몇 % 빠진 날 샀다면 1년(252거래일) 뒤 수익률이 어땠나 — 구간별 중앙값·오른 비율·평균
//  1985년부터(그 전 고점도 최고점 계산엔 포함). 하루 한 번(미국 날짜 d가 바뀔 때만) 다시 계산. 지난 기록 통계, 참고용
export const DIP_IX = [["ixic", "^IXIC", "나스닥"], ["spx", "^GSPC", "S&P500"]];
export const DIP_B = [[0, -5], [-5, -10], [-10, -20], [-20, -30], [-30, -100]];
export function dipStats(rows, from = "1985-01-01") {
  // rows: [[날짜, 종가]] 오래된 순
  if (rows.length < 600) return null;
  let mx = -Infinity, mxD = "";
  const dd = rows.map(([d, c]) => { if (c > mx) { mx = c; mxD = d; } return [d, c, (c / mx - 1) * 100, mx, mxD]; });
  const H = 252, B = DIP_B.map(([hi, lo]) => ({ hi, lo, r: [] }));
  for (let i = 0; i + H < dd.length; i++) {
    if (dd[i][0] < from) continue;
    const b = B.find((x) => dd[i][2] <= x.hi && dd[i][2] > x.lo);
    if (b) b.r.push((dd[i + H][1] / dd[i][1] - 1) * 100);
  }
  const r1 = (x) => Math.round(x * 10) / 10;
  const last = dd.at(-1);
  return {
    d: last[0], p: Math.round(last[1] * 100) / 100, hi: Math.round(last[3] * 100) / 100, hiD: last[4], dd: r1(last[2]), from: from.slice(0, 4),
    b: B.map(({ hi, lo, r }) => {
      if (!r.length) return { hi, lo, n: 0 };
      const s = [...r].sort((a, b) => a - b);
      return { hi, lo, n: r.length, med: r1(s[Math.floor(s.length / 2)]), up: Math.round((r.filter((x) => x > 0).length / r.length) * 100), avg: r1(r.reduce((a, b) => a + b, 0) / r.length), p10: r1(s[Math.floor(s.length * 0.1)]) };
    }),
  };
}
async function dipAll(chart, prev, d) {
  if (prev?.length && prev[0].d === d) return prev;
  const out = [];
  for (const [id, sym, nm] of DIP_IX) {
    try {
      const r = await chart(sym, "max", "1d");
      const ts = r.timestamp || [], q = r.indicators?.quote?.[0]?.close || [];
      const rows = ts.map((t, i) => [etParts(t * 1000).d, q[i]]).filter((x) => x[1] != null && x[1] > 0);
      const st = dipStats(rows);
      if (st) out.push({ id, nm, ...st });
    } catch (e) { console.warn(`[미장] 바이더딥 ${sym}: ${e.message}`); }
  }
  return out.length ? out : prev || [];
}

export async function usMarket(chart, prev, now = Date.now(), want = []) {
  // 키움 순위에 섹터 없는 새 티커가 3개↑면 10분·30분 주기를 기다리지 않고 바로 스크리너를 다시 봄(섹터 표만 갱신)
  const miss = want.filter((t) => !(prev?.ind || {})[t]).length;
  if (prev?.at && inUsSession(now)) {
    if (prev.live?.at && now - prev.live.at < 10 * 60e3) return miss >= 3 && (!prev.indAt || now - prev.indAt > 5 * 60e3) ? await indOnly(prev, want, now) : prev;
    const { d, all } = await sectorPct(chart, true);
    const { stk, src, mv, gn, ind } = await pickAll(want, prev.ind);
    if (!all.length && !stk.length) return prev;
    const lev = await levAll(chart);
    return { ...prev, ind, live: { at: now, d, sec: all.slice(0, 3), wk: all.slice(-2).reverse(), all, stk, src, mv, gn, ...(lev.length ? { lev } : {}) } };
  }
  if (prev?.at && now - prev.at < 30 * 60e3) return miss >= 3 && (!prev.indAt || now - prev.indAt > 5 * 60e3) ? await indOnly(prev, want, now) : prev;
  const { d, all: top } = await sectorPct(chart);
  let { stk, src, mv, gn, ind } = await pickAll(want, prev?.ind);
  if (!top.length && !stk.length) return prev ? { ...prev, stale: true } : null;
  // 종목은 날짜를 같이 확인할 수 없어, 실패했으면 이전 값을 같은 날짜일 때만 유지
  if (!stk.length && prev?.d === d && prev.stk?.length) { stk = prev.stk; src = prev.src || ""; }
  const H = await ixHist(chart);
  const vol = H.vol || (prev?.d === d ? prev.vol : null), hist = H.hist || prev?.hist || null;
  if (!mv.length && prev?.d === d && prev.mv?.length) mv = prev.mv;
  if (!gn.length && prev?.d === d && prev.gn?.length) gn = prev.gn;
  let etf = await etfAll(chart, prev?.etf, d);
  if (etf.length < US_ETF.length / 2 && prev?.etf?.length) etf = prev.etf;
  let lev = await levAll(chart);
  if (!lev.length && prev?.lev?.length) lev = prev.lev;
  const dip = await dipAll(chart, prev?.dip, d);
  // 장중 값(live)은 그날 마감 뒤엔 뺌(전일 값이 같은 날로 바뀌었으니)
  const live = prev?.live && prev.live.d && prev.live.d > d ? prev.live : undefined;
  return { at: now, d, sec: top.slice(0, 3), wk: top.slice(-2).reverse(), all: top, stk, src, mv, gn, ind, ...(vol ? { vol } : {}), ...(hist ? { hist } : {}), ...(etf.length ? { etf } : {}), ...(lev.length ? { lev } : {}), ...(dip.length ? { dip } : {}), ...(live ? { live } : {}) };
}
