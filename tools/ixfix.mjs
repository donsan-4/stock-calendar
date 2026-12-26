// 지수 값 바로잡기 규칙(tools/market.mjs 가 씀, 시험 tests/ixfix.test.mjs). 외부 요청 없음
const DAY = 86400e3;
const dayNo = (ms, off) => Math.floor((ms + off * 1000) / DAY); // 거래소 현지 날짜(일 번호)
// a 다음 날부터 b 까지 평일 수(성탄절·새해 첫날은 뺌). 1이면 b 가 a 바로 다음 거래일
const bizGap = (a, b) => {
  let n = 0;
  for (let d = a + 1; d <= b; d++) { const t = new Date(d * DAY), w = t.getUTCDay(), md = t.toISOString().slice(5, 10); if (w && w < 6 && md !== "12-25" && md !== "01-01") n++; }
  return n;
};

// 야후가 새 거래일 5분봉은 주면서 현재가(meta)는 전 거래일에 멈춰 있을 때(12-23: S&P500이 -0.4%인데 +0.66%로 나옴)
//  → 마지막 봉을 현재가로, 멈춰 있던 값(전 거래일 마감)을 전일 종가로. 사이에 거래일이 더 있으면 전일 종가를 모르니 등락률은 비움
//  돌려주는 값 { price, prev, time } (고칠 것 없으면 null)
export function freshQuote(r) {
  const m = r?.meta, ts = r?.timestamp || [], cl = r?.indicators?.quote?.[0]?.close || [];
  if (!m?.regularMarketTime || !m.regularMarketPrice) return null;
  let i = Math.min(ts.length, cl.length) - 1;
  while (i >= 0 && cl[i] == null) i--;
  if (i < 0) return null;
  const off = m.gmtoffset || 0, a = dayNo(m.regularMarketTime * 1000, off), b = dayNo(ts[i] * 1000, off);
  if (b <= a) return null;
  return { price: cl[i], prev: bizGap(a, b) === 1 ? m.regularMarketPrice : null, time: ts[i] * 1000 };
}

// QQQ, SPY 장외 값(12-25): 프리장과 애프터장까지 든 5분봉에서 정규장 값보다 늦은 마지막 봉. 등락률은 마지막 정규장 값 대비
//  it = 정규장 값 { price, time(ms) }. s: 같은 날이면 post(애프터장), 다음 날이면 pre(프리장). 정규장 중이거나 장외 봉이 없으면 null
export function etfExt(r, it) {
  const ts = r?.timestamp || [], cl = r?.indicators?.quote?.[0]?.close || [], m = r?.meta || {}, off = m.gmtoffset || 0;
  if (!it?.price || !it.time) return null;
  let i = Math.min(ts.length, cl.length) - 1;
  while (i >= 0 && cl[i] == null) i--;
  if (i < 0) return null;
  const t = ts[i] * 1000, min = Math.floor(((t + off * 1000) % DAY) / 60e3);
  if (t <= it.time || (min >= 570 && min < 960)) return null; // 09:30~16:00 = 정규장
  return { p: Math.round(cl[i] * 100) / 100, pct: Math.round((cl[i] / it.price - 1) * 1e4) / 100, t, s: dayNo(t, off) === dayNo(it.time, off) ? "post" : "pre" };
}

// 코스피·코스닥: 한투 값 대신 야후를 쓸지. 한투가 30분 넘게 멈췄을 때만 야후.
//  단 한투가 15:30 뒤 값(= 그날 마감)이면 같은 날 야후 시각이 더 늦어도 한투가 맞음(야후는 마감 뒤 20:05로 찍힘, 12-22 코스닥 -1.97%가 -0.35%로 나옴)
export function useYahoo(yahooMs, kisMs) {
  if (!yahooMs || yahooMs - kisMs <= 30 * 60e3) return false;
  const K = 9 * 3600, closed = ((kisMs + K * 1000) % DAY) >= (15 * 60 + 30) * 60e3;
  return !(closed && dayNo(yahooMs, K) === dayNo(kisMs, K));
}

// 야후 일봉에 하루가 빠지면 전일 종가(chartPreviousClose)가 그보다 앞 날 값으로 옴(12-23: 항셍 실제 +1.63%가 +2.67%, 대만 -3.61%가 -3.03%, 상해 -0.68%가 -1.14%)
//  → 최근 5일 15분봉에서 지금 거래일 바로 앞 거래일의 마지막 봉을 찾아 견줌. 0.25% 넘게 다르면 그 봉을 전일 종가로.
//  마감 동시호가 때문에 봉과 공식 종가가 조금 다를 수 있어 그 안이면 야후 값 그대로. 바로 앞 거래일 봉이 없으면(긴 휴장 포함) null
//  curMs = 지금 값의 시각. 돌려주는 값 = 전일 종가 또는 null
export const PREV_GAP = 0.0025;
export function prevFromBars(r5, curMs) {
  const ts = r5?.timestamp || [], cl = r5?.indicators?.quote?.[0]?.close || [], off = r5?.meta?.gmtoffset || 0;
  if (!curMs) return null;
  const cur = dayNo(curMs, off);
  for (let i = Math.min(ts.length, cl.length) - 1; i >= 0; i--) {
    if (cl[i] == null) continue;
    const d = dayNo(ts[i] * 1000, off);
    if (d < cur) return bizGap(d, cur) === 1 ? cl[i] : null;
  }
  return null;
}
export const pickPrev = (yahooPrev, barPrev) => barPrev == null ? yahooPrev : yahooPrev != null && Math.abs(yahooPrev / barPrev - 1) <= PREV_GAP ? yahooPrev : barPrev;
export const dayKey = (ms, off) => dayNo(ms, off || 0);

// 야후 일봉에 하루가 통째로 빠지면 등락률이 이틀 치로 합쳐짐(12-24: 12-22 봉이 없어 반도체 ETF 가 실제로는 올랐는데 -3.06%, 비트코인 ETF 는 내렸는데 +5.54%)
//  gapDays = 최근 일봉 사이(마지막 봉과 현재가 날짜 사이 포함)에 빠진 평일. 공휴일일 수도 있으니 fillDaily 가 15분봉이 있는 날만 채움
export function gapDays(r) {
  const ts = r?.timestamp || [], cl = r?.indicators?.quote?.[0]?.close || [], m = r?.meta || {}, off = m.gmtoffset || 0;
  const days = ts.map((t, i) => cl[i] == null ? null : dayNo(t * 1000, off)).filter((d) => d != null);
  if (!days.length) return [];
  const end = Math.max(days.at(-1), m.regularMarketTime ? dayNo(m.regularMarketTime * 1000, off) : 0), have = new Set(days), out = [];
  for (let d = Math.max(days[0], end - 7) + 1; d < end; d++) if (!have.has(d) && bizGap(d - 1, d) === 1) out.push(d);
  return out;
}
// 빠진 날을 5일 15분봉으로 채운 새 일봉(종가 = 그날 마지막 봉, 거래량 = 합). 채울 것이 없으면 받은 그대로
export function fillDaily(r, r5) {
  const gaps = new Set(gapDays(r)), q5 = r5?.indicators?.quote?.[0] || {}, off = r5?.meta?.gmtoffset || 0, add = new Map();
  (r5?.timestamp || []).forEach((t, i) => {
    const d = dayNo(t * 1000, off);
    if (!gaps.has(d) || q5.close?.[i] == null) return;
    const x = add.get(d) || { t, o: q5.open?.[i] ?? q5.close[i], v: 0 };
    x.c = q5.close[i]; x.v += q5.volume?.[i] || 0;
    add.set(d, x);
  });
  if (!add.size) return r;
  const q = r.indicators.quote[0], ac = r.indicators.adjclose?.[0]?.adjclose;
  const rows = r.timestamp.map((t, i) => ({ t, o: q.open?.[i], c: q.close?.[i], v: q.volume?.[i], a: ac?.[i] })).filter((x) => !add.has(dayNo(x.t * 1000, off)));
  for (const x of add.values()) {
    const n = rows.find((y) => y.t > x.t && y.c > 0 && y.a > 0) || rows.findLast((y) => y.t < x.t && y.c > 0 && y.a > 0);
    rows.push({ ...x, a: n ? x.c * (n.a / n.c) : x.c }); // 분배금 반영 비율은 옆 봉과 같게
  }
  rows.sort((a, b) => a.t - b.t);
  const col = (k) => rows.map((x) => x[k] ?? null);
  return { ...r, timestamp: col("t"), indicators: { ...r.indicators, quote: [{ ...q, open: col("o"), close: col("c"), volume: col("v"), high: undefined, low: undefined }], ...(ac ? { adjclose: [{ adjclose: col("a") }] } : {}) } };
}

// 휴장, 주말엔 야후가 1일 자료의 전일 종가를 현재가와 같게 줌 → 등락률이 0.00%로 보임(12-26: VIX 실제 -5.48%, 나스닥선물 +0.46%가 0%)
//  현재가 = 전일 종가일 때만, 일봉에서 현재가 날짜 바로 앞 거래일 종가를 찾음. 못 찾거나 사이에 빠진 거래일이 있으면 null(그대로 둠)
export const flat = (it) => it?.price != null && it.prev === it.price;
export function prevFromDaily(r, curMs) {
  const ts = r?.timestamp || [], cl = r?.indicators?.quote?.[0]?.close || [], off = r?.meta?.gmtoffset || 0;
  if (!curMs) return null;
  const cur = dayNo(curMs, off), days = ts.map((t, i) => [dayNo(t * 1000, off), cl[i]]).filter((x) => x[1] != null);
  if (!days.some((x) => x[0] === cur)) return null;
  const p = days.filter((x) => x[0] < cur).at(-1);
  return p && bizGap(p[0], cur) === 1 ? p[1] : null;
}
