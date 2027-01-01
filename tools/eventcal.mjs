/* 주요일정 장부: 모으기 → 장부 → 검사 → 내보내기 (12-27 사용자 "땜질을 하기보다는 구조화를 해야돼")
 *
 *  node tools/eventcal.mjs build              공식 달력 장부(eventcal/official.json) + 규칙(만기일) → data/events.js 의 '자동' 칸
 *  node tools/eventcal.mjs check              공식 달력 파일을 받아 장부 날짜와 다른 것을 알려 줌(고치지는 않음)
 *  node tools/eventcal.mjs news <news-log 폴더> 뉴스 제목 속 앞날 날짜 → dates/ledger.json (후보 장부, 화면엔 안 나옴)
 *
 * 규칙
 *  · data/events.js 는 화면이 읽는 하나뿐인 결과물. '자동' 표시 줄 사이는 build 가 다시 쓰므로 손으로 고치지 말 것
 *  · 손으로 넣은 일정이 먼저: 같은 날 같은 종류(fam)가 있으면 자동 일정은 안 넣음(두 번 뜨지 않게)
 *  · 공식 일정엔 출처(src)가 반드시 있음. 뉴스 후보는 확인 전이라 st: "후보"
 *  · 새 갈래(DART 재공시 기한, 공모청약)는 후보 장부에 같은 칸(date, prec, kind, title, url, st)으로 넣으면 됨
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { similar } from "./autonews.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EVENTS_FILE = path.join(ROOT, "data/events.js");
export const OPEN = "  // ▼ 자동(tools/eventcal.mjs build). 이 줄부터 ▲ 까지는 손으로 고치지 말 것";
export const CLOSE = "  // ▲ 자동 끝";
const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => d.toISOString().slice(0, 10);
const plus = (day, n) => iso(new Date(Date.parse(day) + n * 864e5));

// ── 1. 모으기: 공식 달력 ──
export function expandOfficial(cfg) {
  return cfg.series.flatMap((s) => s.dates.map(([date, label]) => ({
    date, title: s.title.replace("{}", label || ""), cat: s.cat, src: s.src,
    ...(s.et && { et: s.et }), ...(s.mark && { mark: true }), ...(s.hot && { hot: true }), fam: s.fam,
  })));
}

// ── 1. 모으기: 규칙 (국내 둘째 목요일, 미국 셋째 금요일. 그날 쉬면 앞 거래일) ──
const nth = (y, m, dow, n) => { const f = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); return `${y}-${pad(m)}-${pad(1 + ((dow - f + 7) % 7) + (n - 1) * 7)}`; };
const openDay = (day, off) => { let d = day; while (off.has(d) || [0, 6].includes(new Date(d).getUTCDay())) d = plus(d, -1); return d; };
export function expiries(year, krOff, usOff) {
  return Array.from({ length: 12 }, (_, i) => i + 1).flatMap((m) => {
    const kr = openDay(nth(year, m, 4, 2), krOff), us = openDay(nth(year, m, 5, 3), usOff), q = m % 3 === 0;
    return [
      { date: kr, title: q ? "선물·옵션 동시만기일" : "옵션 만기일", cat: "index", src: "거래소 규칙(둘째 목요일)", ...(q && { mark: true, hot: true }), fam: "^(?!美).*만기일" },
      ...(q ? [{ date: us, title: "美) 선물·옵션 동시만기일(쿼드러플 위칭)", cat: "index", src: "거래소 규칙(셋째 금요일)", mark: true, fam: "^美.*만기일" }] : []),
    ];
  });
}

// ── 3. 검사 ──
export const mergeOfficial = (manual, auto) => auto
  .filter((a) => !manual.some((m) => m.date <= a.date && (m.until || m.date) >= a.date && new RegExp(a.fam).test(m.title)))
  .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
export function problems(list) {
  const out = [], seen = new Set();
  for (const e of list) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date) || iso(new Date(e.date)) !== e.date) out.push(`날짜 형식: ${e.date} ${e.title}`);
    if (e.until && e.until < e.date) out.push(`끝나는 날이 앞섬: ${e.title}`);
    const k = e.date + e.title;
    if (seen.has(k)) out.push(`두 번 들어감: ${e.date} ${e.title}`);
    seen.add(k);
  }
  return out;
}

// ── 4. 내보내기 ──
const evLine = ({ fam, ...e }) => `  { ${Object.entries(e).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(", ")} },`;
export const stripAuto = (text) => { const a = text.indexOf(OPEN), b = text.indexOf(CLOSE); return a < 0 || b < 0 ? text : text.slice(0, a) + text.slice(b + CLOSE.length + 1); };
export const loadEvents = (text) => { const w = {}; vm.runInNewContext(text, { window: w }); return JSON.parse(JSON.stringify(w.EVENTS)); };
export function render(text, auto) {
  const base = stripAuto(text), add = mergeOfficial(loadEvents(base), auto), end = base.lastIndexOf("];");
  if (end < 0) throw new Error("data/events.js 끝(];)을 못 찾음");
  return base.slice(0, end) + [OPEN, ...add.map(evLine), CLOSE, ""].join("\n") + base.slice(end);
}
const krOffDays = () => new Set(fs.readFileSync(path.join(ROOT, "app.js"), "utf8").match(/KR_OFF = new Set\(\[([^\]]+)\]/)[1].match(/\d{4}-\d{2}-\d{2}/g));
export function allAuto() {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "tools/eventcal/official.json"), "utf8")), off = expandOfficial(cfg);
  const usOff = new Set(cfg.series.find((s) => s.id === "nyse-off").dates.map((d) => d[0]));
  return [...off, ...[...new Set(off.map((e) => +e.date.slice(0, 4)))].flatMap((y) => expiries(y, krOffDays(), usOff))];
}

// ── 1. 모으기: 뉴스 제목 속 앞날 날짜 ──
const KINDS = [
  ["상장", /상장(?!폐지|사|기업|주식)|공모주|수요예측/], ["외교", /정상회담|정상회의|방한|방중|방미|회담/],
  ["정책", /시행|발효|관세|수출 ?통제|규제|시한|만료|기준금리|의무화|폐지/], ["행사", /개막|개최|전시회|엑스포|컨퍼런스|콘퍼런스|서밋|CES|GTC|언팩/],
  ["기업", /주총|주주총회|착공|준공|가동|양산|합병|분할|배당|공개매수|실적|보호예수|거래정지/], ["출시", /출시|공개|발표|출범|개시/],
];
// 증시와 먼 소식(지자체, 할인, 방송, 분양 등)
const NOISE = /할인|자동차세|납부|분양|아파트|가구 공급|무이자|영화|예능|드라마|넷플릭스|OTT|VOD|공모전|콘서트|축제|팬미팅|앨범|싱글|시즌|교육청|시청|군청|구청|[가-힣]{2,3}(시|군|구), |의회|주담대|이벤트|기획전|특가|\[포토|\[부고|\[인사|운세|날씨|토크쇼|모집|봉사|캠페인|의견 (수렴|접수)|강세 마감|약세 마감|장 마감/;
const END = "(?!\\d|간|째|차|여|연속|치|분| ?만에| ?(?:걸리|단축|이내|동안)|부터 지난)";
export function extractDate(title, t) {
  const day = String(t).slice(0, 10), y = +day.slice(0, 4), m = +day.slice(5, 7), s = String(title);
  let Y = y, Mo = m, D = 0, prec = "day", x;
  if ((x = s.match(new RegExp(`(내년|20\\d\\d년) ?(\\d{1,2})월(?: ?(\\d{1,2})일${END})?`)))) { Y = x[1] === "내년" ? y + 1 : +x[1].slice(0, 4); Mo = +x[2]; D = +(x[3] || 0); }
  else if ((x = s.match(new RegExp(`(?:내달|다음 ?달)(?: ?(\\d{1,2})일${END})?`)))) { Mo = m + 1; if (Mo > 12) { Mo = 1; Y++; } D = +(x[1] || 0); }
  else if ((x = s.match(new RegExp(`(?<!\\d)(\\d{1,2})월 ?(\\d{1,2})일${END}`)))) { Mo = +x[1]; D = +x[2]; if (Mo < m - 6) Y++; }
  else if ((x = s.match(new RegExp(`(?<![\\d.,월~-])(\\d{1,2})일${END}`)))) D = +x[1];
  else return null;
  if (Mo < 1 || Mo > 12 || D > 31) return null;
  if (!D) { prec = "month"; return `${Y}-${pad(Mo)}` > day.slice(0, 7) ? { date: `${Y}-${pad(Mo)}`, prec } : null; }
  const date = `${Y}-${pad(Mo)}-${pad(D)}`, ms = Date.parse(date);
  if (Number.isNaN(ms) || iso(new Date(ms)) !== date || date <= day) return null;
  return { date, prec };
}
export function newsEvent(a) {
  if (!a?.title || !a.t || NOISE.test(a.title)) return null;
  const kind = KINDS.find(([, re]) => re.test(a.title))?.[0], d = kind && extractDate(a.title, a.t);
  return d ? { ...d, kind, title: a.title, url: a.url, from: a.src || "", first: String(a.t).slice(0, 10), last: String(a.t).slice(0, 10), n: 1, st: "후보" } : null;
}
// 같은 날짜, 비슷한 제목 = 같은 일정(n 늘림). 비슷한 제목인데 날짜가 다르면 moved 에 남겨 사람이 봄
export function addNews(ledger, articles) {
  const L = ledger.items, urls = new Set(L.flatMap((e) => [e.url, ...(e.more || [])]));
  for (const a of [...articles].sort((p, q) => String(p.t).localeCompare(String(q.t)))) {
    if (urls.has(a.url)) continue;
    const e = newsEvent(a);
    if (!e) continue;
    urls.add(a.url);
    const near = L.filter((o) => o.kind === e.kind && o.prec === e.prec && similar(o.title, e.title) >= (o.date === e.date ? 0.34 : 0.6));
    const same = near.find((o) => o.date === e.date);
    if (same) { same.n++; if (e.last > same.last) same.last = e.last; (same.more ||= []).push(e.url); if (same.more.length > 5) same.more.pop(); continue; }
    if (near.length) e.moved = near.slice(0, 3).map((o) => o.date);
    L.push(e);
  }
  L.sort((p, q) => p.date.localeCompare(q.date) || q.n - p.n);
  return ledger;
}

// ── 공식 달력과 대조 (달력 파일을 주는 곳만: 美 노동통계국, 경제분석국) ──
export function parseIcs(text) {
  return String(text).replace(/\r?\n[ \t]/g, "").split("BEGIN:VEVENT").slice(1).map((v) => {
    const d = (v.match(/^DTSTART[^:\n]*:(\d{4})(\d{2})(\d{2})/m) || []).slice(1), s = (v.match(/^SUMMARY[^:\n]*:(.*)$/m) || [])[1] || "";
    return { date: d.join("-"), title: s.trim() };
  }).filter((e) => e.date);
}
export const CHECKS = [
  { name: "美 노동통계국", url: "https://www.bls.gov/schedule/news_release/bls.ics", map: { "us-jobs": /^Employment Situation( for|$)/i, "us-cpi": /^Consumer Price Index/i, "us-ppi": /^Producer Price Index/i, "us-jolts": /^Job Openings/i } },
  { name: "美 경제분석국", url: "https://www.bea.gov/news/schedule/ics/online-calendar-subscription.ics", map: { "us-pce": /^Personal Income and Outlays/i, "us-gdp": /^GDP \((Advance|Second|Third)/i } },
];
export function diffOfficial(cfg, id, dates, today) {
  const mine = cfg.series.find((s) => s.id === id).dates.map((d) => d[0]), last = dates.at(-1) || "";
  return { gone: mine.filter((d) => d >= today && d <= last && !dates.includes(d)), fresh: dates.filter((d) => d >= today && !mine.includes(d)) };
}
async function check() {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "tools/eventcal/official.json"), "utf8")), today = iso(new Date());
  let bad = 0;
  for (const c of CHECKS) {
    try {
      const r = await fetch(c.url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; calendar-check)" }, signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const ev = parseIcs(await r.text());
      if (!ev.length) throw new Error("일정이 하나도 없음");
      for (const [id, re] of Object.entries(c.map)) {
        const dates = [...new Set(ev.filter((e) => re.test(e.title)).map((e) => e.date))].sort(), d = diffOfficial(cfg, id, dates, today);
        console.log(`${c.name} ${id}: 받은 날짜 ${dates.length}개, 없어진 날 ${d.gone.join(" ") || "없음"}, 새 날 ${d.fresh.join(" ") || "없음"}`);
        if (!dates.length || d.gone.length || d.fresh.length) bad++;
      }
    } catch (e) { bad++; console.log(`${c.name}: 못 받음 (${e.message})`); }
  }
  console.log(bad ? `::warning::주요일정 공식 달력 대조에서 볼 것 ${bad}건` : "공식 달력과 모두 같음");
}

function news(dir) {
  const file = path.join(dir, "dates/ledger.json"), old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { items: [], done: "" };
  const logs = fs.readdirSync(path.join(dir, "log")).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f) && f.slice(0, 10) >= old.done).sort();
  const before = old.items.length;
  for (const f of logs) { addNews(old, JSON.parse(fs.readFileSync(path.join(dir, "log", f), "utf8")).live || []); old.done = f.slice(0, 10); }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `{"done":${JSON.stringify(old.done)},"items":[\n${old.items.map((e) => JSON.stringify(e)).join(",\n")}\n]}\n`);
  console.log(`앞날 일정 후보 ${before} → ${old.items.length}건 (기록 ${logs.length}일 치 읽음)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, arg] = process.argv.slice(2);
  if (cmd === "build") {
    const text = render(fs.readFileSync(EVENTS_FILE, "utf8"), allAuto()), list = loadEvents(text), bad = problems(list);
    if (bad.length) { console.error(bad.join("\n")); process.exit(1); }
    fs.writeFileSync(EVENTS_FILE, text);
    console.log(`일정 ${list.length}건 (자동 ${list.filter((e) => e.src).length}건)`);
  } else if (cmd === "check") await check();
  else if (cmd === "news" && arg) news(arg);
  else { console.error("쓰는 법: build | check | news <폴더>"); process.exit(1); }
}
