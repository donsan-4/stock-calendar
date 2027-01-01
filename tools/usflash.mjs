// 미장노트 주요뉴스 '시간대별 브리핑'(12-11 사용자 "주요뉴스란을 이렇게 요약으로만", "어차피 사람들 원문 안 봐")
//  한국 시각 매시 첫 실행 때, 지난 브리핑 이후 모인 해외 기사 제목(번역·점수 40↑) + 우리 시세 숫자로 Claude가 '제목 한 줄 + 서너 문장'을 씀
//  market.json usflash = { list: [{ at, t: 제목, body, px: {id: 가격}, src: [{ ko, url, s }] }] } 최신순, 36시간·30개 보관
//  기사 본문은 안 읽음(제목만) → 제목·시세에 없는 숫자는 못 쓰게 함. 장 안 열리고 새 기사 3건 미만인 시간은 건너뜀
import { askJson } from "./claude.mjs";
import { usMode } from "./usbrief.mjs";

const IDS = [["ixic", "나스닥"], ["spx", "S&P500"], ["dji", "다우"], ["sox", "반도체지수"], ["nqf", "나스닥선물"], ["vix", "VIX"], ["us10y", "미국채10년(%)"], ["dxy", "달러인덱스"], ["usdkrw", "원/달러"], ["gold", "금"], ["wti", "WTI"], ["btc", "비트코인"]];
const kstHour = (t) => new Date(t + 9 * 36e5).toISOString().slice(0, 13);
const r2 = (v) => Math.round(v * 100) / 100;
// 매크로 속보(12-11 사용자 "이런 지정학 이슈, 매크로 영향 주는 속보는 브리핑에 꼭 넣어줘": 미 하원 이란 전쟁 중단 결의안 → 유가 5% 급락이 브리핑에서 빠짐)
//  지정학(전쟁, 휴전, 제재), 유가, 금리와 연준, 관세, 정부 셧다운처럼 시장 전체를 움직이는 소식은 점수와 상관없이 브리핑에 넣고, 있으면 제목과 첫 문장으로
const MACRO = /\bCPI\b|\bPPI\b|\bPCE\b|소비자물가|생산자물가|고용보고서|비농업|inflation|payrolls|전쟁|휴전|종전|결의안|공습|미사일|침공|제재|지정학|이란|이스라엘|중동|호르무즈|우크라|러시아|북한|대만 ?해협|유가|원유|OPEC|산유|국채|금리|연준|FOMC|파월|관세|셧다운|부채 ?한도|\bwar\b|ceasefire|truce|sanction|missile|strike on|invasion|geopolit|\bIran|Israel|Middle East|Hormuz|Ukrain|Russia|North Korea|Taiwan Strait|\boil\b|crude|OPEC|Treasur|yields?\b|\bFed\b|Powell|FOMC|rate (cut|hike)|tariff|shutdown|debt ceiling/i;
export const isMacro = (x) => !!x && (x.b === 1 || MACRO.test(`${x.ko || ""} ${x.en || ""}`));
const seenAt = (x) => x.fs || x.t;
// 같은 사건 다시 올리지 않기(12-13 사용자 "주요뉴스 겁나중복": 베트남 무역협정, 중국 AI칩 우회로 차단 기사 두 건으로 17:45~21:12에 10분마다 19번 다시 씀)
//  원인: 매크로 속보를 '다뤘다'고 치는 기준이 브리핑 제목에 매크로 낱말이 있을 때뿐이라, 제목이 '반도체 4% 급등'이면 같은 기사가 계속 새 속보로 남음
//  → 한 번 근거로 쓴 기사(주소가 같고 제목이 비슷하거나, 주소가 달라도 제목이 거의 같은 것)는 다시 새 소식으로 치지 않음. 텔방 규칙(같은 사건은 새 사실 있을 때만)과 같은 원칙
const norm = (s) => String(s || "").toLowerCase().replace(/[^0-9a-z가-힣]/g, "");
const bigrams = (s) => { const n = norm(s), o = new Set(); for (let i = 0; i < n.length - 1; i++) o.add(n.slice(i, i + 2)); return o; };
export const simTitle = (a, b) => { const A = bigrams(a), B = bigrams(b); if (A.size < 4 || B.size < 4) return 0; let k = 0; for (const x of A) if (B.has(x)) k++; return k / Math.min(A.size, B.size); };
// 브리핑 목록에서 근거로 쓴 기사들 → x가 그중 하나와 같은 소식인지
export function coveredBy(briefs) {
  const src = briefs.flatMap((b) => b.src || []);
  return (x) => src.some((s) => {
    const sm = Math.max(simTitle(x.ko, s.ko), simTitle(x.en, s.en), simTitle(x.en, s.ko));
    return (s.url && s.url === x.url && sm >= 0.5) || sm >= 0.75;
  });
}
// 이미 쌓인 중복 정리(한 번만): 오래된 것부터 보며, 근거 기사가 모두 24시간 안 앞선 브리핑에 이미 있던 브리핑은 뺌(맨 처음 쓴 것만 남김)
export function dedupeList(list) {
  const kept = [];
  for (const x of [...list].sort((a, b) => a.at - b.at)) {
    const urls = (x.src || []).map((s) => s.url).filter(Boolean);
    const before = new Set(kept.filter((k) => x.at - k.at < 24 * 36e5).flatMap((k) => (k.src || []).map((s) => s.url)));
    if (!x.ed && urls.length && urls.every((u) => before.has(u))) continue;
    kept.push(x);
  }
  return kept.sort((a, b) => b.at - a.at);
}
// 제목만 조금 바꾼 같은 사건 빼기(12-23 종합점검: '반도체 수출통제법 331대0 통과'가 07:55, 10:10, 20:12 세 번, 희토류 금지 검토가 18:25, 20:43 두 번)
//  24시간 안 앞선 글과 제목이 비슷하면(0.55↑) 뺌. 단 새 제목에 앞 글엔 없던 진행(상원, 서명, 부결 등)이나 숫자가 있으면 새 소식으로 보고 남김
const STEP = /상원|하원|서명|거부권|발효|시행|확정|철회|취소|부결|가결|통과|중단|재개|상승|반등|급등|하락|급락|\d+(?:\.\d+)?/g;
export function repeats(x, list) {
  return list.some((o) => {
    if (o === x || Math.abs(x.at - o.at) >= 24 * 36e5 || simTitle(x.t, o.t) < 0.55) return false;
    const was = `${o.t} ${o.body}`;
    return (String(x.t).match(STEP) || []).every((w) => was.includes(w));
  });
}
// 오래된 글부터 보며 되풀이만 뺌. 사람이 고친 글(ed)과 지표 발표 글(ek)은 그대로
export function dropRepeats(list) {
  const kept = [];
  for (const x of [...list].sort((a, b) => a.at - b.at)) if (x.ed || x.ek || !repeats(x, kept)) kept.push(x);
  return kept.sort((a, b) => b.at - a.at);
}
// 사건(원인) 낱말: 유가, 금리 같은 가격 기사보다 먼저 제목으로(12-11 사용자 "이란 종전 결의안이 중요한 거지")
const EVENT = /결의안|종전|휴전|전쟁 중단|공습|침공|미사일|제재|셧다운|관세|발표|합의|협상|resolution|ceasefire|truce|halt .*war|strike|invasion|sanction|shutdown|tariff|deal|talks/i;
const STRICT = /\bIran|\bwar\b|ceasefire|truce|sanction|shutdown|invasion|missile|Hormuz|OPEC/i;
// 말투(12-11 사용자 "너무 딱딱하다, 누가 누구한테 브리핑해 주는 느낌으로"): 기사체 대신 말로 짚어 주는 존댓말. 사용자 스레드 시황글 말투가 기준
const TONE = "말투: 진행자가 듣는 사람에게 말로 짚어 주는 브리핑이다. 존댓말 입말로 쓰고 어미를 섞어라(~습니다, ~네요, ~거죠, ~는데요, ~있구요). 기사체(~했다, ~다)와 보고서 말투 금지. 문장은 짧게, 숫자는 꾸밈 없이. 예: '나스닥이 3% 넘게 빠졌습니다. 앤트로픽이 쓰기로 한 데이터센터가 돈을 못 구했다는 거죠. 금리도 짐이었네요.' 과장, 감탄사, 물음표 남발, '여러분' 같은 호칭은 쓰지 마라.";

// 기사체로 이미 쌓인 브리핑(tn 없음)을 새 말투로 한 번에 다시 씀. 사실·숫자는 그대로, 말투만
async function retone(list) {
  const old = list.filter((x) => !x.tn);
  if (!old.length) return list;
  const sys = [
    "너는 한국 개인투자자용 미국 증시 앱 '돈산 미장노트'의 속보 브리핑 담당이다. 이미 쓴 브리핑 본문(body)들의 말투만 바꿔 다시 쓴다.",
    "사실, 숫자, 순서는 그대로 두고 새 사실을 보태거나 빼지 마라. 길이는 원문과 비슷하게, 250자 이내.",
    TONE,
    "가운뎃점(·) 금지. 매수, 매도, 추천, 유망, 주목 같은 투자 권유 표현 금지. 이모지 금지.",
    '답은 JSON 하나만: {"list":[{"i":0,"body":"..."}]}',
  ].join("\n");
  const r = await askJson("미장 브리핑 말투", sys, JSON.stringify({ list: old.map((x, i) => ({ i, t: x.t, body: x.body })) }), 6000);
  let n = 0;
  for (const x of Array.isArray(r?.list) ? r.list : []) {
    const o = old[x?.i], body = String(x?.body || "").replace(/·/g, ", ").replace(/\s+/g, " ").trim();
    if (o && !o.tn && body.length >= 30) { o.body = body.slice(0, 320); o.tn = 1; n++; }
  }
  console.log(`[미장 브리핑] 말투 다시 쓰기 ${n}/${old.length}건`);
  return n ? list : null;
}

// 처음 켰을 때 한 건뿐이라 비어 보임(12-11 사용자 "너무 비어 있는데?") → 지난 14시간을 한 번만 거슬러 채움
//  자료: usnews.hist(영어 제목 [t, 티커, 제목]) + 나스닥·S&P 1시간봉(그 시각까지의 당일 등락률). 번역·점수가 없는 제목이라 홍보성은 Claude가 거름
async function backfill(list, { usnews, chart, now }) {
  const oldest = list.length ? Math.min(...list.map((x) => x.at)) : now;
  const H = 36e5, top = Math.floor(oldest / H) * H; // 가장 오래된 브리핑이 쓰인 시각의 정시 = 그 브리핑이 다룬 시간대의 끝
  const hourPct = async (sym) => {
    try { const r = await chart(sym, "5d", "60m"), ts = r.timestamp || [], c = r.indicators?.quote?.[0]?.close || [], dayOf = (t) => new Date((t - 5 * 3600) * 1000).toISOString().slice(0, 10);
      const rows = ts.map((t, i) => ({ t: t * 1000, c: c[i], d: dayOf(t) })).filter((x) => x.c != null), lastOf = {};
      for (const x of rows) lastOf[x.d] = x.c;
      const days = Object.keys(lastOf).sort();
      return (end) => { const b = rows.filter((x) => x.t < end && end - x.t <= 2 * H).pop(); if (!b) return null; const pd = days[days.indexOf(b.d) - 1]; return pd ? r2((b.c / lastOf[pd] - 1) * 100) : null; };
    } catch { return () => null; }
  };
  const [nq, sp] = [await hourPct("^IXIC"), await hourPct("^GSPC")];
  const buckets = [];
  for (let end = top; end > now - 14 * H && buckets.length < 7; end -= H) {
    const seen = new Set(), titles = (usnews?.hist || []).filter((x) => x[0] >= end - H && x[0] < end && x[2] && !seen.has(x[2]) && seen.add(x[2])).slice(0, 25).map((x) => x[2]);
    if (titles.length < 3) continue;
    const k = new Date(end - H + 9 * H);
    buckets.push({ i: buckets.length, end, kst: `${k.getUTCMonth() + 1}.${k.getUTCDate()} ${k.getUTCHours()}시대`, nasdaqDayPct: nq(end), spxDayPct: sp(end), titles });
  }
  console.log(`[미장 브리핑] 채울 시간대 ${buckets.length}개: ${buckets.map((b) => `${b.kst}(${b.titles.length}건, 나스닥 ${b.nasdaqDayPct})`).join(", ")}`);
  if (!buckets.length) return [];
  const sys = [
    "너는 한국 개인투자자용 미국 증시 앱 '돈산 미장노트'의 속보 브리핑 담당이다. 지난 밤 시간대별로 미국 시장에서 무슨 일이 있었는지 시간대마다 브리핑 하나씩 쓴다.",
    "입력 buckets: 시간대(kst, 한국 시각)마다 그 시간에 나온 미국 기사 영어 제목들과 그 시각까지의 나스닥·S&P500 당일 등락률(nasdaqDayPct, spxDayPct, 없으면 null).",
    "시장 전체, 금리, 연준, 지표, 대형주, 섹터에 영향 있는 소식만 골라라. 종목 추천, 전망, 'Prediction', '살 만한 주식' 같은 홍보성 제목은 무시. 쓸 소식이 없는 시간대는 건너뛰어라.",
    "t: 가장 중요한 한 가지를 담은 제목, 26자 이내, 명사형으로 끝냄. 시간대끼리 같은 제목 반복 금지.",
    "body: 2~3문장, 200자 이내. 숫자는 입력(제목과 등락률)에 있는 것만. 제목에 없는 원인, 전망, 세부 수치를 지어내지 마라. 제목을 그대로 베끼지 말고 사실만 풀어 써라.",
    TONE,
    "가운뎃점(·) 금지. 매수, 매도, 추천, 유망, 주목 같은 투자 권유 표현 금지. 이모지 금지.",
    '답은 JSON 하나만: {"list":[{"i":0,"t":"...","body":"..."}]}',
  ].join("\n");
  const r = await askJson("미장 브리핑 채우기", sys, JSON.stringify({ buckets: buckets.map(({ end, ...b }) => b) }), 4000);
  const out = [];
  for (const x of Array.isArray(r?.list) ? r.list : []) {
    const b = buckets[x?.i], t = String(x?.t || "").replace(/·/g, ", ").trim(), body = String(x?.body || "").replace(/·/g, ", ").replace(/\s+/g, " ").trim();
    if (b && t.length >= 4 && body.length >= 30 && !out.some((o) => o.at === b.end + 60e3)) out.push({ at: b.end + 60e3, t: t.slice(0, 40), body: body.slice(0, 300), bf: 1, tn: 1, src: [] });
  }
  return out;
}

// 이미 올라간 브리핑을 '기사 하나 = 브리핑 하나'로 다시 씀(12-13 한 번만, cf:1): 첫 근거 기사(매크로 속보가 먼저 들어감)만 요약. 근거 기사가 없는 글은 뺌
async function refact(list) {
  const todo = list.filter((x) => !x.ed && (x.src || []).length);
  const sys = [
    "너는 한국 개인투자자용 미국 증시 앱 '돈산 미장노트'의 속보 브리핑 담당이다. 기사 제목(src) 하나마다 브리핑 하나로, 그 기사에 있는 그대로 요약한다.",
    "사실 전달만. 기사 제목에 없는 원인, 연결, 해석, 평가, 시세 숫자는 모두 뺀다.",
    "t: 그 기사의 사건 하나, 26자 이내, 명사형. body: 1~2문장, 120자 이내.",
    TONE,
    "가운뎃점(·) 금지. 매수, 매도, 추천, 유망, 주목 같은 투자 권유 표현 금지. 이모지 금지.",
    '답은 JSON 하나만: {"list":[{"i":0,"t":"...","body":"..."}]}',
  ].join("\n");
  const r = await askJson("미장 브리핑 바로잡기", sys, JSON.stringify({ list: todo.map((x, i) => ({ i, src: x.src[0].ko || x.src[0].en })) }), 6000);
  if (!Array.isArray(r?.list)) return null;
  let n = 0;
  for (const x of r.list) {
    const o = todo[x?.i], t = String(x?.t || "").replace(/·/g, ", ").trim(), body = String(x?.body || "").replace(/·/g, ", ").replace(/\s+/g, " ").trim();
    if (o && t.length >= 4 && body.length >= 15) { o.t = t.slice(0, 40); o.body = body.slice(0, 240); o.src = [o.src[0]]; o.cf = 1; n++; }
  }
  console.log(`[미장 브리핑] 기사 그대로 다시 쓰기 ${n}/${todo.length}건`);
  if (n < todo.length / 2) return null; // 절반도 못 썼으면 지우지 않고 20분 뒤 다시
  const seen = new Set(); // 같은 기사로 쓴 브리핑이 여럿이면 처음 것만
  return list.filter((x) => x.ed || x.cf).sort((a, b) => a.at - b.at).filter((x) => x.ed || (!seen.has(x.src[0].url) && seen.add(x.src[0].url))).sort((a, b) => b.at - a.at);
}

// 기사 요약문 받기(12-13 사용자 "요약도 아니고 뭐도 아니고": 제목만 보고 "~짚은 기사네요"라고 씀)
//  RSS 요약문(d)이 없으면 기사 주소의 og:description(매체가 직접 단 한두 문장)을 읽음. 저장하지 않고 브리핑 쓸 때만 씀
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const unent = (s) => String(s || "").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/\s+/g, " ").trim();
async function lede(url) {
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(6000) });
    if (!r.ok) return "";
    const h = (await r.text()).slice(0, 300000);
    const m = h.match(/<meta[^>]+(?:property|name)=["'](?:og:description|description|twitter:description)["'][^>]*content=["']([^"']{30,})["']/i) || h.match(/<meta[^>]+content=["']([^"']{30,})["'][^>]*(?:property|name)=["'](?:og:description|description)["']/i);
    return m ? unent(m[1]).slice(0, 500) : "";
  } catch { return ""; }
}
// 기사 본문 앞부분 받기(12-13 사용자 "브리핑이 알맹이가 없다" → 본문 숫자까지 담기로, 카드 '그렇게 바꿔')
//  og:description + 본문 <p> 문단을 2,500자까지. 저장하지 않고 요약할 때만 씀(본문 복사 X). 못 읽으면 RSS 요약문으로
async function article(url) {
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(5000) });
    if (!r.ok) return "";
    const h = (await r.text()).slice(0, 800000).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ");
    const m = h.match(/<meta[^>]+(?:property|name)=["'](?:og:description|description)["'][^>]*content=["']([^"']{30,})["']/i);
    const ps = [...h.matchAll(/<p[\s>][\s\S]*?<\/p>/gi)].map((x) => unent(x[0].replace(/<[^>]+>/g, " "))).filter((t) => t.length > 50 && !/cookie|subscribe|sign up|newsletter|all rights reserved|advertis/i.test(t));
    return [m ? unent(m[1]) : "", ...ps].filter(Boolean).join(" ").slice(0, 2500);
  } catch { return ""; }
}
// 사실 전달 말투(12-13 사용자 "알맹이가 없다": '~네요', '~거죠' 같은 말꼬리 빼고 숫자로)
const FACT = "body: 2~3문장, 220자 이내. 기사 본문(d)에 있는 핵심 사실을 담는다: 누가, 무엇을, 얼마(금액, %, 수량), 언제, 무엇이 바뀌었나. 본문에 있는 숫자는 꼭 넣는다. 기사가 시장 영향(주가, 유가, 금리 등)을 숫자로 적었으면 그것도 넣는다. 본문에 없는 것은 쓰지 않는다. 문장은 '~습니다', '~입니다'로 끝내는 평서문. '~네요', '~거죠', '~구요', '~는데요' 같은 말꼬리와 감상, 평가는 금지.";

// 기사를 소개만 하고 내용이 없는 문장(메타 문장)
export const META = /기사(네요|입니다|예요|에요|가 나왔|가 있)|짚(은|었|어)|다룬|다뤘|분석(한|했)|살펴(본|봤)|소개(한|했)|의미인지|어떤 의미|제목에 적힌|내용은 이것이 전부|(본문|기사)(은|에는|에) .{0,20}(세부|추가).{0,20}(않았|없)/; // 뒤 셋: 본문을 못 읽고 쓴 티가 나는 글(12-26)

// 이미 올라간 브리핑을 기사 본문으로 한 번 다시 씀(12-13, cf:2). 본문을 못 읽은 글은 그대로 둠
async function refill(list) {
  const todo = [];
  for (const x of list) if (!x.ed && x.src?.[0]?.url && todo.length < 12) { const d = await article(x.src[0].url); if (d) todo.push({ x, d }); }
  console.log(`[미장 브리핑] 본문 읽은 글 ${todo.length}/${list.length}건`);
  if (!todo.length) return null;
  const sys = [
    "너는 한국 개인투자자용 미국 증시 앱 '돈산 미장노트'의 속보 브리핑 담당이다. 기사 하나마다 브리핑 하나를 기사 본문(d)으로 다시 쓴다.",
    FACT,
    "t: 그 기사의 사건 하나, 핵심 숫자가 있으면 넣어서, 26자 이내, 명사형. 기사를 소개하는 말 금지. 가운뎃점(·), 투자 권유 표현, 이모지 금지.",
    '답은 JSON 하나만: {"list":[{"i":0,"t":"...","body":"..."}]}',
  ].join("\n");
  const r = await askJson("미장 브리핑 본문", sys, JSON.stringify({ list: todo.map((o, i) => ({ i, title: o.x.src[0].en || o.x.src[0].ko, d: o.d })) }), 6000);
  if (!Array.isArray(r?.list)) return null;
  let n = 0;
  for (const y of r.list) {
    const o = todo[y?.i]?.x, t = String(y?.t || "").replace(/·/g, ", ").trim(), body = String(y?.body || "").replace(/·/g, ", ").replace(/\s+/g, " ").trim();
    if (o && t.length >= 4 && body.length >= 30 && !META.test(body)) { o.t = t.slice(0, 40); o.body = body.slice(0, 320); n++; }
  }
  console.log(`[미장 브리핑] 본문으로 다시 쓰기 ${n}/${todo.length}건`);
  return n ? list : null;
}

export async function usFlash(prev, { items = [], us, usnews, chart, now = Date.now() } = {}) {
  let list = (prev?.list || []).filter((x) => now - x.at < 36 * 36e5 && (x.ed || !META.test(x.body || ""))); // 내용 없이 기사 소개만 한 글은 뺌
  list = dropRepeats(list);
  if (prev && !prev.dd) { const n = list.length; list = dedupeList(list); prev = { ...prev, dd: 1, list }; console.log(`[미장 브리핑] 쌓인 중복 정리 ${n}→${list.length}건`); }
  if (!prev?.bf && list.length && list.length < 5 && chart && process.env.ANTHROPIC_API_KEY) {
    let add = [];
    try { add = await backfill(list, { usnews, chart, now }); } catch (e) { console.warn(`[미장 브리핑] 거슬러 채우기 실패: ${e.message}`); return prev; } // 실패하면 다음 실행 때 다시
    console.log(`[미장 브리핑] 지난 시간대 ${add.length}건 채움`);
    if (!add.length) return prev; // 못 썼으면 다음 실행 때 다시
    list = [...list, ...add].sort((a, b) => b.at - a.at).slice(0, 30);
    return { bf: 1, list };
  }
  if (prev && !prev.cf && list.length && process.env.ANTHROPIC_API_KEY && now - (prev?.rt || 0) > 20 * 60e3) {
    let done = null;
    try { done = await refact(list); } catch (e) { console.warn(`[미장 브리핑] 다시 쓰기 실패: ${e.message}`); }
    return done ? { ...prev, list: done, cf: 1 } : { ...prev, list, rt: now };
  }
  if (prev?.cf === 1 && list.length && process.env.ANTHROPIC_API_KEY && now - (prev?.rt || 0) > 20 * 60e3) {
    let done = null;
    try { done = await refill(list); } catch (e) { console.warn(`[미장 브리핑] 본문으로 다시 쓰기 실패: ${e.message}`); }
    const rc = (prev.rc || 0) + 1; // 본문을 계속 못 읽으면 3번 뒤 포기
    return done ? { ...prev, list: done, cf: 2 } : { ...prev, list, rt: now, rc, ...(rc >= 3 ? { cf: 2 } : {}) };
  }
  if (list.some((x) => !x.tn) && process.env.ANTHROPIC_API_KEY && now - (prev?.rt || 0) > 20 * 60e3) { // 실패하면 20분 뒤 다시
    let done = null;
    try { done = await retone(list); } catch (e) { console.warn(`[미장 브리핑] 말투 다시 쓰기 실패: ${e.message}`); }
    return { ...prev, list, ...(done ? {} : { rt: now }) };
  }
  const top = list.find((x) => !x.ek); // 지표 발표 글(econFlash, ek)은 정시 브리핑 시계에 안 셈
  if (!process.env.ANTHROPIC_API_KEY) return prev || null;
  const last = Math.max(top?.at || 0, prev?.tr || 0); // tr: 새 사실이 없어 Claude가 건너뛴 시각(같은 시간에 또 묻지 않게)
  const since = Math.max(top?.at || 0, now - 3 * 36e5);
  const recentB = list.filter((x) => now - x.at < 24 * 36e5);
  const used = coveredBy(recentB); // 24시간 안 브리핑 근거로 이미 쓴 소식
  const pool = (usnews?.list || []).filter((x) => x.ko && x.s != null && x.s >= 40);
  // 새 매크로 속보: 처음 본 지 6시간 안이고 아직 브리핑 '제목'으로 다룬 적 없는 것 → 무조건 넣고 제목으로(must). 낱말만 걸린 건 50점↑만
  //  (12-11 14시 브리핑이 이란 소식을 마지막 문장에 묻어 버린 문제: 근거에 썼어도 제목이 매크로가 아니었으면 다시 올림)
  //  12-13: 제목 낱말만 보지 않고 '매크로 속보로 쓴 브리핑(mac)의 근거'이거나 이미 다룬 표시(dn)가 있으면 다룬 것으로 침
  const ledBy = coveredBy(list.filter((b) => now - b.at < 24 * 36e5 && (b.mac || MACRO.test(b.t || ""))));
  // mq: 매크로 속보 보관함(6시간). 해외뉴스 목록(최대 50건)에서 밀려나도 브리핑이 놓치지 않게(12-11 결의안 기사가 목록에서 빠져 브리핑에 안 들어감)
  const mq = new Map((prev?.mq || []).filter((x) => now - x.fs < 6 * 36e5).map((x) => [x.url, x]));
  if (prev?.mqv !== 2) for (const h of usnews?.hist || []) if (now - h[0] < 12 * 36e5 && STRICT.test(h[2] || "") && !(usnews?.list || []).some((x) => x.en === h[2])) mq.set(`hist:${h[2]}`, { url: `hist:${h[2]}`, en: h[2], ko: "", s: 60, fs: now, src: "" }); // 처음 한 번: 이미 밀려난 기사
  for (const x of pool) if (isMacro(x) && (x.b || x.s >= 50) && now - seenAt(x) < 6 * 36e5) { const o = mq.get(x.url); mq.set(x.url, { url: x.url, en: x.en, ko: x.ko, s: x.s, ...(x.b ? { b: 1 } : {}), fs: o?.fs && o.fs < seenAt(x) ? o.fs : seenAt(x), src: x.src, ...(o?.dn ? { dn: o.dn } : {}) }); }
  const doneQ = [...mq.values()].filter((x) => x.dn), sameAsDone = (x) => doneQ.some((d) => d !== x && Math.max(simTitle(x.en, d.en), simTitle(x.ko, d.ko)) >= 0.75);
  const must = [...mq.values()].filter((x) => !x.dn && !ledBy(x) && !sameAsDone(x)).sort((a, b) => (EVENT.test(b.en) ? 1 : 0) - (EVENT.test(a.en) ? 1 : 0) || (b.b || 0) - (a.b || 0) || b.s - a.s).slice(0, 4);
  // 정시 브리핑은 한 시간에 한 번. 단 매크로 속보는 바로(12-11 사용자 "좀 중요한 거는 바로 ㄱㄱ해"): 해외뉴스 5분 갱신에 잡히면 그 실행에서 바로 씀(10분 안 연달아는 X)
  const markDone = () => { for (const x of must) mq.set(x.url, { ...mq.get(x.url), dn: now }); return [...mq.values()]; };
  if (last && kstHour(last) === kstHour(now) && !(must.length && now - last >= 10 * 60e3)) return { ...prev, list, mq: [...mq.values()], mqv: 2 };
  const mu = new Set(must.map((x) => x.url));
  const rest = pool.filter((x) => seenAt(x) > since && !used(x) && !mu.has(x.url)).sort((a, b) => b.s - a.s).slice(0, 10 - must.length);
  let news = [...must, ...rest];
  for (const x of news.slice(0, 8)) { if (/^https:\/\/news\.google\./.test(x.url)) continue; /* 구글뉴스 이동 주소는 본문이 없음, 제목 사실만 */ const a = await article(x.url); x.d = a || x.d || await lede(x.url); }
  news = news.filter((x) => x.d || mu.has(x.url)); // 요약할 내용이 없는 기사는 브리핑에 안 씀(매크로 속보는 제목 사실만으로)
  // 이미 다룬 매크로 소식도 6시간 동안은 배경으로 넘김: 유가, 금리가 계속 움직일 때 원인을 같이 말하게
  const macro = [...mq.values()].filter((x) => !mu.has(x.url)).sort((a, b) => b.s - a.s).slice(0, 4).map((x) => x.ko || x.en);
  const mode = usMode(now);
  if ((mode === "post" && news.length < 3 && !must.length) || !news.length) return prev ? { ...prev, list, mq: [...mq.values()], mqv: 2 } : null; // 장 닫혀 있고 새 소식도 없으면 이 시간은 건너뜀(기사 없이 시세 숫자만으로는 안 씀)
  const px = {}, ix = [];
  for (const [id, n] of IDS) {
    const it = items.find((x) => x.id === id && x.price != null);
    if (!it) continue;
    px[id] = it.price;
    const was = top?.px?.[id];
    ix.push({ n, p: it.price, dayPct: it.pct, ...(was ? { sinceLastPct: r2((it.price / was - 1) * 100) } : {}) });
  }
  const F = {
    mode, kstNow: new Date(now + 9 * 36e5).toISOString().slice(0, 16).replace("T", " "),
    hoursSinceLast: top ? r2((now - top.at) / 36e5) : null, lastTitle: top?.t || "",
    news: news.map((x, i) => ({ i, t: x.ko || x.en, en: x.en, d: x.d || "", k: x.k || "", src: x.src, brk: x.b ? 1 : 0, ...(mu.has(x.url) ? { must: 1 } : {}) })),
    recent: recentB.map((x, i) => ({ t: x.t, ...(i < 8 ? { body: x.body } : {}) })), // 12-23: 6시간 4건만 넘겨 아침에 쓴 사건을 저녁에 또 씀 → 24시간 전부
  };
  // 12-13 사용자 "있는 그대로의 기사를 요약해야지", "쓸데없는 거 쓰지 말고 사실 전달만": 브리핑 한 건 = 기사 한 건 요약. 기사끼리 엮지 않고, 기사에 없는 시세나 해석을 붙이지 않음
  const sys = [
    "너는 한국 개인투자자용 미국 증시 앱 '돈산 미장노트'의 속보 브리핑 담당이다. news(해외 기사 제목 번역) 중 중요한 기사를 골라 기사 하나당 브리핑 하나로 요약한다.",
    "원칙: 사실 전달만. 그 기사 제목에 있는 내용만 쓴다. 다른 기사 내용, 시세 숫자, 원인, 연결, 해석, 전망, 평가('눈에 띄네요', '시장을 끌었다' 등)를 보태지 마라.",
    "news 중 must=1은 매크로 속보(지정학, 유가, 금리와 연준, 관세, 셧다운)다. 있으면 반드시 고른다.",
    "고를 기사: must 전부 + 시장 전체나 큰 섹터에 영향 있는 기사. 합쳐 최대 3개. 같은 사건을 다룬 기사가 여럿이면 하나만. recent(최근 24시간에 이미 올린 브리핑)에 있는 사건은 새 사실이 없으면 고르지 마라. 고를 게 없으면 {\"skip\":1}.",
    "d는 기사 본문 앞부분(영어)이다. " + FACT + " 기사를 소개하는 말('~짚은 기사네요', '~를 다뤘습니다', '~를 분석했습니다', '어떤 의미인지') 금지. 기사 속 사실 그 자체를 말하라.",
    "d가 비어 있으면 제목에 적힌 사실만 한 문장으로 쓴다. 제목이나 d가 분석, 의견, 질문, 전망형('~의 의미', '~할까', '~해야 할 이유')이라 전할 사실이 없으면 그 기사는 고르지 마라.",
    "지난 일 다시 쓰기 금지(12-14 점검: 12월 7일 테슬라, 스페이스X 합병 결렬이 일주일 뒤 새 소식처럼 올라옴): d 속 사건이 kstNow보다 이틀 넘게 지난 일이고 그 뒤 새로 나온 사실이 없으면 그 기사는 고르지 마라. 새 사실이 있으면 그 새 사실을 제목과 첫 문장에 쓴다.",
    "여러 소식을 모은 기사(오늘 알아야 할 N가지, 주간 프리뷰, 선물 동향 모음)는 그중 가장 중요한 사실 하나만 쓴다. 관계없는 소식을 한 제목이나 한 body에 묶지 마라. body에 없는 사실을 제목에 쓰지 마라.",
    "t: 그 기사의 사건 하나, 핵심 숫자가 있으면 넣어서, 26자 이내, 명사형으로 끝냄. 영어면 한국어로. 제목의 동사를 부풀리지 마라(advance=진전, pass=통과, consider=검토, 진전을 통과로 쓰지 않는다).",
    "가운뎃점(·) 금지. 매수, 매도, 추천, 유망, 주목 같은 투자 권유 표현 금지. 이모지 금지.",
    '답은 JSON 하나만: {"list":[{"i":0,"t":"...","body":"..."}]} 또는 {"skip":1}',
  ].join("\n");
  const r = await askJson("미장 브리핑", sys, JSON.stringify(F), 2000);
  const outs = [], seenI = new Set();
  for (const x of Array.isArray(r?.list) ? r.list : []) {
    const n = news[x?.i], t = String(x?.t || "").replace(/·/g, ", ").replace(/向/g, "행").trim(), body = String(x?.body || "").replace(/·/g, ", ").replace(/向/g, "행").replace(/\s+/g, " ").trim();
    if (!n || seenI.has(x.i) || t.length < 4 || body.length < 15 || META.test(body)) continue;
    if (repeats({ t, body, at: now }, [...outs, ...recentB])) { console.log(`[미장 브리핑] 같은 사건 되풀이라 뺌: ${t}`); continue; }
    seenI.add(x.i);
    // 12-17 사용자 "시간 왜 이러냐"(정시 배치라 00:00 셋): nt = 기사 시각(발행, 없으면 처음 본 시각), 화면은 이걸 보여 줌
    outs.push({ at: now - outs.length * 1000, nt: Math.min(n.t || now, seenAt(n) || now, now), t: t.slice(0, 40), body: body.slice(0, 320), mode, px, src: [{ ko: n.ko || n.en, en: n.en, url: n.url, s: n.src }], tn: 1, cf: 1, ...(mu.has(n.url) ? { mac: 1 } : {}) });
    if (outs.length >= 3) break;
  }
  if (!outs.length) { console.log(`[미장 브리핑] 새 사실 없음, 건너뜀(뉴스 ${news.length}건, 속보 ${must.length}건)`); return { ...prev, list, mq: markDone(), mqv: 2, tr: now }; }
  return { ...(prev?.bf ? { bf: 1 } : {}), dd: 1, cf: 2, mq: markDone(), mqv: 2, list: [...outs, ...list].slice(0, 40) };
}
