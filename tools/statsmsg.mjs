// 방문 통계 요약을 사용자 개인 텔레로(12-16): stats.mjs가 만든 CSV(OUT)를 읽어 어제 숫자 + 7일 평균 + 지난주 대비, CSV 파일도 같이.
//   일방문자 = 홈('/') + 미장노트('/us'). 같은 사람이 둘 다 열면 두 번 셈(대시보드와 같은 기준)
import fs from "node:fs";
import path from "node:path";
import { topLines } from "./statstop.mjs";
import { readCsv, subsLine } from "./tgsubs.mjs";

const OUT = process.env.OUT || "stats/daily.csv";
const BOT = process.env.TELEGRAM_BOT_TOKEN, CHAT = process.env.ALERT_CHAT;
if (!BOT || !CHAT) { console.error("TELEGRAM_BOT_TOKEN/ALERT_CHAT 없음"); process.exit(1); }

const [head, ...lines] = fs.readFileSync(OUT, "utf8").trim().split("\n");
const hs = head.split(",");
const rows = lines.filter(Boolean).map((l) => Object.fromEntries(l.split(",").map((v, i) => [hs[i], hs[i] === "date" ? v : +v || 0])));
if (!rows.length) throw new Error("CSV 비어 있음");
const tot = (r) => r.dau + (r.us || 0);
const last = rows[rows.length - 1];
const avg = (a) => (a.length ? Math.round(a.reduce((s, r) => s + tot(r), 0) / a.length) : 0);
const w1 = avg(rows.slice(-7)), w0 = avg(rows.slice(-14, -7));
const n = (x) => Number(x).toLocaleString("ko-KR");
const pct = w0 ? Math.round(((w1 - w0) / w0) * 100) : 0;
const day = (d) => { const t = new Date(d + "T00:00:00Z"); return `${t.getUTCMonth() + 1}.${t.getUTCDate()}(${"일월화수목금토"[t.getUTCDay()]})`; };

// 많이 본 칸·누른 것(12-29, stats.mjs 가 옆에 남긴 top.json)은 텔레에만 붙이고 공개 로그에는 안 찍음
let top = null; try { top = JSON.parse(fs.readFileSync(path.join(path.dirname(OUT), "top.json"), "utf8")); } catch {}

// 텔방 구독자 수(01-02, tgsubs.mjs 가 옆에 남긴 tgsubs.csv). 없으면 줄을 안 붙임
let tg = null; try { tg = subsLine(readCsv(fs.readFileSync(path.join(path.dirname(OUT), "tgsubs.csv"), "utf8"))); } catch {}

const text = [
  `📊 돈산 방문 ${day(last.date)}`,
  `일방문자 ${n(tot(last))}명 (국장 ${n(last.dau)}, 미장 ${n(last.us || 0)})`,
  `7일 평균 ${n(w1)}명${w0 ? ` (그 전 7일 ${n(w0)}명, ${pct >= 0 ? "+" : ""}${pct}%)` : ""}`,
  `설치앱 ${n(last.ref_pwa + (last.ref_pwa_us || 0))} (국장 ${n(last.ref_pwa)}, 미장 ${n(last.ref_pwa_us || 0)}) / 다시 온 기기 ${n(last.visit_ret)} / 처음 온 기기 ${n(last.visit_new)}`,
  `스레드 ${n(last.ref_threads)} / X ${n(last.ref_x)} / 텔레 ${n(last.ref_telegram)}`,
  ...(tg ? [tg] : []),
  `설치 안내 봄 ${n(last.nudge_show || 0)}, 방법 보기 ${n(last.nudge_open || 0)}`,
  ...(last.cast_play ? [`시황 캐스트 누름 ${n(last.cast_play)}, 25% ${n(last.cast_q1 || 0)}, 절반 ${n(last.cast_half || 0)}, 75% ${n(last.cast_q3 || 0)}, 끝까지 ${n(last.cast_end || 0)}`] : []),
].join("\n");

// 12-22: 텔레그램 연결이 잠깐 안 되면(ETIMEDOUT·ENETUNREACH) '수집 실패' 알림이 가던 것 → 연결 실패만 세 번까지 다시
const post = async (url, body, n = 3) => { for (let i = 1; ; i++) { try { return await fetch(url, { method: "POST", body }); } catch (e) { if (i >= n) throw e; await new Promise((r) => setTimeout(r, i * 5000)); } } };
const api = (m, body) => post(`https://api.telegram.org/bot${BOT}/${m}`, body).then(async (r) => { const j = await r.json(); if (!j.ok) throw new Error(m + " " + JSON.stringify(j)); return j; });
const fd = new FormData();
fd.append("chat_id", CHAT);
fd.append("caption", [text, ...topLines(top, last.date)].join("\n").slice(0, 1024)); // 텔레그램 파일 설명은 1,024자까지
fd.append("document", new Blob([fs.readFileSync(OUT)], { type: "text/csv" }), `donsan-daily-${last.date}.csv`);
await api("sendDocument", fd);
// 텔방 구독자 기록 파일도 같이(캐시가 비워져도 텔레에 사본이 남게)
try {
  const p = path.join(path.dirname(OUT), "tgsubs.csv");
  if (fs.existsSync(p)) { const f2 = new FormData(); f2.append("chat_id", CHAT); f2.append("disable_notification", "true"); f2.append("document", new Blob([fs.readFileSync(p)], { type: "text/csv" }), `donsan-tgsubs-${last.date}.csv`); await api("sendDocument", f2); }
} catch (e) { console.log("구독자 파일 보내기 실패(요약은 보냄)", String(e.message).slice(0, 80)); }
console.log(text);
