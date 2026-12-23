// 미장노트 ETF투자 '배당 달력'(12-15 사용자 "슈드나 제피 같은 거 샀을 때 배당 언제 받고 언제 하고 이런 거 싹 정리해서 포트 짤 수 있게")
//  배당 ETF마다 최근 1년 배당(배당락일, 지급일, 금액) + 다음 배당(발표된 것은 확정, 아니면 지난해 같은 달로 예상) + 연 배당률(최근 12개월 합 / 지금 가격)
//  1순위 나스닥 배당 표(지급일까지 있음, 나스닥 상장만), 야후 차트 배당 이벤트(배당락일, 금액), 지급일 없으면 stockanalysis 표. 하루 한 번(12시간), 참고용 과거 기록
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const NQ = { Origin: "https://www.nasdaq.com", Referer: "https://www.nasdaq.com/" };

// [티커, 한글 이름]. 순서 = 화면 기본 순서(사용자 예시 SCHD, JEPI 먼저)
export const DIV_ETF = [
  ["SCHD", "미국 배당성장"], ["JEPI", "S&P500 커버드콜"], ["JEPQ", "나스닥100 커버드콜"], ["QQQI", "나스닥100 커버드콜(세금 효율)"], ["SPYI", "S&P500 커버드콜(세금 효율)"],
  ["QYLD", "나스닥100 커버드콜"], ["XYLD", "S&P500 커버드콜"], ["DIVO", "배당 + 커버드콜"], ["VYM", "고배당"], ["DGRO", "배당성장"], ["SPYD", "S&P500 고배당"],
  ["SPY", "S&P500"], ["VOO", "S&P500"], ["QQQ", "나스닥100"], ["TLT", "미국채 20년+"], ["SGOV", "미국채 0~3개월"], ["BND", "미국 채권 종합"],
];

// 국장 대표 배당주와 국내 상장 월배당 ETF(12-15 사용자 "국장 대표 배당주도", 같은 칸에서 미장/국장 전환). 야후 .KS, 금액과 가격은 원
export const KR_DIV = [
  ["005930", "삼성전자"], ["105560", "KB금융"], ["055550", "신한지주"], ["086790", "하나금융지주"], ["316140", "우리금융지주"], ["024110", "기업은행"],
  ["017670", "SK텔레콤"], ["033780", "KT&G"], ["005380", "현대차"],
  ["458730", "TIGER 미국배당다우존스"], ["446720", "SOL 미국배당다우존스"], ["441640", "KODEX 미국배당커버드콜액티브"],
];

async function getJson(url, headers = {}) {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json", ...headers }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
// "12/10/2025" → "2025-12-10", "N/A"·빈칸 → ""
const ymd = (s) => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(s || "").trim()); return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : ""; };
const num = (s) => { const v = +String(s ?? "").replace(/[$,\s]/g, ""); return Number.isFinite(v) ? v : 0; };
const etDay = (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const kstDay = (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });

// 나스닥: data.dividends.rows[{exOrEffDate, paymentDate, recordDate, declarationDate, amount, type}] (최근 것이 위)
async function fromNasdaq(sym) {
  // NYSE 상장 ETF(SCHD, JEPI 등)는 etf로 빈 표가 오는 일이 있어 stocks로 한 번 더(12-15 첫 수집에서 지급일 빠짐)
  let rows = [];
  for (const ac of ["etf", "stocks"]) {
    const j = await getJson(`https://api.nasdaq.com/api/quote/${encodeURIComponent(sym)}/dividends?assetclass=${ac}`, NQ);
    rows = j?.data?.dividends?.rows || [];
    if (rows.some((r) => ymd(r.paymentDate))) break;
    console.warn(`[미장 배당] 나스닥 ${sym} ${ac}: 표 ${rows.length}줄, 지급일 없음 (${String(j?.status?.bCodeMessage?.[0]?.errorMessage || j?.message || "").slice(0, 80)})`);
  }
  return rows.map((r) => ({ ex: ymd(r.exOrEffDate), pay: ymd(r.paymentDate), a: num(r.amount), t: String(r.type || "") }))
    .filter((r) => r.ex && r.a > 0 && !/stock|split/i.test(r.t)).map(({ t, ...r }) => r);
}
// 야후: chart events.dividends {날짜: {amount, date}} (지급일 없음) + 지금 가격
async function fromYahoo(sym, day = etDay) {
  for (const host of ["query1", "query2"]) {
    try {
      const j = await getJson(`https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=2y&interval=1mo&events=div`);
      const r = j?.chart?.result?.[0];
      if (!r) throw new Error("빈 응답");
      const dv = Object.values(r.events?.dividends || {}).map((x) => ({ ex: day(x.date * 1000), pay: "", a: x.amount })).sort((a, b) => (a.ex < b.ex ? 1 : -1));
      return { p: r.meta?.regularMarketPrice || 0, dv };
    } catch (e) { if (host === "query2") throw e; }
  }
}

// stockanalysis.com 배당 표(배당락일, 금액, 기준일, 지급일). 나스닥은 NYSE 상장 ETF(SCHD, JEPI, SPY 등)를
// "Dividend History for Non-Nasdaq symbols is not available"로 거절, 야후 quoteSummary calendarEvents는 ETF에 404(12-15 로그) → 지급일은 여기서.
// 표 한 줄에 "Dec 10, 2025" 꼴 날짜가 2~3개: 첫째 = 배당락, 마지막 = 지급일, 금액은 "$0.2782"
const MON = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
const saDay = (m) => `${m[3]}-${String(MON[m[1]]).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
async function fromSA(sym) {
  const r = await fetch(`https://stockanalysis.com/etf/${sym.toLowerCase()}/dividend/`, { headers: { "User-Agent": UA, Accept: "text/html" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const html = await r.text(), out = [];
  for (const tr of html.split(/<tr[\s>]/i).slice(1)) {
    const ds = [...tr.matchAll(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (\d{1,2}), (\d{4})\b/g)].map(saDay);
    const am = /\$\s?([\d.]+)/.exec(tr);
    if (ds.length >= 2 && am) out.push({ ex: ds[0], pay: ds.at(-1), a: +am[1] });
  }
  if (!out.length) throw new Error(`표 못 찾음(${html.length}자)`);
  return out.filter((x) => x.pay >= x.ex && x.a > 0);
}

// 배당 주기: 최근 12개월 배당 횟수 → m(월) q(분기) h(반기) y(연)
const freqOf = (n) => (n >= 10 ? "m" : n >= 3 ? "q" : n === 2 ? "h" : "y");
const addDays = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const addMonths = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); };

// 국장 주식 배당락 → 입금 어림(날): 12월 결산 = 4월 중순, 1~2월 배당락(결산 배당 기준일을 늦춘 금융지주 등) = 주총 뒤 4월, 삼성전자 분기 = 두 달 뒤(5·8·11월 말), 그 밖 = 30일
export const krGap = (code, ex) => { const m = ex.slice(5, 7); return m === "12" ? 105 : m === "01" || m === "02" ? 50 : code === "005930" ? 59 : 30; };

export function divStats(sym, name, dv, price, today, gap0 = null, payOf = null) { // payOf: 배당락일 → 입금일 어림(국장). 회차마다 간격이 달라 지난 회차 간격을 못 씀
  dv = [...dv].sort((a, b) => (a.ex < b.ex ? 1 : -1)); // 최근 것이 앞
  const yAgo = addDays(today, -365);
  const past = dv.filter((x) => x.ex <= today), year = past.filter((x) => x.ex > yAgo);
  if (!past.length) return null;
  const f = freqOf(year.length), sum = year.reduce((a, x) => a + x.a, 0);
  const r3 = (v) => Math.round(v * 1e4) / 1e4;
  // 발표된 다음 배당(배당락일이 오늘 뒤)
  const dec = dv.filter((x) => x.ex > today).at(-1);
  let nx = dec ? { ex: dec.ex, pay: dec.pay, a: r3(dec.a) } : null;
  if (!nx) {
    // 예상: 주기만큼 마지막 배당락일 뒤, 지난해 같은 회차의 날짜 간격(배당락→지급)을 그대로
    const step = { m: 1, q: 3, h: 6, y: 12 }[f], last = past[0];
    let ex = addMonths(last.ex, step);
    // 지난해 같은 달 배당락일이 있으면 그 '일'에 맞춤
    const ly = past.find((x) => x.ex.slice(0, 7) === addMonths(ex, -12).slice(0, 7));
    if (ly) ex = addMonths(ly.ex, 12);
    // 반기 배당은 간격이 6개월이 아닌 회사가 많음(기업은행 3월·7월, 12-23: 1월 배당락 210원으로 뜸) → 지난해 이맘때 다음 회차를 그대로
    const h2 = f === "h" ? past.filter((x) => x.ex > addDays(last.ex, -345) && x.ex < last.ex).at(-1) : null;
    if (h2) ex = addMonths(h2.ex, 12);
    while (ex <= today) ex = addMonths(ex, step);
    if (/-(01-01|12-25|07-04)$/.test(ex)) ex = addDays(ex, 1); // 미국 휴장일(새해, 성탄, 독립기념일)이면 다음 날
    const wd = new Date(ex + "T12:00:00Z").getUTCDay(); // 예상일이 주말이면 가까운 평일로
    if (wd === 6) ex = addDays(ex, ex.endsWith("-01-02") ? 2 : -1); else if (wd === 0) ex = addDays(ex, 1);
    const gap = last.pay ? Math.round((Date.parse(last.pay) - Date.parse(last.ex)) / 864e5) : gap0;
    let pay = payOf ? payOf(ex) : gap != null && gap >= 0 && gap < 60 ? addDays(ex, gap) : "";
    while (pay && (/-(01-01|12-25|07-04)$/.test(pay) || [0, 6].includes(new Date(pay + "T12:00:00Z").getUTCDay()))) pay = addDays(pay, 1); // 예상 입금일이 주말·휴장일이면 다음 평일(12-23: 토요일 입금으로 뜸)
    nx = { ex, pay, est: 1, ...(h2 ? { a: r3(h2.a) } : {}) };
  }
  // 지급 달(포트 짤 때 '몇 월에 들어오나'): 지급일 없으면 배당락 달
  // 월배당은 12달 모두(배당락이 달 끝·초에 걸려 한 달이 빠져 보이던 것, 12-15 JEPI 1월)
  // 지급일 없는 기록은 야후 일정의 배당락→지급 간격(gap0)으로 지급 달 어림(SPY 12월 배당락 → 1월 지급)
  //  간격이 회차마다 조금씩 달라(SPY 41~43일) 날짜 말고 '몇 달 뒤'만: 배당락 일 + 간격을 32일 단위로 나눠 한 달씩
  const payMo = (x) => {
    if (x.pay) return +x.pay.slice(5, 7);
    const m = +x.ex.slice(5, 7);
    return gap0 != null ? ((m - 1 + Math.floor((+x.ex.slice(8, 10) + gap0) / 32)) % 12) + 1 : m;
  };
  const months = f === "m" ? Array.from({ length: 12 }, (_, i) => i + 1) : [...new Set(year.map(payMo))].sort((a, b) => a - b);
  return {
    s: sym, n: name, f, p: Math.round(price * 100) / 100,
    y: price ? Math.round((sum / price) * 1e3) / 10 : null, // 연 배당률 %(최근 12개월 합 / 지금 가격)
    sum: r3(sum), mo: months,
    h: past.slice(0, 13).map((x) => [x.ex, x.pay || "", r3(x.a)]),
    nx,
  };
}

// prev = 이전 market.json usdiv. 12시간 안이면 그대로
// 계산 방식을 바꾸면 VER을 올림 → 12시간 기다리지 않고 바로 다시 받음
const VER = 7;
export async function usDiv(prev, now = Date.now()) {
  if (prev?.v === VER && prev?.at && now - prev.at < 12 * 36e5 && (prev.list?.some((x) => x.m === "kr") || now - (prev.kt || 0) < 36e5)) return prev; // 국장이 없으면 1시간마다 다시 시도
  const today = etDay(now), old = new Map((prev?.list || []).map((x) => [x.s, x]));
  const list = [];
  let nq = 0, yc = 0;
  for (const [sym, name] of DIV_ETF) {
    try {
      const Y = await fromYahoo(sym);
      let dv = Y.dv;
      try {
        const N = await fromNasdaq(sym);
        if (N.length) {
          // 나스닥 기록을 기본으로, 나스닥에 없는 옛 배당은 야후로 채움
          const seen = new Set(N.map((x) => x.ex));
          dv = [...N, ...Y.dv.filter((x) => !seen.has(x.ex))];
          nq++;
        }
      } catch (e) { console.warn(`[미장 배당] 나스닥 ${sym}: ${e.message}`); }
      // 나스닥에 지급일이 없으면 stockanalysis 표로 지급일 채움(배당락일이 같은 회차), 표에만 있는 발표된 다음 배당도 넣음
      let gap0 = null;
      if (!dv.some((x) => x.pay)) {
        try {
          const S = await fromSA(sym), near = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) <= 3 * 864e5; // 야후와 배당락일이 하루쯤 어긋나도 같은 회차
          dv = dv.map((x) => { const m = S.find((y) => near(y.ex, x.ex)); return m ? { ...x, ex: m.ex, pay: m.pay } : x; });
          dv.push(...S.filter((x) => x.ex > today && !dv.some((y) => near(y.ex, x.ex))));
          const gaps = S.slice(0, 8).map((x) => Math.round((Date.parse(x.pay) - Date.parse(x.ex)) / 864e5)).sort((p, q) => p - q);
          if (gaps.length) gap0 = gaps[gaps.length >> 1];
          if (dv.some((x) => x.pay)) yc++; else console.warn(`[미장 배당] stockanalysis ${sym}: 표 ${S.length}줄, 배당락일 맞는 회차 없음`);
        } catch (e) { console.warn(`[미장 배당] stockanalysis ${sym}: ${e.message}`); }
      }
      const st = divStats(sym, name, dv, Y.p, today, gap0);
      if (st) list.push(st); else if (old.has(sym)) list.push(old.get(sym));
    } catch (e) { console.warn(`[미장 배당] ${sym}: ${e.message}`); if (old.has(sym)) list.push(old.get(sym)); }
  }
  console.log(`[미장 배당] ${list.length}/${DIV_ETF.length}개, 지급일(나스닥) ${nq}개, stockanalysis ${yc}개`);
  // 국장: 야후 배당 이벤트(배당락일, 원). 입금일 자료가 없어 어림: 주식은 krGap, ETF는 4일 뒤 → pe:1
  const kToday = kstDay(now);
  let kn = 0;
  for (const [code, name] of KR_DIV) {
    try {
      const Y = await fromYahoo(`${code}.KS`, kstDay);
      // ETF 분배금은 기준일(배당락 다음 영업일) 뒤 2영업일쯤 입금 → 배당락 + 4일(주말이면 월요일). 12-15 KODEX 월배당이 3월 지급으로 보이던 것
      const etf = /^(TIGER|SOL|KODEX|ACE|RISE|PLUS|KBSTAR|HANARO|KOSEF|ARIRANG)\b/.test(name);
      const kPay = (ex) => {
        if (!etf) return addDays(ex, krGap(code, ex));
        let d = addDays(ex, 4); const w = new Date(d + "T12:00:00Z").getUTCDay();
        if (w === 6) d = addDays(d, 2); else if (w === 0) d = addDays(d, 1);
        return d;
      };
      const dv = Y.dv.map((x) => ({ ...x, pay: kPay(x.ex) }));
      const st = divStats(code, name, dv, Y.p, kToday, null, kPay);
      if (st) { list.push({ ...st, m: "kr", pe: 1, p: Math.round(Y.p) }); kn++; } else if (old.has(code)) list.push(old.get(code));
    } catch (e) { console.warn(`[국장 배당] ${code}: ${e.message}`); if (old.has(code)) list.push(old.get(code)); }
  }
  console.log(`[국장 배당] ${kn}/${KR_DIV.length}개`);
  if (!list.length) return prev || null;
  return { v: VER, at: now, d: today, list, ...(kn ? {} : { kt: now }) };
}
