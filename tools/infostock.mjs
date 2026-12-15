// 인포스탁 오전장 특징주(12-15 사용자 "키움증권 오전장 특징주 나오잖아", "그게 키가 될 듯, 몇 시에 올라오는지 보고 그 시간대 확인해서 바로 재분류")
//  키움 종합뉴스 '오전장 특징주★'(11:10쯤)는 인포스탁이 증권사 앱에만 넣는 글이라 키움 REST로는 못 받음(뉴스 API 없음).
//  같은 내용이 인포스탁데일리에 '[MMDD시황레이더]'(보통 11:20~11:45, 늦으면 13시, 5종목 안팎)로 공개 → RSS로 찾아 본문의 '■ 종목(코드), 이유에 상승' 줄을 읽음.
//  10:50쯤 '[테마시황]'(오전 테마 강약)도 같이 읽음.
//  남의 기사: 화면·저장소엔 원문 문장을 옮기지 않음. 종목·코드·방향·테마 판단 근거로만 쓰고, 보이는 한 줄은 Claude가 우리 말로 줄임(링크는 원문)
const RSS = "https://www.infostockdaily.co.kr/rss/allArticle.xml";
const UA = { "user-agent": "Mozilla/5.0 (compatible; donsan-radar)" };

const ent = (s) => String(s || "").replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
export function htmlText(html) {
  return ent(String(html || "").replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, "").replace(/<br\s*\/?>|<\/p>|<\/div>|<\/h\d>/gi, "\n").replace(/<[^>]+>/g, ""))
    .replace(/[ \t ]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}

// RSS → [{ title, link, pub: 'YYYY-MM-DD HH:MM' }]
export function parseRss(xml) {
  const out = [];
  for (const m of String(xml || "").matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const g = (k) => ent((m[1].match(new RegExp(`<${k}>([\\s\\S]*?)<\\/${k}>`)) || [])[1] || "").replace(/<!\[CDATA\[|\]\]>/g, "").trim();
    out.push({ title: g("title"), link: g("link"), pub: g("pubDate").slice(0, 16) });
  }
  return out;
}

// 오늘(day 'YYYY-MM-DD') 시황레이더·테마시황 기사
export function pickToday(items, day) {
  const md = day.slice(5, 7) + day.slice(8, 10);
  const today = items.filter((x) => x.pub.slice(0, 10) === day);
  return {
    radar: today.filter((x) => new RegExp(`^\\[${md}\\s*시황레이더\\]`).test(x.title)),
    theme: today.filter((x) => /^\[테마시황\]/.test(x.title)),
  };
}

// 시황레이더 본문 → [{ n, code, why, dir: 1 오름 / -1 내림 / 0, body }]
//  줄 모양: '■ 네오사피엔스(0161M0), 자사 AI 목소리 ... 출시 소식에 상한가'
export function parseRadar(text) {
  const t = String(text || "").replace(/\r/g, "");
  const out = [];
  for (const part of t.split("■").slice(1)) {
    const lines = part.trim().split("\n");
    const head = lines[0].trim();
    const m = head.match(/^(.{1,30}?)\s*\(([0-9A-Z]{6})\)\s*[,，]?\s*(.+)$/);
    if (!m) continue;
    const why = m[3].trim();
    const dir = /(하락|약세|급락|하한가|내림|떨어)\S{0,3}$/.test(why) ? -1 : /(상승|강세|급등|상한가|오름|반등|껑충)\S{0,3}$/.test(why) ? 1 : 0;
    const body = lines.slice(1).join(" ").split(/저작권자|무단전재|[가-힣]{2,4} 기자 \S+@/)[0].replace(/\s+/g, " ").trim().slice(0, 400);
    out.push({ n: m[1].trim(), code: m[2], why, dir, body });
  }
  return out;
}

async function get(url) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`인포스탁 HTTP ${r.status}`);
  return await r.text();
}
// 기사 본문 텍스트(id="article-view-content-div" 안쪽, 못 찾으면 전체)
export async function articleText(link) {
  const h = await get(link);
  const m = h.match(/id="article-view-content-div"[^>]*>([\s\S]*?)<\/article>/);
  return htmlText(m ? m[1] : h);
}
export async function todayList(day) {
  return pickToday(parseRss(await get(RSS)), day);
}
