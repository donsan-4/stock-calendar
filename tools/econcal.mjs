// 미장노트 일정이슈 美 경제지표 실제·예상·이전 값(12-11 사용자 "세이브처럼 지표 같은 거")
//  자료: 포렉스팩토리 공개 주간 캘린더 JSON(nfs.faireconomy.media) → 미국(USD)·중요도 높음/중간만
//  market.json econ = { at, list: [{ d: 미국 날짜, t: 미국 동부 "HH:MM"|null, n: 영어 이름, i: "H"|"M", a: 실제, f: 예상, p: 이전 }] }
//  3주 치 보관(지난 발표 실제 값 유지). 캘린더는 2시간마다, 실제 값(FRED)은 10분마다
//  숫자만(지표 이름·값), 기사 본문 없음
const URL = (w) => `https://nfs.faireconomy.media/ff_calendar_${w}.json`;
const KEEP_DAYS = 21;

const etParts = (t) => {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(t));
  const g = (k) => p.find((x) => x.type === k)?.value;
  return { d: `${g("year")}-${g("month")}-${g("day")}`, hm: `${String(+g("hour") % 24).padStart(2, "0")}:${g("minute")}` };
};
const clean = (v) => { const s = String(v ?? "").trim(); return s && s !== "-" ? s : null; };

async function getWeek(w) {
  const r = await fetch(URL(w), { headers: { "User-Agent": "Mozilla/5.0 (donsan market bot)" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${w} HTTP ${r.status}`);
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(`${w} 배열 아님`);
  return j;
}

function pick(rows) {
  const out = [];
  for (const x of rows) {
    if (x?.country !== "USD" || !/^(High|Medium)$/i.test(x.impact || "")) continue;
    if (/Speaks|Holiday|Testifies/i.test(x.title || "")) continue; // 연설·휴장은 events.js가 맡음
    const t = Date.parse(x.date);
    if (!Number.isFinite(t)) continue;
    const e = etParts(t), allDay = /T00:00:00/.test(x.date) && !/Claims/.test(x.title);
    out.push({ d: e.d, t: allDay ? null : e.hm, n: String(x.title).trim(), i: /High/i.test(x.impact) ? "H" : "M", a: clean(x.actual), f: clean(x.forecast), p: clean(x.previous) });
  }
  return out;
}


// 실제 값: 포렉스팩토리 공개 JSON엔 actual이 없음(12-11 첫 실행 확인) → 발표 기관 자료가 모이는 FRED(세인트루이스 연은)에서 계산
//  발표일 d 기준 자료(realtime d)와 전날 기준 자료의 마지막 관측월이 다르면 = 그날 새로 발표된 값
//  [지표 이름, 시리즈, 계산] mm=전월비 %, yy=전년비 %(원계열), lv=그대로 %, dk=전월 대비 증감(천 명), k=천 단위
const FR = [["CPI m/m", "CPIAUCSL", "mm"], ["CPI y/y", "CPIAUCNS", "yy"], ["Core CPI m/m", "CPILFESL", "mm"], ["Core CPI y/y", "CPILFENS", "yy"],
  ["PPI m/m", "PPIFIS", "mm"], ["Core PPI m/m", "PPIFES", "mm"], ["Non-Farm Employment Change", "PAYEMS", "dk"], ["Unemployment Rate", "UNRATE", "lv"], ["Average Hourly Earnings m/m", "CES0500000003", "mm"],
  ["Unemployment Claims", "ICSA", "k"], ["PCE Price Index m/m", "PCEPI", "mm"], ["PCE Price Index y/y", "PCEPI", "yy"], ["Core PCE Price Index m/m", "PCEPILFE", "mm"], ["Core PCE Price Index y/y", "PCEPILFE", "yy"],
  ["Personal Income m/m", "PI", "mm"], ["Personal Spending m/m", "PCE", "mm"], ["Retail Sales m/m", "RSAFS", "mm"], ["JOLTS Job Openings", "JTSJOL", "m"]];
async function asOf(id, d, key) {
  const u = `https://api.stlouisfed.org/fred/series/observations?series_id=${id}&api_key=${key}&file_type=json&realtime_start=${d}&realtime_end=${d}&sort_order=desc&limit=14`;
  const r = await fetch(u, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`FRED ${id} ${r.status}`);
  return ((await r.json()).observations || []).filter((o) => o.value !== ".").map((o) => [o.date, +o.value]);
}
const dayBefore = (d) => new Date(Date.parse(d) - 864e5).toISOString().slice(0, 10);
// 12-15 사용자 "왜 반영 안 되냐"(PPI 22:30 발표 뒤에도 실제 '–'): FRED는 발표 뒤 늦게 올라올 때가 있음
//  → 노동통계국(BLS)이 직접 내는 지표는 BLS 공개 API(키 없음, 하루 25번)에서 먼저 받고, 안 되면 FRED
const BLS = { CPIAUCSL: "CUSR0000SA0", CPIAUCNS: "CUUR0000SA0", CPILFESL: "CUSR0000SA0L1E", CPILFENS: "CUUR0000SA0L1E", PPIFIS: "WPSFD4",
  PAYEMS: "CES0000000001", UNRATE: "LNS14000000", CES0500000003: "CES0500000003" };
const blsMemo = new Map();
async function blsObs(id) {
  if (!blsMemo.has(id)) blsMemo.set(id, (async () => {
    const r = await fetch(`https://api.bls.gov/publicAPI/v1/timeseries/data/${id}`, { headers: { "User-Agent": "Mozilla/5.0 (donsan market bot)" }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`BLS ${id} ${r.status}`);
    const j = await r.json(), D = j?.Results?.series?.[0]?.data;
    if (j.status !== "REQUEST_SUCCEEDED" || !Array.isArray(D)) throw new Error(`BLS ${id} ${j.status} ${(j.message || []).join(" ").slice(0, 120)}`);
    return D.filter((o) => /^M(0[1-9]|1[0-2])$/.test(o.period) && o.value !== "-").map((o) => [`${o.year}-${o.period.slice(1)}-01`, +o.value]).sort((a, b) => b[0].localeCompare(a[0]));
  })());
  return blsMemo.get(id);
}
async function fredActual(x, key) {
  const f = FR.find((r) => r[0] === x.n);
  if (!f) return null;
  const before = await asOf(f[1], dayBefore(x.d), key);
  let now = null;
  if (BLS[f[1]]) try { const b = await blsObs(BLS[f[1]]); if (b.length && b[0][0] > (before[0]?.[0] || "")) { now = b; x.as = "bls"; } } catch (e) { console.warn(`[美 지표] ${e.message}`); }
  if (!now) now = await asOf(f[1], x.d, key);
  if (!now.length || now[0][0] === before[0]?.[0]) return null; // 그날 새 값 아직 없음
  const v = now[0][1], dec = /PAYEMS|ICSA|JTSJOL/.test(f[1]) ? 0 : 1;
  if (f[2] === "mm") return now[1] ? `${((v / now[1][1] - 1) * 100).toFixed(1)}%` : null;
  if (f[2] === "yy") { const y = now.find((o) => o[0].slice(0, 4) === String(+now[0][0].slice(0, 4) - 1) && o[0].slice(5) === now[0][0].slice(5)); return y ? `${((v / y[1] - 1) * 100).toFixed(1)}%` : null; }
  if (f[2] === "lv") return `${v.toFixed(dec)}%`;
  if (f[2] === "dk") return now[1] ? `${Math.round(v - now[1][1])}K` : null;
  if (f[2] === "k") return `${Math.round(v / 1000)}K`;
  if (f[2] === "m") return `${(v / 1000).toFixed(2)}M`;
  return null;
}
async function fillActual(list, now, key) {
  if (!key) return 0;
  const t = etParts(now), cut = dayBefore(dayBefore(dayBefore(t.d)));
  let n = 0;
  for (const x of list) {
    if (x.a || !FR.some((r) => r[0] === x.n) || x.d < cut || x.d > t.d || (x.d === t.d && (!x.t || x.t > t.hm))) continue;
    try { const a = await fredActual(x, key); if (a) { x.a = a; x.as ||= "fred"; n++; } else delete x.as; } catch (e) { console.warn(`[美 지표] ${x.n}: ${e.message}`); }
  }
  return n;
}

export async function econCal(prev, now = Date.now()) {
  const list = prev?.list || [];
  const today = etParts(now).d;
  const gap = 2 * 3600e3; // 예상·이전은 자주 안 바뀜
  // 실제 값 채우기는 10분마다 따로(발표 뒤 3일 안, 실제 값 빈 것만)
  if (prev?.at && now - prev.at < gap) {
    if (prev.fa && now - prev.fa < 10 * 60e3) return prev;
    const L = prev.list.map((x) => ({ ...x })), n = await fillActual(L, now, process.env.FRED_API_KEY);
    if (n) console.log(`[美 지표] 실제 값 ${n}건 채움(BLS/FRED)`);
    return { ...prev, fa: now, list: n ? L : prev.list };
  }
  let rows = [], keys = new Set();
  for (const w of ["thisweek", "nextweek"]) {
    try { const j = await getWeek(w); j.slice(0, 3).forEach((x) => Object.keys(x || {}).forEach((k) => keys.add(k))); rows.push(...pick(j)); }
    catch (e) { if (w === "thisweek") console.warn(`[美 지표] ${e.message}`); }
  }
  if (!rows.length) return prev ? { ...prev, at: now } : null;
  const m = new Map(list.map((x) => [`${x.d}|${x.n}`, x]));
  for (const x of rows) { const o = m.get(`${x.d}|${x.n}`); m.set(`${x.d}|${x.n}`, { ...x, a: x.a ?? o?.a ?? null, ...(o?.as && !x.a ? { as: o.as } : {}) }); }
  const cut = new Date(Date.parse(today) - KEEP_DAYS * 864e5).toISOString().slice(0, 10);
  const out = [...m.values()].filter((x) => x.d >= cut).sort((a, b) => (a.d + (a.t || "")).localeCompare(b.d + (b.t || "")));
  const nf = await fillActual(out, now, process.env.FRED_API_KEY);
  console.log(`[美 지표] ${rows.length}건 받음(필드: ${[...keys].join(",")}), 보관 ${out.length}건, 실제 값 ${out.filter((x) => x.a).length}건(FRED로 ${nf}건)`);
  return { at: now, fa: now, list: out };
}
