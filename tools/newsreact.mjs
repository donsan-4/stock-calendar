/* 뉴스 → 그날 테마·종목 반응 기록 (내부 기록용 · 화면에는 아직 안 붙임)
 * ------------------------------------------------------------
 * 12-09 사용자: "장전뉴스와 신연확 라벨이 장후 테마와 종목 주가등락에 어떤 영향을 미치는지가 핵심",
 *   "새로운 뉴스가 나왔을 때 테마, 종목의 반응도 중요", "그래야 독자들이 신연확 라벨을 신뢰하고 좋은 재료의 기준을 가진다"
 *
 * 재료 반응 기록(reaction.mjs, reaction-log 브랜치)의 기사 목록을 받아, 기사마다
 *   · 그 시점 라벨(label0: 신선·연속·확장) — 답을 미리 보지 않은 라벨
 *   · 관련 바구니: 제목 속 종목 + 그 종목의 최근 60일 테마(하승훈 특징테마 기록, data/themes-recent.js)를 함께 탄 종목
 *     (제목에 종목이 없으면 기사 테마 → 비슷한 테마 이름 종목)
 *   · 그날 장 마감 결과(한투 일봉): 바구니 평균 등락·고가, 시장 대비 초과, +5%↑·상한가 수,
 *     테마 대금 배수(그날 대금 ÷ 직전 5일 평균 — "등락률이 아니라 돈"), 대장(그날 대금 1위), 다음 날 평균
 *   · 직후 반응(한투 분봉):
 *       장전에 알 수 있던 기사(장전·전날 장후·휴일·시각모름) → 개장 30분: 09:30 등락, 30분 고가, 30분 대금이 평소 하루 대금의 몇 %
 *       장중 기사 → 발행 뒤 5·30분 등락, 30분 고가, 발행 뒤 30분 대금 ÷ 발행 전 30분 대금
 *     (제목 속 종목 + 바구니에서 전날까지 대금이 컸던 3종목 — 대장 후보를 미리 안 보고 고름)
 * 을 movers-data 브랜치 backtest/newsreact/YYYY-MM-DD.json 에 남기고,
 * 쌓인 날 전체로 라벨 조합별·시장 상태별 요약표(backtest/newsreact-summary.json·.md)를 다시 만듭니다.
 * 시세 원자료는 저장하지 않고 등락률·대금 숫자만. 결과는 참고 통계용(투자 권유 아님).
 *
 * kis.mjs 의 'newsreact' 모드가 한투 조회 함수를 넘겨 실행합니다(이 파일은 계산만).
 * ============================================================ */
import fs from "node:fs";
import vm from "node:vm";

const r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100;
const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const med = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const d8 = (d) => d.replace(/-/g, "");
const dash = (s) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const NAMES = { f: "신선", c: "연속", p: "확장" };
const tagKey = (tags) => (tags?.length ? ["f", "c", "p"].filter((k) => tags.includes(k)).map((k) => NAMES[k]).join("+") : "라벨 없음");

// 기사 테마(앱 분류) → 하승훈 특징테마 이름 패턴. 증시·정책·금리·환율·관세처럼 시장 전체 소식은 바구니 없음(시장으로만 봄)
export const APP2HSH = {
  "반도체": /반도체|HBM|CXL|온디바이스|유리기판/,
  "AI·데이터센터": /인공지능|AI|데이터센터|액침|냉각|전력반도체/,
  "양자·보안": /양자|보안/,
  "로봇": /로봇|휴머노이드/,
  "우주항공": /우주|항공우주|위성|UAM|드론/,
  "전력·에너지": /전력|전선|원전|SMR|태양광|신재생|ESS|풍력|수소/,
  "2차전지·전기차": /2차전지|리튬|전기차|전고체|폐배터리/,
  "기판·MLCC": /기판|MLCC|PCB/,
  "바이오": /바이오|제약|신약|비만|의료|치매|면역/,
  "조선·방산": /조선|방산|해운/,
  "자동차": /자동차|자율주행/,
  "건설·인프라": /건설|재건|인프라|시멘트/,
  "가상자산": /가상화폐|스테이블|비트코인|블록체인|토큰증권|STO/,
  "지역화폐": /지역화폐|전자결제|간편결제/,
  "화장품·소비재": /화장품|중국 소비|음식료|면세|의류/,
  "화장품": /화장품/,
  "지정학·유가": /전쟁|정유|가스|유가|석유|LNG/,
  "금융": /증권|은행|보험|지주사|밸류업/,
  "철강·화학": /철강|화학|비철/,
  "원자재": /비철|구리|희토류|금값|니켈/,
  "통신·플랫폼": /통신|플랫폼|게임|엔터|미디어/,
  "여행·레저": /여행|카지노|항공|레저/,
  "카지노": /카지노/,
  "AI·교육": /교육|인공지능|AI/,
};
const WIN_DAYS = 60, BASKET_MAX = 40, OPEN_PICK = 3;

export function loadThemeRecent(file) {
  const w = {};
  vm.runInNewContext(fs.readFileSync(file, "utf8"), { window: w });
  return w.THEME_RECENT || {};
}

// 제목 속 종목 이름이 다른 낱말의 일부로 잡힌 것 빼기 (예: '하이닉스' 안의 '이닉스')
export function realCompany(title, name) {
  const t = String(title || "");
  for (let i = t.indexOf(name); i >= 0; i = t.indexOf(name, i + 1)) if (!/[가-힣A-Za-z0-9]/.test(t[i - 1] || "")) return true;
  return false;
}

// 관련 바구니 (그날 이전 60일 테마 기록만 — 답안 미리 보기 방지)
export function basketOf(n, day, TR) {
  const lo = d8(addDays(day, -WIN_DAYS)).slice(2), hi = d8(day).slice(2);
  const inWin = (d) => d >= lo && d < hi;
  const byTheme = new Map(); // 테마 → [[날짜, 종목]]
  for (const [name, arr] of Object.entries(TR)) for (const [d, th] of arr) if (inWin(d)) { if (!byTheme.has(th)) byTheme.set(th, []); byTheme.get(th).push([d, name]); }
  const cos = (n.companies || []).filter((c) => realCompany(n.title, c.name));
  let themes = [], kind = null;
  for (const c of cos) themes.push(...(TR[c.name] || []).filter(([d]) => inWin(d)).slice(0, 2).map(([, th]) => th)); // 최근 테마 2개
  if (themes.length) kind = "종목";
  else if (APP2HSH[n.theme]) { themes = [...byTheme.keys()].filter((th) => APP2HSH[n.theme].test(th)); if (themes.length) kind = "테마"; }
  themes = [...new Set(themes)];
  const last = new Map();
  for (const th of themes) for (const [d, name] of byTheme.get(th) || []) if (!last.has(name) || last.get(name) < d) last.set(name, d);
  const members = [...last.entries()].sort((a, b) => b[1].localeCompare(a[1])).map(([name]) => name).slice(0, BASKET_MAX);
  for (const c of cos) if (!members.includes(c.name)) members.unshift(c.name);
  return { kind: kind || (cos.length ? "종목" : null), themes, members, cos };
}

// 하루치 종목 결과: bars = [[YYYYMMDD,시,고,저,종,대금억], …] 오름차순
export function dayStat(bars, day) {
  if (!bars?.length) return null;
  const i = bars.findIndex((b) => b[0] === d8(day));
  if (i <= 0) return null;
  const pc = bars[i - 1][4], b = bars[i];
  if (!pc || !b[4]) return null;
  const prev5 = bars.slice(Math.max(0, i - 5), i).map((x) => x[5]).filter((x) => x > 0);
  const amt5 = avg(prev5), nx = bars[i + 1];
  return { pc, c: r2((b[4] / pc - 1) * 100), h: r2((b[2] / pc - 1) * 100), amt: r1(b[5]), amt5: amt5 != null ? r1(amt5) : null, amtX: amt5 ? r2(b[5] / amt5) : null, d1: nx ? r2((nx[4] / b[4] - 1) * 100) : null };
}

export function themeOutcome(stats, mktAvg) {
  const xs = stats.filter((s) => s.st);
  if (!xs.length) return null;
  const sum = xs.reduce((t, s) => t + s.st.amt, 0), sum5 = xs.reduce((t, s) => t + (s.st.amt5 || 0), 0);
  const lead = xs.reduce((a, b) => (b.st.amt > a.st.amt ? b : a));
  const avgC = avg(xs.map((s) => s.st.c)), d1s = xs.map((s) => s.st.d1).filter((x) => x != null);
  return {
    n: xs.length, c: r2(avgC), h: r2(avg(xs.map((s) => s.st.h))), exc: mktAvg != null ? r2(avgC - mktAvg) : null,
    up5: xs.filter((s) => s.st.c >= 5).length, upper: xs.filter((s) => s.st.c >= 29).length,
    amt: Math.round(sum), amtX: sum5 ? r2(sum / sum5) : null,
    lead: { name: lead.name, c: lead.st.c, h: lead.st.h, amt: lead.st.amt },
    ...(d1s.length ? { d1: r2(avg(d1s)) } : {}),
  };
}

// 분봉 → 분마다 대금(누적값이면 차이로)
function perMinute(m) {
  m = [...m].sort((a, b) => a.t.localeCompare(b.t));
  const cum = m.length > 2 && m.every((x, i) => i === 0 || x.a >= m[i - 1].a);
  return m.map((x, i) => ({ t: x.t.slice(0, 4), p: x.p, h: x.h, a: cum ? (i ? x.a - m[i - 1].a : 0) : x.a }));
}
const hm2m = (s) => +s.slice(0, 2) * 60 + +s.slice(2, 4);
const m2hm = (m) => String(Math.floor(m / 60)).padStart(2, "0") + String(m % 60).padStart(2, "0");

// 개장 30분 (장전에 알 수 있던 기사): pc=전일 종가, amt5=평소 하루 대금(억)
export function openReact(m, pc, amt5) {
  const x = perMinute(m).filter((b) => b.t >= "0900" && b.t <= "0930");
  if (!x.length || !pc) return null;
  const a = x.reduce((t, b) => t + b.a, 0) / 1e8;
  return { o: r2((x[0].p / pc - 1) * 100), r30: r2((x.at(-1).p / pc - 1) * 100), h30: r2((Math.max(...x.map((b) => b.h || b.p)) / pc - 1) * 100), a30: r1(a), ...(amt5 ? { a30pct: Math.round((a / amt5) * 100) } : {}) };
}

// 장중 기사 발행 뒤 반응: t = "HH:MM"
export function afterReact(m, t) {
  const x = perMinute(m), t0 = hm2m(t.replace(":", ""));
  const at = (mm) => x.filter((b) => hm2m(b.t) <= mm).at(-1);
  const p0 = at(t0)?.p;
  if (!p0) return null;
  const p5 = at(t0 + 5)?.p, p30 = at(t0 + 30)?.p;
  const aft = x.filter((b) => hm2m(b.t) > t0 && hm2m(b.t) <= t0 + 30), bef = x.filter((b) => hm2m(b.t) > t0 - 30 && hm2m(b.t) <= t0);
  const A = aft.reduce((s, b) => s + b.a, 0), B = bef.reduce((s, b) => s + b.a, 0);
  return {
    ...(p5 ? { r5: r2((p5 / p0 - 1) * 100) } : {}), ...(p30 ? { r30: r2((p30 / p0 - 1) * 100) } : {}),
    ...(aft.length ? { h30: r2((Math.max(...aft.map((b) => b.h || b.p)) / p0 - 1) * 100) } : {}),
    aAft: r1(A / 1e8), aBef: r1(B / 1e8), ...(B > 0 ? { aX: r2(A / B) } : {}),
  };
}

const PRE_TIMING = new Set(["장전", "장후", "휴일", "시각모름"]);

/* io: {
 *   reactionDay(d) → reaction-log reaction/d.json 내용 | null
 *   codeOf(name) → 6자리 코드 | null
 *   bars(code, from8, to8) → 일봉 배열
 *   minute(code, day8, hhmmss) → 분봉 [{t,p,h,a}]
 *   index(from8, to8) → { KOSPI:{YYYYMMDD:[o,h,l,c]}, KOSDAQ:{…} }
 * } */
export async function buildDay(day, io, TR, { pool = async (xs, fn) => { for (const x of xs) await fn(x); } } = {}) {
  // 이 날(day)에 반응하는 기사: 당일뉴스 묶음은 앞뒤로 걸칠 수 있어 3일치에서 base===day 만
  const news = [], seen = new Set();
  for (let k = -3; k <= 1; k++) {
    const J = await io.reactionDay(addDays(day, k));
    for (const r of J?.news || []) if (r.base === day && !seen.has(r.url)) { seen.add(r.url); news.push(r); }
  }
  if (!news.length) return null;
  const rows = news.map((n) => {
    const group = n.timing === "장중" && /T\d{2}:\d{2}/.test(n.t || "") ? "장중" : PRE_TIMING.has(n.timing) ? "장전" : null;
    return { n, group, b: basketOf(n, day, TR) };
  }).filter((r) => r.group);

  // 일봉: 바구니 종목 전체 한 번씩 (직전 5일 평균·다음 날까지)
  const names = new Set();
  for (const r of rows) for (const x of r.b.members) names.add(x);
  const codes = {};
  for (const x of names) { const c = io.codeOf(x); if (c) codes[x] = c; }
  for (const r of rows) for (const c of r.b.cos) if (c.code) codes[c.name] ||= c.code;
  const from = d8(addDays(day, -14)), to = d8(addDays(day, 6));
  const B = {};
  await pool(Object.entries(codes), async ([name, code]) => { try { B[name] = await io.bars(code, from, to); } catch (e) { console.log(`일봉 실패 ${name}: ${e.message}`); } });
  const st = (name) => dayStat(B[name], day);

  const IX = await io.index(from, to);
  const ixPct = (S) => { const ks = Object.keys(S || {}).sort(), i = ks.indexOf(d8(day)); return i > 0 ? r2((S[ks[i]][3] / S[ks[i - 1]][3] - 1) * 100) : null; };
  const kospi = ixPct(IX.KOSPI), kosdaq = ixPct(IX.KOSDAQ);
  const mktAvg = kospi != null && kosdaq != null ? (kospi + kosdaq) / 2 : kospi ?? kosdaq;
  const mood = mktAvg == null ? null : mktAvg >= 0.7 ? "상승장" : mktAvg <= -0.7 ? "하락장" : "보합";

  // 분봉: 제목 속 종목 + 바구니에서 전날까지 대금 컸던 3종목
  const mCache = new Map();
  const minute = async (code, hhmmss) => {
    const k = `${code}|${hhmmss}`;
    if (!mCache.has(k)) mCache.set(k, io.minute(code, d8(day), hhmmss).catch((e) => { console.log(`분봉 실패 ${code} ${day} ${hhmmss}: ${e.message}`); return []; }));
    return mCache.get(k);
  };
  const out = [];
  for (const r of rows) {
    const { n, group, b } = r;
    const stats = b.members.map((name) => ({ name, st: st(name) }));
    const theme = b.kind ? themeOutcome(stats, mktAvg) : null;
    const coNames = b.cos.map((c) => c.name);
    const picks = stats.filter((s) => s.st && !coNames.includes(s.name)).sort((a, c) => (c.st.amt5 || 0) - (a.st.amt5 || 0)).slice(0, OPEN_PICK).map((s) => s.name);
    const react = async (name) => {
      const code = codes[name], s = st(name);
      if (!code || !s) return null;
      if (group === "장전") return openReact(await minute(code, "100000"), s.pc, s.amt5);
      const t = n.t.slice(11, 16);
      if (t < "09:00" || t >= "15:00") return null;
      const end = m2hm(Math.min(hm2m(t.replace(":", "")) + 31, 15 * 60 + 30)) + "00";
      return afterReact(await minute(code, end), t);
    };
    const cos = [];
    for (const name of coNames) { const s = st(name); cos.push({ name, code: codes[name] || null, ...(s ? { c: s.c, h: s.h, amt: s.amt, amtX: s.amtX, d1: s.d1 } : {}), react: await react(name) }); }
    const lead = [];
    for (const name of picks) lead.push({ name, react: await react(name) });
    out.push({
      group, timing: n.timing, t: n.t || null, source: n.source, shown: n.shown, theme: n.theme, title: n.title, url: n.url,
      tags0: n.label0?.tags || [], label0: n.label0 ? { f: n.label0.f, c: n.label0.c, p: n.label0.p } : null, market: !!n.market, ...(n.human ? { human: n.human } : {}),
      basket: { kind: b.kind, themes: b.themes.slice(0, 8), n: b.members.length }, themeOut: theme, cos, lead,
    });
  }
  return {
    date: day, mkt: { kospi, kosdaq, mood },
    note: "참고 통계용 기록 · 투자 권유 아님. tags0=그 시점 라벨(f신선 c연속 p확장). themeOut = 관련 바구니(제목 종목의 최근 60일 테마 동반 종목, 없으면 기사 테마) 그날 평균 등락 c·고가 h·시장 대비 exc(%p)·+5%↑ up5·상한가 upper·대금 amt(억)·대금 배수 amtX(그날÷직전 5일 평균)·대장(그날 대금 1위)·다음 날 평균 d1. react: 장전 기사 = 개장 30분(o 시가, r30 09:30 등락, h30 고가, a30 대금억, a30pct 평소 하루 대금 대비 %), 장중 기사 = 발행 뒤(r5·r30 %, h30, aAft/aBef 발행 뒤/앞 30분 대금억, aX 배수). lead = 바구니에서 전날까지 대금 큰 3종목",
    count: out.length, news: out,
  };
}

// ── 요약: 라벨 조합별(전체·시장 상태별) ──
export function summarize(days) {
  const rows = days.flatMap((D) => D.news.map((x) => ({ ...x, day: D.date, mood: D.mkt?.mood || "?" })));
  const pre = rows.filter((x) => x.group === "장전" && x.themeOut);
  const intra = rows.filter((x) => x.group === "장중");
  const keysOf = (x) => { const k = ["전체", tagKey(x.tags0)]; for (const t of x.tags0) k.push(`${NAMES[t]} 포함`); return [...new Set(k)]; };
  const pct = (a, f) => (a.length ? Math.round((a.filter(f).length / a.length) * 100) : null);
  const preStat = (xs) => {
    const cs = xs.flatMap((x) => x.cos.filter((c) => c.c != null));
    const op = xs.flatMap((x) => [...x.cos, ...x.lead].map((c) => c.react).filter((r) => r?.r30 != null));
    return {
      n: xs.length, days: new Set(xs.map((x) => x.day)).size,
      themeExc: r2(avg(xs.map((x) => x.themeOut.exc).filter((v) => v != null)) ?? NaN), themeUp: pct(xs, (x) => (x.themeOut.exc ?? x.themeOut.c) > 0),
      amtX: med(xs.map((x) => x.themeOut.amtX).filter((v) => v != null)), leadUp5: pct(xs, (x) => x.themeOut.lead.c >= 5),
      themeD1: r2(avg(xs.map((x) => x.themeOut.d1).filter((v) => v != null)) ?? NaN),
      coN: cs.length, coC: cs.length ? r2(avg(cs.map((c) => c.c))) : null, coUp: pct(cs, (c) => c.c > 0), coAmtX: med(cs.map((c) => c.amtX).filter((v) => v != null)),
      openN: op.length, open30: op.length ? r2(avg(op.map((r) => r.r30))) : null, openA: med(op.map((r) => r.a30pct).filter((v) => v != null)),
    };
  };
  const intraStat = (xs) => {
    const rs = xs.flatMap((x) => [...x.cos, ...x.lead].map((c) => c.react).filter((r) => r?.r30 != null));
    return { n: xs.length, react: rs.length, r5: rs.length ? r2(avg(rs.filter((r) => r.r5 != null).map((r) => r.r5))) : null, r30: rs.length ? r2(avg(rs.map((r) => r.r30))) : null, up30: pct(rs, (r) => r.r30 > 0), aX: med(rs.map((r) => r.aX).filter((v) => v != null)) };
  };
  const group = (xs, f) => { const g = {}; for (const x of xs) for (const k of keysOf(x)) (g[k] ||= []).push(x); return Object.fromEntries(Object.entries(g).map(([k, v]) => [k, f(v)])); };
  const byMood = {};
  for (const m of ["상승장", "보합", "하락장"]) { const xs = pre.filter((x) => x.mood === m); if (xs.length) byMood[m] = group(xs, preStat); }
  return {
    made: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16), days: days.map((D) => D.date),
    note: "참고 통계 · 투자 권유 아님. 같은 테마 기사가 여럿이면 같은 바구니가 겹쳐 세짐. n 작으면 믿지 말 것",
    pre: group(pre, preStat), preByMood: byMood, intra: group(intra, intraStat),
  };
}

export function summaryMd(S) {
  const ORDER = ["전체", "신선 포함", "연속 포함", "확장 포함", "신선", "연속", "확장", "신선+연속", "신선+확장", "연속+확장", "신선+연속+확장", "라벨 없음"];
  const keys = (o) => ORDER.filter((k) => o[k]).concat(Object.keys(o).filter((k) => !ORDER.includes(k)));
  const f = (v, suf = "") => (v == null || Number.isNaN(v) ? "-" : `${v}${suf}`);
  const sg = (v) => (v == null || Number.isNaN(v) ? "-" : `${v > 0 ? "+" : ""}${v}`);
  const preTable = (o) => [
    "| 라벨 | 기사 | 테마 시장대비 | 테마 오른 비율 | 테마 대금 배수 | 대장 +5%↑ | 다음 날 테마 | 제목 종목 등락 | 개장 30분 |",
    "|---|---|---|---|---|---|---|---|---|",
    ...keys(o).map((k) => { const s = o[k]; return `| ${k} | ${s.n} | ${sg(s.themeExc)}%p | ${f(s.themeUp, "%")} | ${f(s.amtX, "배")} | ${f(s.leadUp5, "%")} | ${sg(s.themeD1)}% | ${s.coN ? `${sg(s.coC)}% (${s.coN})` : "-"} | ${s.openN ? `${sg(s.open30)}%` : "-"} |`; }),
  ].join("\n");
  const lines = [
    `# 뉴스 → 그날 테마·종목 반응 요약 (참고 통계)`, "",
    `만든 시각 ${S.made} · 기록 ${S.days.length}일 (${S.days[0] || "-"} ~ ${S.days.at(-1) || "-"})`, "",
    "> 라벨은 기사가 나온 그 시점 라벨(주가 반응을 안 본 것). 테마 = 제목 속 종목의 최근 60일 테마를 함께 탄 종목 바구니(종목 없으면 기사 테마). 같은 테마 기사가 여럿이면 겹쳐 세짐. n이 작으면 믿지 말 것. 투자 권유 아님.", "",
    "## 장전에 알 수 있던 기사 → 그날 장 마감", "", preTable(S.pre), "",
  ];
  for (const [m, o] of Object.entries(S.preByMood)) lines.push(`### ${m}인 날`, "", preTable(o), "");
  lines.push("## 장중 기사 → 발행 뒤 30분", "", "| 라벨 | 기사 | 반응 잰 종목 | 5분 | 30분 | 30분 뒤 오른 비율 | 대금 앞뒤 배수 |", "|---|---|---|---|---|---|---|",
    ...keys(S.intra).map((k) => { const s = S.intra[k]; return `| ${k} | ${s.n} | ${s.react} | ${sg(s.r5)}% | ${sg(s.r30)}% | ${f(s.up30, "%")} | ${f(s.aX, "배")} |`; }), "");
  return lines.join("\n");
}
