// 미장노트 일정이슈 美 경제지표 실제·예상·이전 값(12-11 사용자 "세이브처럼 지표 같은 거")
//  자료: 포렉스팩토리 공개 주간 캘린더 JSON(nfs.faireconomy.media) → 미국(USD)·중요도 높음/중간만
//  market.json econ = { at, list: [{ d: 미국 날짜, t: 미국 동부 "HH:MM"|null, n: 영어 이름, i: "H"|"M", a: 실제, f: 예상, p: 이전 }] }
//  3주 치 보관(지난 발표 실제 값 유지). 평소 2시간마다, 발표 직후(1시간 안 실제 값 없음)엔 10분마다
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

export async function econCal(prev, now = Date.now()) {
  const list = prev?.list || [];
  const today = etParts(now).d;
  // 발표 뒤 1시간 안인데 실제 값이 없는 중요 지표가 있으면 10분마다, 아니면 2시간마다
  const fresh = list.some((x) => x.t && !x.a && x.d === today && (() => { const [h, m] = x.t.split(":").map(Number), [nh, nm] = etParts(now).hm.split(":").map(Number); const g = nh * 60 + nm - (h * 60 + m); return g >= 0 && g <= 60; })());
  const gap = fresh ? 10 * 60e3 : 2 * 3600e3;
  if (prev?.at && now - prev.at < gap) return prev;
  let rows = [], keys = new Set();
  for (const w of ["thisweek", "nextweek"]) {
    try { const j = await getWeek(w); j.slice(0, 3).forEach((x) => Object.keys(x || {}).forEach((k) => keys.add(k))); rows.push(...pick(j)); }
    catch (e) { if (w === "thisweek") console.warn(`[美 지표] ${e.message}`); }
  }
  if (!rows.length) return prev ? { ...prev, at: now } : null;
  const m = new Map(list.map((x) => [`${x.d}|${x.n}`, x]));
  for (const x of rows) { const o = m.get(`${x.d}|${x.n}`); m.set(`${x.d}|${x.n}`, { ...x, a: x.a ?? o?.a ?? null }); }
  const cut = new Date(Date.parse(today) - KEEP_DAYS * 864e5).toISOString().slice(0, 10);
  const out = [...m.values()].filter((x) => x.d >= cut).sort((a, b) => (a.d + (a.t || "")).localeCompare(b.d + (b.t || "")));
  console.log(`[美 지표] ${rows.length}건 받음(필드: ${[...keys].join(",")}), 보관 ${out.length}건, 실제 값 ${out.filter((x) => x.a).length}건`);
  return { at: now, list: out };
}
