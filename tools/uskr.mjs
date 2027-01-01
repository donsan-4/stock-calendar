// 돈냄새(12-22 사용자가 정한 이름): 간밤 미장 돈 → 오늘 국장 테마 (12-22 사용자 "유의미한 미장의 돈의 흐름, 트레이더들한테 되게 필수적")
//  신호 = 미국 종목 묶음 평균 +3%↑ · S&P보다 +2%p↑ · 묶음 거래대금이 직전 20거래일 평균의 1.5배↑
//  근거(24-02 ~ 26-12-11, 짝 19개·신호 438번): 다음 날 국장 같은 테마가 상승률 상위 5위 안 31%(평소 14%), 급등 종목 2개↑ 25%(평소 12%),
//        테마 대금 1.63배(평소 1.04배). 단 오른 폭은 대부분 시가에 이미 반영(시가→종가 초과분 +0.04%, 거의 0) → '볼 곳'이지 '시가에 살 곳'이 아님
//  PAIRS = 그 검증에서 신호가 10번 넘게 났고 상위 5위 비율이 평소의 1.5배를 넘은 짝만. 뺀 짝: 반도체·로봇·바이오·비만치료제·희토류·자동차(차이 없거나 적음), 석유·금융·광통신(신호가 너무 적음)
//  kr = 최근 1년 신호 다음 날 고가 +5%↑가 잦았던 종목 위주(고정 목록이라 가끔 다시 뽑아야 함)
import { inUsSession } from "./usmarket.mjs";

export const RULE = { pct: 3, over: 2, vol: 1.5 };
export const PAIRS = [
  { us: "우주", t: "우주항공", s: ["RKLB", "ASTS", "LUNR", "RDW", "PL", "BKSY", "SPIR"], kr: ["스피어", "에이치브이엠", "컨텍", "AP위성", "인텔리안테크"] },
  { us: "양자", t: "양자암호/보안", s: ["IONQ", "RGTI", "QBTS", "QUBT"], kr: ["아이씨티케이", "엑스게이트", "한국첨단소재", "우리넷"] },
  { us: "원전", t: "원전", s: ["OKLO", "SMR", "CCJ", "LEU", "NNE", "BWXT"], kr: ["두산에너빌리티", "우리기술", "비에이치아이", "보성파워텍"] },
  { us: "태양광", t: "태양광/신재생", s: ["FSLR", "ENPH", "RUN", "SEDG", "NXT", "ARRY"], kr: ["OCI홀딩스", "HD현대에너지솔루션", "한화솔루션", "SK이터닉스"] },
  { us: "2차전지", t: "2차전지", s: ["ALB", "SQM", "QS", "ENVX", "EOSE", "FLNC"], kr: ["포스코퓨처엠", "엘앤에프", "에코프로", "에코프로비엠"] },
  { us: "코인", t: "가상자산/STO", s: ["COIN", "MSTR", "HOOD", "MARA", "RIOT", "CRCL"], kr: ["헥토파이낸셜", "다날", "라온시큐어", "미투온"] },
  { us: "방산", t: "방산", s: ["LMT", "RTX", "NOC", "GD", "LHX", "KTOS", "AVAV"], kr: ["한화에어로스페이스", "LIG디펜스앤에어로스페이스", "한화시스템", "풍산"] },
  { us: "연료전지", t: "SOFC/연료전지", s: ["BE", "PLUG", "FCEL", "BLDP"], kr: ["두산퓨얼셀", "비나텍", "코세스", "범한퓨얼셀"] },
  { us: "전력설비", t: "전선/전력설비", s: ["GEV", "VRT", "ETN", "PWR", "HUBB", "POWL"], kr: ["효성중공업", "대한전선", "일진전기", "LS에코에너지"] },
  { us: "소프트웨어", t: "AI·소프트웨어", s: ["MSFT", "PLTR", "CRM", "NOW", "SNOW", "ORCL", "AI"], kr: ["솔트룩스", "삼성에스디에스", "셀바스AI", "에스피소프트"] },
];

const etDay = (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: "America/New_York" });

// 야후 일봉 → 미국 날짜 d의 등락률(%)·거래대금·직전 20거래일 평균 대금. d의 봉이 없으면 null(지난 날 값이 섞이지 않게)
export function dayStat(r, d) {
  const q = r?.indicators?.quote?.[0] || {}, m = r?.meta || {};
  const rows = (r?.timestamp || []).map((t, i) => [etDay(t * 1000), q.close?.[i], q.volume?.[i]]).filter((x) => x[1] > 0 && x[2] > 0);
  // 마감 직후엔 마지막 일봉 종가가 비어 있을 때가 있어 meta 값으로 채움(usmarket.mjs sectorPct 와 같은 이유)
  if (m.regularMarketTime && etDay(m.regularMarketTime * 1000) === d && rows.at(-1)?.[0] < d && m.regularMarketPrice > 0 && m.regularMarketVolume > 0) rows.push([d, m.regularMarketPrice, m.regularMarketVolume]);
  const i = rows.findIndex((x) => x[0] === d);
  if (i < 10) return null;
  const base = rows.slice(Math.max(0, i - 20), i).map((x) => x[1] * x[2]);
  return { pct: (rows[i][1] / rows[i - 1][1] - 1) * 100, dv: rows[i][1] * rows[i][2], avg: base.reduce((a, b) => a + b, 0) / base.length };
}

// stat: 티커 → dayStat 결과. 신호 난 테마만, 센 순서(평균 등락률)
export function flows(stat, spy) {
  const r1 = (x) => Math.round(x * 10) / 10, out = [];
  for (const p of PAIRS) {
    const a = p.s.map((s) => [s, stat[s]]).filter((x) => x[1]);
    if (a.length < 3) continue;
    const pct = a.reduce((k, x) => k + x[1].pct, 0) / a.length;
    const vol = a.reduce((k, x) => k + x[1].dv, 0) / a.reduce((k, x) => k + x[1].avg, 0);
    if (pct < RULE.pct || pct - spy < RULE.over || vol < RULE.vol) continue;
    out.push({ us: p.us, t: p.t, pct: r1(pct), vol: r1(vol), top: a.sort((x, y) => y[1].dv - x[1].dv).slice(0, 3).map(([s, x]) => [s, r1(x.pct)]), kr: p.kr });
  }
  return out.sort((a, b) => b.pct - a.pct);
}

// market.json us.kr = { v, d, at, n, f }(v 2 = 빠진 일봉을 채운 값, 그 전 판은 새로 계산). 미국 날짜마다 한 번만 받고, 빠진 종목이 많으면 30분 뒤 다시
export async function usKr(chart, prev, d, now = Date.now()) {
  if (!d || inUsSession(now)) return prev || null;
  const syms = [...new Set(PAIRS.flatMap((p) => p.s))];
  if (prev?.d === d && prev.v === 2 && (prev.n >= syms.length * 0.9 || now - prev.at < 30 * 60e3)) return prev;
  const stat = {};
  const one = async (s) => { try { const x = dayStat(await chart(s, "3mo", "1d"), d); if (x) stat[s] = x; } catch (e) { console.warn(`[미장→국장] ${s}: ${e.message}`); } };
  await one("SPY");
  if (!stat.SPY) return prev || null;
  for (let i = 0; i < syms.length; i += 8) await Promise.all(syms.slice(i, i + 8).map(one));
  const n = syms.filter((s) => stat[s]).length;
  return { v: 2, d, at: now, n, f: flows(stat, stat.SPY.pct) };
}
