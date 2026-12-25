// 미장노트 회사 소개 말풍선(12-10 사용자 "잡주는 티커도 뭔 기업인지도 모르니, 누르면 짧고 굵게 요약해서 말풍선")
//  키움 조회순위·등락률·특징 종목에 나온 티커 중 소개가 없는 것만 SEC 공시(사업보고서)로 채움 → market-data 브랜치 us-desc.json
//  { at, d: { 티커: { n 영문 이름, c 나라, k 섹터, mc 시총(백만달러), en 영어 소개 첫 문장, ko 한글 한 줄(있으면), at } } }
//  12-25 사용자 "유료전환 이후에도 유지 가능한 화면으로": 나스닥 회사 소개와 stockanalysis PER을 안 쓰고 SEC 공시로 바꿈(secinfo.mjs). src "sec" = 새 방식으로 만든 것
//  ko: ANTHROPIC_API_KEY 가 있으면 Claude 로 한 줄 요약(한 번 만든 건 다시 안 만듦). 없으면 화면이 기본 정보 + 영어 첫 문장
import { indKo } from "./usmarket.mjs";
import { askJson } from "./claude.mjs";
import { secProfile, secFacts, ratios } from "./secinfo.mjs";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const MAX_NEW = 6; // 한 번 실행에 새로 받는 회사 수(사업보고서가 커서 조금씩)
const BUDGET = 80e3; // 한 번 실행에 쓰는 시간(워크플로 제한 120초 안에)
const KEEP = 1500;

const COUNTRY_KO = {
  "united states": "미국", usa: "미국", china: "중국", "hong kong": "홍콩", taiwan: "대만", japan: "일본", "south korea": "한국", korea: "한국",
  israel: "이스라엘", canada: "캐나다", "united kingdom": "영국", uk: "영국", switzerland: "스위스", singapore: "싱가포르", "korea, republic of": "한국", germany: "독일",
  france: "프랑스", netherlands: "네덜란드", ireland: "아일랜드", "cayman islands": "케이맨제도", bermuda: "버뮤다", australia: "호주",
  india: "인도", brazil: "브라질", argentina: "아르헨티나", mexico: "멕시코", sweden: "스웨덴", denmark: "덴마크", norway: "노르웨이",
  finland: "핀란드", belgium: "벨기에", luxembourg: "룩셈부르크", greece: "그리스", malaysia: "말레이시아", "british virgin islands": "영국령 버진아일랜드",
  cyprus: "키프로스", italy: "이탈리아", spain: "스페인", indonesia: "인도네시아", thailand: "태국", vietnam: "베트남", philippines: "필리핀", "south africa": "남아공",
};
const countryKo = (s) => { const t = String(s || "").trim().toLowerCase(); return COUNTRY_KO[t] || (t ? s.trim() : ""); };
const firstSentence = (s) => { const t = String(s || "").replace(/\s+/g, " ").trim(); const m = t.match(/^.{20,260}?[.!?](\s|$)/); return (m ? m[0] : t.slice(0, 220)).trim(); };

// SEC 업종 이름은 나스닥과 달라 자주 틀리는 것만 따로, 나머지는 indKo
const SIC_KO = [[/communications equipment/i, "통신장비"], [/computer programming|data processing/i, "소프트웨어"], [/electronic computers/i, "컴퓨터·하드웨어"], [/electric.*services/i, "전력·유틸리티"], [/finance services/i, "금융서비스"]];
export const sicKo = (sic) => SIC_KO.find(([re]) => re.test(sic || ""))?.[1] || indKo("", sic) || "";

async function profile(sym, cik) {
  const p = await secProfile(sym, cik);
  if (!p) return null;
  return { n: p.n, c: countryKo(p.c), k: sicKo(p.sic), cik: p.cik, en: firstSentence(p.full), src: "sec", ads: p.ads ? 1 : 0, _full: p.full };
}

// 밸류에이션(12-18 사용자 "PE랑 PBR PSR까지 나오면 대박"): SEC 공시의 최근 12개월 순이익, 매출, 자본 ÷ 지금 시총. 하루 한 번, 화면에 나온 티커만
//  적자, 해외 기업(20-F), ADS면 빈칸. 주가는 지금 야후, 유료로 열 때 시세 업체 값으로 바꿀 자리
const VAL_MAX = 15, VAL_AGE = 20 * 36e5;
async function price(sym) {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym.replace(".", "-"))}?range=1d&interval=1d`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`주가 HTTP ${r.status}`);
  return (await r.json())?.chart?.result?.[0]?.meta?.regularMarketPrice || null;
}
const NOVAL = { pe: null, pb: null, ps: null };
// old = 전에 알던 시총(백만 달러). 세 배 넘게 다르면 주식 수 기준이 다른 것이라 안 씀
export function pickVal(f, px, o = {}) {
  const v = o.ads ? null : ratios(f, px);
  return !v || (o.mc && (v.mc / o.mc > 3 || o.mc / v.mc > 3)) ? { ...NOVAL } : v;
}

// Claude 한 줄 요약: 여러 회사를 한 번에, 티커 → 한글 한 줄(40자 안팎)
async function koLines(items) {
  if (!items.length) return {};
  const list = items.map((x) => `[${x.s}] ${x.n}\n${x._full}`).join("\n\n");
  const j = await askJson("미장 소개", "미국 상장사 소개를 한국 개인 투자자용으로 아주 짧게 요약한다. 회사마다 한국어 한 줄(35자 안팎): 무엇을 만들거나 파는 회사인지 + 가장 눈에 띄는 특징. 투자 의견, 주가 전망, 과장 표현은 쓰지 않는다. 가운뎃점(·)을 쓰지 않는다. 결과는 JSON 객체 하나만: {\"티커\": \"한 줄\"}.", list, 4000);
  const out = {};
  for (const x of items) { const t = typeof j?.[x.s] === "string" ? j[x.s].replace(/\s*·\s*/g, ", ").replace(/\s+/g, " ").trim() : ""; if (t) out[x.s] = t.slice(0, 80); }
  return out;
}

// prev: 지난 us-desc.json, want: 화면에 나오는 티커들(ETF 제외)
export async function usDesc(prev, want, now = Date.now()) {
  const t0 = Date.now(), late = () => Date.now() - t0 > BUDGET;
  const d = { ...(prev?.d || {}) };
  const need = [...new Set(want)].filter((s) => s && /^[A-Z][A-Z0-9.]{0,6}$/.test(s) && (!(d[s]?.src === "sec" || d[s]?.miss) || (d[s].miss && now - d[s].at > 7 * 864e5))).slice(0, MAX_NEW);
  for (const [s, v] of Object.entries(d)) if (/·/.test(v?.ko || "")) d[s] = { ...v, ko: v.ko.replace(/\s*·\s*/g, ", ") }; // 가운뎃점은 화면에 안 씀(이미 쌓인 것도)
  const got = [];
  for (const s of need) {
    if (late()) break;
    try { const p = await profile(s, d[s]?.cik); if (p) got.push({ s, ...p }); else d[s] = { ...(d[s] || {}), miss: 1, at: now }; }
    catch (e) { console.warn(`[미장 소개] ${s}: ${e.message}`); }
  }
  // 한글 요약: 이번에 받은 것 + 예전에 영어만 있던 것(키를 나중에 넣은 경우) 조금씩
  const old = Object.entries(d).filter(([, v]) => v.en && !v.ko && (v.kt || 0) < 2).slice(0, MAX_NEW - got.length).map(([s, v]) => ({ s, n: v.n, _full: v.en }));
  const ko = await koLines([...got, ...old]);
  for (const { s, _full, ...v } of got) { const o = { ...(d[s] || {}) }; delete o.miss; d[s] = { ...o, ...v, n: o.n || v.n, k: o.k || v.k || "", c: v.c || o.c || "", ...(ko[s] ? { ko: ko[s] } : {}), ...(v.ads ? NOVAL : {}), at: now }; } // 한글 요약이 실패하면 전에 있던 한 줄 유지
  const gotAny = Object.keys(ko).length > 0; // 12-12 비용: 응답이 왔는데도 빠진 회사는 2번까지만 다시
  for (const x of old) if (ko[x.s]) d[x.s] = { ...d[x.s], ko: ko[x.s] }; else if (gotAny) d[x.s] = { ...d[x.s], kt: (d[x.s].kt || 0) + 1 };
  for (const x of got) if (!ko[x.s] && gotAny && d[x.s]) d[x.s].kt = 1;
  // 밸류에이션: 화면 티커 중 하루 넘은 것만(소개가 없는 회사도 따로 담음)
  let vN = 0;
  for (const s of [...new Set(want)].filter((s) => s && /^[A-Z][A-Z0-9.]{0,6}$/.test(s) && !(d[s]?.vs === "sec" && d[s].vt && now - d[s].vt < VAL_AGE)).slice(0, VAL_MAX)) {
    if (late()) break;
    try { const f = await secFacts(s, d[s]?.cik), v = pickVal(f, f?.sh ? await price(s) : null, d[s]); d[s] = { ...(d[s] || {}), ...v, vt: now, vs: "sec" }; vN++; }
    catch (e) { console.warn(`[미장 밸류] ${s}: ${e.message}`); d[s] = { ...(d[s] || {}), vt: now - VAL_AGE + 6 * 36e5, vs: "sec" }; } // 실패하면 6시간 뒤 다시
  }
  if (vN) console.log(`[미장 밸류] ${vN}개 PER/PBR/PSR`);
  const ks = Object.keys(d);
  const keep = ks.length > KEEP ? Object.fromEntries(ks.slice(-KEEP).map((k) => [k, d[k]])) : d;
  return { at: now, d: keep, changed: got.length > 0 || Object.keys(ko).length > 0 || vN > 0 };
}

// 단독 실행: node tools/usdesc.mjs <out.json> <old.json> <us-view.json> <us-gain.json> <market.json>
if (import.meta.url === `file://${process.argv[1]}`) {
  const fs = await import("node:fs");
  const rd = (p) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return {}; } };
  const [out, oldP, ...srcs] = process.argv.slice(2);
  const want = [];
  for (const p of srcs) {
    const j = rd(p);
    for (const r of j.rows || []) if (r[1] && !/ETF|ETN/i.test(`${r[2] || ""} ${r[3] || ""}`)) want.push(r[1]);
    const U = j.us || {};
    for (const V of [U, U.live || {}]) { for (const g of V.gn || []) want.push(g[0]); for (const x of V.stk || []) want.push(x.s); for (const x of V.mv || []) want.push(Array.isArray(x) ? x[0] : x.s); }
  }
  const res = await usDesc(rd(oldP), want);
  const { changed, ...body } = res;
  fs.writeFileSync(out, JSON.stringify(body));
  console.log(`[미장 소개] 티커 ${new Set(want).size}개, 소개 ${Object.keys(body.d).length}개${changed ? " (새로 채움)" : ""}`);
  process.exit(changed ? 0 : 3); // 3 = 바뀐 것 없음(업로드 생략)
}
