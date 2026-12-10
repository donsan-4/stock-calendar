// 미장노트 '주요뉴스' 해외 기사(12-10 사용자 "해외 개별주, 섹터 뉴스로 넣고 번역본"): 제목·출처·링크만 (본문 복사 X)
//  사용자 "그냥 아예 번역본으로, 해외기사를" → 한국 기사(usnews.mjs 네이버)는 안 씀
//  야후 파이낸스 RSS(없으면 나스닥 RSS) → 지수(시장 칸) + 화면에 뜬 종목·빅테크(종목 칸) + 섹터 ETF(섹터 칸), 최근 24시간
//  ko: ANTHROPIC_API_KEY 있으면 Claude 로 제목만 한글 번역(한 번 번역한 주소는 다시 안 함). 없으면 영어 제목만
//  15분에 한 번만 다시 받음. 결과는 market.json usnews = { at, src: "en", list: [{ t, en, ko?, url, src, tk?, tn?, g: "mkt"|"stk"|"sec" }] }
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const BIG = ["NVDA", "AAPL", "MSFT", "GOOGL", "AMZN", "META", "TSLA", "AVGO"];
const BIG_KO = { NVDA: "엔비디아", AAPL: "애플", MSFT: "마이크로소프트", GOOGL: "알파벳", AMZN: "아마존", META: "메타", TSLA: "테슬라", AVGO: "브로드컴" };
export const MKT = ["^GSPC", "^IXIC", "^DJI"]; // 시장 전체 기사(지수 RSS)
export const SECT = [["SOXX", "반도체"], ["XLK", "기술"], ["XLE", "에너지"], ["XLV", "헬스케어"], ["XLF", "금융"], ["ITA", "방산·항공"], ["XLI", "산업재"]];
const MAX_TK = 24, PER_TK = 3, MAX_LIST = 70;

const dec = (s) => String(s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;|&#8217;/g, "'").replace(/&#8216;/g, "'").replace(/&#822[01];/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const tag = (x, k) => dec((x.match(new RegExp(`<${k}[^>]*>([\\s\\S]*?)</${k}>`)) || [])[1]);
function parseRss(xml) {
  return [...String(xml).matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, x]) => ({ title: tag(x, "title"), url: tag(x, "link"), t: Date.parse(tag(x, "pubDate")), src: tag(x, "source") })).filter((x) => x.title && /^https?:/.test(x.url) && Number.isFinite(x.t));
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
const WIRE = [["https://www.cnbc.com/id/100003114/device/rss/rss.html", "CNBC"], ["https://www.cnbc.com/id/10000664/device/rss/rss.html", "CNBC"], ["https://www.cnbc.com/id/19854910/device/rss/rss.html", "CNBC"], ["https://feeds.content.dowjones.io/public/rss/mw_topstories", "MarketWatch"], ["https://feeds.content.dowjones.io/public/rss/mw_marketpulse", "MarketWatch"]];
const words = (t) => new Set(String(t).toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 3));
function same(a, b) { const A = words(a), B = words(b); if (!A.size || !B.size) return false; let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.min(A.size, B.size) >= 0.7; }
const NOISE = /\b(podcast|webinar|sponsored|press release:|ETF Daily|top \d+ stocks to buy|should you buy|is it time to buy|millionaire|retire)\b/i;

// Claude 제목 번역: { 번호: 영어 } → { 번호: 한글 }
async function translate(items) {
  if (!process.env.ANTHROPIC_API_KEY || !items.length) return {};
  let Anthropic;
  try { const m = await import(process.env.ANTHROPIC_SDK || "@anthropic-ai/sdk"); Anthropic = m.default?.default || m.default || m.Anthropic; }
  catch (e) { console.warn(`[미장 해외뉴스] SDK 없음: ${e.message}`); return {}; }
  const src = Object.fromEntries(items.map((x, i) => [String(i), x.en]));
  try {
    const res = await new Anthropic().beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 6000,
      output_config: { effort: "low" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: "미국 증시 기사 제목을 한국 개인 투자자가 바로 알아보게 자연스러운 한국어 기사 제목으로 옮긴다. 뜻을 더하거나 빼지 않는다. 회사 이름은 한국에서 흔히 쓰는 이름(엔비디아, 애플 등), 처음 보는 회사는 영어 그대로. 가운뎃점(·)을 쓰지 않는다. 결과는 JSON 객체 하나만: {\"번호\": \"한국어 제목\"}.",
      messages: [{ role: "user", content: JSON.stringify(src) }],
    });
    if (res.stop_reason === "refusal") { console.warn("[미장 해외뉴스] 번역 거절"); return {}; }
    const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    const m = text.match(/\{[\s\S]*\}/), j = m ? JSON.parse(m[0]) : {};
    const out = {};
    items.forEach((x, i) => { const k = typeof j[String(i)] === "string" ? j[String(i)].replace(/\s+/g, " ").trim() : ""; if (k) out[x.url] = k.slice(0, 140); });
    return out;
  } catch (e) { console.warn(`[미장 해외뉴스] 번역 실패: ${e.message}`); return {}; }
}

// prev: 지난 usnews.en, want: [[티커, 한글 이름]] 화면에 뜬 종목(조회순위·등락률·특징 종목) 순서대로
export async function usNewsEn(prev, want = [], now = Date.now()) {
  if (prev?.at && now - prev.at < 15 * 60e3) return prev;
  const tks = new Map();
  for (const s of BIG) tks.set(s, BIG_KO[s]);
  for (const [s, n] of want) if (s && /^[A-Z][A-Z.]{0,5}$/.test(s) && !tks.has(s) && tks.size < MAX_TK) tks.set(s, n || "");
  const since = now - 24 * 3600e3, raw = [];
  const end = Date.now() + 90e3; // 시장 지표 갱신이 늦어지지 않게 RSS는 최대 90초
  const take = async (sym, extra) => {
    if (Date.now() > end) return;
    const a = (await feed(sym)).filter((x) => x.t >= since && x.t <= now + 600e3 && !NOISE.test(x.title) && srcRank(x.src) >= 0)
      .sort((p, q) => srcRank(q.src) - srcRank(p.src) || q.t - p.t).slice(0, PER_TK);
    for (const x of a) raw.push({ ...x, ...extra });
  };
  for (const [s, n] of tks) await take(s, { g: "stk", tk: s, ...(n ? { tn: n } : {}) });
  for (const [s, k] of SECT) await take(s, { g: "sec", tk: s, tn: k });
  for (const [u, nm] of WIRE) {
    if (Date.now() > end) break;
    try { for (const x of (await rss(u)).filter((x) => x.t >= since && x.t <= now + 600e3 && !NOISE.test(x.title)).slice(0, 8)) raw.push({ ...x, src: nm, g: "mkt" }); }
    catch (e) { console.warn(`[미장 해외뉴스] ${nm}: ${e.message}`); }
  }
  for (const s of MKT) await take(s, { g: "mkt" });
  if (!raw.length) return prev ? { ...prev, stale: true } : null;
  raw.sort((a, b) => b.t - a.t);
  const list = [], CAP = { stk: 36, sec: 14, mkt: 20 }, cnt = {};
  for (const x of raw) {
    if (list.some((y) => y.url === x.url || same(y.en, x.title))) continue;
    if ((cnt[x.g] = (cnt[x.g] || 0) + 1) > CAP[x.g]) continue; // 같은 기사가 여러 종목에 걸리면 먼저 온(종목) 것 하나만
    list.push({ t: x.t, en: x.title.slice(0, 200), url: x.url, src: x.src.slice(0, 40), g: x.g, ...(x.tk ? { tk: x.tk } : {}), ...(x.tn ? { tn: x.tn } : {}) });
    if (list.length >= MAX_LIST) break;
  }
  // 번역: 예전에 번역한 주소는 그대로, 새것만
  const old = new Map((prev?.list || []).filter((x) => x.ko).map((x) => [x.url, x.ko]));
  for (const x of list) if (old.has(x.url)) x.ko = old.get(x.url);
  const need = list.filter((x) => !x.ko);
  for (let i = 0; i < need.length; i += 40) {
    const ko = await translate(need.slice(i, i + 40));
    for (const x of need) if (ko[x.url]) x.ko = ko[x.url];
  }
  return { at: now, src: "en", list };
}

if (process.argv[2] === "--test") {
  const xml = `<rss><channel><item><title><![CDATA[Nvidia &amp; Microsoft extend AI deal]]></title><link>https://finance.yahoo.com/news/a.html</link><pubDate>Wed, 09 Dec 2026 21:00:00 +0000</pubDate></item><item><title>Podcast: markets</title><link>https://x.com/b</link><pubDate>Wed, 09 Dec 2026 20:00:00 +0000</pubDate></item></channel></rss>`;
  console.log(parseRss(xml), NOISE.test("Podcast: markets"), same("Nvidia and Microsoft extend AI deal", "Microsoft, Nvidia extend AI deal"));
}
