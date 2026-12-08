// 시장 필터(하락장 리스크 경보) — 12-07 사용자 아이디어
//  "트레이더들이 돈 잘 벌다가 하락장에 다 뱉어낸다. 시장이 20일선 밑 + 하락 채널인데 상승장처럼 매매해서."
//  → 나스닥·나스닥선물·코스피·코스닥(+코스피200) 일봉으로 상태를 매겨 1분시황 '돈의 흐름'에 경보 한 줄.
//  상태(지수마다, 12-07 사용자 예시 "지수가 20일선 아래입니다 / 전고점을 돌파하지 못하고 있습니다"):
//    down  = 20일선 아래 + 전고점(최근 60거래일 종가 고점)이 10거래일 넘게 안 깨짐  → 하락 구간 경보
//    weak  = 20일선 아래지만 최근에 고점을 새로 씀(상승 중 눌림)
//    up    = 20일선 위
//  결과는 상태 표시(참고용)일 뿐 매수·매도 권유가 아님.
//
//  market.mjs가 5분마다 상태(filter.now)를, 하루 한 번 10년 백테스트 요약(filter.bt)을 market.json에 넣음.
//  사용법: node tools/riskfilter.mjs --backtest   (Yahoo 일봉 10년으로 이 필터가 하락 구간을 얼마나 잡았는지, 직접 보기)

export const MA = 20, SLOPE = 5, HI_DAYS = 60, STALE = 10;

export function stateOf(closes, dates = null) {
  const ok = closes.map((v, i) => [v, dates?.[i]]).filter(([v]) => v != null && isFinite(v));
  const c = ok.map((x) => x[0]);
  if (c.length < MA + SLOPE) return null;
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const px = c.at(-1);
  const ma = avg(c.slice(-MA));
  const maPrev = avg(c.slice(-MA - SLOPE, -SLOPE));
  const below = px < ma, falling = ma < maPrev;
  // 전고점: 최근 60거래일 종가 고점, 그게 10거래일 넘게 전이면 '돌파 못 하는 중'
  const w = c.slice(-HI_DAYS);
  let hiI = 0; w.forEach((v, i) => { if (v >= w[hiI]) hiI = i; });
  const sinceHi = w.length - 1 - hiI;
  const noBreak = sinceHi >= STALE;
  return {
    state: below && noBreak ? "down" : below ? "weak" : "up",
    below, falling, noBreak,
    hi: Math.round(w[hiI] * 100) / 100,
    hiD: dates ? ok.slice(-HI_DAYS)[hiI][1] || null : null,
    sinceHi,
    px: Math.round(px * 100) / 100,
    ma20: Math.round(ma * 100) / 100,
    gap: Math.round((px / ma - 1) * 1e4) / 100, // 20일선과 거리(%)
    slope: Math.round((ma / maPrev - 1) * 1e4) / 100, // 20일선 5일 기울기(%)
  };
}

// ── 백테스트 ──
export async function daily(sym, range = "10y") {
  for (const host of ["query1.finance.yahoo.com", "query2.finance.yahoo.com"]) {
    try {
      const r = await fetch(`https://${host}/v8/finance/chart/${encodeURIComponent(sym)}?range=${range}&interval=1d`, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) continue;
      const x = (await r.json()).chart.result[0];
      const ts = x.timestamp, cl = x.indicators.quote[0].close;
      return ts.map((t, i) => [new Date(t * 1000).toISOString().slice(0, 10), cl[i]]).filter((p) => p[1] != null);
    } catch {}
  }
  throw new Error(sym + " 못 받음");
}

export function backtest(name, rows) {
  const out = { name, from: rows[0][0], to: rows.at(-1)[0], days: 0, n: { up: 0, weak: 0, down: 0 }, fwd: { up: [], weak: [], down: [] }, dd: { up: [], weak: [], down: [] } };
  const st = [];
  for (let i = 0; i < rows.length; i++) {
    const s = stateOf(rows.slice(Math.max(0, i - 70), i + 1).map((r) => r[1]));
    st.push(s?.state || null);
    if (!s) continue;
    out.days++; out.n[s.state]++;
    if (i + 20 < rows.length) {
      const p0 = rows[i][1], f = rows.slice(i + 1, i + 21).map((r) => r[1]);
      out.fwd[s.state].push(f.at(-1) / p0 - 1);
      out.dd[s.state].push(Math.min(...f) / p0 - 1); // 다음 20거래일 중 가장 깊이 빠진 정도
    }
  }
  // 큰 하락 구간(고점 대비 -10%↑): 하락 구간 날들 중 경보(down)가 켜져 있던 비율, 경보가 고점에서 몇 % 빠졌을 때 처음 켜졌나
  let peak = rows[0][1], epi = [], cur = null;
  for (let i = 0; i < rows.length; i++) {
    const p = rows[i][1];
    if (p > peak) { if (cur && cur.trough <= -0.1) epi.push(cur); peak = p; cur = null; continue; }
    const d = p / peak - 1;
    if (!cur) cur = { start: rows[i][0], trough: 0, days: 0, flagged: 0, firstFlag: null };
    cur.days++; cur.trough = Math.min(cur.trough, d);
    if (st[i] === "down") { cur.flagged++; if (cur.firstFlag == null) cur.firstFlag = d; }
  }
  if (cur && cur.trough <= -0.1) epi.push(cur);
  out.episodes = epi.map((e) => ({ start: e.start, trough: +(e.trough * 100).toFixed(1), flaggedPct: Math.round((e.flagged / e.days) * 100), firstFlagAt: e.firstFlag == null ? null : +(e.firstFlag * 100).toFixed(1) }));
  // 경보 켜진 날 다음날부터 쉬기(현금) vs 계속 들고 있기 — 자금관리 효과 감 잡기용
  let eqH = 1, eqF = 1, pkH = 1, pkF = 1, mddH = 0, mddF = 0, flips = 0;
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i][1] / rows[i - 1][1];
    eqH *= r; if (st[i - 1] !== "down") eqF *= r;
    pkH = Math.max(pkH, eqH); pkF = Math.max(pkF, eqF);
    mddH = Math.min(mddH, eqH / pkH - 1); mddF = Math.min(mddF, eqF / pkF - 1);
    if (st[i] && st[i - 1] && (st[i] === "down") !== (st[i - 1] === "down")) flips++;
  }
  const yrs = rows.length / 250;
  out.hold = { cagr: +((eqH ** (1 / yrs) - 1) * 100).toFixed(1), mdd: +(mddH * 100).toFixed(1) };
  out.filt = { cagr: +((eqF ** (1 / yrs) - 1) * 100).toFixed(1), mdd: +(mddF * 100).toFixed(1) };
  out.flipsPerYear = +(flips / 2 / yrs).toFixed(1); // 경보 켜짐 횟수/년
  const pct = (a, f) => a.length ? +(f(a) * 100).toFixed(1) : null;
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  out.table = ["up", "weak", "down"].map((k) => ({ state: k, daysPct: Math.round((out.n[k] / out.days) * 100), fwd20avg: pct(out.fwd[k], mean), fwd20neg: pct(out.fwd[k], (a) => a.filter((v) => v < 0).length / a.length), dd7: pct(out.dd[k], (a) => a.filter((v) => v <= -0.07).length / a.length), ddx: Object.fromEntries([3, 5, 6, 7, 10].map((x) => [x, pct(out.dd[k], (a) => a.filter((v) => v <= -x / 100).length / a.length)])) }));
  delete out.fwd; delete out.dd;
  return out;
}

if (process.argv.includes("--backtest")) {
  const SYMS = [["나스닥", "^IXIC"], ["나스닥선물", "NQ=F"], ["코스피", "^KS11"], ["코스닥", "^KQ11"], ["코스피200", "^KS200"]];
  for (const [nm, sym] of SYMS) {
    try {
      const rows = await daily(sym);
      const b = backtest(nm, rows);
      console.log(`\n===== ${nm} (${sym}) ${b.from} ~ ${b.to}, ${b.days}일 =====`);
      console.log("상태별: 비중% / 20일 뒤 평균% / 20일 뒤 마이너스 확률% / 20일 안에 -7%↓ 빠질 확률%");
      for (const t of b.table) console.log(`  ${t.state.padEnd(5)} ${t.daysPct}% / ${t.fwd20avg} / ${t.fwd20neg} / ${t.dd7}`);
      console.log(`들고 있기: 연 ${b.hold.cagr}% MDD ${b.hold.mdd}%  |  경보 때 쉬기: 연 ${b.filt.cagr}% MDD ${b.filt.mdd}%  |  경보 켜짐 연 ${b.flipsPerYear}회`);
      console.log("고점 대비 -10%↑ 하락 구간 (시작 / 바닥% / 경보 켜진 날 비율% / 처음 켜진 지점%):");
      for (const e of b.episodes) console.log(`  ${e.start} / ${e.trough} / ${e.flaggedPct} / ${e.firstFlagAt}`);
    } catch (e) { console.log(`[실패] ${nm}: ${e.message}`); }
  }
}
