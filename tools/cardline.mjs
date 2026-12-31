// 카드 재료 줄 거르기(12-30 로봇 카드 "CES 이후 로봇 자금 대형주 이동", 사용자 "이거아까왜틀렸는지 분석"):
//  AI가 "CES 이후 대형주로 이동 전망" 기사를 "CES 이후 이동"으로 줄여, 1월에 열릴 행사를 지난 일로 적음
import fs from "node:fs";
import vm from "node:vm";

const HEDGE = /전망|관측|예상|추정|기대|앞두|앞둔|우려|가능성|경계/;
export function readEvents() {
  const w = {}; vm.runInNewContext(fs.readFileSync(new URL("../data/events.js", import.meta.url), "utf8"), { window: w });
  return Object.values(w).filter(Array.isArray).flat().filter((e) => e?.cat === "conf" && e.date && e.title);
}
const key = (t) => t.replace(/\b20\d\d\b/g, "").trim().split(/\s+/)[0];
// 아직 안 열린 행사를 지난 일로 썼나(가장 가까운 회차로 봄. 지난 회차가 90일 안에 끝났으면 그 얘기일 수 있어 통과)
export function pastTense(w, day, events) {
  for (const k of new Set(events.map((e) => key(e.title)))) {
    if (k.length < 3) continue;
    const s = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (!new RegExp(`${s}[^,]{0,12}(이후|끝난|마친|폐막|직후|[가-힣]? 뒤(?!처))`).test(w)) continue;
    const ev = events.filter((e) => key(e.title) === k), ago = (d) => (Date.parse(day) - Date.parse(d)) / 864e5;
    if (ev.some((e) => e.date > day) && !ev.some((e) => ago(e.until || e.date) >= 0 && ago(e.until || e.date) <= 90 || (e.date <= day && (e.until || e.date) >= day))) return true;
  }
  return false;
}
// 근거 줄은 전망인데 새 줄은 일어난 일처럼 썼나
export function lostHedge(w, src) {
  if (HEDGE.test(w)) return false;
  const tok = (s) => new Set((s.match(/[가-힣A-Za-z0-9]{2,}/g) || []).map((x) => x.slice(0, 2)));
  const a = tok(w);
  return src.some((s) => s && /전망|관측|예상|추정|가능성/.test(s) && [...tok(s)].filter((x) => a.has(x)).length >= 3);
}
export const badLine = (w, day, events, src = []) => (!w ? "" : pastTense(w, day, events) ? "안 열린 행사를 지난 일로 씀" : lostHedge(w, src) ? "전망을 일어난 일로 씀" : "");
