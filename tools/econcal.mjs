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

// 01-01 사용자 "이거중요한데 왜우린없었지"(주간 신규 실업수당): 원본 중요도가 낮게 와도 꼭 넣고 중요(H)로 다룸
const MUST = /^Unemployment Claims$/;
export function pick(rows) {
  const out = [];
  for (const x of rows) {
    const must = MUST.test(String(x?.title || "").trim());
    if (x?.country !== "USD" || !(must || /^(High|Medium)$/i.test(x.impact || ""))) continue;
    if (/Speaks|Holiday|Testifies/i.test(x.title || "")) continue; // 연설·휴장은 events.js가 맡음
    const t = Date.parse(x.date);
    if (!Number.isFinite(t)) continue;
    const e = etParts(t), allDay = /T00:00:00/.test(x.date) && !/Claims/.test(x.title);
    out.push({ d: e.d, t: allDay ? null : e.hm, n: String(x.title).trim(), i: must || /High/i.test(x.impact) ? "H" : "M", a: clean(x.actual), f: clean(x.forecast), p: clean(x.previous) });
  }
  return out;
}


// 실제 값: 포렉스팩토리 공개 JSON엔 actual이 없음(12-11 첫 실행 확인) → 발표 기관 자료가 모이는 FRED(세인트루이스 연은)에서 계산
//  발표일 d 기준 자료(realtime d)와 전날 기준 자료의 마지막 관측월이 다르면 = 그날 새로 발표된 값
//  [지표 이름, 시리즈, 계산] mm=전월비 %, yy=전년비 %(원계열), lv=그대로 %, dk=전월 대비 증감(천 명), k=천 단위
const FR = [["CPI m/m", "CPIAUCSL", "mm"], ["CPI y/y", "CPIAUCNS", "yy"], ["Core CPI m/m", "CPILFESL", "mm"], ["Core CPI y/y", "CPILFENS", "yy"],
  ["PPI m/m", "PPIFIS", "mm"], ["Core PPI m/m", "PPIFES", "mm"], ["Non-Farm Employment Change", "PAYEMS", "dk"], ["Unemployment Rate", "UNRATE", "lv"], ["Average Hourly Earnings m/m", "CES0500000003", "mm"],
  ["Unemployment Claims", "ICSA", "k"], ["PCE Price Index m/m", "PCEPI", "mm"], ["PCE Price Index y/y", "PCEPI", "yy"], ["Core PCE Price Index m/m", "PCEPILFE", "mm"], ["Core PCE Price Index y/y", "PCEPILFE", "yy"],
  ["Personal Income m/m", "PI", "mm"], ["Personal Spending m/m", "PCE", "mm"], ["Retail Sales m/m", "RSAFS", "mm"], ["Core Retail Sales m/m", "RSFSXMV", "mm"], ["JOLTS Job Openings", "JTSJOL", "m"],
  // 12-16 사용자 "앞으로도 잘 채워지게 해 주라": 일정에 자주 들어오는 중요 지표를 미리 넣어 둠(근원 PPI, 근원 소매판매처럼 빠지는 일 막기)
  ["Durable Goods Orders m/m", "DGORDER", "mm"], ["Core Durable Goods Orders m/m", "ADXTNO", "mm"], ["Industrial Production m/m", "INDPRO", "mm"], ["Import Prices m/m", "IR", "mm"],
  ["Housing Starts", "HOUST", "m"], ["Building Permits", "PERMIT", "m"], ["New Home Sales", "HSN1F", "kk"], ["Employment Cost Index q/q", "ECIALLCIV", "mm"],
  ["Advance GDP q/q", "A191RL1Q225SBEA", "lv"], ["Prelim GDP q/q", "A191RL1Q225SBEA", "lv", "rev"], ["Final GDP q/q", "A191RL1Q225SBEA", "lv", "rev"],
  // 01-01 빈칸 점검: GDP 물가와 지역 연은 제조업(지수 그대로)
  ["Advance GDP Price Index q/q", "A191RV1Q225SBEA", "lv"], ["Prelim GDP Price Index q/q", "A191RV1Q225SBEA", "lv", "rev"], ["Final GDP Price Index q/q", "A191RV1Q225SBEA", "lv", "rev"],
  ["Philly Fed Manufacturing Index", "GACDFSA066MSFRBPHI", "ix"], ["Empire State Manufacturing Index", "GACDISA066MSFRBNY", "ix"]];
async function asOf(id, d, key) {
  const u = `https://api.stlouisfed.org/fred/series/observations?series_id=${id}&api_key=${key}&file_type=json&realtime_start=${d}&realtime_end=${d}&sort_order=desc&limit=14`;
  const r = await fetch(u, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`FRED ${id} ${r.status}`);
  return ((await r.json()).observations || []).filter((o) => o.value !== ".").map((o) => [o.date, +o.value]);
}
const dayBefore = (d) => new Date(Date.parse(d) - 864e5).toISOString().slice(0, 10);
// 12-15 사용자 "왜 반영 안 되냐"(PPI 22:30 발표 뒤에도 실제 '–'): FRED는 발표 뒤 늦게 올라올 때가 있음
//  → 노동통계국(BLS)이 직접 내는 지표는 BLS 공개 API(키 없음, 하루 25번)에서 먼저 받고, 안 되면 FRED
const BLS = { CPIAUCSL: "CUSR0000SA0", CPIAUCNS: "CUUR0000SA0", CPILFESL: "CUSR0000SA0L1E", CPILFENS: "CUUR0000SA0L1E", PPIFIS: "WPSFD4", PPIFES: "WPSFD49104",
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
// 12-23 사용자 "pce 실시간으로 바로 나올 수 있게", "뜨자마자 캡처해서 글 쓸 거임": PCE 묶음은 발표 기관(BEA) 보도자료 페이지에서 바로 읽음(FRED는 늦게 올라옴)
//  안전장치: 보도자료의 발표일(EMBARGOED 줄)이 일정 날짜와 같고, 표의 마지막 달이 발표 전달일 때만 값을 씀. 하나라도 다르면 null(화면은 '–' 그대로)
const MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const BEA_ROW = { "Core PCE Price Index m/m": "PCE price index excluding food and energy", "PCE Price Index m/m": "PCE price index", "Personal Income m/m": "Current-dollar personal income", "Personal Spending m/m": "Current-dollar PCE" };
export const isBea = (n) => !!BEA_ROW[n];
const beaMonth = (d) => { const m = +d.slice(5, 7) - 2, y = +d.slice(0, 4); return m < 0 ? [MON[11], y - 1] : [MON[m], y]; };
export const beaUrl = (d) => { const [m, y] = beaMonth(d); return `https://www.bea.gov/news/${d.slice(0, 4)}/personal-income-and-outlays-${m.toLowerCase()}-${y}`; };
export function parseBea(html, d) {
  const T = String(html).replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, "|").replace(/&nbsp;|&#160;/g, " ").replace(/&minus;|&#8722;|\u2212/g, "-").split("|").map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
  const day = `${MON[+d.slice(5, 7) - 1]} ${+d.slice(8)}, ${d.slice(0, 4)}`;
  if (!new RegExp(`EMBARGOED UNTIL[^]{0,120}?${day}`, "i").test(T.join(" "))) return null; // 다른 날 보도자료
  const h = T.findIndex((s) => /percent change from preceding month/i.test(s));
  if (h < 0) return null;
  let i = h + 1; const months = [];
  while (MON.includes(T[i])) months.push(T[i++]);
  if (!months.length || months.at(-1) !== beaMonth(d)[0]) return null;
  const out = {};
  for (const [n, row] of Object.entries(BEA_ROW)) {
    const r = T.findIndex((s, k) => k >= i && s.toLowerCase() === row.toLowerCase());
    if (r < 0) continue;
    const v = [];
    for (let k = r + 1; /^-?\d+\.\d+$/.test(T[k] || ""); k++) v.push(T[k]);
    if (v.length === months.length) out[n] = `${(+v.at(-1) + 0).toFixed(1)}%`; // 칸 수가 달 수와 다르면 안 씀
  }
  return Object.keys(out).length ? out : null;
}
export async function beaActual(d) {
  // ?t= : BEA가 '없는 페이지' 답도 1분 묵혀 줘서 매번 새 주소로
  const r = await fetch(`${beaUrl(d)}?t=${Date.now()}`, { headers: { "User-Agent": "Mozilla/5.0 (donsan market bot)" }, signal: AbortSignal.timeout(8000) });
  if (r.status === 404) return null; // 아직 안 올라옴
  if (!r.ok) throw new Error(`BEA ${r.status}`);
  return parseBea(await r.text(), d);
}
export async function fredActual(x, key, at = Date.now()) {
  if (isBea(x.n)) try { const v = (await beaActual(x.d))?.[x.n]; if (v) { x.as = "bea"; return v; } } catch (e) { console.warn(`[美 지표] ${e.message}`); }
  const f = FR.find((r) => r[0] === x.n);
  if (!f) return null;
  const before = await asOf(f[1], dayBefore(x.d), key);
  let now = null;
  if (BLS[f[1]]) try { const b = await blsObs(BLS[f[1]]); if (b.length && b[0][0] > (before[0]?.[0] || "")) { now = b; x.as = "bls"; } } catch (e) { console.warn(`[美 지표] ${e.message}`); }
  if (!now) now = await asOf(f[1], x.d, key);
  if (!now.length) return null;
  if (now[0][0] === before[0]?.[0]) { // 같은 달·분기 값: 잠정치, 확정치만 새 값일 수 있음
    if (f[3] !== "rev") return null;
    // 값이 그대로면 '안 바뀜'인지 '아직 안 올라옴'인지 모름 → 발표 30분 뒤, 같은 보도자료의 명목 GDP(늘 조금씩 고쳐짐)가 바뀌어 있으면 그대로가 맞음(12-23 확정 GDP 4.3%가 빈칸이던 까닭)
    if (now[0][1] === before[0][1]) {
      if (at - etMs(x.d, x.t || "08:30") < 30 * 60e3) return null;
      const g0 = await asOf("GDP", dayBefore(x.d), key), g1 = await asOf("GDP", x.d, key);
      if (!g1.length || !g0.length || (g1[0][0] === g0[0][0] && g1[0][1] === g0[0][1])) return null;
    }
  }
  const v = now[0][1], dec = /PAYEMS|ICSA|JTSJOL/.test(f[1]) ? 0 : 1;
  if (f[2] === "mm") return now[1] ? `${((v / now[1][1] - 1) * 100).toFixed(1)}%` : null;
  if (f[2] === "yy") { const y = now.find((o) => o[0].slice(0, 4) === String(+now[0][0].slice(0, 4) - 1) && o[0].slice(5) === now[0][0].slice(5)); return y ? `${((v / y[1] - 1) * 100).toFixed(1)}%` : null; }
  if (f[2] === "lv") return `${v.toFixed(dec)}%`;
  if (f[2] === "ix") return v.toFixed(1);
  if (f[2] === "dk") return now[1] ? `${Math.round(v - now[1][1])}K` : null;
  if (f[2] === "k") return `${Math.round(v / 1000)}K`;
  if (f[2] === "kk") return `${Math.round(v)}K`;
  if (f[2] === "m") return `${(v / 1000).toFixed(2)}M`;
  return null;
}
// 재발 방지(12-16): 중요(H) 지표가 발표 뒤에도 실제 값이 비면 개인 텔레(AI 비용 알림 방)로 한 번 알림
//  계산 목록(FR)에 없는 지표는 발표 30분 뒤, 목록에 있는데 못 받은 지표는 1시간 뒤. 항목에 al 표시해 다시 안 보냄
const NO_ACT = /FOMC|Federal Funds|Speaks|Auction|UoM|ISM|ADP|PMI/; // FRED로 실제 값을 못 내는 지표(FOMC, 민간 조사)는 알림 X
async function tgAlert(text) {
  console.warn(`[美 지표] ${text}`);
  const tok = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.AI_ALERT_CHAT;
  if (!tok || !chat) return;
  try { await fetch(`https://api.telegram.org/bot${tok}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }), signal: AbortSignal.timeout(8000) }); } catch (e) { console.warn(`[美 지표] 텔레그램 실패: ${e.message}`); }
}
async function watchMissing(list, now) {
  let n = 0;
  for (const x of list) {
    if (x.a || x.al || x.i !== "H" || !x.t || NO_ACT.test(x.n)) continue;
    const late = (now - etMs(x.d, x.t)) / 60e3, inFR = FR.some((r) => r[0] === x.n);
    if (late < (inFR ? 60 : 30) || late > 3 * 1440) continue;
    x.al = 1; n++;
    await tgAlert(inFR ? `미장노트 지표 실제 값 못 받음: ${x.n} (${x.d} ${x.t} ET 발표, ${Math.round(late)}분 지남). BLS, FRED 확인 필요` : `미장노트 지표 실제 값 계산 목록에 없음: ${x.n} (${x.d} ${x.t} ET). tools/econcal.mjs FR에 시리즈 추가 필요`);
  }
  return n;
}
// 노동통계국(하루 25번 한도) 지표만 3일, 나머지는 보관하는 동안(3주) 빈칸을 계속 채움. noBls = 노동통계국 지표는 건너뜀(자주 볼 때)
const isBls = (n) => !!BLS[FR.find((r) => r[0] === n)?.[1]];
async function fillActual(list, now, key, noBls = false) {
  if (!key) return 0;
  const t = etParts(now), cut = dayBefore(dayBefore(dayBefore(t.d)));
  let n = 0;
  for (const x of list) {
    if (x.a || !FR.some((r) => r[0] === x.n) || (isBls(x.n) && (noBls || x.d < cut)) || x.d > t.d || (x.d === t.d && (!x.t || x.t > t.hm))) continue;
    try { const a = await fredActual(x, key, now); if (a) { x.a = a; x.as ||= "fred"; n++; } else delete x.as; } catch (e) { console.warn(`[美 지표] ${x.n}: ${e.message}`); }
  }
  return n;
}

export const soon = (x, now) => { if (x.a || !x.t || isBls(x.n) || !FR.some((r) => r[0] === x.n)) return false; const late = now - etMs(x.d, x.t); return late >= 0 && late < 3600e3; };
export async function econCal(prev, now = Date.now()) {
  const list = prev?.list || [];
  const today = etParts(now).d;
  const gap = 2 * 3600e3; // 예상·이전은 자주 안 바뀜
  // 실제 값 채우기는 10분마다 따로(발표 뒤 3일 안, 실제 값 빈 것만)
  if (prev?.at && now - prev.at < gap) {
    if (prev.fa && now - prev.fa < 10 * 60e3) {
      // 발표 뒤 1시간은 받을 때마다(5분) 봄: 실업수당은 연은 자료에 5분쯤 뒤 올라옴(12-31 확인)
      if (!prev.list.some((x) => soon(x, now))) return prev;
      const L = prev.list.map((x) => ({ ...x })), n = await fillActual(L, now, process.env.FRED_API_KEY, true);
      if (n) console.log(`[美 지표] 실제 값 ${n}건 바로 채움(FRED)`);
      return n ? { ...prev, list: L } : prev;
    }
    const L = prev.list.map((x) => ({ ...x })), n = await fillActual(L, now, process.env.FRED_API_KEY), w = await watchMissing(L, now);
    if (n) console.log(`[美 지표] 실제 값 ${n}건 채움(BLS/FRED)`);
    return { ...prev, fa: now, list: n || w ? L : prev.list };
  }
  let rows = [], keys = new Set();
  for (const w of ["thisweek", "nextweek"]) {
    try { const j = await getWeek(w); j.slice(0, 3).forEach((x) => Object.keys(x || {}).forEach((k) => keys.add(k))); rows.push(...pick(j)); }
    catch (e) { if (w === "thisweek") console.warn(`[美 지표] ${e.message}`); }
  }
  if (!rows.length) return prev ? { ...prev, at: now } : null;
  const m = new Map(list.map((x) => [`${x.d}|${x.n}`, x]));
  for (const x of rows) { const o = m.get(`${x.d}|${x.n}`); m.set(`${x.d}|${x.n}`, { ...x, a: x.a ?? o?.a ?? null, ...(o?.as && !x.a ? { as: o.as } : {}), ...(o?.al ? { al: 1 } : {}) }); }
  const cut = new Date(Date.parse(today) - KEEP_DAYS * 864e5).toISOString().slice(0, 10);
  const out = [...m.values()].filter((x) => x.d >= cut).sort((a, b) => (a.d + (a.t || "")).localeCompare(b.d + (b.t || "")));
  const nf = await fillActual(out, now, process.env.FRED_API_KEY);
  await watchMissing(out, now);
  console.log(`[美 지표] ${rows.length}건 받음(필드: ${[...keys].join(",")}), 보관 ${out.length}건, 실제 값 ${out.filter((x) => x.a).length}건(FRED로 ${nf}건)`);
  return { at: now, fa: now, list: out };
}

// 지표 발표를 속보 브리핑에 바로(12-15 사용자 "PPI 리얼 중요한데 어디에도 없네"): 해외 기사 RSS엔 PPI 발표 헤드라인이 안 잡혀 브리핑에서 빠짐
//  → 실제 값이 채워진 중요(H) 지표는 Claude 없이 숫자 그대로 브리핑 맨 위에 한 건(실제·예상·이전만, 해석 X). 같은 묶음 값이 나중에 더 채워지면 그 글을 고쳐 씀
const EF_FAM = [["CPI", /\bCPI\b/, "소비자물가지수(CPI)"], ["PPI", /\bPPI\b/, "생산자물가지수(PPI)"], ["고용", /Non-Farm Employment Change|^Unemployment Rate|Average Hourly/, "고용보고서"],
  ["PCE", /PCE Price|Personal (Income|Spending)/, "개인소비지출(PCE) 물가"], ["소매판매", /Retail Sales/, "소매판매"], ["실업수당", /Unemployment Claims/, "신규 실업수당"],
  ["GDP", /GDP/, "GDP"], ["ISM 제조업", /ISM Manufacturing/, "ISM 제조업 지수"], ["ISM 서비스업", /ISM Services/, "ISM 서비스업 지수"], ["JOLTS", /JOLTS/, "JOLTS 구인건수"], ["ADP", /^ADP/, "ADP 민간고용"]];
const EF_KO = { "CPI m/m": "전월비", "CPI y/y": "전년비", "Core CPI m/m": "근원 전월비", "Core CPI y/y": "근원 전년비", "PPI m/m": "전월비", "PPI y/y": "전년비", "Core PPI m/m": "근원 전월비", "Core PPI y/y": "근원 전년비",
  "Non-Farm Employment Change": "비농업 고용", "Unemployment Rate": "실업률", "Average Hourly Earnings m/m": "시간당 임금 전월비", "PCE Price Index m/m": "전월비", "PCE Price Index y/y": "전년비", "Core PCE Price Index m/m": "근원 전월비", "Core PCE Price Index y/y": "근원 전년비",
  "Personal Income m/m": "개인소득", "Personal Spending m/m": "개인소비", "Retail Sales m/m": "전월비", "Core Retail Sales m/m": "근원 전월비", "Unemployment Claims": "청구" };
const efNum = (s) => { const m = String(s || "").replace(/,/g, "").match(/-?\d+(\.\d+)?/); return m ? +m[0] : null; };
export const etMs = (d, hm) => { for (const off of [4, 5]) { const t = Date.parse(`${d}T${hm}:00-0${off}:00`); const e = etParts(t); if (e.d === d && e.hm === hm) return t; } return Date.parse(`${d}T${hm}:00-05:00`); };
export function econFlash(flash, econ, now = Date.now()) {
  if (!econ?.list?.length) return flash;
  const groups = new Map();
  for (const x of econ.list) {
    if (!x.t || x.i !== "H") continue;
    const f = EF_FAM.find((g) => g[1].test(x.n));
    if (!f) continue;
    const k = `${x.d}|${x.t}|${f[0]}`;
    if (!groups.has(k)) groups.set(k, { f, d: x.d, t: x.t, L: [] });
    groups.get(k).L.push(x);
  }
  let list = [...(flash?.list || [])], n = 0;
  for (const [k, g] of groups) {
    const at = etMs(g.d, g.t), got = g.L.filter((x) => x.a);
    if (!got.length || now - at > 6 * 36e5 || now < at) continue; // 발표 뒤 6시간 안만
    got.sort((a, b) => /^Core/.test(a.n) - /^Core/.test(b.n));
    const lab = (x) => EF_KO[x.n] || x.n, main = got[0];
    const lab2 = (x) => lab(x).replace(/^근원 /, `근원 ${g.f[0]} `);
    const cmp = (x) => { const a = efNum(x.a), f = efNum(x.f); return a == null || f == null ? "" : a === f ? `예상(${x.f})과 같았` : `예상(${x.f})보다 ${a > f ? "높았" : "낮았"}`; };
    const sent = got.map((x, i) => { const c = cmp(x), subj = i ? `${lab2(x)}는` : `미국 ${g.f[2]} ${lab(x)}가`;
      return `${subj} ${x.a}${c ? `로 ${c}` : "로 발표됐"}${x.p ? `고 이전 값은 ${x.p}였습니다.` : "습니다."}`; }).join(" ");
    const t = `${g.f[0]} ${lab(main)} ${main.a}${main.f ? `, 예상 ${main.f}` : ""}`.slice(0, 40);
    const item = { at: list.find((y) => y.ek === k)?.at || now, t, body: sent.slice(0, 320), mode: "live", src: [], tn: 1, cf: 1, ed: 1, mac: 1, ek: k, en: got.length };
    const i = list.findIndex((y) => y.ek === k);
    if (i >= 0) { if (list[i].en === got.length) continue; list[i] = item; } else list.unshift(item);
    n++;
  }
  if (!n) return flash;
  console.log(`[美 지표] 속보 브리핑 ${n}건 올림/고침`);
  return { ...(flash || {}), list: list.sort((a, b) => b.at - a.at).slice(0, 40) };
}
