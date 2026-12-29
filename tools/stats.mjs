// 매일 지표 쌓기(지원서용, 12-07): GoatCounter API(읽기 전용 토큰 GOATCOUNTER_TOKEN)에서 하루치를 읽어 CSV 한 줄로.
//   node tools/stats.mjs [YYYY-MM-DD ...]   날짜를 안 주면 어제(한국시간) + 빠진 날 채우기
//   OUT=경로 (기본 stats/daily.csv)
// 숫자는 진짜 사람 기준: dau = 홈('/') 방문(이벤트 제외). 이벤트(seen-·stay-·visit-)는 따로 칸으로.
import fs from "node:fs";
import path from "node:path";
import { topOf } from "./statstop.mjs";

const SITE = process.env.GOATCOUNTER_SITE || "https://donsan.goatcounter.com";
const TOKEN = process.env.GOATCOUNTER_TOKEN;
const OUT = process.env.OUT || "stats/daily.csv";
const START = "2026-12-01"; // 측정 시작
if (!TOKEN) { console.error("GOATCOUNTER_TOKEN 없음"); process.exit(1); }

const COLS = [
  "date", "dau", "trend", "disclosure",
  "ref_threads", "ref_x", "ref_pwa", "ref_kakao", "ref_telegram", "ref_insta", "ref_tiktok", "ref_search", "ref_unknown", "ref_other",
  "visit_new", "visit_ret", "ret_1d", "ret_7d", "ret_30d", "week_first", "month_first",
  "tab_brief", "tab_index", "tab_news", "tab_leaders", "tab_events",
  "stay_brief_60s", "stay_brief_3m", "stay_index_60s", "stay_news_60s", "stay_leaders_60s", "stay_events_60s",
  "telegram_click", "share_click", "install_click",
  "us", "nudge_show", "nudge_open",
  "cast_play", "cast_q1", "cast_half", "cast_q3", "cast_end",
  "ref_pwa_us", // 미장노트(/us)로 열린 설치앱 방문(12-18~, 밤 22~7시 자동 미장도 여기)
];

async function api(p, q) {
  const u = new URL(SITE + "/api/v0" + p);
  Object.entries(q || {}).forEach(([k, v]) => u.searchParams.set(k, v));
  for (let i = 0; i < 4; i++) {
    await new Promise((s) => setTimeout(s, 1100)); // 사이트 API는 짧은 간격이면 429
    const r = await fetch(u, { headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" } });
    if (r.status === 429) { await new Promise((s) => setTimeout(s, 3000 * (i + 1))); continue; }
    if (!r.ok) throw new Error(`${p}?${u.searchParams} ${r.status} ${await r.text()}`);
    return r.json();
  }
  throw new Error(p + " 429 계속");
}

const REF = [
  ["ref_threads", /threads/i], ["ref_x", /^(x|t\.co|twitter)/i], ["ref_pwa", /^pwa$/i], ["ref_kakao", /kakao/i],
  ["ref_telegram", /telegram|t\.me/i], ["ref_insta", /insta|^ig_/i], ["ref_tiktok", /tiktok/i],
  ["ref_search", /google|naver|daum|bing/i], ["ref_unknown", /^\(?unknown\)?$/i],
];

async function day(d) {
  const q = { start: d + "T00:00:00Z", end: d + "T23:59:59Z", daily: "true", limit: "100" };
  // 사이트 시간대(한국시간)로 하루를 자르도록 start/end를 KST로 맞춤
  q.start = new Date(Date.parse(d + "T00:00:00+09:00")).toISOString();
  q.end = new Date(Date.parse(d + "T23:59:59+09:00")).toISOString();
  const hits = [];
  let excl = [];
  for (let i = 0; i < 10; i++) {
    let j;
    try { j = await api("/stats/hits", excl.length ? { ...q, exclude_paths: excl.join(",") } : q); }
    catch (e) { if (i < 3) throw e; console.log(`${d} ${i + 1}쪽부터 못 받음(많이 센 순서라 뒤쪽 적은 것만 빠짐):`, String(e.message).slice(-120)); break; } // 12-29 종목·테마 이름이 늘어 주소가 너무 길어질 때 전체가 실패하지 않게
    hits.push(...j.hits);
    if (!j.more || !j.hits.length) break;
    excl = hits.map((h) => h.path_id);
  }
  const by = Object.fromEntries(hits.map((h) => [h.path, h]));
  const c = (p) => by[p]?.count || 0;
  const row = Object.fromEntries(COLS.map((k) => [k, 0]));
  row.date = d;
  row.dau = c("/");
  row.trend = c("/trend.html");
  row.disclosure = c("/disclosure.html");
  if (by["/"]) {
    const r = await api("/stats/hits/" + by["/"].path_id, { start: q.start, end: q.end, limit: "100" });
    for (const s of r.refs || []) {
      const k = (REF.find(([, re]) => re.test(s.name)) || ["ref_other"])[0];
      row[k] += s.count;
    }
  }
  // 설치앱은 미장노트('/us')로 열린 것도 따로 셈(12-18: 전엔 '/'만 세서 밤 미장으로 연 설치앱이 빠졌음)
  if (by["/us"]) {
    const r = await api("/stats/hits/" + by["/us"].path_id, { start: q.start, end: q.end, limit: "100" });
    for (const s of r.refs || []) if (/^pwa$/i.test(s.name)) row.ref_pwa_us += s.count;
  }
  Object.assign(row, {
    visit_new: c("visit-new"), visit_ret: c("visit-ret"), ret_1d: c("visit-ret-1d"), ret_7d: c("visit-ret-7d"), ret_30d: c("visit-ret-30d"),
    week_first: c("visit-week"), month_first: c("visit-month"),
    tab_brief: c("seen-tab-brief"), tab_index: c("seen-tab-index"), tab_news: c("seen-tab-news"), tab_leaders: c("seen-tab-leaders"), tab_events: c("seen-tab-events"),
    stay_brief_60s: c("stay-brief-60s"), stay_brief_3m: c("stay-brief-3m"), stay_index_60s: c("stay-index-60s"),
    stay_news_60s: c("stay-news-60s"), stay_leaders_60s: c("stay-leaders-60s"), stay_events_60s: c("stay-events-60s"),
    telegram_click: c("out-telegram") + c("out-telegram-m") + c("out-telegram-lesson") + c("out-telegram-disclosure"),
    share_click: c("click-share-lesson"), install_click: c("seen-install"),
    us: c("/us"), nudge_show: c("install-nudge"), nudge_open: c("install-nudge-open"),
    // 시황 캐스트(12-17~): 누른 사람, 25%·50%·75%·끝까지 들은 사람(회차당 1번)
    cast_play: c("audio-play"), cast_q1: c("audio-q1"), cast_half: c("audio-half"), cast_q3: c("audio-q3"), cast_end: c("audio-end"),
  });
  TOP = topOf(hits, d);
  return row;
}
let TOP = null; // 마지막으로 받은 날의 많이 본 곳·누른 것(12-29). statsmsg.mjs 가 텔레에 붙임

const kstToday = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const yest = new Date(Date.parse(kstToday) - 864e5).toISOString().slice(0, 10);
let rows = [];
if (fs.existsSync(OUT)) {
  const [head, ...lines] = fs.readFileSync(OUT, "utf8").trim().split("\n");
  const hs = head.split(",");
  rows = lines.filter(Boolean).map((l) => Object.fromEntries(l.split(",").map((v, i) => [hs[i], v])));
}
const have = new Set(rows.map((r) => r.date));
let want = process.argv.slice(2);
if (!want.length) for (let t = Date.parse(START); t <= Date.parse(yest); t += 864e5) { const d = new Date(t).toISOString().slice(0, 10); if (!have.has(d)) want.push(d); }
for (const d of want) {
  const r = await day(d);
  rows = rows.filter((x) => x.date !== d).concat(r);
  console.log(d, "dau", r.dau, "new", r.visit_new, "ret", r.visit_ret);
}
rows.sort((a, b) => a.date.localeCompare(b.date));
fs.mkdirSync(path.dirname(OUT), { recursive: true });
if (TOP) fs.writeFileSync(path.join(path.dirname(OUT), "top.json"), JSON.stringify(TOP));
fs.writeFileSync(OUT, [COLS.join(","), ...rows.map((r) => COLS.map((k) => r[k] ?? "").join(","))].join("\n") + "\n");
