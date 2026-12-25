// 미국 기업 실적 발표 전 시장 예상치 모으기(12-25 사용자 "실적 나오기전에 예상치 가이던스를 미리 기사등등 리서치해서 뽑아서 쟁여놓고 실적만 넣으면 되잖아")
//  node tools/usest.mjs <out> <old> <us-mcap.json> <us-view.json>   종료 0 = 새로 채움, 1 = 그대로
//  언제 발표하나: SEC 지난 실적 공시(8-K 2.02) 날짜 + 52주로 어림. 어림 날짜 5일 전부터 웹 검색으로 기사에 나온 예상 매출과 조정 주당순이익을 찾음
//  찾은 값은 매체마다 한 줄씩 모두 저장(12-25 사용자 "예상치는 여러군데 찾아서 그걸 다 리스트업하는것도방법임"). 네 곳이 모일 때까지 하루 한 번(하나도 없으면 8시간마다), 다섯 번까지 더 찾아 합침. 같은 회사도 찾을 때마다 나오는 기사가 달라서
//  예상치 표를 통째로 긁지 않고 큰 회사만 기사에서 하나씩. 화면에 쓸 값 고르기는 usfiling.mjs estView
//  us-est.json = { chk: {티커: {at, last, next}}, est: {티커: {at, list: [{u 기사 주소, v 매출, e 주당순이익}]}}, tr: {티커: {next, n, at}} }
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { askJson } from "./claude.mjs";
import { get } from "./secinfo.mjs";
import { universe, host } from "./usfiling.mjs";

const DAY = 864e5, read = (f) => { try { return JSON.parse(readFileSync(f, "utf8")); } catch { return {}; } };
const CHECK = 15, ASK = 2, DAILY = 15, ENOUGH = 4; // 검색 한 곳에 약 4센트 → 하루 15곳까지(다른 AI 일의 하루 상한을 안 잡아먹게)

// 진짜 분기 실적 발표 시각들(새것부터). 8-K 2.02 에는 테슬라 인도량, 제약사 비용 예고 같은 것도 섞여서, 분기(연간) 보고서 바로 앞의 것만.
// 보고서가 아직 안 나온 최근 발표는 1년 전 발표와 날짜가 맞으면 넣음. 보고서와 짝이 하나도 없으면 전부
export function realEarn(recent) {
  const F = recent?.form || [], T = [], P = [];
  F.forEach((f, i) => { if (f === "8-K" && /2\.02/.test(recent.items?.[i] || "")) T.push(Date.parse(recent.acceptanceDateTime[i])); else if (/^10-[QK]T?$/.test(f)) P.push(Date.parse(recent.acceptanceDateTime[i])); });
  T.sort((a, b) => b - a);
  const real = new Set();
  for (const p of P) { const t = T.find((x) => x <= p + 12 * 36e5 && p - x < 50 * DAY); if (t) real.add(t); }
  if (!real.size) return T;
  for (const t of T) if (t > Math.max(...P) && [...real].some((x) => Math.abs(t - 364 * DAY - x) < 10 * DAY)) { real.add(t); break; }
  return T.filter((t) => real.has(t));
}
// → { last 마지막 발표, next 다음 발표 어림 }. 1년 전 같은 차례의 날짜 + 52주
export function guessNext(recent) {
  const T = realEarn(recent);
  if (!T.length) return null;
  const c = T.map((t) => t + 364 * DAY).filter((t) => t > T[0] + 55 * DAY && t < T[0] + 130 * DAY).sort((a, b) => a - b);
  return { last: T[0], next: c[0] || T[0] + 91 * DAY }; // 상장 첫해나 결산 달을 바꾼 회사는 1년 전 짝이 없어 석 달 뒤로 어림(기사에서 발표일이 나오면 고침)
}
export const due = (c, e, tr, now) => !!c?.next && now > c.next - 5 * DAY && now < c.next + 7 * DAY && !(e?.at > c.last && now - e.at < 20 * DAY && e.list?.length >= ENOUGH)
  && !(tr?.next === c.next && (tr.n >= 5 || now - tr.at < (e?.at > c.last && e.list?.length ? 20 : 8) * 36e5));

// 기사만. 시세 사이트의 예상치 표 화면은 안 씀
const TABLE = /\/\/api\.|\/quote\/|\/pro\/|\/stocks?\/[^/]+(\/(earnings|forecast|estimates|analysis))?\/?$|\/earnings\/reports\/|\/\/[^/]+\/[A-Z.]{1,6}\/?$/;
// 답에서 검색 결과에 실제로 있던 주소의 값만, 매체마다 한 줄로 묶음. 앞서 모은 목록(old)과도 합침(새 값이 먼저)
export function gather(j, urls, old = []) {
  const M = new Map(), put = (u, k, v) => { const h = host(u); if (!h) return; const x = M.get(h) || { u }; if (x[k] == null) x[k] = v; M.set(h, x); };
  const ok = (x) => typeof x?.v === "number" && Number.isFinite(x.v) && urls.includes(x.url) && !TABLE.test(x.url.split(/[?#]/)[0]);
  for (const x of Array.isArray(j?.rev) ? j.rev : []) if (ok(x) && x.v > 1e6) put(x.url, "v", Math.round(x.v));
  for (const x of Array.isArray(j?.eps) ? j.eps : []) if (ok(x) && x.v !== 0 && Math.abs(x.v) < 1000) put(x.url, "e", Math.round(x.v * 100) / 100);
  for (const x of old) { const h = host(x.u); if (h && !M.has(h)) M.set(h, x); }
  return [...M.values()].slice(0, 8);
}
export const SYS = [
  "미국 상장사의 다음 분기 실적 발표를 앞두고, 웹 검색으로 기사에 나온 시장 예상치(애널리스트 평균, consensus)를 찾아 JSON으로만 답한다.",
  "아직 발표하지 않은 바로 그 분기의 예상치만. 지난 분기 예상치, 회사가 직접 낸 전망(guidance), 한 증권사나 기사 필자 혼자의 추정은 넣지 않는다. 뉴스 기사만 쓰고, 시세 사이트의 종목별 예상치 표 화면은 쓰지 않는다.",
  "검색은 영어로 말을 바꿔 두세 번: '<회사> earnings preview analysts expect revenue EPS <발표 달>', '<회사> <분기> consensus estimate revenue'. 숫자가 보이는 매체를 되도록 많이(다섯 곳까지) 모은다. 서로 값이 조금 달라도 다 적는다.",
  "rev: 분기 매출 예상(달러 단위 온전한 수, 예: $62.0 billion → 62000000000). eps: 조정(adjusted, non-GAAP) 희석 주당순이익 예상(달러).",
  "서로 다른 매체의 기사마다 한 줄씩, url은 검색 결과에 나온 주소 그대로. 짐작하거나 계산하지 말고 기사에 적힌 숫자만. 못 찾으면 빈 배열.",
  "date: 기사에 나온 발표 예정일(YYYY-MM-DD, 모르면 빈 글자). 이미 발표가 끝났으면 done을 true.",
  '형식: {"date":"","done":false,"rev":[{"v":0,"url":""}],"eps":[{"v":0,"url":""}]}',
].join("\n");
export async function research(sym, name, next, now = Date.now(), past = false) {
  const urls = [], day = (t) => new Date(t).toISOString().slice(0, 10);
  const j = await askJson("미장 예상치", past ? `${SYS}\n이번은 시험이다: 분기는 expectedReportAround 에 이미 발표됐다. 그 발표 직전의 예상치를 찾고 done은 false로 둔다.` : SYS, JSON.stringify({ ticker: sym, company: name, today: day(now), expectedReportAround: day(next) }), 4000, { search: 5, urls });
  if (!j) return null;
  if (process.env.USEST_DEBUG) console.log(JSON.stringify(j).slice(0, 900), urls.length);
  const list = j.done ? [] : gather(j, urls), date = /^\d{4}-\d\d-\d\d$/.test(j.date || "") ? Date.parse(`${j.date}T21:00:00Z`) : null;
  return { date, list };
}

async function main(out, old, mcapF, viewF) {
  if (!process.env.ANTHROPIC_API_KEY) return 1;
  const now = Date.now(), S = { chk: {}, est: {}, tr: {}, ...read(old) }, mcap = read(mcapF), U = await universe(mcap, read(viewF));
  let ch = 0;
  const today = new Date(now).toISOString().slice(0, 10);
  if (S.day?.d !== today) S.day = { d: today, n: 0 };
  // 발표일 어림: 한 번에 15곳씩, 회사마다 5일에 한 번
  for (const [cik, s] of [...U].filter(([, s]) => !(S.chk[s]?.r === 1 && now - S.chk[s].at < 5 * DAY)).slice(0, CHECK)) {
    try { const j = await get(`https://data.sec.gov/submissions/CIK${cik}.json`), g = guessNext(j.filings?.recent); const p = S.chk[s]; S.chk[s] = { at: now, r: 1, n: j.name, ...(g || {}), ...(p?.fx && p.last === g?.last ? { next: p.next, fx: 1 } : {}) }; ch++; } catch (e) { console.warn(`[미장 예상치] ${s} ${e.message}`); if (/HTTP 4(03|29)/.test(e.message)) break; }
  }
  const has = (s) => (S.est[s]?.at > S.chk[s]?.last && S.est[s].list?.length ? 1 : 0);
  const D = [...U.values()].filter((s) => due(S.chk[s], S.est[s], S.tr[s], now)).sort((a, b) => has(a) - has(b) || (mcap.mc?.[b] || 0) - (mcap.mc?.[a] || 0)).slice(0, Math.max(0, Math.min(ASK, DAILY - S.day.n))); // 아직 하나도 없는 곳, 그다음 큰 회사부터
  for (const s of D) {
    const c = S.chk[s], r = await research(s, c.n, c.next, now), t = S.tr[s]?.next === c.next ? S.tr[s] : { next: c.next, n: 0 };
    S.tr[s] = { ...t, n: t.n + 1, at: now }; S.day.n++; ch++;
    const old = S.est[s]?.at > c.last ? S.est[s].list || [] : [];
    if (r?.list.length) S.est[s] = { at: now, list: gather(null, [], [...r.list, ...old]) };
    else if (r?.date && r.date > c.next + 5 * DAY && r.date < c.next + 40 * DAY) { S.chk[s] = { ...c, next: r.date, fx: 1 }; } // 발표가 어림보다 늦으면 그 날짜로
    console.log(`[미장 예상치] ${s} ${S.est[s]?.list?.length ? S.est[s].list.map((x) => `${host(x.u)} ${x.v ? `${(x.v / 1e8).toFixed(1)}억` : ""} ${x.e ?? ""}`).join(", ") : "못 찾음"}`);
  }
  for (const k of Object.keys(S.est)) if (now - S.est[k].at > 40 * DAY) delete S.est[k];
  if (!ch) return 1;
  writeFileSync(out, JSON.stringify(S));
  return 0;
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main(...process.argv.slice(2, 6)).then((c) => process.exit(c), (e) => { console.warn(`[미장 예상치] ${e.message}`); process.exit(1); });
