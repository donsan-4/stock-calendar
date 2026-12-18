// 미장노트 회사 소개 말풍선(12-10 사용자 "잡주는 티커도 뭔 기업인지도 모르니, 누르면 짧고 굵게 요약해서 말풍선")
//  키움 조회순위·등락률·특징 종목에 나온 티커 중 소개가 없는 것만 나스닥 회사 정보로 채움 → market-data 브랜치 us-desc.json
//  { at, d: { 티커: { n 영문 이름, c 나라, k 섹터, mc 시총(백만달러), en 영어 소개 첫 문장, ko 한글 한 줄(있으면), at } } }
//  ko: ANTHROPIC_API_KEY 가 있으면 Claude 로 한 줄 요약(한 번 만든 건 다시 안 만듦). 없으면 화면이 기본 정보 + 영어 첫 문장
import { indKo } from "./usmarket.mjs";
import { askJson } from "./claude.mjs";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const NQ = { "User-Agent": UA, Accept: "application/json", Origin: "https://www.nasdaq.com", Referer: "https://www.nasdaq.com/" };
const MAX_NEW = 12; // 한 번 실행에 새로 받는 회사 수(나스닥에 부담 안 가게)
const KEEP = 1500;

const COUNTRY_KO = {
  "united states": "미국", usa: "미국", china: "중국", "hong kong": "홍콩", taiwan: "대만", japan: "일본", "south korea": "한국", korea: "한국",
  israel: "이스라엘", canada: "캐나다", "united kingdom": "영국", uk: "영국", switzerland: "스위스", singapore: "싱가포르", germany: "독일",
  france: "프랑스", netherlands: "네덜란드", ireland: "아일랜드", "cayman islands": "케이맨제도", bermuda: "버뮤다", australia: "호주",
  india: "인도", brazil: "브라질", argentina: "아르헨티나", mexico: "멕시코", sweden: "스웨덴", denmark: "덴마크", norway: "노르웨이",
  finland: "핀란드", belgium: "벨기에", luxembourg: "룩셈부르크", greece: "그리스", malaysia: "말레이시아", "british virgin islands": "영국령 버진아일랜드",
  cyprus: "키프로스", italy: "이탈리아", spain: "스페인", indonesia: "인도네시아", thailand: "태국", vietnam: "베트남", philippines: "필리핀", "south africa": "남아공",
};
const countryKo = (s) => { const t = String(s || "").trim().toLowerCase(); return COUNTRY_KO[t] || (t ? s.trim() : ""); };
const firstSentence = (s) => { const t = String(s || "").replace(/\s+/g, " ").trim(); const m = t.match(/^.{20,260}?[.!?](\s|$)/); return (m ? m[0] : t.slice(0, 220)).trim(); };
const num = (x) => { const v = +String(x ?? "").replace(/[$,%\s]/g, ""); return Number.isFinite(v) ? v : null; };

async function getJson(url) {
  const r = await fetch(url, { headers: NQ, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

// 나스닥 회사 정보: 소개·섹터·업종·주소(나라) + 요약 시세(시총)
async function nasdaqProfile(sym) {
  const p = (await getJson(`https://api.nasdaq.com/api/company/${encodeURIComponent(sym)}/company-profile`))?.data || {};
  const v = (k) => p?.[k]?.value ?? "";
  const desc = v("CompanyDescription");
  if (!desc) return null;
  const addr = String(v("Address") || "").split(/,|\n/).map((x) => x.trim()).filter(Boolean);
  let mc = null;
  try {
    const s = (await getJson(`https://api.nasdaq.com/api/quote/${encodeURIComponent(sym)}/summary?assetclass=stocks`))?.data?.summaryData || {};
    mc = num(s.MarketCap?.value);
  } catch { /* 시총 없어도 됨 */ }
  return {
    n: String(v("CompanyName") || sym).slice(0, 60),
    c: countryKo(v("Country") || addr.at(-1) || ""),
    k: indKo(sym, v("Industry"), v("Sector")) || "",
    ...(mc ? { mc: Math.round(mc / 1e6) } : {}),
    en: firstSentence(desc),
    _full: String(desc).slice(0, 1500),
  };
}

// 밸류에이션(12-18 사용자 "PE랑 PBR PSR까지 나오면 대박"): stockanalysis.com 종목 통계 페이지의 PE Ratio, PB Ratio, PS Ratio(지난 12개월 기준)
//  하루 한 번, 화면에 나온 티커만. 적자 등으로 값이 없으면 빈칸
const VAL_MAX = 15, VAL_AGE = 20 * 36e5;
async function valuation(sym) {
  const r = await fetch(`https://stockanalysis.com/stocks/${sym.toLowerCase()}/statistics/`, { headers: { "User-Agent": UA, Accept: "text/html" }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const t = (await r.text()).replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
  const pick = (lb) => { const m = new RegExp(`\\b${lb}\\s+(-?[\\d,]+\\.?\\d*|n/a)`, "i").exec(t); const v = m && m[1] !== "n/a" ? +m[1].replace(/,/g, "") : null; return Number.isFinite(v) ? v : null; };
  const v = { pe: pick("PE Ratio"), pb: pick("PB Ratio"), ps: pick("PS Ratio") };
  if (v.pe == null && v.pb == null && v.ps == null && !/PS Ratio/i.test(t)) throw new Error(`표 못 찾음(${t.length}자)`);
  return v;
}

// Claude 한 줄 요약: 여러 회사를 한 번에, 티커 → 한글 한 줄(40자 안팎)
async function koLines(items) {
  if (!items.length) return {};
  const list = items.map((x) => `[${x.s}] ${x.n}\n${x._full}`).join("\n\n");
  const j = await askJson("미장 소개", "미국 상장사 소개를 한국 개인 투자자용으로 아주 짧게 요약한다. 회사마다 한국어 한 줄(35자 안팎): 무엇을 만들거나 파는 회사인지 + 가장 눈에 띄는 특징. 투자 의견, 주가 전망, 과장 표현은 쓰지 않는다. 가운뎃점(·)을 쓰지 않는다. 결과는 JSON 객체 하나만: {\"티커\": \"한 줄\"}.", list, 4000);
  const out = {};
  for (const x of items) { const t = typeof j?.[x.s] === "string" ? j[x.s].replace(/\s+/g, " ").trim() : ""; if (t) out[x.s] = t.slice(0, 80); }
  return out;
}

// prev: 지난 us-desc.json, want: 화면에 나오는 티커들(ETF 제외)
export async function usDesc(prev, want, now = Date.now()) {
  const d = { ...(prev?.d || {}) };
  const need = [...new Set(want)].filter((s) => s && /^[A-Z][A-Z0-9.]{0,6}$/.test(s) && (!(d[s]?.en || d[s]?.miss) || (d[s].miss && now - d[s].at > 7 * 864e5))).slice(0, MAX_NEW);
  const got = [];
  for (const s of need) {
    try { const p = await nasdaqProfile(s); if (p) got.push({ s, ...p }); else d[s] = { ...(d[s] || {}), miss: 1, at: now }; }
    catch (e) { console.warn(`[미장 소개] ${s}: ${e.message}`); }
  }
  // 한글 요약: 이번에 받은 것 + 예전에 영어만 있던 것(키를 나중에 넣은 경우) 조금씩
  const old = Object.entries(d).filter(([, v]) => v.en && !v.ko && (v.kt || 0) < 2).slice(0, MAX_NEW - got.length).map(([s, v]) => ({ s, n: v.n, _full: v.en }));
  const ko = await koLines([...got, ...old]);
  for (const { s, _full, ...v } of got) d[s] = { ...(d[s] || {}), ...v, ...(ko[s] ? { ko: ko[s] } : {}), at: now };
  const gotAny = Object.keys(ko).length > 0; // 12-12 비용: 응답이 왔는데도 빠진 회사는 2번까지만 다시
  for (const x of old) if (ko[x.s]) d[x.s] = { ...d[x.s], ko: ko[x.s] }; else if (gotAny) d[x.s] = { ...d[x.s], kt: (d[x.s].kt || 0) + 1 };
  for (const x of got) if (!ko[x.s] && gotAny && d[x.s]) d[x.s].kt = 1;
  // 밸류에이션: 화면 티커 중 하루 안 된 것만(나스닥 소개가 없는 회사도 따로 담음)
  let vN = 0;
  for (const s of [...new Set(want)].filter((s) => s && /^[A-Z][A-Z0-9.]{0,6}$/.test(s) && !(d[s]?.vt && now - d[s].vt < VAL_AGE)).slice(0, VAL_MAX)) {
    try { const v = await valuation(s); d[s] = { ...(d[s] || {}), ...v, vt: now }; vN++; }
    catch (e) { console.warn(`[미장 밸류] ${s}: ${e.message}`); d[s] = { ...(d[s] || {}), vt: now - VAL_AGE + 6 * 36e5 }; } // 실패하면 6시간 뒤 다시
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
