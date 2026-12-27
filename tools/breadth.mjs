// 마켓 브레드스(12-26 사용자 "전체 종목이 20일선 위에 있는 게 몇 개인지, 코스피 코스닥 각각") — 1분시황 '시장 필터' 줄
//  20일선 위 종목 비율 = 종가가 최근 20거래일 종가 평균보다 높은 종목 수 ÷ 센 종목 수. 키움은 넥장까지 끝난 종가(오늘 값도 20일선도), 한투 예비는 정규장 종가
//  대상: 보통주만(우선주·스팩·리츠·ETF 제외). 상장 20거래일이 안 된 종목과 20일 내내 값이 같은 종목(거래정지)은 뺌
//  키움 서버(donsan_breadth.py)가 메인 → movers-data breadth/latest.json, tools/kis.mjs breadth 가 예비 → breadth/kis-latest.json. 하루 한 번 → market.mjs 가 최근 이틀만 market.json 에 넣음
export const MA = 20, KEEP = 250;
export const isCommon = (code) => /0$/.test(code);

// 지난 종가(오래된 순 [날짜8, 종가])에 오늘 종가를 붙임. base = 오늘 기준가(어제 정규장 종가, 권리락·분할이면 거래소가 조정한 값)
//  어제 저녁에 받은 마지막 종가는 시간외 값이 섞여 있음(12-23 두산에너빌리티) → 기준가로 바꿈. 시간외는 ±10%까지라 그보다 크게 다르면 분할·권리락으로 보고 지난 값 전체를 맞춤
export function withToday(past, d8, close, base) {
  const p = past.filter((r) => r[0] < d8);
  if (p.length && base > 0) {
    const k = base / p.at(-1)[1];
    if (Math.abs(k - 1) > 0.105) for (let i = 0; i < p.length; i++) p[i] = [p[i][0], p[i][1] * k];
    else p[p.length - 1] = [p.at(-1)[0], base];
  }
  return [...p, [d8, close]];
}

// list = [{ market: "KOSPI"|"KOSDAQ", bars: [[날짜8, 종가], …오래된 순] }] → [{ d, kospi: [위, 전체], kosdaq: [위, 전체] }]
export function breadthDays(list) {
  const days = {};
  for (const { market, bars } of list) {
    const k = market === "KOSPI" ? "kospi" : market === "KOSDAQ" ? "kosdaq" : null;
    if (!k) continue;
    for (let i = MA - 1; i < bars.length; i++) {
      const w = bars.slice(i - MA + 1, i + 1).map((r) => r[1]);
      if (w.every((v) => v === w[0])) continue;
      const [d8, c] = bars[i], x = (days[d8] ||= { kospi: [0, 0], kosdaq: [0, 0] });
      x[k][1]++;
      if (c > w.reduce((a, b) => a + b, 0) / MA) x[k][0]++;
    }
  }
  return Object.keys(days).sort().map((d) => ({ d: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`, ...days[d] }));
}

// 새로 계산한 날로 덮고 옛날 날은 남김(최근 1년)
export const mergeDays = (old, fresh) => [...new Map([...(old || []), ...fresh].map((x) => [x.d, x])).values()].sort((a, b) => a.d.localeCompare(b.d)).slice(-KEEP);

const pct = ([up, n]) => (n ? Math.round((up / n) * 1000) / 10 : null);
// 키움이 메인(넥장까지 끝난 20시 종가, 12-27 사용자 "nxt장 기준으로 해야 되지 않나"). 한투는 15:45에 정규장 종가로 셈이라 기준이 달라 같은 날 저녁엔 안 씀
//  → 키움이 이틀 넘게 못 냈을 때만 한투
export const pickSource = (kw, kis) => { const k = kw?.days?.at(-1)?.d || ""; return (!k || (kis?.days || []).filter((x) => x.d > k).length >= 2 ? kis : kw) || null; };

// 화면용: { d, kospi: { p, up, n, chg }, kosdaq: … } — chg = 전 거래일보다 몇 %p
export function forScreen(days) {
  const t = days?.at(-1), y = days?.at(-2);
  if (!t?.kospi?.[1] || !t?.kosdaq?.[1]) return null;
  const one = (k) => { const p = pct(t[k]), q = y?.[k] ? pct(y[k]) : null; return { p, up: t[k][0], n: t[k][1], ...(q != null ? { chg: Math.round((p - q) * 10) / 10 } : {}) }; };
  return { d: t.d, kospi: one("kospi"), kosdaq: one("kosdaq") };
}
