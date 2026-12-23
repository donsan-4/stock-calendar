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
