// 네이버 검색 축소(2027-01-25) 대비 조사용: 언론사 RSS가 GitHub 서버에서 열리는지, 지금 후보 기사를 얼마나 덮는지 재기(저장·전송 없음)
import { toCand, parseRss } from "../tgnews.mjs";
import { similar, outletOf } from "../autonews.mjs";
const F = `연합뉴스 https://www.yna.co.kr/rss/news.xml
뉴시스속보 https://www.newsis.com/RSS/sokbo.xml
뉴시스경제 https://www.newsis.com/RSS/economy.xml
뉴시스산업 https://www.newsis.com/RSS/industry.xml
이데일리 http://rss.edaily.co.kr/edaily_news.xml
이투데이 https://rss.etoday.co.kr/eto/etoday_news_all.xml
머니투데이 http://rss.mt.co.kr/mt_news.xml
한국경제 https://www.hankyung.com/feed/all-news
한경증권 https://www.hankyung.com/feed/finance
파이낸셜뉴스 https://www.fnnews.com/rss/r20/fn_realnews_all.xml
아시아경제 https://view.asiae.co.kr/rss/all.htm
헤럴드경제 https://biz.heraldcorp.com/rss/google/newsAll
서울경제 https://www.sedaily.com/rss/newsall
매경헤드라인 https://www.mk.co.kr/rss/30000001/
매경증권 https://www.mk.co.kr/rss/50200011/
조선비즈 https://biz.chosun.com/arc/outboundfeeds/rss/?outputType=xml
아주경제 https://www.ajunews.com/rss/sokbo.xml
전자신문 https://rss.etnews.com/Section901.xml
아이뉴스24 https://www.inews24.com/rss/news_all.xml
지디넷 https://feeds.feedburner.com/zdkorea
블로터 https://cdn.bloter.net/rss/gns_allArticle.xml
동아일보 https://rss.donga.com/total.xml
브릿지경제 https://www.viva100.com/rssAll.xml
프라임경제 https://www.newsprime.co.kr/data/rss/news.xml
인포맥스 https://news.einfomax.co.kr/rss/allArticle.xml
핀포인트뉴스 https://www.pinpointnews.co.kr/rss/allArticle.xml
디지털투데이 https://www.digitaltoday.co.kr/rss/allArticle.xml
인포스탁 https://www.infostockdaily.co.kr/rss/allArticle.xml
데이터투자 https://www.datatooza.com/rss_feed.php`.split("\n").map((l) => l.split(" "));
const now = Date.now(), kst = (t) => new Date(t + 9 * 3600e3).toISOString().slice(5, 16);
const ts = (s) => { const x = String(s || "").trim(); if (/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d(:\d\d)?$/.test(x)) return Date.parse(x.replace(" ", "T") + "+09:00"); return Date.parse(x); };
const res = await Promise.all(F.map(async ([n, u]) => {
  const t0 = Date.now();
  try {
    const r = await fetch(u, { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(20000) });
    const buf = Buffer.from(await r.arrayBuffer()); let x = buf.toString("utf8");
    if (/encoding=["']euc-kr/i.test(x.slice(0, 200))) x = new TextDecoder("euc-kr").decode(buf);
    const it = [...x.matchAll(/<item[ >]([\s\S]*?)<\/item>/g)].map((m) => {
      const g = (k) => ((m[1].match(new RegExp(`<${k}[^>]*>([\\s\\S]*?)</${k}>`)) || [])[1] || "").replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#0?39;/g, "'").trim();
      return { title: g("title"), url: g("link"), t: ts(g("pubDate") || g("dc:date")) };
    });
    const T = it.map((i) => i.t).filter(Number.isFinite);
    console.log([n, r.status, `${it.length}건`, T.length ? `최신 ${Math.round((now - Math.max(...T)) / 60e3)}분 전, 가장 옛것 ${Math.round((now - Math.min(...T)) / 60e3)}분 전` : "시각 없음", `${Date.now() - t0}ms`].join(" | "));
    return it.map((i) => ({ ...i, feed: n }));
  } catch (e) { console.log(`${n} | 실패 ${e.cause?.code || e.message}`); return []; }
}));
const feed = res.flat().filter((x) => x.title && Number.isFinite(x.t));
const tg = await (await fetch("https://raw.githubusercontent.com/donsan-4/stock-calendar/disclosure-data/tgnews.json")).json();
for (const min of [60, 120]) {
  const lo = now - min * 60e3, hi = now - 5 * 60e3;
  const ours = (tg.items || []).map((x) => ({ ...x, T: Date.parse(x.t + ":00+09:00") })).filter((x) => x.T >= lo && x.T <= hi && !x.rss);
  const pool = feed.filter((x) => x.t >= lo - 90 * 60e3);
  const hit = (x) => pool.some((f) => f.url === x.url || similar(f.title, x.title) >= 0.6);
  const maj = ours.filter((x) => !x.minor), min_ = ours.filter((x) => x.minor), miss = {};
  const mh = maj.filter((x) => hit(x) || ((miss[x.src] = (miss[x.src] || 0) + 1), false)).length;
  console.log(`최근 ${min}분 네이버 후보: 이름 있는 언론사 ${maj.length}건 중 RSS에도 있음 ${mh}건, 작은 언론사 ${min_.length}건 중 ${min_.filter(hit).length}건`);
  console.log("RSS에 없던 언론사:", Object.entries(miss).sort((a, b) => b[1] - a[1]).slice(0, 20).map((x) => x.join(" ")).join(", "));
  const c = feed.filter((x) => x.t >= lo && x.t <= hi).filter((x) => { try { return toCand(x); } catch { return false; } });
  const nw = c.filter((x) => !ours.some((o) => o.url === x.url || similar(o.title, x.title) >= 0.55));
  console.log(`RSS 기사 중 우리 기준 통과 ${c.length}건, 그중 네이버 후보에 없던 것 ${nw.length}건`);
}
try { const r = await fetch("https://news.google.com/rss/search?q=" + encodeURIComponent("특징주 when:1h") + "&hl=ko&gl=KR&ceid=KR:ko"); const x = await r.text(); console.log("구글 뉴스 RSS", r.status, (x.match(/<item>/g) || []).length + "건"); } catch (e) { console.log("구글 실패", e.message); }
