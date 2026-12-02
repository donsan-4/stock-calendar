// 점검용: 오늘(KST) 검색어별로 [네이버 검색에 잡힌 기사 / 제목에 있음 / 서두에 있음(제목 포함)] 개수
import { fetchLead } from "./lead.mjs";
const KST = 9 * 3600e3;
const squash = (s) => String(s || "").replace(/\s+/g, "").toLowerCase();
const strip = (s) => String(s || "").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").trim();
const dayStart = Date.parse(new Date(Date.now() + KST).toISOString().slice(0, 10) + "T00:00:00+09:00");
async function naver(q, start) {
  const r = await fetch(`https://naverapihub.apigw.ntruss.com/search/v1/news?query=${encodeURIComponent(q)}&display=100&start=${start}&sort=date&format=json`, { headers: { "X-NCP-APIGW-API-KEY-ID": process.env.NAVER_CLIENT_ID, "X-NCP-APIGW-API-KEY": process.env.NAVER_CLIENT_SECRET } });
  return r.json();
}
for (const q of (process.argv[2] || "전고체,유리기판").split(",")) {
  const items = [];
  for (let s = 1; s <= 1000; s += 100) {
    const j = await naver(q, s); const page = j.items || [];
    for (const it of page) { const t = Date.parse(it.pubDate); if (t >= dayStart) items.push({ t, title: strip(it.title), link: it.originallink || it.link, naver: it.link }); }
    if (page.length < 100 || Math.min(...page.map((it) => Date.parse(it.pubDate))) < dayStart) break;
  }
  const t0 = Date.now(); let title = 0, lead = 0, fail = 0; const ex = [];
  await Promise.all(Array.from({ length: 12 }, async (_, w) => {
    for (let i = w; i < items.length; i += 12) {
      const x = items[i]; const inTitle = squash(x.title).includes(squash(q));
      let l = ""; try { l = await fetchLead(x.link); } catch (e) { fail++; l = "(실패 " + e.message + ")"; }
      const inLead = squash(l).includes(squash(q));
      if (inTitle) title++; if (inTitle || inLead) lead++;
      ex.push(`${inTitle ? "T" : "-"}${inLead ? "L" : "-"} ${x.title.slice(0, 40)} || ${l.slice(0, 70)}`);
    }
  }));
  console.log(`\n### ${q}: 검색 ${items.length}건 · 제목 ${title}건 · 제목+서두 ${lead}건 · 가져오기 실패 ${fail}건 · ${((Date.now() - t0) / 1000).toFixed(1)}초`);
  console.log(ex.slice(0, 40).join("\n"));
}
