// 텔방 구독자 수 매일 쌓기(01-02, 사용자 "구독자 매일 체크해"): 우리 채널(@donsan4) 구독자 수를 읽어 날짜별 한 줄로.
//   지원사업 면접 때 '텔방이 이만큼 컸다' 그래프에 쓸 자료. 지나간 날 숫자는 다시 못 구해서 매일 남김.
//   node tools/tgsubs.mjs      OUT=경로(기본 stats/tgsubs.csv), TG_CHANNEL(기본 donsan4)
//   봇(TELEGRAM_BOT_TOKEN)의 getChatMemberCount 가 먼저, 안 되면 공개 채널 쪽. 둘 다 안 되면 그날은 비우고 끝(방문 통계는 그대로 감)
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

// 자동으로 쌓기 전에 사용자가 말했거나 화면에서 읽은 값(처음 한 번만 넣음)
export const SEED = [["2026-12-06", 85], ["2026-12-08", 150], ["2026-12-09", 371], ["2026-12-10", 413], ["2026-12-16", 500], ["2026-12-24", 646], ["2026-12-26", 663]];

// "1 234 subscribers", "663 subscribers", "구독자 1,234명" 모두 숫자만
export function parseSubs(html) {
  const m = String(html || "").match(/tgme_page_extra"[^>]*>([^<]*)</);
  if (!m || !/subscriber|구독/i.test(m[1])) return null;
  const n = Number(m[1].replace(/[^\d]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function readCsv(text) {
  return String(text || "").trim().split("\n").slice(1).filter(Boolean).map((l) => l.split(",")).map(([date, subs]) => ({ date, subs: +subs })).filter((r) => /^\d{4}-\d\d-\d\d$/.test(r.date) && r.subs > 0);
}

// 같은 날은 새 값으로 덮고 날짜순으로
export function upsert(rows, date, subs) {
  const m = new Map(rows.map((r) => [r.date, r.subs]));
  m.set(date, subs);
  return [...m].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([d, s]) => ({ date: d, subs: s }));
}

export const toCsv = (rows) => "date,subs\n" + rows.map((r) => `${r.date},${r.subs}`).join("\n") + "\n";

// 요약 한 줄: 어제 기록과 7일 전(없으면 그 전 가장 가까운 날) 기록 대비
export function subsLine(rows) {
  if (!rows.length) return null;
  const last = rows[rows.length - 1], n = (x) => Number(x).toLocaleString("ko-KR"), sg = (x) => (x >= 0 ? "+" : "") + n(x);
  const before = (days) => { const t = new Date(Date.parse(last.date + "T00:00:00Z") - days * 864e5).toISOString().slice(0, 10); return [...rows].reverse().find((r) => r.date <= t); };
  const d1 = rows.length > 1 ? rows[rows.length - 2] : null, d7 = before(7);
  const parts = [];
  if (d1) parts.push(`직전 기록 ${d1.date.slice(5).replace("-", ".")} 대비 ${sg(last.subs - d1.subs)}`);
  if (d7 && d7 !== d1) parts.push(`7일 전 대비 ${sg(last.subs - d7.subs)}`);
  return `텔방 구독자 ${n(last.subs)}명` + (parts.length ? ` (${parts.join(", ")})` : "");
}

// 우리 채널이라 봇(관리자)의 공식 API 가 먼저, 안 되면 공개 채널 쪽
async function fetchSubs(ch) {
  const BOT = process.env.TELEGRAM_BOT_TOKEN;
  if (BOT) {
    try {
      const j = await (await fetch(`https://api.telegram.org/bot${BOT}/getChatMemberCount?chat_id=@${ch}`)).json();
      if (j.ok && j.result > 0) return j.result;
      console.log("봇으로 못 읽음", j.description || "");
    } catch (e) { console.log("봇 읽기 실패", String(e.message).slice(0, 80)); }
  }
  try {
    const r = await fetch(`https://t.me/${ch}`, { headers: { "User-Agent": "Mozilla/5.0", "Accept-Language": "en" } });
    const n = parseSubs(await r.text());
    if (n) return n;
    console.log("채널 쪽에서 구독자 수를 못 찾음", r.status);
  } catch (e) { console.log("채널 쪽 읽기 실패", String(e.message).slice(0, 80)); }
  return null;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const OUT = process.env.OUT || "stats/tgsubs.csv", CH = process.env.TG_CHANNEL || "donsan4";
  let rows = []; try { rows = readCsv(fs.readFileSync(OUT, "utf8")); } catch {}
  if (!rows.length) rows = SEED.map(([date, subs]) => ({ date, subs }));
  const subs = await fetchSubs(CH);
  const today = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10); // 한국 날짜
  if (subs) rows = upsert(rows, today, subs);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, toCsv(rows));
  console.log(subs ? `구독자 수 기록함(${rows.length}줄)` : "오늘은 못 읽어 건너뜀"); // 숫자는 공개 로그에 안 찍음
}
