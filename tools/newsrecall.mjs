/* 매니저 장전 목록 vs 자동 당일뉴스 겹침 재기
 *
 *   node tools/newsrecall.mjs <목록.txt> <news-log 폴더>
 *
 * 목록.txt = 사용자가 모아 준 형식 그대로: 날짜 줄(12/4) 다음에 제목 줄 + 주소 줄이 이어짐.
 * news-log 폴더의 log/YYYY-MM-DD.json 에서 shown(화면에 올린 자동 기사)·live(그날 후보 전체)와 비교해
 * 날짜마다 "화면에 있었나 / 후보에는 있었나 / 아예 못 모았나"를 셉니다. 같은 소식이면 언론사가 달라도 맞힌 걸로 셈.
 * 2026-12-06 첫 점검(지니어스g 11/30~12/4·혼마 11/30~12/2): 고치기 전 화면 겹침 1~8%.
 */
import fs from "node:fs";
import path from "node:path";
import { similar } from "./autonews.mjs";
import { sameEvent } from "./tgnews.mjs";

const clean = (t) => String(t || "").replace(/https?:\S+/g, "").replace(/^\s*(단독|속보)\s*\]?\s*/, "[$1] ").replace(/\.\.\.$|…$/, "").trim();
const normU = (u) => { try { const x = new URL(u); return (x.hostname.replace(/^(www|m)\./, "") + x.pathname.replace(/\/$/, "") + (x.searchParams.get("idxno") || x.searchParams.get("no") || x.searchParams.get("newsId") || "")).toLowerCase(); } catch { return u; } };
const NY = /뉴욕증시|美증시 마감|나스닥.*마감|마감.*나스닥/;
export const sameStory = (a, b) => normU(a.url) === normU(b.url) || similar(clean(a.title), clean(b.title)) >= 0.5 ||
  (sameEvent(clean(a.title), clean(b.title)) && similar(clean(a.title), clean(b.title)) >= 0.3) || (NY.test(a.title) && NY.test(b.title));

export function parseList(text, year = new Date().getFullYear()) {
  const out = {}; let day = null, pend = [];
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.replace(/[​﻿]/g, "").trim();
    if (!l) continue;
    const m = l.match(/^(\d{1,2})\/(\d{1,2})$/);
    if (m) { day = `${year}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`; pend = []; continue; }
    if (/^https?:\/\//.test(l) && day) { const it = { title: clean(pend.at(-1) || ""), url: l.split(/\s/)[0] }; pend = []; if (it.title && !(out[day] ||= []).some((x) => sameStory(x, it))) out[day].push(it); continue; }
    if (!/^\[코스피200/.test(l)) pend.push(l);
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [file, logDir] = process.argv.slice(2);
  if (!file || !logDir) { console.log("사용법: node tools/newsrecall.mjs <목록.txt> <news-log 폴더>"); process.exit(1); }
  const list = parseList(fs.readFileSync(file, "utf8"));
  let T = [0, 0, 0];
  for (const [day, items] of Object.entries(list).sort()) {
    let log = null; try { log = JSON.parse(fs.readFileSync(path.join(logDir, "log", `${day}.json`), "utf8")); } catch {}
    if (!log) { console.log(`${day}: 기록 없음 (${items.length}건)`); continue; }
    const shown = log.shown || [], pool = [...(log.live || []), ...(log.themes || []).flatMap((t) => t.candidates)];
    let s = 0, p = 0;
    const miss = [];
    for (const x of items) { if (shown.some((y) => sameStory(y, x))) s++; else if (pool.some((y) => sameStory(y, x))) p++; else miss.push(x.title); }
    T = [T[0] + items.length, T[1] + s, T[2] + p];
    console.log(`${day}: 목록 ${items.length}건 → 화면 ${s} · 후보에만 ${p} · 못 모음 ${miss.length}`);
    for (const t of miss) console.log("   못 모음:", t.slice(0, 70));
  }
  if (T[0]) console.log(`합계: 화면 ${(T[1] / T[0] * 100).toFixed(0)}% · 후보까지 ${((T[1] + T[2]) / T[0] * 100).toFixed(0)}%`);
}
