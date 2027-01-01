// 언론사 RSS 수집 비교(12-25~): 2027-01-25 네이버 검색 API 축소(하루 5,000건, 최신순 없어짐) 대비
//  지금 네이버로 모으는 방식(tgnews.mjs --live)은 그대로 두고, 같은 1분 루프 옆에서 언론사 RSS를 따로 모아 '얼마나 덮나'만 잽니다.
//  화면·텔방·당일뉴스 어디에도 쓰지 않음. 바꿀지는 이 기록을 보고 사용자가 정함.
//   node tools/rssnews.mjs <폴더> <tgnews.json>     한 번 받아 폴더의 rss.json 갱신 (disclosure.yml 루프, 기록은 rss-data 브랜치)
//   node tools/rssnews.mjs --report <rss.json>      날짜별 비교표
//  저장: 우리 기준(toCand)을 넘은 기사의 제목·링크·시각만. 본문·요약 없음. 최근 4일치, 날짜별 합계는 계속
//  SBS는 RSS를 비상업용으로만 허락한다고 적어 두어 뺌. 매일경제는 GitHub 서버를 막아(403) 뺌
import fs from "node:fs";
import path from "node:path";
import { toCand, listed } from "./tgnews.mjs";
import { similar, outletOf } from "./autonews.mjs";

const nd = (...hosts) => hosts.map((h) => `https://${h}/rss/allArticle.xml`); // 같은 기사 관리 프로그램을 쓰는 곳은 주소 꼴이 같음
export const FEEDS = [
  "https://www.yna.co.kr/rss/news.xml", "https://www.newsis.com/RSS/sokbo.xml", "https://www.newsis.com/RSS/economy.xml", "https://www.newsis.com/RSS/industry.xml",
  "http://rss.edaily.co.kr/edaily_news.xml", "https://rss.etoday.co.kr/eto/etoday_news_all.xml", "http://rss.mt.co.kr/mt_news.xml",
  "https://www.hankyung.com/feed/all-news", "https://www.hankyung.com/feed/finance", "https://www.fnnews.com/rss/r20/fn_realnews_all.xml",
  "https://view.asiae.co.kr/rss/all.htm", "https://biz.heraldcorp.com/rss/google/newsAll", "https://www.sedaily.com/rss/newsall",
  "https://biz.chosun.com/arc/outboundfeeds/rss/?outputType=xml", "https://www.chosun.com/arc/outboundfeeds/rss/?outputType=xml", "https://www.ajunews.com/rss/sokbo.xml",
  "https://rss.etnews.com/Section901.xml", "https://www.inews24.com/rss/news_all.xml", "https://zdnet.co.kr/feed", "https://cdn.bloter.net/rss/gns_allArticle.xml",
  "https://www.ddaily.co.kr/rss.xml", "https://rss.donga.com/total.xml", "https://www.viva100.com/rssAll.xml", "https://www.newsprime.co.kr/data/rss/news.xml",
  "https://www.khan.co.kr/rss/rssdata/total_news.xml", "https://www.kmib.co.kr/rss/data/kmibRssAll.xml", "https://www.seoul.co.kr/xml/rss/google_plan.xml",
  "http://www.segye.com/Articles/RSSList/segye_recent.xml", "https://www.hani.co.kr/rss/", "https://cdn.ebn.co.kr/rss/gns_allArticle.xml", "https://www.metroseoul.co.kr/news/rss",
  "https://www.joseilbo.com/Contents/rss/rss_total.php", "https://www.techm.kr/rss/allArticle.xml", "https://www.yonhapnewstv.co.kr/browse/feed/", "https://news.mtn.co.kr/rss",
  "https://www.newstomato.com/rss", "https://www.datatooza.com/rss_feed.php", "https://www.financialpost.co.kr/rss/S1N1.xml", "https://www.boannews.com/media/news_rss.xml",
  ...nd("news.einfomax.co.kr", "www.pinpointnews.co.kr", "www.digitaltoday.co.kr", "www.thefairnews.co.kr", "www.medipana.com", "www.mdtoday.co.kr", "www.econovill.com", "it.chosun.com",
    "www.slist.kr", "www.seoulfn.com", "www.paxetv.com", "www.enetnews.co.kr", "www.industrynews.co.kr", "www.infostockdaily.co.kr",
    // 이름 목록엔 없지만 네이버 후보에 자주 나온 곳(앱 당일뉴스 후보로만 쓰는 작은 언론사)
    "www.hansbiz.co.kr", "www.cbci.co.kr", "daily.hankooki.com", "www.shinailbo.co.kr", "www.joongangenews.com", "www.press9.kr", "www.m-i.kr", "www.greened.kr", "www.the-today.com",
    "www.thepublic.kr", "www.4th.kr", "www.newsworks.co.kr", "www.finomy.com", "www.epnc.co.kr", "www.newsroad.co.kr", "www.cstimes.com", "www.fetv.co.kr", "www.smartbizn.com",
    "www.newsian.co.kr", "www.datanet.co.kr", "www.the-biz.co.kr", "www.fntoday.co.kr", "www.pointdaily.co.kr", "www.newstnt.com", "www.ftoday.co.kr"),
];
const KEEP = 4 * 864e5, SAME = 0.6, NEAR = 3 * 3600e3;
const kst = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 16);

const clean = (s) => String(s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
// 시각: 시간대가 없는 'YYYY-MM-DD HH:MM(:SS)'는 한국 시각(GitHub 서버는 UTC라 그냥 읽으면 9시간 어긋남)
export function when(s) {
  const m = String(s || "").trim().match(/^(\d{4})[-./](\d\d)[-./](\d\d)[ T](\d\d:\d\d)(:\d\d)?$/);
  return m ? Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}${m[5] || ":00"}+09:00`) : Date.parse(s);
}
export function parseFeed(xml) {
  return [...String(xml).matchAll(/<item[\s>]([\s\S]*?)<\/item>/g)].map(([, b]) => {
    const tag = (k) => clean((b.match(new RegExp(`<${k}(?:\\s[^>]*)?>([\\s\\S]*?)</${k}>`)) || [])[1]);
    return { title: tag("title"), url: tag("link"), t: when(tag("pubDate") || tag("dc:date")) };
  }).filter((x) => x.title && /^https?:/.test(x.url) && Number.isFinite(x.t));
}
export function decode(buf) {
  const head = buf.subarray(0, 200).toString("latin1");
  return /encoding=["'](euc-kr|ks_c_5601)/i.test(head) ? new TextDecoder("euc-kr").decode(buf) : buf.toString("utf8");
}
// 같은 기사 주소 비교용(www·m·추적 꼬리표 차이 무시)
export const urlKey = (u) => { try { const x = new URL(u); for (const k of [...x.searchParams.keys()]) if (/^(utm_|ref$|rss$|from$)/i.test(k)) x.searchParams.delete(k); return x.hostname.replace(/^(www|m|news)\./, "") + x.pathname.replace(/\/$/, "") + x.search; } catch { return u; } };

// 이번에 받은 RSS 기사와 네이버 후보를 상태에 합침. seen = 우리가 처음 본 시각(양쪽 모두 같은 루프에서 봄 → 속도 비교 가능)
export function merge(st, rssItems, nvItems, now, sent = []) {
  st.since ||= now; st.rss ||= []; st.nv ||= [];
  const first = !st.runs; st.runs = (st.runs || 0) + 1;
  const old = now - KEEP;
  st.rss = st.rss.filter((x) => x.t >= old); st.nv = st.nv.filter((x) => x.t >= old);
  const rk = new Map(st.rss.map((x) => [urlKey(x.url), x])), nk = new Map(st.nv.map((x) => [urlKey(x.url), x]));
  const from = Math.max(old, st.since - 2 * 3600e3);
  const nr = [], nn = [];
  for (const x of rssItems) {
    const k = urlKey(x.url);
    if (rk.has(k) || !(x.t >= from) || x.t > now + 600e3) continue;
    const y = { t: x.t, seen: now, title: x.title, url: x.url, src: x.src, ...(x.minor ? { minor: 1 } : {}), ...(first ? { init: 1 } : {}) };
    rk.set(k, y); st.rss.push(y); nr.push(y);
  }
  for (const x of nvItems) {
    const k = urlKey(x.url);
    if (nk.has(k) || !(x.t >= st.since)) continue;
    const y = { t: x.t, seen: now, title: x.title, url: x.url, src: x.src, ...(x.minor ? { minor: 1 } : {}), ...(first ? { init: 1 } : {}) };
    nk.set(k, y); st.nv.push(y); nn.push(y);
  }
  // 짝 찾기: 주소가 같거나, 3시간 안에 나온 비슷한 제목(다른 언론사가 쓴 같은 소식도 '덮음'으로 봄). own = 같은 기사
  const link = (n, r, own) => { if (n.r == null || r.seen < n.r) n.r = r.seen; if (own) n.own = 1; if (n.init || r.init) n.init = 1; r.n = 1; };
  const fn = new Set(nn);
  for (const n of st.nv) {
    const fresh = fn.has(n), same = rk.get(urlKey(n.url));
    if (same && !n.own) link(n, same, true);
    if (n.r != null && !fresh) { for (const r of nr) if (!r.n && Math.abs(r.t - n.t) < NEAR && similar(r.title, n.title) >= SAME) r.n = 1; continue; }
    for (const r of fresh ? st.rss : nr) if (!(same === r) && Math.abs(r.t - n.t) < NEAR && similar(r.title, n.title) >= SAME) link(n, r, false);
  }
  for (const s of sent) { const n = nk.get(urlKey(s.url)); if (n) n.sent = 1; }
  return st;
}

const med = (a) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
// 하루 비교 숫자
export function summary(st, day) {
  const on = (x) => kst(x.t).slice(0, 10) === day;
  const nv = st.nv.filter(on), rs = st.rss.filter((x) => on(x) && x.t >= st.since), big = nv.filter((x) => !x.minor), sm = nv.filter((x) => x.minor), hit = (a) => a.filter((x) => x.r != null).length;
  const miss = {}; for (const x of big) if (x.r == null) miss[x.src] = (miss[x.src] || 0) + 1;
  const lag = nv.filter((x) => x.r != null && !x.init).map((x) => (x.r - x.seen) / 60e3), sent = nv.filter((x) => x.sent);
  return { big: big.length, bigHit: hit(big), small: sm.length, smallHit: hit(sm), sent: sent.length, sentHit: hit(sent), rss: rs.length, rssOnly: rs.filter((x) => !x.n && !x.minor).length, rssOnlySmall: rs.filter((x) => !x.n && x.minor).length,
    lag: lag.length ? Math.round(med(lag) * 10) / 10 : null, miss: Object.entries(miss).sort((a, b) => b[1] - a[1]).slice(0, 15) };
}

async function getFeed(url, meta) {
  const h = { "user-agent": "Mozilla/5.0 (compatible; donsan-rss)", ...(meta.etag ? { "if-none-match": meta.etag } : {}), ...(meta.lm ? { "if-modified-since": meta.lm } : {}) };
  const r = await fetch(url, { headers: h, signal: AbortSignal.timeout(8000) });
  if (r.status === 304) return [];
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const items = parseFeed(decode(Buffer.from(await r.arrayBuffer())));
  if (!items.length) throw new Error("기사 0건");
  meta.etag = r.headers.get("etag") || undefined; meta.lm = r.headers.get("last-modified") || undefined;
  meta.n = items.length; meta.last = kst(Math.max(...items.map((x) => x.t)));
  return items;
}
// '지금 이슈'(issues.mjs)용 전체 기사: 거르지 않은 RSS + 네이버 검색 결과(WIRE_LOG). 제목, 주소, 시각만 8시간치
export function wire(old, items, now, keep = 8 * 3600e3) {
  const m = new Map();
  for (const x of [...old, ...items]) { const k = urlKey(x.url); if (x.title && x.t > now - keep && x.t < now + 600e3 && !m.has(k)) m.set(k, { t: x.t, title: x.title, url: x.url }); }
  return [...m.values()];
}
function saveWire(dir, got, now) {
  const f = path.join(dir, "wire.json"), log = process.env.WIRE_LOG;
  let old = [], nv = [];
  try { old = JSON.parse(fs.readFileSync(f, "utf8")).items || []; } catch {}
  if (log && fs.existsSync(log)) { fs.renameSync(log, log + ".1"); nv = fs.readFileSync(log + ".1", "utf8").split("\n").flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }); }
  const items = wire(old, [...got, ...nv], now);
  fs.writeFileSync(f + ".tmp", JSON.stringify({ at: now, items })); fs.renameSync(f + ".tmp", f);
  console.log(`전체 기사 ${items.length}건(이번 네이버 ${nv.length}건)`);
}
async function run(dir, tgFile) {
  const file = path.join(dir, "rss.json"), now = Date.now();
  let st = {};
  try { st = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
  const tg = JSON.parse(fs.readFileSync(tgFile, "utf8"));
  listed(tg.listed); // 네이버 쪽과 똑같은 상장사 목록으로 판단
  st.feeds ||= {};
  for (const u of Object.keys(st.feeds)) if (!FEEDS.includes(u)) delete st.feeds[u];
  // 한꺼번에 78곳을 열면 연결이 밀려 여러 곳이 시간 초과(12-25 시험 33/78) → 12곳씩
  const got = [], todo = [...FEEDS];
  await Promise.all(Array.from({ length: 12 }, async () => {
    for (let u; (u = todo.shift()); ) {
      const m = (st.feeds[u] ||= { ok: 0, fail: 0 });
      try { got.push(...await getFeed(u, m)); m.ok++; delete m.err; } catch (e) { m.fail++; m.err = String(e.cause?.code || e.message).slice(0, 60); }
    }
  }));
  try { saveWire(dir, got, now); } catch (e) { console.log(`전체 기사 저장 실패: ${e.message}`); }
  const cands = got.filter((x) => now - x.t < 864e5).map((x) => toCand(x)).filter(Boolean).map((c) => ({ ...c, src: outletOf(c.url).name || c.src }));
  const nv = [...(tg.items || []), ...(tg.prev || []).slice(-300)].filter((x) => !x.rss).map((x) => ({ ...x, t: Date.parse(x.t + ":00+09:00") }));
  merge(st, cands, nv, now, [...(tg.sent || []), ...(tg.prevSent || [])].filter((x) => !x.dry));
  st.days ||= {};
  for (const t of [now, now - 864e5]) { const d = kst(t).slice(0, 10); if (Date.parse(d + "T23:59:59+09:00") >= st.since) st.days[d] = summary(st, d); }
  st.at = kst(now);
  fs.writeFileSync(file + ".tmp", JSON.stringify(st)); fs.renameSync(file + ".tmp", file); // 쓰다 끊겨도 앞 기록이 남게
  const s = st.days[kst(now).slice(0, 10)];
  console.log(`RSS 비교: 열린 곳 ${FEEDS.filter((u) => !st.feeds[u].err).length}/${FEEDS.length} · 오늘 네이버 이름 있는 언론사 ${s.big}건 중 RSS에도 ${s.bigHit}건 · RSS에만 ${s.rssOnly}건`);
}
function report(file) {
  const st = JSON.parse(fs.readFileSync(file, "utf8")), p = (a, b) => (b ? `${a}/${b} (${Math.round((a / b) * 100)}%)` : "-");
  for (const [d, s] of Object.entries(st.days || {}).sort()) {
    console.log(`${d} 이름 있는 언론사 ${p(s.bigHit, s.big)} · 작은 언론사 ${p(s.smallHit, s.small)} · 텔방에 보낸 기사 ${p(s.sentHit, s.sent)} · RSS에만 ${s.rssOnly}(+작은 곳 ${s.rssOnlySmall}) · RSS가 늦은 정도 가운데값 ${s.lag ?? "-"}분`);
    console.log("   못 덮은 곳:", s.miss.map((x) => x.join(" ")).join(", "));
  }
  console.log("안 열리는 곳:", Object.entries(st.feeds || {}).filter(([, m]) => m.err).map(([u, m]) => `${u} ${m.err}`).join(", ") || "없음");
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const [a, b] = process.argv.slice(2);
  if (a === "--report") report(b);
  else if (a && b) { await run(a, b); process.exit(0); }
  else console.log("사용법: node tools/rssnews.mjs <폴더> <tgnews.json> | --report <rss.json>");
}
