// 텔레그램 채널(@donsan4) 자동 알림 — 2차 아이디어 2 (2026-12-06 사용자 '1,2,3,4,7,8 반영')
//   --content <새 content.js> <이전 content.js>  : 새 1분 시황이 올라오면 제목 + 사이트 링크 한 번
//   --events  <tgnews.json>                      : 21시대(한국 시각)에 내일 ★★★ 핵심 일정만 한 번 (없으면 안 보냄)
// 텔방 규칙 그대로: 22~07시는 무음(disable_notification), 진짜 중요한 것만, 매매 권유로 읽히는 말 안 씀.
// TELEGRAM_BOT_TOKEN·TELEGRAM_CHAT 없으면 보낼 글만 찍고 끝. TG_DRY=1 이면 늘 찍기만.
import fs from "node:fs";
import vm from "node:vm";

const KST = (t = Date.now()) => new Date(t + 9 * 3600e3);
const today = () => KST().toISOString().slice(0, 10);
const isQuiet = (now = Date.now()) => { const h = KST(now).getUTCHours(); return h >= 22 || h < 7; };
const h = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const DOW = "일월화수목금토";
const md = (d) => { const t = new Date(d + "T00:00:00Z"); return `${t.getUTCMonth() + 1}.${t.getUTCDate()}(${DOW[t.getUTCDay()]})`; };

// data/*.js 는 window.X = ... 형태 → 빈 window 에 실행해서 값만 꺼냄
export function load(file, key) {
  if (!file || !fs.existsSync(file)) return null;
  const ctx = { window: {} };
  try { vm.runInNewContext(fs.readFileSync(file, "utf8"), ctx, { timeout: 2000 }); } catch (e) { console.log("읽기 실패", file, e.message); return null; }
  return ctx.window[key] ?? null;
}

async function send(text) {
  const token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT;
  if (!token || !chat || process.env.TG_DRY === "1") { console.log("[보내지 않음 — 미리보기]\n" + text); return false; }
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chat, text, parse_mode: "HTML", disable_web_page_preview: false, disable_notification: isQuiet() || undefined }),
    signal: AbortSignal.timeout(20000),
  });
  const j = await res.json();
  if (!j.ok) throw new Error(`텔레그램 실패 ${j.error_code} ${j.description}`);
  return true;
}

// 새 1분 시황: 오늘까지 날짜 중 가장 최근 회차가 이전 content.js 에 없던 것일 때만
export function contentMsg(now, old) {
  const k = today();
  const key = (c) => `${c.date}|${c.label}`;
  const latest = (now || []).filter((c) => c.date <= k).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!latest) return null;
  if ((old || []).some((c) => key(c) === key(latest))) return null;
  // 사흘 넘게 지난 회차를 뒤늦게 넣은 건 알리지 않음
  if ((Date.parse(k) - Date.parse(latest.date)) / 864e5 > 3) return null;
  return `📮 <b>1분 시황 올라왔어요</b> · ${h(latest.label)}\n${h(latest.title || "")}\n\n카드뉴스·1분 영상 👉 https://donsan.kr/?ref=tg&d=${String(latest.date).replace(/-/g, "").slice(2)}${/장후/.test(latest.label || "") ? "p" : "a"}`;
}

// 내일 핵심 일정: hot(★★★) 이고 그날 시작하는 일정만. FOMC·TSMC·CPI 는 hot 안 적어도 핵심(app.js 와 같은 규칙), hot:false 면 뺌
const CORE_RE = /FOMC|TSMC|CPI/i;
export function eventsMsg(events, tomorrow) {
  const evs = (events || []).filter((e) => e.date === tomorrow && (e.hot === true || (e.hot !== false && CORE_RE.test(e.title || ""))));
  if (!evs.length) return null;
  return `📅 <b>내일 ${md(tomorrow)} 핵심 일정</b>\n${evs.map((e) => `· ${h(e.title)}${e.time ? ` (${h(e.time)})` : ""}`).join("\n")}\n\n전체 일정 👉 https://donsan.kr/?ref=tg#events/${tomorrow}`;
}

async function main() {
  const [mode, a, b] = process.argv.slice(2);
  if (mode === "--content") {
    const msg = contentMsg(load(a, "CONTENT"), load(b, "CONTENT"));
    if (!msg) { console.log("새 1분 시황 없음 — 안 보냄"); return; }
    await send(msg); console.log("1분 시황 알림 처리");
  } else if (mode === "--events") {
    // a = tgnews.json(보낸 날짜 기록 evSent), b = events.js
    const hr = KST().getUTCHours();
    if (hr !== 21 && process.env.TG_FORCE !== "1") return;
    let st = {}; try { st = JSON.parse(fs.readFileSync(a, "utf8")); } catch {}
    const d = today();
    if (st.evSent === d) return;
    const t = KST(); t.setUTCDate(t.getUTCDate() + 1);
    const msg = eventsMsg(load(b, "EVENTS"), t.toISOString().slice(0, 10));
    st.evSent = d;
    if (msg) { await send(msg); console.log("내일 핵심 일정 알림 처리"); } else console.log("내일 핵심 일정 없음 — 안 보냄");
    fs.writeFileSync(a, JSON.stringify(st));
  } else console.log("사용법: --content 새 옛 | --events tgnews.json events.js");
}

if (import.meta.url === `file://${process.argv[1]}`) await main().catch((e) => { console.log(e.message); process.exitCode = 0; });
