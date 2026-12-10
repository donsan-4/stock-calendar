// 미장노트 회사 소개 말풍선(12-10 사용자 "잡주는 티커도 뭔 기업인지도 모르니, 누르면 짧고 굵게 요약해서 말풍선")
//  키움 조회순위·등락률·특징 종목에 나온 티커 중 소개가 없는 것만 나스닥 회사 정보로 채움 → market-data 브랜치 us-desc.json
//  { at, d: { 티커: { n 영문 이름, c 나라, k 섹터, mc 시총(백만달러), en 영어 소개 첫 문장, ko 한글 한 줄(있으면), at } } }
//  ko: ANTHROPIC_API_KEY 가 있으면 Claude 로 한 줄 요약(한 번 만든 건 다시 안 만듦). 없으면 화면이 기본 정보 + 영어 첫 문장
import { indKo } from "./usmarket.mjs";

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

// Claude 한 줄 요약: 여러 회사를 한 번에, 티커 → 한글 한 줄(40자 안팎)
async function koLines(items) {
  if (!process.env.ANTHROPIC_API_KEY || !items.length) return {};
  let Anthropic;
  try { const m = await import(process.env.ANTHROPIC_SDK || "@anthropic-ai/sdk"); Anthropic = m.default?.default || m.default || m.Anthropic; }
  catch (e) { console.warn(`[미장 소개] SDK 없음: ${e.message}`); return {}; }
  const client = new Anthropic();
  const list = items.map((x) => `[${x.s}] ${x.n}\n${x._full}`).join("\n\n");
  try {
    const res = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 4000,
      output_config: { effort: "low" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: "미국 상장사 소개를 한국 개인 투자자용으로 아주 짧게 요약한다. 회사마다 한국어 한 줄(35자 안팎): 무엇을 만들거나 파는 회사인지 + 가장 눈에 띄는 특징. 투자 의견, 주가 전망, 과장 표현은 쓰지 않는다. 가운뎃점(·)을 쓰지 않는다. 결과는 JSON 객체 하나만: {\"티커\": \"한 줄\"}.",
      messages: [{ role: "user", content: list }],
    });
    if (res.stop_reason === "refusal") { console.warn("[미장 소개] 요약 거절"); return {}; }
    const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    const m = text.match(/\{[\s\S]*\}/);
    const j = m ? JSON.parse(m[0]) : {};
    const out = {};
    for (const x of items) { const t = typeof j[x.s] === "string" ? j[x.s].replace(/\s+/g, " ").trim() : ""; if (t) out[x.s] = t.slice(0, 80); }
    return out;
  } catch (e) { console.warn(`[미장 소개] 요약 실패: ${e.message}`); return {}; }
}

// prev: 지난 us-desc.json, want: 화면에 나오는 티커들(ETF 제외)
export async function usDesc(prev, want, now = Date.now()) {
  const d = { ...(prev?.d || {}) };
  const need = [...new Set(want)].filter((s) => s && /^[A-Z][A-Z0-9.]{0,6}$/.test(s) && (!d[s] || (d[s].miss && now - d[s].at > 7 * 864e5))).slice(0, MAX_NEW);
  const got = [];
  for (const s of need) {
    try { const p = await nasdaqProfile(s); if (p) got.push({ s, ...p }); else d[s] = { miss: 1, at: now }; }
    catch (e) { console.warn(`[미장 소개] ${s}: ${e.message}`); }
  }
  // 한글 요약: 이번에 받은 것 + 예전에 영어만 있던 것(키를 나중에 넣은 경우) 조금씩
  const old = Object.entries(d).filter(([, v]) => v.en && !v.ko).slice(0, MAX_NEW - got.length).map(([s, v]) => ({ s, n: v.n, _full: v.en }));
  const ko = await koLines([...got, ...old]);
  for (const { s, _full, ...v } of got) d[s] = { ...v, ...(ko[s] ? { ko: ko[s] } : {}), at: now };
  for (const x of old) if (ko[x.s]) d[x.s] = { ...d[x.s], ko: ko[x.s] };
  const ks = Object.keys(d);
  const keep = ks.length > KEEP ? Object.fromEntries(ks.slice(-KEEP).map((k) => [k, d[k]])) : d;
  return { at: now, d: keep, changed: got.length > 0 || Object.keys(ko).length > 0 };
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
