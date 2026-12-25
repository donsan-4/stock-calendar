// 미국 기업 실적 속보(12-25 사용자 "sec에서 실적 바로 갖다가 분석", "사실에 대해서만"). market.yml 의 nap()이 부름
//  node tools/usfiling.mjs <market.json> <us-mcap.json> <us-view.json> <us-est.json> <쉬는 초>
//  SEC 새 공시 목록을 몇 초마다 보다가 큰 회사(시총 500억 달러 이상)나 조회순위 20위 안 회사의 실적 공시(8-K 2.02)가 뜨면 보도자료(EX-99.1)에서 숫자를 뽑아 속보 브리핑에 올림
//  숫자는 Claude가 찾되 원문 문장(q)과 함께 받아, 그 문장이 원문에 있고 숫자가 그 안에 있을 때만 씀. 비교와 문장은 코드가 만듦(해석 없음)
//  '회사 전망' = 직전 실적 보도자료에서 회사가 직접 낸 다음 분기 매출 전망. 시장 예상치가 아님
//  종료 0 = 새 글을 넣어 market.json 을 고쳐 씀(올릴 것), 1 = 없음
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { askJson } from "./claude.mjs";
import { cikOf, get } from "./secinfo.mjs";

const BIG = 5e10, SEC = "https://www.sec.gov", TRIED = process.env.USFILING_STATE || "/tmp/usfiling.json";
const wait = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
const read = (f) => { try { return JSON.parse(readFileSync(f, "utf8")); } catch { return {}; } };

// ── 언제 볼지 ── SEC는 미국 동부 평일 06~22시에 공시를 받음. 실적이 몰리는 장 시작 전과 마감 직후는 5초, 그 밖은 20초
export function pace(now) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now).map((x) => [x.type, x.value]));
  const m = +p.hour * 60 + +p.minute;
  if (/Sat|Sun/.test(p.weekday) || m < 360 || m >= 1325) return 0;
  return m < 575 || (m >= 960 && m < 1020) ? 5000 : 20000;
}

// ── 새 공시 목록 ──
export function parseFeed(xml) {
  return [...String(xml).matchAll(/<entry>[\s\S]*?<\/entry>/g)].map(([e]) => ({
    form: e.match(/term="([^"]+)"/)?.[1] || "", cik: e.match(/\((\d{10})\)/)?.[1] || "",
    acc: e.match(/accession-number=([\d-]+)/)?.[1] || "", at: Date.parse(e.match(/<updated>([^<]+)/)?.[1] || ""), earn: /Item 2\.02/.test(e),
  })).filter((x) => x.cik && x.acc && x.at);
}
async function feed(sinceMs) {
  const out = [];
  for (let start = 0; start < 800; start += 100) {
    const L = parseFeed(await get(`${SEC}/cgi-bin/browse-edgar?action=getcurrent&type=8-K&company=&dateb=&owner=include&start=${start}&count=100&output=atom`, "html"));
    out.push(...L);
    if (L.length < 100 || Math.min(...L.map((x) => x.at)) < sinceMs) break;
  }
  return out.filter((x) => x.form === "8-K" && x.earn && x.at >= sinceMs);
}
// 볼 회사: SEC 회사 번호 → 티커. 주식 종류가 여럿이면 시총표에서 먼저 나온 큰 것
export async function universe(mcap, view) {
  const want = new Set((view.rows || []).slice(0, 20).map((r) => r[1]));
  for (const [s, v] of Object.entries(mcap.mc || {})) if (v >= BIG) want.add(s);
  const m = new Map();
  for (const s of [...want].sort((a, b) => (mcap.mc?.[b] || 0) - (mcap.mc?.[a] || 0))) { const c = await cikOf(s); if (c && !m.has(c.cik)) m.set(c.cik, s); }
  return m;
}

// ── 보도자료 원문 ──
const NAMED = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', ndash: "-", mdash: "-", plusmn: "±" };
export function textOf(html) {
  return String(html || "").replace(/<(script|style|ix:header)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&(\w+);/g, (a, n) => NAMED[n] ?? " ")
    .replace(/[\u2010-\u2015\u2212]/g, "-").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, " ").trim();
}
export function pickExhibit(indexHtml) {
  const rows = String(indexHtml).match(/<tr[\s\S]*?<\/tr>/g) || [];
  const hit = rows.filter((r) => /EX-99/.test(r) && /\.html?"/.test(r)).map((r) => ({ u: r.match(/href="([^"]+)"/)?.[1]?.replace("/ix?doc=", ""), k: r.match(/EX-99(?:\.\d+)?/)[0] }));
  return (hit.find((x) => /^EX-99(\.0?1)?$/.test(x.k)) || hit[0])?.u || null;
}
async function release(cik, acc) {
  const u = pickExhibit(await get(`${SEC}/Archives/edgar/data/${+cik}/${acc.replace(/-/g, "")}/${acc}-index.html`, "html"));
  return u ? { url: SEC + u, text: textOf(await get(SEC + u, "html")) } : null;
}
// 직전 분기 실적 공시(55~130일 전)
export function prevEarn(recent, acc, at) {
  const D = 864e5, i = (recent?.form || []).findIndex((f, k) => f === "8-K" && /2\.02/.test(recent.items?.[k] || "") && recent.accessionNumber[k] !== acc
    && at - Date.parse(recent.acceptanceDateTime[k]) > 55 * D && at - Date.parse(recent.acceptanceDateTime[k]) < 130 * D);
  return i < 0 ? null : recent.accessionNumber[i];
}

// ── 숫자 뽑기 ──
export const SYS = [
  "미국 상장사의 실적 보도자료(영어)에서 숫자를 찾아 JSON으로만 답한다. 계산하거나 짐작하지 말고 원문에 적힌 숫자만 옮긴다. 없으면 그 칸은 null.",
  "모든 칸의 q에는 그 숫자들이 들어 있는 원문 한 구절(표라면 그 줄)을 글자 그대로, 300자 이내로 옮긴다. 줄임표나 고쳐 쓰기 금지.",
  "금액은 달러 단위의 온전한 수로 쓴다(예: $63.61 billion → 63610000000, 백만 달러 표의 63,610 → 63610000000).",
  "ko: 한국에서 흔히 쓰는 회사 이름(예: 엔비디아, 마이크론. AMD, IBM처럼 영어 약자로 부르는 회사는 영어 그대로). period: 이번에 발표한 분기, 예 '2027 회계연도 1분기'(달력과 같으면 '2026년 3분기').",
  "cur: 보고 통화 코드(예: USD).",
  "rev: 이번 분기 회사 전체 매출(GAAP, total revenue / net sales). v = 이번 분기, y = 1년 전 같은 분기. 1년 전 값이 다른 구절에 있으면 yq에 그 구절.",
  "ni: 이번 분기 순이익(GAAP, 손실이면 음수). v, y 같은 방식. 누적(6개월, 9개월, 1년) 숫자를 분기 숫자로 쓰지 않는다.",
  "eps: 이번 분기 희석 주당순이익. 회사가 조정(adjusted, non-GAAP) 값을 내면 그 값, 없으면 GAAP 값. v만 쓰고 adj에 조정 값이면 true.",
  "eps의 q에는 그 값이 조정 값인지 알 수 있는 말(adjusted, non-GAAP 등)까지 들어가야 한다.",
  "nq: 회사가 직접 밝힌 바로 다음 한 분기의 회사 전체 매출 전망. 범위면 lo, hi. '중간값 ± 폭'이면 mid와 pm(폭이 금액) 또는 pct(폭이 %). 값 하나면 mid만. 증가율로만 말했거나 일부 사업 매출이면 null.",
  "fy: 같은 방식으로 회사가 밝힌 한 해 전체 매출 전망.",
  '형식: {"ko":"","period":"","cur":"USD","rev":{"v":0,"y":0,"q":"","yq":""},"ni":{"v":0,"y":0,"q":"","yq":""},"eps":{"v":0,"adj":true,"q":""},"nq":{"lo":null,"hi":null,"mid":null,"pm":null,"pct":null,"q":""},"fy":null}',
].join("\n");
// 표의 점선(.....)과 달러 표시는 옮길 때 빠지기 쉬워 양쪽에서 똑같이 지우고 맞춰 봄
export const flat = (s) => textOf(s).replace(/\.{2,}|…|\$|\s+/g, "").toLowerCase();
const nums = (q) => (String(q).match(/\d[\d,]*(?:\.\d+)?/g) || []).map((x) => +x.replace(/,/g, ""));
// 그 구절이 원문에 있고, 값이 구절 속 숫자(그대로, 천, 백만, 십억 단위)와 맞는지
export function proven(v, q, src) {
  if (typeof v !== "number" || !Number.isFinite(v) || !q || String(q).length < 8 || !src.includes(flat(q))) return false;
  const a = Math.abs(v);
  return nums(q).some((n) => [1, 1e3, 1e6, 1e9].some((k) => Math.abs(n * k - a) <= a * 1e-9 + 1e-9));
}
const val = (x, src) => (x && proven(x.v, x.q, src) ? { v: x.v, y: proven(x.y, x.q, src) || proven(x.y, x.yq, src) ? x.y : null } : null);
export function range(g, src) {
  if (!g) return null;
  const ok = (v) => proven(v, g.q, src);
  if (g.lo != null && g.hi != null) return ok(g.lo) && ok(g.hi) && g.lo <= g.hi ? { lo: g.lo, hi: g.hi } : null;
  if (g.mid == null || !ok(g.mid)) return null;
  if (g.pm != null) return ok(g.pm) && g.pm < g.mid ? { lo: g.mid - g.pm, hi: g.mid + g.pm } : null;
  if (g.pct != null) return nums(g.q).includes(g.pct) && g.pct < 30 ? { lo: g.mid * (1 - g.pct / 100), hi: g.mid * (1 + g.pct / 100) } : null;
  return { lo: g.mid, hi: g.mid };
}
export function clean(j, text) {
  if (!j) return null;
  const src = flat(text);
  const eps = j.eps && proven(j.eps.v, j.eps.q, src) && Math.abs(j.eps.v) < 1000 && (!j.eps.adj || /adjust|non-?\s*gaap|core|operating/i.test(j.eps.q)) ? { v: j.eps.v, adj: j.eps.adj === true } : null; // '조정'이라면서 구절에 그런 말이 없으면 안 씀
  return { ko: String(j.ko || "").replace(/\s*\(.*$/, "").replace(/[·<>]/g, " ").trim().slice(0, 20), period: /^\d{4}(년| 회계연도) [1-4]분기$/.test(j.period || "") ? j.period : "", cur: j.cur, rev: val(j.rev, src), ni: val(j.ni, src), eps, nq: range(j.nq, src), fy: range(j.fy, src) };
}

// ── 글 만들기 ──
export function usd(v) {
  const e = Math.abs(v) / 1e8;
  return `${v < 0 ? "-" : ""}${e >= 100 ? Math.round(e).toLocaleString("en-US") : e >= 1 ? +e.toFixed(1) : `${Math.round(e * 1e4).toLocaleString("en-US")}만`}${e >= 1 ? "억" : ""} 달러`;
}
const span = (g) => (usd(g.lo) === usd(g.hi) ? usd(g.lo) : `${usd(g.lo).replace(/ 달러$/, "")}~${usd(g.hi)}`);
// 전망이 이번 분기 매출과 너무 다르면 단위나 대상을 잘못 읽은 것 → 안 씀
export const sane = (g, v, a, b) => (g && g.lo > v * a && g.hi < v * b ? g : null);
// 매출이 확인 안 되면 순이익만으로(정유사처럼 발표문 앞에 매출이 없는 곳). 둘 다 없으면 null
// 관련 국장 종목(12-25 사용자 "뭔가 달라야 사람들이 볼거아니야"): 같은 물건을 만들거나 그 회사에 납품하는 걸로 널리 알려진 곳만. 사람이 고친 고정 목록, 없으면 안 보임
const KR = [
  [["MU", "SNDK", "WDC", "STX"], ["SK하이닉스", "삼성전자"]],
  [["NVDA", "AVGO", "AMD"], ["SK하이닉스", "삼성전자", "한미반도체"]],
  [["AMAT", "LRCX", "KLAC", "ASML"], ["원익IPS", "주성엔지니어링", "한미반도체"]],
  [["TSLA"], ["LG에너지솔루션", "삼성SDI", "엘앤에프"]],
  [["AAPL"], ["LG이노텍", "비에이치"]],
  [["GEV", "ETN", "VRT", "PWR", "HUBB"], ["HD현대일렉트릭", "효성중공업", "LS ELECTRIC"]],
  [["LMT", "RTX", "NOC", "GD", "LHX"], ["한화에어로스페이스", "현대로템", "한국항공우주"]],
  [["CEG", "VST", "CCJ", "BWXT", "OKLO", "SMR"], ["두산에너빌리티", "비에이치아이"]],
  [["NKE"], ["화승엔터프라이즈", "영원무역"]],
  [["FSLR", "ENPH"], ["한화솔루션", "OCI홀딩스"]],
  [["ALB"], ["포스코퓨처엠", "에코프로비엠"]],
];
export const krOf = (sym) => KR.find(([l]) => l.includes(sym))?.[1] || [];
// 화면 막대(12-25 사용자 "딱 한눈에 들어오게"): er = { p 분기, k 무엇, d 예상보다 %, bars: [[이름, 글자, 크기, 종류]], etc: [[이름, 값, 견줄 말]], kr }. 글(body)은 막대를 못 그리는 곳용
const bare = (s) => s.replace(/ 달러$/, "");
// 발표 전 예상치 목록(tools/usest.mjs) → 화면에 쓸 값. 가운데 값에서 크게 벗어난 것(다른 분기, 단위 틀림)은 뺌. 둘뿐인데 크게 다르면 어느 쪽인지 몰라 둘 다 뺌
export const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, "").split(".").slice(-2).join("."); } catch { return ""; } };
const OUT = { "reuters.com": "로이터", "cnbc.com": "CNBC", "bloomberg.com": "블룸버그", "marketwatch.com": "마켓워치", "barrons.com": "배런스", "wsj.com": "WSJ", "yahoo.com": "야후파이낸스", "investing.com": "인베스팅닷컴", "nasdaq.com": "나스닥닷컴", "zacks.com": "잭스", "seekingalpha.com": "시킹알파", "investors.com": "IBD", "fool.com": "모틀리풀", "benzinga.com": "벤징가", "tipranks.com": "팁랭크스", "kiplinger.com": "키플링어", "investopedia.com": "인베스토피디아", "marketbeat.com": "마켓비트", "tradingview.com": "트레이딩뷰", "alphastreet.com": "알파스트리트", "tradingkey.com": "트레이딩키", "forbes.com": "포브스", "cnn.com": "CNN", "thestreet.com": "더스트리트", "businesswire.com": "비즈니스와이어" };
const outlet = (u) => OUT[host(u)] || host(u).split(".")[0];
const mid = (a) => { const s = [...a].sort((x, y) => x - y), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export function estView(e) {
  const pick = (k, tol) => { const L = (e?.list || []).filter((x) => Number.isFinite(x[k])), c = L.length ? mid(L.map((x) => x[k])) : 0, G = L.filter((x) => Math.abs(x[k] - c) <= Math.abs(c) * tol); return G.map((x) => ({ o: outlet(x.u), u: x.u, v: x[k] })); };
  const rev = pick("v", 0.06), eps = pick("e", 0.12);
  if (!rev.length && !eps.length) return null;
  return { rev: rev.length ? mid(rev.map((x) => x.v)) : null, eps: eps.length ? Math.round(mid(eps.map((x) => x.v)) * 100) / 100 : null, n: rev.length, rl: rev, el: eps };
}
export function chart(sym, f, { nq = null, fy = null, er = null, d = null, est = null } = {}) {
  const m = (v) => bare(usd(v)), byRev = f.rev?.v > 0, x = byRev ? f.rev : f.ni, bars = [], etc = [];
  if (x.y > 0 && x.v > 0) bars.push(["1년 전", m(x.y), x.y, "y"]);
  if (er) bars.push(["예상", m(er), er, "x"]);
  if (x.v > 0 && bars.length + !!nq) bars.push(["이번", m(x.v), x.v, "v"]);
  if (nq) bars.push(["다음 전망", bare(span(nq)), (nq.lo + nq.hi) / 2, "n"]);
  if (byRev && f.ni) etc.push([f.ni.v < 0 ? "순손실" : "순이익", m(Math.abs(f.ni.v)), f.ni.y == null ? "" : `1년 전 ${f.ni.y < 0 ? (f.ni.v < 0 ? "" : "손실 ") : f.ni.v < 0 ? "이익 " : ""}${m(Math.abs(f.ni.y))}`]);
  if (f.eps) etc.push(["주당순이익", `${f.eps.v.toFixed(2)}달러`, f.eps.adj && est?.eps != null ? `예상 ${est.eps.toFixed(2)}달러` : ""]);
  if (fy && !nq) etc.push(["한 해 매출 전망", bare(span(fy)), ""]);
  // 예상치를 매체마다 그대로(12-25 사용자 "다 리스트업"). 매출 예상이 없으면 주당순이익 예상으로
  // 같은 값은 묶음: [[값, "매체, 매체"]]
  const V = new Map(), rows = er && byRev ? est.rl.map((x) => [m(x.v), x.o]) : f.eps?.adj && est?.el?.length ? est.el.map((x) => [`${x.v.toFixed(2)}달러`, x.o]) : [];
  for (const [v, o] of rows.slice(0, 6)) V.set(v, [...(V.get(v) || []), o]);
  const es = [...V].map(([v, o]) => [v, o.join(", ")]);
  return { ...(es.length ? { es } : {}), p: f.period, k: byRev ? "매출" : "순이익", ...(d != null ? { d } : {}), bars, etc, kr: krOf(sym) };
}
export function story(sym, f, prev, est) {
  if (!f || f.cur !== "USD") return null;
  const n = /[가-힣]/.test(f.ko) ? f.ko : sym, who = n === sym ? n : `${n}(${sym})`;
  const eps = f.eps ? `${f.eps.adj ? "조정 " : ""}주당순이익은 ${f.eps.v.toFixed(2)}달러${est?.eps != null && f.eps.adj ? `, 예상치는 ${est.eps.toFixed(2)}달러였습니다.` : "입니다."}` : "";
  const ni = f.ni ? `${f.ni.v < 0 ? "순손실" : "순이익"}은 ${usd(Math.abs(f.ni.v))}${f.ni.y == null ? "입니다." : `, 1년 전에는 ${f.ni.y < 0 ? "순손실 " : f.ni.v < 0 ? "순이익 " : ""}${usd(Math.abs(f.ni.y))}였습니다.`}` : "";
  if (!f.rev || f.rev.v <= 0) return f.ni ? { t: `${n} ${f.ni.v < 0 ? "순손실" : "순이익"} ${usd(Math.abs(f.ni.v))}${f.ni.y > 0 ? `, 1년 전 ${usd(f.ni.y)}` : ""}`.slice(0, 40), body: `${who} ${f.period || "이번 분기"} ${[ni, eps].filter(Boolean).join(" ")}`, er: chart(sym, f, { est }) } : null;
  const { v, y } = f.rev, nq = sane(f.nq, v, 0.5, 2), fy = sane(f.fy, v, 2, 7), g = y > 0 ? Math.round((v / y - 1) * 100) : null, S = [];
  prev = sane(prev, v, 0.5, 2);
  S.push(`${who} ${f.period || "이번 분기"} 매출은 ${usd(v)}${g == null ? "입니다." : g === 0 ? "로 1년 전과 비슷합니다." : `로 1년 전보다 ${Math.abs(g)}% ${g > 0 ? "늘었습니다" : "줄었습니다"}.`}`);
  // 시장 예상치 = 발표 전 기사들이 전한 값의 가운데(estView). 한 곳뿐이면 제목에는 안 쓰고 어느 매체인지 밝힘
  const er = est?.rev > 0 && v / est.rev > 0.5 && v / est.rev < 2 ? est.rev : null, d = er ? Math.round((v / er - 1) * 1000) / 10 : null;
  if (er) S.push(`${est.n > 1 ? `시장 예상치(${est.n}곳 기사, 약 ${usd(er)})` : `${est.rl[0].o} 기사에 나온 예상치(${usd(er)})`}${Math.abs(d) < 0.3 ? "와 비슷합니다" : `보다 ${Math.abs(d)}% ${d > 0 ? "많습니다" : "적습니다"}`}.`);
  if (eps) S.push(eps);
  if (ni) S.push(ni);
  if (prev) S.push(`지난 분기에 회사가 내놓은 매출 전망(${span(prev)})${usd(prev.lo) === usd(prev.hi) && Math.abs(v / prev.hi - 1) < 0.01 ? "과 비슷합니다" : v > prev.hi ? "보다 높습니다" : v < prev.lo ? "보다 낮습니다" : " 안에 들었습니다"}.`);
  if (nq) S.push(`회사가 밝힌 다음 분기 매출 전망은 ${span(nq)}입니다.`);
  else if (fy) S.push(`회사가 밝힌 한 해 매출 전망은 ${span(fy)}입니다.`);
  return { t: `${n} 매출 ${usd(v)}${er && est.n > 1 ? (Math.abs(d) < 0.3 ? ", 예상과 비슷" : `, 예상보다 ${d > 0 ? "+" : ""}${d}%`) : g ? `, 1년 전보다 ${g > 0 ? "+" : ""}${g}%` : ""}`.slice(0, 40), body: S.join(" "), er: chart(sym, f, { nq, fy, er, d, est }) };
}

// 매출을 못 뽑으면 한 번 더 물음(구절을 고쳐 옮겨 확인에서 떨어지는 때가 있음)
async function ask(text) {
  let f = null;
  for (let k = 0; k < 2 && !f?.rev; k++) {
    const j = await askJson("미장 실적", SYS, text.slice(0, 40000), 4000);
    f = clean(j, text);
    if (!f?.rev) console.warn(`[미장 실적] 매출 확인 안 됨: ${JSON.stringify(j?.rev || j).slice(0, 300)}`);
  }
  return f;
}
// SEC 재무 자료의 분기 값(끝난 날 → 값). 이미 정식 보고된 지난 분기 숫자로 이번 글을 다시 확인
const TAGS = { rev: ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "RevenuesNetOfInterestExpense", "SalesRevenueNet"], ni: ["NetIncomeLoss", "NetIncomeLossAvailableToCommonStockholdersBasic", "ProfitLoss"] };
export function pastQuarters(facts, k, at) {
  const out = [];
  for (const t of TAGS[k]) for (const x of facts?.facts?.["us-gaap"]?.[t]?.units?.USD || []) {
    const d = (Date.parse(x.end) - Date.parse(x.start)) / 864e5;
    if (d > 75 && d < 105 && at - Date.parse(x.end) > 95 * 864e5) out.push({ v: x.val, end: Date.parse(x.end), t });
  }
  return out;
}
const near = (a, b) => Math.abs(a - b) <= Math.abs(b) * 0.01; // 보도자료의 반올림만 봐줌
// 지난 분기 숫자를 이번 것으로 잘못 뽑았으면 null, 1년 전 값이 정식 보고와 다르면 그 값만 뺌(자료가 없으면 그대로)
export function crosscheck(f, facts, at) {
  if (!f || !facts) return f;
  const Q = { rev: pastQuarters(facts, "rev", at), ni: pastQuarters(facts, "ni", at) };
  if (f.ni && (!f.rev || Q.rev.some((x) => x.v === f.rev.v)) && Q.ni.some((x) => x.v === f.ni.v)) return null;
  const o = { ...f };
  for (const k of ["rev", "ni"]) {
    const L = Q[k].filter((x) => at - x.end > 368 * 864e5 && at - x.end < 435 * 864e5); // 1년 전 같은 분기(발표 3~70일 전에 끝난 분기)
    if (!o[k] || !L.length) continue;
    if (o[k].y != null) { if (!L.some((x) => near(o[k].y, x.v))) o[k] = { ...o[k], y: null }; }
    else if (L.filter((x) => x.t === L[0].t).every((x) => near(x.v, L[0].v))) o[k] = { ...o[k], y: L[0].v }; // 발표문에 없으면 정식 보고 값으로 채움
  }
  return o;
}
export async function earnings(sym, cik, acc, at, { est = null, extract = ask } = {}) {
  const r = await release(cik, acc);
  if (!r) return null;
  const sub = await get(`https://data.sec.gov/submissions/CIK${cik}.json`), pa = prevEarn(sub.filings?.recent, acc, at);
  const old = pa ? await release(cik, pa).catch(() => null) : null;
  const [f0, p, facts] = await Promise.all([extract(r.text), old ? extract(old.text) : null, get(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`).catch(() => null)]);
  const f = crosscheck(f0, facts, at);
  for (const k of ["rev", "ni"]) if (f0?.[k]?.y != null && f?.[k]?.y == null) console.warn(`[미장 실적] ${sym} ${k} 1년 전 값이 정식 보고와 달라 뺌: ${f0[k].y}`);
  const E = estView(est), s = story(sym, f, p?.nq, E), eu = [...new Set([...(E?.rl || []), ...(E?.el || [])].map((x) => x.u))];
  return s && { ...s, src: [{ ko: `${f.ko || sym} 실적 발표 원문`, en: "", url: r.url, s: "SEC" }, ...eu.slice(0, 5).map((u) => ({ ko: "발표 전 예상치 기사", en: "", url: u, s: outlet(u) }))] };
}

// 이번 발표 앞 20일 안에 모은 예상치만(지난 분기 것을 쓰지 않게)
export const fresh = (e, at) => (e?.at && e.at <= at && at - e.at < 20 * 864e5 ? e : null);

async function main(file, mcapF, viewF, estF, sec) {
  const end = Date.now() + sec * 1000;
  if (!pace(Date.now()) || !process.env.ANTHROPIC_API_KEY) return 1;
  const EST = read(estF).est || {}, M = read(file), tried = read(TRIED), U = await universe(read(mcapF), read(viewF));
  if (!M.usflash?.list || !U.size) return 1;
  let since = Date.now() - 60 * 60e3; // 처음엔 한 시간 앞까지 거슬러 봄(그사이 못 본 것)
  for (;;) {
    const at0 = Date.now();
    try {
      const L = (await feed(since)).filter((x) => U.has(x.cik) && !M.usflash.list.some((y) => y.ek === `8k|${x.acc}`) && (tried[x.acc] || 0) < 2);
      since = at0 - 10 * 60e3;
      let n = 0;
      for (const x of L.slice(0, 4)) { // 한 번에 네 곳씩 올리고 나머지는 바로 다음 판에
        tried[x.acc] = (tried[x.acc] || 0) + 1;
        const sym = U.get(x.cik);
        try {
          const s = await earnings(sym, x.cik, x.acc, x.at, { est: fresh(EST[sym], x.at) });
          console.log(`[미장 실적] ${sym} ${s ? `공시 ${Math.round((Date.now() - x.at) / 1000)}초 뒤: ${s.t}` : "숫자 확인 안 됨"}`);
          if (!s) continue;
          M.usflash.list.unshift({ at: x.at, ...s, mode: "live", tn: 1, cf: 1, ed: 1, ek: `8k|${x.acc}` });
          n++;
        } catch (e) { console.warn(`[미장 실적] ${sym} ${e.message}`); }
      }
      if (L.length) writeFileSync(TRIED, JSON.stringify(tried));
      if (n) {
        M.usflash.list = M.usflash.list.sort((a, b) => b.at - a.at).slice(0, 40);
        writeFileSync(file, JSON.stringify(M));
        return 0;
      }
    } catch (e) { console.warn(`[미장 실적] ${e.message}`); if (/HTTP 4/.test(e.message)) return 1; }
    const next = pace(Date.now());
    if (!next || Date.now() + next > end) return 1;
    await wait(next);
  }
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main(process.argv[2], process.argv[3], process.argv[4], process.argv[5], +process.argv[6] || 0).then((c) => process.exit(c), (e) => { console.warn(`[미장 실적] ${e.message}`); process.exit(1); });
