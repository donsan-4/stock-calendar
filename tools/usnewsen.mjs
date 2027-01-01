// 미장노트 '주요뉴스' 해외 기사(12-10 사용자 "해외 개별주, 섹터 뉴스로 넣고 번역본"): 제목·출처·링크만 (본문 복사 X)
//  사용자 "그냥 아예 번역본으로, 해외기사를" → 한국 기사(usnews.mjs 네이버)는 안 씀
//  야후 파이낸스 RSS(없으면 나스닥 RSS) → 지수(시장 칸) + 화면에 뜬 종목·빅테크(종목 칸) + 섹터 ETF(섹터 칸), 최근 24시간
//  ANTHROPIC_API_KEY 있으면 Claude 가 제목 번역(ko)·섹터(k)·신연확(l)·점수(s) 판정(한 번 한 주소는 다시 안 함). 없으면 영어 제목만
//  15분에 한 번만 다시 받음. 결과는 market.json usnews = { at, src: "en", list: [{ t, en, ko?, url, src, tk?, tn?, g: "mkt"|"stk"|"sec" }] }
import { askJson } from "./claude.mjs";
import { isMacro } from "./usflash.mjs";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const BIG = ["NVDA", "AAPL", "MSFT", "GOOGL", "AMZN", "META", "TSLA", "AVGO"];
const BIG_KO = { NVDA: "엔비디아", AAPL: "애플", MSFT: "마이크로소프트", GOOGL: "알파벳", AMZN: "아마존", META: "메타", TSLA: "테슬라", AVGO: "브로드컴" };
export const MKT = ["^GSPC", "^IXIC", "^DJI"]; // 시장 전체 기사(지수 RSS)
export const SECT = [["SOXX", "반도체"], ["XLK", "기술"], ["XLE", "에너지"], ["XLV", "헬스케어"], ["XLF", "금융"], ["ITA", "방산·항공"], ["XLI", "산업재"]];
const MAX_TK = 24, PER_TK = 4; // 12-10 사용자 "기사 너무 많다, 어차피 다 안 봄" → 후보 50, 화면엔 점수 높은 20건만(usnote.js)

const dec = (s) => String(s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;|&#8217;/g, "'").replace(/&#8216;/g, "'").replace(/&#822[01];/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/\s+/g, " ").trim();
const tag = (x, k) => dec((x.match(new RegExp(`<${k}[^>]*>([\\s\\S]*?)</${k}>`)) || [])[1]);
function parseRss(xml) {
  return [...String(xml).matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, x]) => ({ title: tag(x, "title"), url: tag(x, "link"), t: Date.parse(tag(x, "pubDate")), src: tag(x, "source"), d: tag(x, "description").slice(0, 500) })).filter((x) => x.title && /^https?:/.test(x.url) && Number.isFinite(x.t));
}
async function rss(url) {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/rss+xml, application/xml, text/xml" }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return parseRss(await r.text());
}
async function feed(sym) {
  try { const a = await rss(`https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(sym)}&region=US&lang=en-US`); if (a.length) return a.map((x) => ({ ...x, src: x.src || "Yahoo Finance" })); }
  catch (e) { console.warn(`[미장 해외뉴스] 야후 ${sym}: ${e.message}`); }
  try { return (await rss(`https://www.nasdaq.com/feed/rssoutbound?symbol=${encodeURIComponent(sym)}`)).map((x) => ({ ...x, src: x.src || "Nasdaq" })); }
  catch (e) { console.warn(`[미장 해외뉴스] 나스닥 ${sym}: ${e.message}`); return []; }
}
// 출처 순위(12-10 사용자 "잘 쓴 핏한 기사면 그걸로, 아니면 주요 외신"): 주요 외신 먼저, 홍보·추천형 매체는 뺌
const TOP = /reuters|bloomberg|wall street journal|wsj|cnbc|barron|marketwatch|financial times|\bft\b|associated press|\bap\b|the information|axios|nikkei|new york times|fortune|business insider|yahoo finance/i;
const JUNK = /motley fool|fool\.com|zacks|investorplace|gurufocus|simply wall|24\/7 wall|insider monkey|benzinga|seeking alpha|tipranks|marketbeat|stocktwits|accesswire|globenewswire|business wire|pr newswire|newsfile/i;
const srcRank = (s) => (TOP.test(s) ? 2 : JUNK.test(s) ? -1 : 1);
// 주요 외신 시장 기사 RSS(공개 피드). 안 되면 조용히 건너뜀
const WIRE = [["https://www.cnbc.com/id/100003114/device/rss/rss.html", "CNBC"], ["https://www.cnbc.com/id/10000664/device/rss/rss.html", "CNBC"], ["https://www.cnbc.com/id/19854910/device/rss/rss.html", "CNBC"], ["https://feeds.content.dowjones.io/public/rss/mw_marketpulse", "MarketWatch"]];
// 통신사 첫 보도(2027-01-02 사용자 "트럼프가 이란공습 개시했다는데 왜 속보반영 안되냐"): 야후와 CNBC에는 30분 넘게 안 올라와 빠짐
//  → 로이터, 블룸버그, 악시오스, AP, WSJ 제목을 구글뉴스 RSS로 같이 받음. 스포츠, 사건사고가 섞여 와서 시장을 움직일 주제만 추리고, 같은 사건은 먼저 나온 것 하나만
export const FAST = "https://news.google.com/rss/search?q=" + encodeURIComponent("(site:reuters.com OR site:bloomberg.com OR site:axios.com OR site:apnews.com OR site:wsj.com) when:3h") + "&hl=en-US&gl=US&ceid=US:en";
const FAST_KEY = /\btrump\b|white house|export (ban|curb|control|rule|limit)|chip ?(maker|export|sale|bill|law|curb)|xi jinping|supreme court/i;
export function pickFast(items, since, now) {
  const out = [];
  for (const x of [...items].sort((a, b) => a.t - b.t)) {
    const src = x.src || "", title = (src && x.title.endsWith(` - ${src}`) ? x.title.slice(0, -src.length - 3) : x.title).trim();
    if (title.length < 15 || x.t < since || x.t > now + 600e3 || noise(title)) continue;
    if (!(isMacro({ en: title }) || FAST_KEY.test(title)) || out.some((y) => same(y.title, title, 0.6))) continue;
    out.push({ title, url: x.url, t: x.t, src, d: "", g: "fast" }); // d: 구글 RSS 요약문은 제목 되풀이라 안 씀
  }
  return out;
}
const words = (t) => new Set(String(t).toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 3));
function same(a, b, min = 0.7) { const A = words(a), B = words(b); if (!A.size || !B.size) return false; let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.min(A.size, B.size) >= min; }
const NOISE = /\b(podcast|webinar|sponsored|press release:|ETF Daily|top \d+ stocks to buy|should (you|i) (buy|invest|pay)|is it (time|too (early|late)) to buy|millionaire|retire)\b/i;
// 12-25 사용자 "왜케뉴스가적지": 새 소식이 아닌 투자 권유, 자동 생성 글이 종목마다 4칸을 차지해 진짜 기사를 밀어냄 → 받을 때 뺌
const FLUFF = /^BC-|^prediction:|make you rich|what you (should|need to) know|some facts (to consider|worth knowing)|laps the stock market|outpaces? stock market|\$[\d,]+ (invest|in \w+ (stock|became))|how many shares of|invested then|if you invest \$|(could|will|would) be worth (this much|by|in 20)|which (is the better buy|could be worth more|.* clearer path)|stocks? to (buy|short|consider)\b|(stock|today) a buy|finally a buy|now the time to buy|how (low|much further|much|long) (can|could|has) .*\?|(under|over)weight position|^own .*\?|dividend stocks?\b/i;

export const noise = (t) => NOISE.test(t) || FLUFF.test(t);
// 목록 고르기(12-25 사용자 "왜케뉴스가적지"): 새것 50건만 남기다 보니 밤사이 큰 기사(미중 휴전 연장, 칩 수출 법안)가 아침 잡기사에 밀려 사라짐
//  → 이미 점수 40↑로 화면에 나간 기사는 24시간 그대로 두고(많아야 KEEP건, 점수 높은 순), 새 기사 자리(CAP)는 따로 셈
// 12-30 사용자 카드 '시간 지나면 내리기': 어제 큰 기사가 아침까지 맨 위라 1시간에 2점씩 깎음(usnote.js newsRank와 같은 셈)
//  bornAt = 그 소식이 처음 나온 시각. CNBC는 같은 기사 시각을 나중에 새로 찍어서 옛 기사가 새것처럼 보임 → 제목이 거의 같으면 옛 시각, 딴 기사로 갈리면 새 시각
export const bornAt = (o, x) => (o && same(o.en, x.en) ? Math.min(o.t0 ?? Math.min(o.t, o.fs ?? o.t), x.t) : x.t);
const t0Of = (x) => x.t0 ?? Math.min(x.t, x.fs ?? x.t);
const KEEP = 40, CAP = { stk: 28, sec: 10, mkt: 12, fast: 12 }; // fast: 통신사 첫 보도 칸. 화면에서는 시장(mkt) 기사
export function pickList(raw, prev, since, wide = 1) {
  const row = (x) => ({ t: x.t, en: x.title.slice(0, 200), url: x.url, src: x.src.slice(0, 40), g: x.g === "fast" ? "mkt" : x.g, ...(x.tk ? { tk: x.tk } : {}), ...(x.tn ? { tn: x.tn } : {}), ...(x.d && x.d.length > 30 && x.d !== x.title ? { d: x.d } : {}) }); // d: RSS 요약문, 브리핑 요약용으로만(market.json엔 안 씀)
  const by = new Map(raw.map((x) => [x.url, x])), list = [], cnt = {};
  for (const k of (prev || []).filter((x) => x.s >= 40 && x.ko && t0Of(x) >= since).sort((a, b) => (b.s + t0Of(b) / 18e5) - (a.s + t0Of(a) / 18e5)).slice(0, KEEP)) list.push(by.has(k.url) ? row(by.get(k.url)) : { ...k });
  for (const x of [...raw].sort((a, b) => b.t - a.t)) {
    if (list.some((y) => y.url === x.url || same(y.en, x.title))) continue; // 같은 기사가 여러 종목에 걸리면 먼저 온(종목) 것 하나만
    if ((cnt[x.g] = (cnt[x.g] || 0) + 1) > CAP[x.g] * wide) continue;
    list.push(row(x));
  }
  return list.sort((a, b) => b.t - a.t);
}

// Claude 판정(12-10 사용자 "신선·연속·확장 라벨링, 중요한 건 분류·라벨링·스코어링"): 기사마다 한글 제목 + 섹터 + 신연확 + 점수
//  신선 = 기존에 없던 새 사실 / 연속 = 같은 회사·같은 소식이 최근 기사에 이어짐(테마가 자주 나온다는 이유로는 X) / 확장 = 다른 종목·테마로 번질 재료
//  라벨은 확신 있을 때만, 시장·업황·지수·추측 기사엔 없음. 점수 = 그 종목 주가를 움직일 크기(시총·매출 대비 재료 크기, 이미 알려진 반복이면 낮게)
const SECTORS = "반도체, AI소프트웨어, 소프트웨어, 빅테크, 전기차, 우주항공, 방산, 양자, 보안, 바이오, 헬스케어, 에너지, 원전, 전력설비, 금융, 증권, 코인, 소비재, 유통, 통신, 산업재, 원자재, 부동산, 시장";
async function judge(items, recent) {
  if (!items.length) return {};
  const src = Object.fromEntries(items.map((x, i) => [String(i), `${x.tk ? `[${x.tk}${x.tn ? ` ${x.tn}` : ""}] ` : ""}${x.en}`]));
  const j = (await askJson("미장 해외뉴스", [
        "너는 미국 주식을 매매하는 한국 트레이더다. 기사 제목마다 아래를 판정한다.",
        "ko: s가 40 이상인 기사만 쓴다(40 미만이면 ko를 빼서 비용 절약). 한국 개인 투자자가 바로 알아보는 자연스러운 한국어 기사 제목. 뜻을 더하거나 빼지 않는다. 회사 이름은 한국에서 흔히 쓰는 이름. 가운뎃점(·)을 쓰지 않는다.",
        `k: 지금 시장이 그 종목을 사고파는 테마 기준 섹터 하나(업종 이름보다 시장 테마). 가능하면 다음 중에서: ${SECTORS}.`,
        "l: 신연확 라벨 배열. 'f'=신선(기존에 없던 새 사실: 첫 계약, 첫 승인, 첫 공개), 'c'=연속(아래 최근 기사 목록에 같은 회사의 같은 소식이 이미 있고 이어지는 경우만, 테마가 자주 나온다는 이유로는 붙이지 않음), 'p'=확장(다른 종목이나 테마로 번지거나 후속 뉴스가 나올 재료). 확신이 없으면 빈 배열. 시장 전체, 업황, 지수, 금리, 추측, 의견, 목표주가 기사에는 라벨을 붙이지 않는다.",
        "s: 0~100 점수 = 지금 미국 시장의 내러티브(시장이 믿고 사고파는 이야기: AI 투자, 금리 인하, 관세 등)와 센티(투자 심리)에 영향을 주는 크기 + 해당 종목 주가를 움직일 크기. 시총과 매출 대비 재료 크기를 따진다(대형주의 흔한 규모 소식은 낮게, 작은 회사의 큰 첫 계약은 높게). 시장에 안 맞는 잡다한 기사, 이미 알려진 소식의 반복, 추측, 의견, 목표주가, 홍보, 개인 재테크 기사는 30 아래.",
        "b: 속보면 1, 아니면 빼기. 속보 = 미국 시장 전체를 바로 움직이는 새 발표나 사건(연준 금리 결정, 연준 의장과 이사 발언, CPI, PCE, 고용, GDP 같은 주요 지표 발표 결과, 관세와 정부 정책 발표, 지정학 큰 사건, 초대형 기업의 깜짝 발표). 시황 정리, 전망, 의견 기사는 속보 아님.",
        "결과는 JSON 객체 하나만: {\"번호\": {\"ko\": \"...\", \"k\": \"...\", \"l\": [\"f\"], \"s\": 70, \"b\": 1}}.",
      ].join("\n"), `최근 3일 이미 나온 기사 제목(연속 판단용):\n${recent.slice(0, 150).join("\n") || "(없음)"}\n\n판정할 기사:\n${JSON.stringify(src)}`, 12000)) || {};
    const out = {};
  items.forEach((x, i) => {
    const r = j[String(i)];
    if (!r || !Number.isFinite(+r.s)) return;
    out[x.url] = {
      ...(typeof r.ko === "string" && r.ko.trim() ? { ko: r.ko.replace(/\s+/g, " ").trim().slice(0, 140) } : {}),
      ...(typeof r.k === "string" && r.k.trim() ? { k: r.k.trim().slice(0, 12) } : {}),
      ...(Array.isArray(r.l) && r.l.filter((v) => ["f", "c", "p"].includes(v)).length ? { l: [...new Set(r.l.filter((v) => ["f", "c", "p"].includes(v)))] } : {}),
      s: Math.max(0, Math.min(100, Math.round(+r.s || 0))),
      ...(+r.b === 1 ? { b: 1 } : {}),
      kt: x.en, // 이 판정·번역이 본 원문 제목(12-12): 같은 주소에서 제목이 바뀌면 옛 번역을 안 물려줌
    };
  });
  return out;
}

// prev: 지난 usnews.en, want: [[티커, 한글 이름]] 화면에 뜬 종목(조회순위·등락률·특징 종목) 순서대로
export async function usNewsEn(prev, want = [], now = Date.now()) {
  if (prev?.at && now - prev.at < 5 * 60e3) return prev; // 12-10 사용자 "속보처럼": 15분 → 5분
  const tks = new Map();
  for (const s of BIG) tks.set(s, BIG_KO[s]);
  for (const [s, n] of want) if (s && /^[A-Z][A-Z.]{0,5}$/.test(s) && !tks.has(s) && tks.size < MAX_TK) tks.set(s, n || "");
  const since = now - 24 * 3600e3, raw = [];
  const wide = prev?.v === 2 ? 1 : 3; // 바뀐 뒤 첫 번은 넓게 받아 밀려난 밤사이 기사를 되찾음
  const end = Date.now() + 90e3; // 시장 지표 갱신이 늦어지지 않게 RSS는 최대 90초
  const take = async (sym, extra) => {
    if (Date.now() > end) return;
    const a = (await feed(sym)).filter((x) => x.t >= since && x.t <= now + 600e3 && !noise(x.title) && srcRank(x.src) >= 0)
      .sort((p, q) => srcRank(q.src) - srcRank(p.src) || q.t - p.t).slice(0, PER_TK * (wide > 1 ? 5 : 1));
    for (const x of a) raw.push({ ...x, ...extra });
  };
  try { const a = pickFast(await rss(FAST), now - 3 * 3600e3, now); raw.push(...a); console.log(`[미장 해외뉴스] 통신사 첫 보도 ${a.length}건`); }
  catch (e) { console.warn(`[미장 해외뉴스] 통신사: ${e.message}`); }
  for (const [s, n] of tks) await take(s, { g: "stk", tk: s, ...(n ? { tn: n } : {}) });
  for (const [s, k] of SECT) await take(s, { g: "sec", tk: s, tn: k });
  for (const [u, nm] of WIRE) {
    if (Date.now() > end) break;
    try { for (const x of (await rss(u)).filter((x) => x.t >= since && x.t <= now + 600e3 && !noise(x.title)).slice(0, 8)) raw.push({ ...x, src: nm, g: "mkt" }); }
    catch (e) { console.warn(`[미장 해외뉴스] ${nm}: ${e.message}`); }
  }
  for (const s of MKT) await take(s, { g: "mkt" });
  if (!raw.length) return prev ? { ...prev, stale: true } : null;
  const list = pickList(raw, prev?.list, since, wide);
  // 판정: 예전에 판정한 주소는 그대로, 새것만. 연속 판단용으로 최근 3일 제목 기록(hist) 같이 넘김
  const old = new Map((prev?.list || []).map((x) => [x.url, x]));
  // 12-12 사고: CNBC가 같은 주소에서 제목을 갈아 끼워('스콧, 서머타임 철회' → '상원, 예산안 통과') 옛 번역이 새 원문 밑에 붙음
  //  → 번역이 본 제목(kt)이 지금 제목과 다르면 판정·번역을 버리고 새 기사처럼 다시. kt가 없는 옛 기사는 값은 두되 한 번 다시 확인(rk)
  for (const x of list) {
    const o = old.get(x.url); x.t0 = bornAt(o, x); if (!o) continue;
    if (o.s == null && !o.jt) continue; // 아직 판정 못 한 기사는 처음 나온 시각만 물려받음
    if (o.fs != null) x.fs = o.fs;
    if (o.kt != null && o.kt !== x.en) continue;
    for (const k of ["ko", "k", "l", "s", "r2", "b", "jt", "kt", "rk"]) if (o[k] != null) x[k] = o[k];
    if (o.kt == null && o.s != null && !o.rk) { x.rk = 1; x.jt = 0; }
  }
  // fs = 우리가 처음 본 시각(12-11): 기사 시각(t)이 늦게 찍히거나 고쳐져서 브리핑 창(since)에서 빠지던 문제
  for (const x of list) if (x.fs == null) x.fs = wide > 1 ? x.t : now; // 되찾은 밤사이 기사는 새 속보로 안 침
  const hist = [...(prev?.hist || []), ...(prev?.list || []).map((x) => [x.t, x.tk || "", x.en])].filter((h) => h[0] >= now - 72 * 3600e3);
  const hs = new Set(), hist2 = hist.filter((h) => !hs.has(h[2]) && hs.add(h[2])).slice(-300);
  const need = list.filter((x) => (x.jt || 0) < 2 && (x.s == null || (x.s >= 40 && !x.ko && !x.r2) || (x.rk && x.kt == null))); // 12-12 비용: 판정이 와도 빠진 기사는 2번까지만 다시 보냄 // 40~49점은 예전에 번역을 안 했으니 한 번만 다시 // 점수 매긴 건 다시 안 보냄(낮은 점수는 번역도 안 함)
  for (let i = 0; i < need.length; i += 30) {
    const part = need.slice(i, i + 30);
    const r = await judge(part, hist2.filter((h) => !part.some((x) => x.en === h[2])).map((h) => `${h[1] ? `[${h[1]}] ` : ""}${h[2]}`).reverse());
    const got = Object.keys(r).length > 0; // 상한·크레딧·오류로 응답이 없으면 횟수 안 셈(다음에 다시)
    for (const x of part) { if (x.s != null) x.r2 = 1; if (r[x.url]) { if (x.rk && !r[x.url].ko) delete x.ko; Object.assign(x, r[x.url]); } else if (got) x.jt = (x.jt || 0) + 1; }
  }
  console.log(`[미장 해외뉴스] RSS 요약문 있는 기사 ${list.filter((x) => x.d).length}/${list.length}건`);
  return { at: now, src: "en", v: 2, list, hist: hist2.map((h) => [h[0], h[1], String(h[2]).slice(0, 160)]) };
}

if (process.argv[2] === "--test") {
  const xml = `<rss><channel><item><title><![CDATA[Nvidia &amp; Microsoft extend AI deal]]></title><link>https://finance.yahoo.com/news/a.html</link><pubDate>Wed, 09 Dec 2026 21:00:00 +0000</pubDate></item><item><title>Podcast: markets</title><link>https://x.com/b</link><pubDate>Wed, 09 Dec 2026 20:00:00 +0000</pubDate></item></channel></rss>`;
  console.log(parseRss(xml), NOISE.test("Podcast: markets"), same("Nvidia and Microsoft extend AI deal", "Microsoft, Nvidia extend AI deal"));
}
// 시험(usnews-dry.yml): 지금 기사로 돌려 화면에 뜰 것(40점↑)과 통신사 기사 판정을 로그에만 출력
if (process.argv[2] === "--live" && /usnewsen\.mjs$/.test(process.argv[1] || "")) {
  const r = await usNewsEn({ v: 2, list: [], hist: [] }), hm = (t) => new Date(t + 9 * 36e5).toISOString().slice(5, 16).replace("T", " ");
  for (const x of r?.list || []) if (x.s >= 40 || /news\.google/.test(x.url)) console.log(`${hm(x.t)} ${x.s ?? "-"}점${x.b ? " 속보" : ""} [${x.src}] ${x.ko || ""} | ${x.en}`);
}
