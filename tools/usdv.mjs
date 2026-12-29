// 미장노트 조회순위·등락률 순위 줄에 붙는 '마감 대금'(12-30 사용자 "일단 대금도 안나오고", "2번만 해줘")
//  유료로 열어도 남길 수 있게 장중 대금이 아니라 마지막으로 마감한 거래일 하루치만: 종가 x 그날 전체 거래량(야후 일봉, 미국 전 거래소 합산. ETF 포함)
//  → market.json us.dv = { d: "2026-12-28", m: { NVDA: 백만달러 } }. 그날 이미 받은 종목은 다시 안 받고, 새로 순위에 든 종목만 채움
const day = (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: "America/New_York" });

// 일봉 응답 → 마감한 마지막 거래일의 { d, v(백만달러) }. 진행 중인 오늘 봉은 뺌
export function lastClosed(r, now = Date.now()) {
  const ts = r?.timestamp || [], q = r?.indicators?.quote?.[0] || {}, M = r?.meta || {}, today = day(now);
  const endAt = (M.currentTradingPeriod?.regular?.end || 0) * 1000; // 오늘(또는 다음) 정규장 끝. 조기 마감일도 맞음
  const open = (d) => d === today && !(endAt && day(endAt) === d && now >= endAt + 15 * 60e3); // 마감 15분 뒤부터 그날치로 봄(마감 동시호가 거래량이 늦게 붙음)
  const by = new Map(ts.map((t, i) => [day(t * 1000), [q.close?.[i], q.volume?.[i]]]));
  // 마감 뒤에도 야후 마지막 봉이 비어 있을 때가 있어(12-18) 같은 날 meta 값으로 채움
  const md = M.regularMarketTime ? day(M.regularMarketTime * 1000) : null;
  if (md && !(by.get(md)?.[0] > 0 && by.get(md)?.[1] > 0) && M.regularMarketPrice > 0 && M.regularMarketVolume > 0) by.set(md, [M.regularMarketPrice, M.regularMarketVolume]);
  const d = [...by.keys()].filter((k) => !open(k)).sort().at(-1);
  if (!d) return null;
  const [c, v] = by.get(d);
  return { d, v: c > 0 && v > 0 ? Math.round((c * v) / 1e5) / 10 : null };
}

export async function usDv(chart, prev, want, now = Date.now()) {
  const base = lastClosed(await chart("SPY", "5d", "1d"), now)?.d;
  if (!base) return prev || null;
  const m = prev?.d === base ? { ...prev.m } : {};
  const left = [...new Set(want)].filter((t) => /^[A-Z][A-Z0-9.\-]*$/.test(t) && !(t in m)).slice(0, 120);
  let fail = 0;
  const one = async () => {
    for (let t; (t = left.shift()); ) {
      try { const x = lastClosed(await chart(t.replace(".", "-"), "5d", "1d"), now); m[t] = x?.d === base ? x.v : null; } // null = 그날 거래 없음(신규상장 등), 다시 안 받음
      catch { fail++; } // 못 받은 종목은 다음 판에 다시
    }
  };
  const n = left.length;
  await Promise.all(Array.from({ length: 6 }, one));
  if (n) console.log(`[미장 대금] ${base} 마감, 새로 ${n - fail}개${fail ? `, 실패 ${fail}` : ""}`);
  if (prev?.d && prev.d !== base && n && fail > n / 2) return prev; // 날짜가 바뀐 판에 절반 넘게 실패하면 지난 표 유지(화면엔 그 날짜가 적힘)
  // 순위에서 빠진 지 오래된 종목이 쌓이지 않게 400개까지
  return { d: base, m: Object.fromEntries(Object.entries(m).slice(-400)) };
}
