// 미장노트 '주요뉴스' 탭(12-10): 밤사이 미국 증시 기사 제목·출처·링크만 (본문 복사 X)
//  네이버 뉴스 검색(NAVER API HUB) 몇 개 검색어 → 최근 20시간 → 같은 소식 묶기 → 시장 / 연준·금리 / 종목·산업 세 칸
//  15분에 한 번만 다시 받음(검색어 6개 × 하루 96번 ≈ 580건, 한도 영향 작음). 키 없으면 이전 값 그대로
// autonews.mjs 는 불러오면 strength.js 를 읽어서(시장 지표 작업은 tools 폴더만 받음) 필요한 것만 따로 둠
const OUTLETS = {
  "yna.co.kr": "연합뉴스", "newsis.com": "뉴시스", "news1.kr": "뉴스1", "hankyung.com": "한국경제", "mk.co.kr": "매일경제",
  "sedaily.com": "서울경제", "mt.co.kr": "머니투데이", "edaily.co.kr": "이데일리", "asiae.co.kr": "아시아경제",
  "fnnews.com": "파이낸셜뉴스", "heraldcorp.com": "헤럴드경제", "etoday.co.kr": "이투데이", "newspim.com": "뉴스핌",
  "chosun.com": "조선일보", "biz.chosun.com": "조선비즈", "joongang.co.kr": "중앙일보", "donga.com": "동아일보",
  "hani.co.kr": "한겨레", "khan.co.kr": "경향신문", "kmib.co.kr": "국민일보", "seoul.co.kr": "서울신문", "segye.com": "세계일보",
  "munhwa.com": "문화일보", "hankookilbo.com": "한국일보", "ytn.co.kr": "YTN", "sbs.co.kr": "SBS", "kbs.co.kr": "KBS",
  "imbc.com": "MBC", "jtbc.co.kr": "JTBC", "mbn.co.kr": "MBN", "yonhapnewstv.co.kr": "연합뉴스TV", "etnews.com": "전자신문",
  "zdnet.co.kr": "지디넷코리아", "inews24.com": "아이뉴스24", "ajunews.com": "아주경제", "businesspost.co.kr": "비즈니스포스트",
  "einfomax.co.kr": "연합인포맥스", "wowtv.co.kr": "한국경제TV", "sentv.co.kr": "서울경제TV", "mtn.co.kr": "머니투데이방송",
  "biz.sbs.co.kr": "SBS Biz", "g-enews.com": "글로벌이코노믹", "theguru.co.kr": "더구루", "newstomato.com": "뉴스토마토",
  "dailian.co.kr": "데일리안", "mediapen.com": "미디어펜", "viva100.com": "브릿지경제", "seoulfn.com": "서울파이낸스",
};
function outletOf(url) {
  try {
    const host = new URL(url).hostname.replace(/^(www|m|news)\./, "");
    for (let parts = host.split("."), i = 0; i < parts.length - 1; i++) { const h = parts.slice(i).join("."); if (OUTLETS[h]) return { host: h, name: OUTLETS[h] }; }
    return { host: host.split(".").slice(-3).join("."), name: null };
  } catch { return { host: "", name: null }; }
}
const core = (t) => t.replace(/\[[^\]]{1,12}\]|\([^)]{0,8}\)|【[^】]*】/g, " ").replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();
const grams = (t) => { const c = core(t), s = new Set(); for (let i = 0; i < c.length - 1; i++) s.add(c.slice(i, i + 2)); return s; };
function similar(a, b) { const A = grams(a), B = grams(b); if (!A.size || !B.size) return 0; let n = 0; for (const g of A) if (B.has(g)) n++; return n / Math.min(A.size, B.size); }

const QUERIES = ["뉴욕증시", "미국 증시", "나스닥", "월가", "연준", "뉴욕 마감"];
const strip = (s) => String(s || "").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const NOISE = /\[(포토|사진|영상|화보|인사|부고|게시판|알림|광고|AD|카드뉴스|그래픽|셀럽[^\]]*)\]|오늘의 운세|주요뉴스|주요 뉴스|헤드라인|뉴스 브리핑|조간|칼럼|사설|오피니언|\[기고\]|\[시론\]|이벤트|퀴즈|AAA|아이돌|리액션|ISA/;
// 12-10 첫 수집에서 낮 시간엔 '美 금리에 코스피…' 같은 국장 기사가 대부분 → 국장·환율·한은 기사는 뺌
const KR_ONLY = /코스피|코스닥|국내 ?증시|삼전|삼성전자|하이닉스|하닉|한은|한국은행|원[·/.-]?달러|환율|국고채|한미 금리차|LG|현대차|\[마감시황\]|\[특징주\]|도쿄|日 |증권가/;
// 미국 시장 기사로 볼 단어(이 중 하나는 있어야 함)
const US = /뉴욕|미 ?증시|美 ?증시|미국 ?증시|나스닥|S&P|다우|월가|연준|Fed|FOMC|파월|워시|빅테크|필라델피아|美 ?국채|미 ?국채|美 ?반도체주|엔비디아|브로드컴|테슬라|애플|마이크로소프트|아마존|알파벳|구글|메타|마이크론|AMD|팔란티어|오라클|앤스로픽|오픈AI|서학개미|시간외|프리마켓|CPI|PCE|고용보고서/;
export const GROUPS = [
  ["mkt", "시장", /뉴욕증시|뉴욕 ?증시|미 ?증시|미국 ?증시|나스닥|S&P|다우|월가|마감|선물|지수|랠리|급락|급등|매도세|투자심리|VIX|공포/],
  ["fed", "연준·금리", /연준|Fed|FOMC|파월|금리|국채|물가|CPI|PCE|고용|실업|달러|인플레/],
  ["stk", "종목·산업", /./],
];
export const groupOf = (title) => GROUPS.find(([, , re]) => re.test(title))[0];

async function naver(query) {
  const url = `https://naverapihub.apigw.ntruss.com/search/v1/news?query=${encodeURIComponent(query)}&display=100&start=1&sort=date&format=json`;
  const res = await fetch(url, { headers: { "X-NCP-APIGW-API-KEY-ID": process.env.NAVER_CLIENT_ID, "X-NCP-APIGW-API-KEY": process.env.NAVER_CLIENT_SECRET }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()).items || [];
}

// raw = [{t, title, url}] → 화면용 목록 (최신순, 같은 소식은 하나, 최대 45건)
export function pick(raw, now = Date.now()) {
  const since = now - 20 * 3600e3;
  const items = raw.filter((x) => x.t >= since && x.t <= now + 600e3 && x.title && !NOISE.test(x.title) && !KR_ONLY.test(x.title) && US.test(x.title))
    .sort((a, b) => b.t - a.t);
  const out = [];
  for (const x of items) {
    const dup = out.find((y) => similar(x.title, y.title) >= 0.6);
    if (dup) { dup.k = (dup.k || 1) + 1; continue; } // 같은 소식 기사 수 = 관심도
    const o = outletOf(x.url);
    out.push({ t: x.t, title: x.title.slice(0, 120), url: x.url, src: o.name || o.host, g: groupOf(x.title) });
    if (out.length >= 45) break;
  }
  return out;
}

export async function usNews(prev, now = Date.now()) {
  if (prev?.at && now - prev.at < 15 * 60e3) return prev;
  if (!process.env.NAVER_CLIENT_ID || !process.env.NAVER_CLIENT_SECRET) return prev || null;
  const raw = [];
  for (const q of QUERIES) {
    try {
      for (const it of await naver(q)) {
        const t = Date.parse(it.pubDate);
        if (Number.isFinite(t)) raw.push({ t, title: strip(it.title), url: it.originallink || it.link });
      }
    } catch (e) { console.warn(`[미장 뉴스] ${q}: ${e.message}`); }
    await new Promise((ok) => setTimeout(ok, 150));
  }
  if (!raw.length) return prev ? { ...prev, stale: true } : null;
  const seen = new Set(), uniq = raw.filter((x) => !seen.has(x.url) && seen.add(x.url));
  const list = pick(uniq, now);
  return list.length ? { at: now, list } : prev || null;
}

if (process.argv[2] === "--test") {
  const now = Date.parse("2026-12-10T00:00:00Z");
  const r = pick([
    { t: now - 3600e3, title: "뉴욕증시, 마이크론 급등에 나스닥 상승 마감", url: "https://www.yna.co.kr/a" },
    { t: now - 3500e3, title: "뉴욕증시 마이크론 급등에 나스닥 상승 마감…", url: "https://www.news1.kr/b" },
    { t: now - 3000e3, title: "파월 \"금리 인하 서두르지 않아\"", url: "https://www.hankyung.com/c" },
    { t: now - 2000e3, title: "코스피, 美 반도체 강세에 1.7% 반등 마감", url: "https://www.mk.co.kr/d" },
    { t: now - 1900e3, title: "'AAA2026' 투모로우바이투게더 리액션 모음", url: "https://x.kr/g" },
    { t: now - 1800e3, title: "FOMC 여파에…원·달러, 1.3원 오른 1321.2원 마감", url: "https://x.kr/h" },
    { t: now - 1000e3, title: "엔비디아, 新 AI 칩 공개", url: "https://zdnet.co.kr/e" },
    { t: now - 30 * 3600e3, title: "뉴욕증시 옛날 기사", url: "https://x.com/f" },
  ], now);
  console.log(r.map((x) => `${x.g} ${x.k || 1} ${x.src} ${x.title}`).join("\n"));
}
