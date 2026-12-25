// 미국 기업 실적 발표 전 시장 예상치 모으기(12-25 사용자 "실적 나오기전에 예상치 가이던스를 미리 기사등등 리서치해서 뽑아서 쟁여놓고 실적만 넣으면 되잖아")
//  node tools/usest.mjs <out> <old> <us-mcap.json> <us-view.json>   종료 0 = 새로 채움, 1 = 그대로
//  언제 발표하나: SEC 지난 실적 공시(8-K 2.02) 날짜 + 52주로 어림. 어림 날짜 5일 전부터 웹 검색으로 기사에 나온 예상 매출과 조정 주당순이익을 찾음
//  서로 다른 매체 두 곳 이상이 비슷한 값(매출 2%, 주당순이익 4% 안)을 전할 때만 저장. 예상치 표를 통째로 긁지 않고 큰 회사만 기사에서 하나씩
//  us-est.json = { chk: {티커: {at, last, next}}, est: {티커: {at, rev, eps, src: [기사 주소]}}, tr: {티커: {next, n, at}} }
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { askJson } from "./claude.mjs";
import { get } from "./secinfo.mjs";
import { universe } from "./usfiling.mjs";

const DAY = 864e5, read = (f) => { try { return JSON.parse(readFileSync(f, "utf8")); } catch { return {}; } };
const CHECK = 15, ASK = 2, DAILY = 15; // 검색 한 곳에 약 4센트 → 하루 15곳까지(다른 AI 일의 하루 상한을 안 잡아먹게)

// 지난 실적 공시들 → { last 마지막 발표, next 다음 발표 어림 }. 1년 전 같은 차례의 날짜 + 52주
export function guessNext(recent) {
  const T = (recent?.form || []).map((f, i) => (f === "8-K" && /2\.02/.test(recent.items?.[i] || "") ? Date.parse(recent.acceptanceDateTime[i]) : 0)).filter(Boolean).sort((a, b) => b - a);
  if (!T.length) return null;
  const c = T.map((t) => t + 364 * DAY).filter((t) => t > T[0] + 55 * DAY && t < T[0] + 130 * DAY).sort((a, b) => a - b);
  return { last: T[0], next: c[0] || null };
}
export const due = (c, e, tr, now) => !!c?.next && now > c.next - 5 * DAY && now < c.next + 7 * DAY && !(e?.at > c.last && now - e.at < 20 * DAY)
  && !(tr?.next === c.next && (tr.n >= 3 || now - tr.at < 20 * 36e5));

const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, "").split(".").slice(-2).join("."); } catch { return ""; } };
// 매체 두 곳 이상이 tol 안에서 비슷하게 말한 값들의 가운데 값
export function agree(list, urls, tol) {
  const seen = new Map();
  for (const x of Array.isArray(list) ? list : []) if (typeof x?.v === "number" && Number.isFinite(x.v) && x.v !== 0 && urls.includes(x.url) && host(x.url) && !seen.has(host(x.url))) seen.set(host(x.url), x);
  const L = [...seen.values()];
  let best = [];
  for (const a of L) { const g = L.filter((b) => Math.abs(a.v - b.v) <= Math.abs(a.v) * tol); if (g.length > best.length) best = g; }
  if (best.length < 2) return null;
  const s = best.map((x) => x.v).sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return { v: s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2, src: best.map((x) => x.url) };
}
export const SYS = [
  "미국 상장사의 다음 분기 실적 발표를 앞두고, 웹 검색으로 기사에 나온 시장 예상치(애널리스트 평균, consensus)를 찾아 JSON으로만 답한다.",
  "아직 발표하지 않은 바로 그 분기의 예상치만. 지난 분기 예상치, 회사가 직접 낸 전망(guidance), 한 증권사나 기사 필자 혼자의 추정은 넣지 않는다.",
  "검색은 영어로 말을 바꿔 두세 번: '<회사> earnings preview analysts expect revenue EPS <발표 달>', '<회사> <분기> consensus estimate revenue'. 숫자가 보이는 매체를 셋 이상 모으려고 한다.",
  "rev: 분기 매출 예상(달러 단위 온전한 수, 예: $62.0 billion → 62000000000). eps: 조정(adjusted, non-GAAP) 희석 주당순이익 예상(달러).",
  "서로 다른 매체의 기사마다 한 줄씩, url은 검색 결과에 나온 주소 그대로. 짐작하거나 계산하지 말고 기사에 적힌 숫자만. 못 찾으면 빈 배열.",
  "date: 기사에 나온 발표 예정일(YYYY-MM-DD, 모르면 빈 글자). 이미 발표가 끝났으면 done을 true.",
  '형식: {"date":"","done":false,"rev":[{"v":0,"url":""}],"eps":[{"v":0,"url":""}]}',
].join("\n");
export async function research(sym, name, next, now = Date.now(), past = false) {
  const urls = [], day = (t) => new Date(t).toISOString().slice(0, 10);
  const j = await askJson("미장 예상치", past ? `${SYS}\n이번은 시험이다: 분기는 expectedReportAround 에 이미 발표됐다. 그 발표 직전의 예상치를 찾고 done은 false로 둔다.` : SYS, JSON.stringify({ ticker: sym, company: name, today: day(now), expectedReportAround: day(next) }), 4000, { search: 4, urls });
  if (!j) return null;
  if (process.env.USEST_DEBUG) console.log(JSON.stringify(j).slice(0, 900), urls.length);
  const rev = j.done ? null : agree(j.rev, urls, 0.02), eps = j.done ? null : agree(j.eps, urls, 0.04), date = /^\d{4}-\d\d-\d\d$/.test(j.date || "") ? Date.parse(`${j.date}T21:00:00Z`) : null;
  return { date, est: rev && rev.v > 1e6 ? { at: now, rev: Math.round(rev.v), ...(eps ? { eps: Math.round(eps.v * 100) / 100 } : {}), src: rev.src.slice(0, 3) } : null };
}

async function main(out, old, mcapF, viewF) {
  if (!process.env.ANTHROPIC_API_KEY) return 1;
  const now = Date.now(), S = { chk: {}, est: {}, tr: {}, ...read(old) }, mcap = read(mcapF), U = await universe(mcap, read(viewF));
  let ch = 0;
  const today = new Date(now).toISOString().slice(0, 10);
  if (S.day?.d !== today) S.day = { d: today, n: 0 };
  // 발표일 어림: 한 번에 15곳씩, 회사마다 5일에 한 번
  for (const [cik, s] of [...U].filter(([, s]) => !(now - S.chk[s]?.at < 5 * DAY)).slice(0, CHECK)) {
    try { const j = await get(`https://data.sec.gov/submissions/CIK${cik}.json`), g = guessNext(j.filings?.recent); S.chk[s] = { at: now, n: j.name, ...(g || {}) }; ch++; } catch (e) { console.warn(`[미장 예상치] ${s} ${e.message}`); if (/HTTP 4(03|29)/.test(e.message)) break; }
  }
  const D = [...U.values()].filter((s) => due(S.chk[s], S.est[s], S.tr[s], now)).sort((a, b) => (mcap.mc?.[b] || 0) - (mcap.mc?.[a] || 0)).slice(0, Math.min(ASK, DAILY - S.day.n)); // 큰 회사부터
  for (const s of D) {
    const c = S.chk[s], r = await research(s, c.n, c.next, now), t = S.tr[s]?.next === c.next ? S.tr[s] : { next: c.next, n: 0 };
    S.tr[s] = { ...t, n: t.n + 1, at: now }; S.day.n++; ch++;
    if (r?.est) S.est[s] = r.est;
    else if (r?.date && r.date > c.next + 5 * DAY && r.date < c.next + 40 * DAY) { S.chk[s] = { ...c, next: r.date }; } // 발표가 어림보다 늦으면 그 날짜로
    console.log(`[미장 예상치] ${s} ${r?.est ? `매출 ${(r.est.rev / 1e8).toFixed(1)}억 달러, 주당 ${r.est.eps ?? "없음"} (${r.est.src.length}곳)` : "두 곳 이상 맞는 값 없음"}`);
  }
  for (const k of Object.keys(S.est)) if (now - S.est[k].at > 40 * DAY) delete S.est[k];
  if (!ch) return 1;
  writeFileSync(out, JSON.stringify(S));
  return 0;
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main(...process.argv.slice(2, 6)).then((c) => process.exit(c), (e) => { console.warn(`[미장 예상치] ${e.message}`); process.exit(1); });
