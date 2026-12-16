/* 당일뉴스 자동 초안: 아침마다 네이버 뉴스에서 테마별 "주요 기사 후보"를 골라 data/autonews.js 에 넣습니다.
 *
 *   NAVER_CLIENT_ID=... NAVER_CLIENT_SECRET=... node tools/autonews.mjs [기록 폴더]
 *   node tools/autonews.mjs --test        (API 없이 묶기·고르기 규칙만 점검)
 *
 * GitHub Actions(.github/workflows/autonews.yml)가 평일 07:00·07:40(한국 시간)에 돌립니다.
 *
 * 고르는 방법
 *  · 수집 구간: 직전 거래일 15:30(장 마감) ~ 지금. 테마마다 검색어 여러 개를 최신순으로 받음(검색어당 최대 1,000건).
 *  · 제목에 테마 낱말이 없는 기사(본문에만 나온 기사)와 포토·인사·부고·운세 같은 기사는 뺌.
 *  · 제목이 비슷한 기사들을 한 묶음으로 묶고, "몇 개 언론사가 같은 소식을 썼나"를 중요도로 씀.
 *    [단독]은 가산점. 언론사 2곳 이상이 다뤘거나 [단독]인 묶음만 후보.
 *  · 테마당 상위 3건만 화면에 올림(PICK). 묶음 대표 기사는 이름 있는 언론사 중 가장 먼저 나온 기사.
 *  · 테마끼리 같은 소식이 겹치면 앞 테마에만 넣음.
 * 저장하는 것: 제목·언론사·원문 주소·발행 시각뿐 (본문·요약 저장 안 함).
 *
 * 기록(나중에 "매니저가 고른 기사 vs 자동 후보", "뉴스 → 주가 반응" 분석용)
 *  · 기록 폴더(news-log 브랜치)의 log/YYYY-MM-DD.json 에 테마별 후보 전부(상위 10묶음)와 점수·언론사 수·
 *    화면에 올렸는지(picked)·테마 뉴스 관심도 배수(interest, trend-data 의 trend.json 기준)를 남김.
 *  · data/premarket.js 에 사람이 고른 기사(매니저 목록)가 있는 날은 후보마다 manual: true/false 를 표시해 둠.
 *    (같은 주소 또는 제목이 거의 같은 기사)
 *  · 후보마다 material(재료 유형 자동 추정: 납품·수주/실적/정책·규제/기술·개발/투자·증설/M&A·지분/가격·수급/지정학),
 *    companies(제목에 나온 상장사 — data/leaders.js 주도주와 종목명으로 짝짓기용)를 붙이고,
 *    나중에 사람이 채울 label(재료 유형·강도)·reaction(이후 주가 반응) 칸을 null 로 비워 둠.
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { pick as pickTop, liveFill, fillFrom, leadWords, listed, sameEvent, isFillJunk } from "./tgnews.mjs";
import { aiPick } from "./newspick.mjs";
import { trainCurator } from "./curator.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOUR = 3600e3, DAY = 24 * HOUR, KST = 9 * HOUR;
const PICK = 3;          // 테마당 후보로 표시할 기사 수(기록용)
const AUTO_TOTAL = 15;   // 화면(당일뉴스)에 올릴 자동 기사 수 — 텔레그램 채널 로직으로 고름
const LOG_TOP = 10;      // 기록에 남길 테마당 후보 묶음 수
const KEEP_DAYS = 10;    // data/autonews.js 에 남겨 둘 날짜 수 (전체 기록은 news-log 브랜치)
const MAX_PER_QUERY = 1000;

// 테마 이름은 data/premarket.js 에서 쓰는 이름과 같게. q: 네이버 검색어, must: 제목에 하나는 들어 있어야 하는 낱말
// trend: 뉴스 관심도(tools/trend.mjs KEYWORDS)의 id — 관심도 배수 기록용
export const THEMES = [
  { name: "증시·정책", q: ["뉴욕증시", "코스피", "증시 정책"], must: ["뉴욕증시", "코스피", "코스닥", "증시", "밸류업", "공매도", "증안펀드", "상법"], trend: ["valueup"] },
  { name: "반도체", q: ["반도체", "HBM", "엔비디아", "SK하이닉스", "삼성전자 메모리"], must: ["반도체", "HBM", "D램", "디램", "낸드", "메모리", "파운드리", "엔비디아", "하이닉스", "삼성전자", "TSMC", "마이크론"], trend: ["semi", "hbm"] },
  { name: "기판·MLCC", q: ["유리기판", "MLCC", "반도체 기판"], must: ["기판", "MLCC"], trend: ["glass", "mlcc"] },
  { name: "AI·데이터센터", q: ["AI 데이터센터", "오픈AI", "AI 인프라"], must: ["데이터센터", "오픈AI", "AI 인프라", "GPU", "앤트로픽"], trend: ["aidc"] },
  { name: "전력·에너지", q: ["전력기기", "변압기", "원전", "SMR", "연료전지", "ESS"], must: ["전력", "변압기", "원전", "SMR", "연료전지", "SOFC", "송전", "ESS", "태양광"], trend: ["grid", "smr", "fuelcell", "solar"] },
  { name: "2차전지·전기차", q: ["2차전지", "배터리 전기차", "리튬", "전고체"], must: ["2차전지", "이차전지", "배터리", "전기차", "리튬", "전고체", "양극재", "음극재"], trend: ["battery", "ssb", "lithium"] },
  { name: "로봇", q: ["휴머노이드", "로봇"], must: ["로봇", "휴머노이드", "감속기", "액추에이터"], trend: ["robot", "humanoid"] },
  { name: "바이오", q: ["기술수출", "신약 임상", "비만치료제", "바이오 FDA"], must: ["기술수출", "임상", "신약", "비만", "바이오", "FDA", "제약"], trend: ["obesity", "licensing"] },
  { name: "조선·방산", q: ["조선", "방산", "LNG선", "잠수함"], must: ["조선업", "조선사", "조선소", "조선주", "조선3사", "HD현대중공업", "한화오션", "삼성중공업", "방산", "함정", "잠수함", "LNG선", "K9", "미사일", "무기"], trend: ["ship", "defense"] },
  { name: "우주항공", q: ["우주항공", "스페이스X", "위성 발사"], must: ["우주", "위성", "스페이스X", "발사체", "누리호"], trend: ["space"] },
  { name: "양자·보안", q: ["양자컴퓨터", "해킹", "정보보안"], must: ["양자", "해킹", "보안"], trend: ["quantum", "security"] },
  { name: "지정학·유가", q: ["국제유가", "중동", "북한", "우크라이나"], must: ["유가", "원유", "중동", "이란", "이스라엘", "호르무즈", "우크라", "러시아", "북한", "김정은", "북중", "휴전", "종전", "제재"], trend: ["nk"] },
  { name: "금리·환율", q: ["환율", "국채 금리", "연준"], must: ["환율", "금리", "국채", "연준", "FOMC", "파월", "달러"], trend: [] },
  { name: "관세·통상", q: ["관세", "통상"], must: ["관세", "통상", "무역", "수출규제"], trend: ["tariff"] },
  { name: "가상자산", q: ["비트코인", "가상자산", "스테이블코인"], must: ["비트코인", "가상자산", "코인", "스테이블"], trend: ["stable"] },
];

// 뺄 기사: 사진·인사·부고·운세·광고·모음 기사
const NOISE = /\[(포토|사진|영상|화보|인사|부고|게시판|알림|모집|광고|AD|카드뉴스|그래픽|표)\]|포토\]|(^|\s)(부고|인사|운세|날씨)(\s|$)|오늘의 운세|주요뉴스|주요 뉴스|헤드라인|뉴스 브리핑|조간|이 시각|기자수첩|사설|칼럼|오피니언|\[시론\]|\[기고\]|\[스팟\]|\(오후 ?\d+시|\(\d{1,2}:\d{2} ?기준\)|포인트\(\d|(포상|시상|선임|취임|수상|위촉)(\s|…|$)|조선대|그랜드 ?조선|조선호텔|웨스틴 ?조선/;

// 언론사 이름 (주소 → 이름). 여기 있는 언론사의 기사를 묶음 대표로 먼저 씀
export const OUTLETS = {
  "yna.co.kr": "연합뉴스", "newsis.com": "뉴시스", "news1.kr": "뉴스1", "hankyung.com": "한국경제", "mk.co.kr": "매일경제",
  "sedaily.com": "서울경제", "mt.co.kr": "머니투데이", "edaily.co.kr": "이데일리", "asiae.co.kr": "아시아경제",
  "fnnews.com": "파이낸셜뉴스", "heraldcorp.com": "헤럴드경제", "etoday.co.kr": "이투데이", "newspim.com": "뉴스핌",
  "chosun.com": "조선일보", "biz.chosun.com": "조선비즈", "joongang.co.kr": "중앙일보", "donga.com": "동아일보",
  "hani.co.kr": "한겨레", "khan.co.kr": "경향신문", "kmib.co.kr": "국민일보", "seoul.co.kr": "서울신문", "segye.com": "세계일보",
  "munhwa.com": "문화일보", "hankookilbo.com": "한국일보", "nocutnews.co.kr": "노컷뉴스", "ytn.co.kr": "YTN",
  "sbs.co.kr": "SBS", "kbs.co.kr": "KBS", "imbc.com": "MBC", "jtbc.co.kr": "JTBC", "mbn.co.kr": "MBN", "yonhapnewstv.co.kr": "연합뉴스TV",
  "etnews.com": "전자신문", "zdnet.co.kr": "지디넷코리아", "dt.co.kr": "디지털타임스", "ddaily.co.kr": "디지털데일리",
  "thelec.kr": "디일렉", "inews24.com": "아이뉴스24", "ajunews.com": "아주경제", "businesspost.co.kr": "비즈니스포스트",
  "bizwatch.co.kr": "비즈워치", "thebell.co.kr": "더벨", "einfomax.co.kr": "연합인포맥스", "wowtv.co.kr": "한국경제TV",
  "sentv.co.kr": "서울경제TV", "mtn.co.kr": "머니투데이방송", "asiatoday.co.kr": "아시아투데이", "bloter.net": "블로터",
  "biz.sbs.co.kr": "SBS Biz", "digitaltoday.co.kr": "디지털투데이", "newsprime.co.kr": "프라임경제", "hellodd.com": "헬로디디",
  "dailian.co.kr": "데일리안", "mediapen.com": "미디어펜", "viva100.com": "브릿지경제", "ebn.co.kr": "EBN",
  "g-enews.com": "글로벌이코노믹", "thepharmanews.net": "더파마뉴스", "hitnews.co.kr": "히트뉴스", "biospectator.com": "바이오스펙테이터",
  "pharmnews.com": "팜뉴스", "dailypharm.com": "데일리팜", "irobotnews.com": "로봇신문", "energy-news.co.kr": "에너지신문",
  "electimes.com": "전기신문", "kukinews.com": "쿠키뉴스", "nspna.com": "NSP통신", "pinpointnews.co.kr": "핀포인트뉴스",
  // 2026-12-06 매니저 장전 목록(11/30~12/4)에 자주 나온 언론사 — 작은 회사 공급·개발 소식을 먼저 쓰는 곳이 많음
  "datatooza.com": "데이터투자", "financialpost.co.kr": "파이낸셜포스트", "kipost.net": "KIPOST", "aitimes.com": "AI타임스",
  "dailysecu.com": "데일리시큐", "thefairnews.co.kr": "더페어", "paxetv.com": "팍스경제TV", "mstoday.co.kr": "MS투데이",
  "mdtoday.co.kr": "메디컬투데이", "tvchosun.com": "TV조선", "choicenews.co.kr": "초이스경제", "enetnews.co.kr": "이넷뉴스",
  "seoulfn.com": "서울파이낸스", "slist.kr": "스페셜경제", "alphabiz.co.kr": "알파경제", "newstomato.com": "뉴스토마토",
  "econovill.com": "이코노믹리뷰", "sisajournal-e.com": "시사저널e", "dealsite.co.kr": "딜사이트", "investchosun.com": "인베스트조선",
  "theguru.co.kr": "더구루", "e2news.com": "이투뉴스", "ekn.kr": "에너지경제", "industrynews.co.kr": "인더스트리뉴스",
  "kmedinfo.co.kr": "한국의약통신", "yakup.com": "약업신문", "medipana.com": "메디파나뉴스", "boannews.com": "보안뉴스",
  "it.chosun.com": "IT조선", "techm.kr": "테크M", "gamefocus.co.kr": "게임포커스", "kharn.kr": "한국원자력신문",
};
export function outletOf(url) {
  try {
    const host = new URL(url).hostname.replace(/^(www|m|news|biz\.news)\./, "");
    for (let parts = host.split("."), i = 0; i < parts.length - 1; i++) {
      const h = parts.slice(i).join(".");
      if (OUTLETS[h]) return { host: h, name: OUTLETS[h] };
    }
    return { host: host.split(".").slice(-3).join("."), name: null };
  } catch { return { host: "", name: null }; }
}

// ── 제목 비교 ──
const strip = (s) => String(s || "").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const core = (t) => t.replace(/\[[^\]]{1,12}\]|\([^)]{0,8}\)|【[^】]*】/g, " ").replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();
const grams = (t) => { const c = core(t), s = new Set(); for (let i = 0; i < c.length - 1; i++) s.add(c.slice(i, i + 2)); return s; };
export function similar(a, b) {
  // 짧은 쪽 제목 기준으로 겹치는 두 글자 조각 비율 (0~1)
  const A = a instanceof Set ? a : grams(a), B = b instanceof Set ? b : grams(b);
  if (!A.size || !B.size) return 0;
  let n = 0; for (const g of A) if (B.has(g)) n++;
  return n / Math.min(A.size, B.size);
}
const SAME = 0.6; // 이 이상이면 같은 소식으로 봄

// ── 날짜 ──
const kstDate = (t) => new Date(t + KST).toISOString().slice(0, 10);
const kstIso = (t) => new Date(t + KST).toISOString().slice(0, 16);
// 직전 거래일 장 마감(15:30 KST). 주말은 건너뜀 (공휴일은 따로 안 봄)
export function windowStart(now) {
  let d = Date.parse(kstDate(now) + "T15:30:00+09:00") - DAY;
  for (;;) { const dow = new Date(d + KST).getUTCDay(); if (dow !== 0 && dow !== 6) return d; d -= DAY; }
}

// ── 네이버 검색 (NAVER API HUB) ──
async function naver(query, start) {
  const url = `https://naverapihub.apigw.ntruss.com/search/v1/news?query=${encodeURIComponent(query)}&display=100&start=${start}&sort=date&format=json`;
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "X-NCP-APIGW-API-KEY-ID": process.env.NAVER_CLIENT_ID, "X-NCP-APIGW-API-KEY": process.env.NAVER_CLIENT_SECRET },
        signal: AbortSignal.timeout(15000),
      });
      if (res.status === 401 || res.status === 403) throw Object.assign(new Error(`인증 실패 HTTP ${res.status}: ${await res.text()}`), { fatal: true });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (e.fatal) throw e;
      lastErr = e; await new Promise((ok) => setTimeout(ok, 1000 * (attempt + 1)));
    }
  }
  throw lastErr;
}
async function fetchSince(query, since) {
  const items = [];
  for (let start = 1; start <= MAX_PER_QUERY - 99; start += 100) {
    const page = (await naver(query, start)).items || [];
    for (const it of page) {
      const t = Date.parse(it.pubDate);
      if (Number.isFinite(t) && t >= since) items.push({ t, title: strip(it.title), url: it.originallink || it.link, naver: /n\.news\.naver\.com/.test(it.link || "") });
    }
    if (page.length < 100 || Math.min(...page.map((it) => Date.parse(it.pubDate)).filter(Number.isFinite)) < since) break;
    await new Promise((ok) => setTimeout(ok, 120));
  }
  return items;
}

// ── 묶기·점수 ──
export function cluster(items, theme) {
  const mustRe = new RegExp(theme.must.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "i");
  const seen = new Set();
  const pool = items.filter((x) => {
    if (!x.title || !x.url || seen.has(x.url) || NOISE.test(x.title) || !mustRe.test(x.title)) return false;
    seen.add(x.url); return true;
  }).sort((a, b) => a.t - b.t); // 오래된 것부터 → 처음 나온 기사가 묶음의 기준
  const groups = [];
  for (const x of pool) {
    x.g = grams(x.title);
    const g = groups.find((c) => c.members.some((m) => similar(m.g, x.g) >= SAME));
    if (g) g.members.push(x); else groups.push({ members: [x] });
  }
  return groups.map((c) => {
    const outlets = new Set(c.members.map((m) => outletOf(m.url).host));
    const named = c.members.filter((m) => outletOf(m.url).name || m.naver);
    const lead = (named.length ? named : c.members)[0]; // 이름 있는(또는 네이버 제휴) 언론사 중 가장 먼저 쓴 기사
    const exclusive = c.members.some((m) => /\[단독\]|단독\]/.test(m.title));
    const breaking = c.members.some((m) => /\[속보\]/.test(m.title));
    const last = Math.max(...c.members.map((m) => m.t));
    const score = Math.log2(1 + outlets.size) * 2 + (exclusive ? 1.5 : 0) + (breaking ? 0.3 : 0) + Math.min(named.length, 5) * 0.1;
    return { lead, size: c.members.length, outlets: outlets.size, exclusive, breaking, first: c.members[0].t, last, score: +score.toFixed(3) };
  }).filter((c) => c.outlets >= 2 || (c.exclusive && (outletOf(c.lead.url).name || c.lead.naver)))
    .sort((a, b) => b.score - a.score || b.last - a.last);
}

const toNews = (c, theme) => {
  const o = outletOf(c.lead.url);
  // outlets(같은 소식을 쓴 언론사 수)는 화면의 신선·연속·확장 점수(연속성·확장성)에 씀
  return { theme, title: c.lead.title.replace(/^(단독|속보)\]/, "[$1]"), url: c.lead.url, ...(o.name ? { src: o.name } : {}), date: kstIso(c.lead.t), outlets: c.outlets, ...(c.exclusive ? { exclusive: true } : {}) };
};

// 테마 뉴스 관심도 배수: 최근 24시간 기사 수 ÷ 직전 7일(오늘 제외) 하루 평균. 기록이 모자라면 null
export function interestOf(trend, ids, now) {
  if (!trend?.keywords || !ids.length) return null;
  const today = kstDate(now);
  let recent = 0, base = 0, baseDays = Infinity;
  const per = {};
  for (const id of ids) {
    const k = trend.keywords.find((x) => x.id === id);
    if (!k) continue;
    let r = 0;
    for (let h = now - 24 * HOUR; h < now; h += HOUR) r += k.hours?.[new Date(h + KST).toISOString().slice(0, 13)] || 0;
    const past = Object.entries(k.days || {}).filter(([d]) => d < today).sort().slice(-7).map(([, n]) => n);
    const avg = past.length ? past.reduce((a, b) => a + b, 0) / past.length : null;
    per[id] = { last24h: r, avg7d: avg != null ? Math.round(avg) : null, ratio: avg ? +(r / avg).toFixed(2) : null, days: past.length };
    recent += r; if (avg) base += avg; baseDays = Math.min(baseDays, past.length);
  }
  return { ratio: base && baseDays >= 3 ? +(recent / base).toFixed(2) : null, keywords: per };
}

// 재료 유형 자동 추정 (낱말 규칙, 참고용 — 나중에 사람이 고친 값(label)이 우선)
export const MATERIALS = [
  ["납품·수주", /수주|납품|공급\s*계약|공급사|공급망 진입|단독 공급|발주|낙찰|선정|채택|퀄\s*테스트|퀄 통과|승인/],
  ["실적", /실적|영업익|영업이익|매출|흑자|적자|어닝|컨센서스|가이던스|분기 최대/],
  ["정책·규제", /정부|정책|규제|법안|국회|대통령|트럼프|관세|보조금|지원책|행정명령|금리 인하|금리 인상|연준|FOMC/],
  ["기술·개발", /개발|세계 최초|국산화|특허|기술|임상|FDA|허가|상용화|양산/],
  ["투자·증설", /투자(?!증권|자|금|심|은행|협회)|증설|착공|공장|설비|CAPEX|조\s*원 투입/],
  ["M&A·지분", /인수|합병|M&A|지분|매각|IPO|상장|유상증자|자사주/],
  ["가격·수급", /가격|품귀|공급 부족|인상|급등|급락|재고/],
  ["지정학", /전쟁|휴전|미사일|정상회담|제재|호르무즈|공습/],
];
export const materialOf = (title) => MATERIALS.filter(([, re]) => re.test(title)).map(([k]) => k);
// 제목에 나온 상장사 이름 (data/codes.js·data/leaders.js 에 있는 종목명 기준 — 주도주 기록과 종목명으로 짝짓기용)
let STOCK_NAMES = null;
function stockNames() {
  if (STOCK_NAMES) return STOCK_NAMES;
  const set = new Set(Object.keys(loadWin(path.join(ROOT, "data/codes.js")).STOCK_CODES || {}));
  const L = loadWin(path.join(ROOT, "data/leaders.js")).LEADERS || {};
  const add = (x) => x?.name && set.add(x.name);
  for (const d of Object.values(L)) {
    (d.sectors || []).forEach((s) => (s.stocks || []).forEach(add));
    (d.themes || []).forEach((s) => (s.stocks || []).forEach(add));
    (d.features || []).forEach(add); (d.highs || []).forEach(add);
  }
  for (const n of ["삼성전자", "SK하이닉스", "LG에너지솔루션", "삼성전기", "한미반도체", "현대차", "기아", "두산에너빌리티", "한화에어로스페이스", "HD현대중공업", "한화오션", "LG화학", "POSCO홀딩스", "에코프로", "에코프로비엠", "셀트리온", "삼성바이오로직스", "알테오젠", "레인보우로보틱스", "LS ELECTRIC", "효성중공업", "HD현대일렉트릭", "네이버", "카카오"]) set.add(n);
  return (STOCK_NAMES = [...set].filter((n) => n.length >= 2).sort((a, b) => b.length - a.length));
}
export function companiesOf(title) {
  const found = [];
  let rest = title;
  for (const n of stockNames()) if (rest.includes(n)) { found.push(n); rest = rest.split(n).join(" "); }
  return found;
}

// ── 신선·연속·확장 점수 (strength.js 를 화면과 같이 씀) ──
const SNP = (() => { const w = {}; vm.runInNewContext(fs.readFileSync(path.join(ROOT, "strength.js"), "utf8"), { window: w }); return w.SNP; })();
// 아침 기록 시점의 자동 점수 (이날 주가 반응은 아직 없음 — 화면에서는 장 마감 뒤 키움 상위 종목으로 다시 매김)
function snpContext(date) {
  const P = loadWin(path.join(ROOT, "data/premarket.js")).PREMARKET || {};
  const A = loadWin(AUTO_FILE).AUTONEWS || {};
  const from = kstDate(Date.parse(date + "T00:00:00+09:00") - 7 * DAY);
  const history = [];
  for (const src of [P, A]) for (const [d, v] of Object.entries(src)) if (d >= from && d < date) for (const n of v.news || []) history.push({ day: d, title: n.title || "", url: n.url });
  return { day: date, history, names: stockNames(), moves: {}, labels: loadWin(path.join(ROOT, "data/labels.js")).NEWS_LABELS || {} };
}
const snpLog = (s) => ({ f: s.f, c: s.c, p: s.p, total: s.total, pick: s.pick, top: s.top, main: s.main, market: s.market, why: s.why });

// ── 파일 ──
const loadWin = (file) => { const win = {}; if (fs.existsSync(file)) vm.runInNewContext(fs.readFileSync(file, "utf8"), { window: win }); return win; };
const AUTO_FILE = path.join(ROOT, "data/autonews.js");
function writeAuto(all) {
  const dates = Object.keys(all).sort().reverse().slice(0, KEEP_DAYS);
  const q = JSON.stringify;
  const body = dates.map((d) => `  ${q(d)}: {\n    updated: ${q(all[d].updated)},\n${all[d].big ? "    big: true,\n" : ""}${all[d].interest ? `    interest: ${q(all[d].interest)},\n` : ""}    news: [\n${all[d].news.map((n) => `      ${q(n)},`).join("\n")}\n    ],\n  },`).join("\n");
  fs.writeFileSync(AUTO_FILE, `/* 당일뉴스 자동 초안 — tools/autonews.mjs 가 평일 아침 자동으로 만듭니다. 직접 고치지 마세요(다음 실행 때 덮어씀).
 * 사람이 고른 기사는 data/premarket.js 에 넣으면 화면에서 그 기사가 테마 맨 위로 가고, 같은 소식의 자동 기사는 숨겨집니다.
 * 테마별 후보 전체·점수 기록은 news-log 브랜치 log/YYYY-MM-DD.json */
window.AUTONEWS = {
${body}
};
`);
}

// 사람이 고른 기사(premarket.js)와 자동 후보 짝짓기
const isManual = (cand, manual) => manual.some((m) => m.url === cand.url || similar(m.title || "", cand.title) >= SAME);
function markManual(logDir) {
  const P = loadWin(path.join(ROOT, "data/premarket.js")).PREMARKET || {};
  const dir = path.join(logDir, "log");
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().slice(-14)) {
    const d = f.slice(0, 10), manual = P[d]?.news || [];
    if (!manual.length) continue;
    const file = path.join(dir, f), log = JSON.parse(fs.readFileSync(file, "utf8"));
    let hit = 0, total = 0;
    for (const t of log.themes) for (const c of t.candidates) { c.manual = isManual(c, manual); total++; if (c.manual) hit++; }
    // 수집률: 사람이 고른 기사 중 그날 실시간 후보(live)에 들어 있던 비율 — 자체 수집으로 독립할 수 있는지 보는 숫자(2026-12-06)
    const live = log.live || [], shown = log.shown || [];
    const inLive = live.length ? manual.filter((m) => live.some((x) => x.url === m.url || similar(m.title || "", x.title) >= 0.5)).length : null;
    const inShown = shown.length ? manual.filter((m) => shown.some((x) => x.url === m.url || similar(m.title || "", x.title) >= 0.5)).length : null;
    // 같은 사건까지 치는 싱크(제목이 달라도 같은 회사·같은 거래면 겹침) — 2026-12-09 싱크 점검
    const inShownEvent = shown.length ? manual.filter((m) => shown.some((x) => x.url === m.url || similar(m.title || "", x.title) >= 0.45 || sameEvent(m.title || "", x.title))).length : null;
    log.manual = { count: manual.length, matchedCandidates: hit, candidates: total, inLive, inShown, inShownEvent, checkedAt: new Date().toISOString() };
    if (inLive != null) console.log(`${d} 사람이 고른 기사 ${manual.length}건 → 수집 ${inLive} · 화면 ${inShown} · 같은 사건 ${inShownEvent}`);
    fs.writeFileSync(file, JSON.stringify(log, null, 1));
  }
}

async function main() {
  const [logDir = path.join(ROOT, ".news-log")] = process.argv.slice(2);
  if (!process.env.NAVER_CLIENT_ID || !process.env.NAVER_CLIENT_SECRET) {
    console.log("NAVER_CLIENT_ID / NAVER_CLIENT_SECRET 이 없어 건너뜁니다."); process.exit(3);
  }
  const now = Date.now(), date = kstDate(now), since = windowStart(now);
  let trend = null;
  try { trend = await (await fetch("https://raw.githubusercontent.com/donsan-4/stock-calendar/trend-data/trend.json", { signal: AbortSignal.timeout(15000) })).json(); } catch {}

  const picked = [], pickedGrams = [], logThemes = [], interest = {};
  for (const th of THEMES) { const it = interestOf(trend, th.trend, now); if (it?.ratio != null) interest[th.name] = it.ratio; }
  const snpCtx = { ...snpContext(date), interest };
  for (const th of THEMES) {
    const items = [];
    let fetched = 0;
    for (const q of th.q) {
      try { const r = await fetchSince(q, since); fetched += r.length; items.push(...r); }
      catch (e) { if (e.fatal) throw e; console.warn(`[실패] ${th.name} / ${q}: ${e.message}`); }
    }
    const groups = cluster(items, th);
    let n = 0;
    const candidates = groups.slice(0, LOG_TOP).map((c, rank) => {
      const g = grams(c.lead.title);
      const dup = pickedGrams.some((p) => similar(p, g) >= SAME);
      const pick = !dup && n < PICK;
      if (pick) { n++; picked.push(toNews(c, th.name)); pickedGrams.push(g); }
      const o = outletOf(c.lead.url);
      return { rank: rank + 1, title: c.lead.title, url: c.lead.url, src: o.name || o.host, t: kstIso(c.lead.t), first: kstIso(c.first), last: kstIso(c.last),
        size: c.size, outlets: c.outlets, exclusive: c.exclusive, breaking: c.breaking, score: c.score, picked: pick, ...(dup ? { dupOfOtherTheme: true } : {}),
        material: materialOf(c.lead.title), companies: companiesOf(c.lead.title),
        snp: snpLog(SNP.score({ title: c.lead.title, url: c.lead.url, theme: th.name, outlets: c.outlets, exclusive: c.exclusive }, snpCtx)),
        // 나중에 채울 칸: 사람이 정한 재료 유형·강도, 이후 주가 반응(종목별 등락률 등)
        label: null, reaction: null };
    });
    const it = interestOf(trend, th.trend, now);
    logThemes.push({ theme: th.name, queries: th.q, fetched, clusters: groups.length, interest: it, candidates });
    console.log(`${th.name}: 기사 ${fetched}건 → 묶음 ${groups.length}개 → ${n}건 올림`);
  }

  // 화면에 올릴 자동 기사: 테마당 3건씩 다 올리던 방식(약 40건) 대신, 텔레그램 채널 분석 로직(tools/tgnews.mjs pick)으로
  // 전체 15건(테마당 최대 3·시장 전체 뉴스 최대 3)만 고름 (2026-12-03 사용자 결정: 매니저 글 없는 날도 당일뉴스를 채우기)
  // 단, 실시간 속보 기록이 있으면 그쪽(최대 30건)을 우선 씀 — 아래 liveFill
  const top = pickTop({ themes: logThemes }, { total: AUTO_TOTAL, perTheme: 3, marketMax: 3 });
  const topUrls = new Set(top.map((c) => c.url));
  for (const t of logThemes) for (const c of t.candidates) c.picked = topUrls.has(c.url);
  let livePool = null, bigDay = false, aiInfo = null;
  let shown = top.map((c) => ({ theme: c.theme, title: c.title.replace(/^(단독|속보)\]/, "[$1]"), url: c.url, ...(OUTLETS[outletOf(c.url).host] ? { src: OUTLETS[outletOf(c.url).host] } : {}), date: c.t, outlets: c.outlets, ...(c.exclusive ? { exclusive: true } : {}) }));
  // 실시간 속보 기록(disclosure-data 브랜치 tgnews.json)이 충분하면 그걸로 채움 — 전날 낮 기사·언론사 한 곳만 쓴 회사 소식까지 잡힘
  try {
    const st = await (await fetch("https://raw.githubusercontent.com/donsan-4/stock-calendar/disclosure-data/tgnews.json", { signal: AbortSignal.timeout(15000) })).json();
    // 사람이 고른 기사(premarket.js)로 배운 점수로 순서를 정함(tools/curator.mjs). 배울 자료가 모자라면 규칙 점수만
    listed(st.listed);   // 상장사 이름(DART) — 트레이더 눈 점수가 '종목에 꽂히는 기사'를 가릴 때 씀
    const rank = curatorFor(logDir, date, st);
    const moved = await movedNames(date);   // 어제 돈 들어온 종목(장마감 상위 목록, 고가 +10%↑) — 못 받으면 빈 채로
    const lead = leadWords(date);
    const f = liveFill(st, now, { rank, lead, interest, moved });   // 기본 30(시장 10+재료 20), 큰 이슈 날 40
    if (moved.size) console.log(`어제 움직인 종목 ${moved.size}개 · 화면에 ${f.news.filter((x) => x.moved).length}건`);
    if (rank) console.log(`사람 눈 점수: 고른 기사 ${rank.size.pos}건 · 안 고른 기사 ${rank.size.neg}건으로 배움`);
    // 나중에 '매니저 목록 vs 자동' 겹침을 다시 잴 수 있게 그날 후보 전체(제목·주소·점수만)를 기록에 남김 — tools/newsrecall.mjs
    livePool = f.ranked.map((x) => ({ t: x.t, title: x.title, url: x.url, src: x.src, why: x.why, sector: x.sector, s: x.s, r: x.r }));
    console.log(`실시간 기록: ${f.from} 이후 ${f.pool}건 → ${f.news.length}건 · 큰 이야기 ${f.narrative.word} ${f.narrative.n}건${f.big ? " (큰 이슈 날 40건)" : ""}`);
    if (f.news.length >= 10) { shown = f.news; bigDay = f.big; }
    // 2026-12-13 사용자 결정: 최종 30건은 Claude가 고름(tools/newspick.mjs). 실패하면 위 규칙 결과 그대로
    try {
      const ai = await aiPick(f.ranked, { date, moved, hot: lead?.hot || [] });
      if (ai) { shown = ai.news; bigDay = ai.big; aiInfo = { groups: ai.groups, shortlist: ai.shortlist, a: ai.a, n: ai.news.length, short: ai.short.map((x) => ({ g: x.g, n: x.n, title: x.title })) }; }   // 12-17: short = 최종 후보(놓친 기사가 1차·최종 어디서 빠졌는지 다시 볼 수 있게)
      else console.log("Claude 선별 없음 — 규칙 결과로 올림");
    } catch (e) { console.log("Claude 선별 실패 — 규칙 결과로 올림", e.message); }
  } catch (e) { console.log("실시간 기록 못 읽음 — 테마 묶음 수집분으로 채움", e.message); }
  const all = loadWin(AUTO_FILE).AUTONEWS || {};
  all[date] = { updated: kstIso(now), ...(aiInfo ? { by: "claude" } : {}), ...(bigDay ? { big: true } : {}), ...(Object.keys(interest).length ? { interest } : {}), news: shown };
  writeAuto(all);

  fs.mkdirSync(path.join(logDir, "log"), { recursive: true });
  const prevLog = (() => { try { return JSON.parse(fs.readFileSync(path.join(logDir, "log", `${date}.json`), "utf8")); } catch { return {}; } })();
  const runs = prevLog.runs || [];
  fs.writeFileSync(path.join(logDir, "log", `${date}.json`), JSON.stringify({
    date, runAt: kstIso(now), window: { from: kstIso(since), to: kstIso(now) }, pickPerTheme: PICK,
    runs: [...runs, kstIso(now)], themes: logThemes, shown, ...(aiInfo ? { ai: aiInfo } : {}), ...(livePool ? { live: livePool } : {}),
    // 텔레그램 장전 묶음을 이미 보냈으면 그 표시를 지켜서 다시 수집해도 두 번 안 보내게
    ...(prevLog.tgSent ? { tgSent: prevLog.tgSent, tgPicked: prevLog.tgPicked } : {}),
  }, null, 1));
  markManual(logDir);
  console.log(`✓ ${date} 자동 기사 ${shown.length}건 (후보 ${picked.length}건 중)`);
}

// 사람 눈 점수 학습: 양성 = premarket.js 에 사람이 넣은 기사(최근 60일), 음성 = news-log 의 지난 후보·실시간 후보 + 지금 실시간 기록
// 직전 거래일 장마감 상위 목록(movers-data movers/kis-날짜.json, 없으면 키움 날짜.json)에서 고가 +10%↑ 종목 이름
export async function movedNames(date, { minHigh = 10 } = {}) {
  const out = new Set();
  for (let k = 1; k <= 5 && !out.size; k++) {
    const d = new Date(Date.parse(date + "T00:00:00Z") - k * DAY).toISOString().slice(0, 10);
    for (const f of [`kis-${d}`, d]) {
      try {
        const r = await fetch(`https://raw.githubusercontent.com/donsan-4/stock-calendar/movers-data/movers/${f}.json`, { signal: AbortSignal.timeout(10000) });
        if (!r.ok) continue;
        const j = await r.json();
        for (const x of [...(j.top_rate || []), ...(j.top_amount || [])]) if (x.name && x.high_ret >= minHigh && !/스팩|\d호$/.test(x.name)) out.add(x.name);
        if (out.size) break;
      } catch { /* 다음 후보 */ }
    }
  }
  return out;
}
function curatorFor(logDir, date, st) {
  const P = loadWin(path.join(ROOT, "data/premarket.js")).PREMARKET || {};
  const from = kstDate(Date.parse(date + "T00:00:00+09:00") - 60 * DAY);
  const picks = Object.entries(P).filter(([d]) => d >= from).flatMap(([, v]) => v.news || []);
  const others = [];
  const dir = path.join(logDir, "log");
  if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f) && f.slice(0, 10) < date).sort().slice(-20)) {
    try { const L = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); for (const t of L.themes || []) others.push(...t.candidates); others.push(...(L.live || []), ...(L.shown || [])); } catch {}
  }
  others.push(...(st?.hist || []), ...(st?.prev || []), ...(st?.items || []));
  // 오늘 고를 기사들은 음성에서 뺌(아직 사람이 안 봤을 뿐이라)
  const cut = fillFrom(Date.now());
  return trainCurator(picks, others.filter((x) => String(x.t || x.date || "") < cut));
}

// API 없이 규칙 점검
function selfTest() {
  const t0 = Date.parse("2026-12-01T20:00:00+09:00");
  const mk = (title, url, h) => ({ title, url, t: t0 + h * HOUR });
  const items = [
    mk("엔비디아, 삼성전자 HBM4 최종 승인", "https://www.yna.co.kr/a1", 1),
    mk("[단독] 엔비디아, 삼성 HBM4 최종 승인했다", "https://www.hankyung.com/a2", 0.5),
    mk("엔비디아 삼성전자 HBM4 최종 승인…주가 들썩", "https://www.news1.kr/a3", 2),
    mk("[포토] 반도체 전시회 개막", "https://www.newsis.com/a4", 1),
    mk("SK하이닉스, 美 공장 착공 사실 아냐", "https://www.edaily.co.kr/a5", 3),
    mk("SK하이닉스 \"美 공장 착공 사실 아냐\"", "https://www.mk.co.kr/a6", 3.2),
    mk("어느 블로그 반도체 이야기", "https://blog.example.com/a7", 4),
    mk("오늘 날씨 맑음", "https://www.yna.co.kr/a8", 4),
  ];
  const th = THEMES.find((x) => x.name === "반도체");
  const g = cluster(items, th);
  const assert = (c, m) => { if (!c) { console.error("✗ " + m); process.exitCode = 1; } else console.log("✓ " + m); };
  assert(g.length === 2, `묶음 2개 (실제 ${g.length})`);
  assert(g[0].outlets === 3 && g[0].exclusive, "HBM 묶음: 언론사 3곳 + 단독");
  assert(g[0].lead.url.endsWith("a2"), "대표 기사는 가장 먼저 쓴 기사(단독)");
  assert(toNews(g[0], "반도체").src === "한국경제", "언론사 이름");
  assert(!g.some((c) => /포토|블로그/.test(c.lead.title)), "포토·한 곳만 쓴 기사 제외");
  assert(kstDate(windowStart(Date.parse("2026-12-07T07:00:00+09:00"))) === "2026-12-04", "월요일 아침 → 금요일 장 마감부터");
  assert(materialOf("엔비디아, 삼성 HBM4 최종 승인").includes("납품·수주"), "재료 유형 추정");
  // 12-13 사용자 "거르기 손보자": 시세 무관 기사(스포츠·재벌가 가십·지자체 예산·분양·제품 홍보)는 빼고, 비슷한 낱말 쓴 재료 기사는 남김
  for (const t of ["“김하성은 GG 넣은 저렴한 보험…필라델피아가 영입 했어야”", "아들은 중동 파병, 딸은 구글행…이재용 자녀 '파격 행보'", "울산 중구 내년 예산 6048억 확정…'천원의 아침밥' 싹둑",
    "대우건설 ‘두정역 푸르지오 그랑피크’, 11일 임의공급 청약 접수", "하림, 오준탁 셰프와 마라 닭꼬치 세트 출시", "'故 서희원과 사별' 구준엽, 대만서 포착된 근황"]) assert(isFillJunk(t), `잡기사 제외: ${t}`);
  for (const t of ["한화오션의 구원투수는 결국 LNG선…3.2조원 역대 최대 수주", "한화시스템, 기업지배구조 공시우수법인 선정", "[속보] 필라델피아 반도체지수 4.69% 급락",
    "손승철 엠게임 회장, 자녀 회사에 지분 1.54% 넘겨", "인천로봇랜드 산업시설 용지 '축구장 10개' 면적 1차 공급", "앤트로픽, 자체 로봇 개발 움직임 포착", "디앤디, 화이자와 결별 선언…승부수는 지방간염 치료제"]) assert(!isFillJunk(t), `재료 기사 유지: ${t}`);
  assert(companiesOf("삼성전자·SK하이닉스 4일 연속 상승").join() === "SK하이닉스,삼성전자", `종목명 찾기 (${companiesOf("삼성전자·SK하이닉스 4일 연속 상승")})`);
  assert(NOISE.test("[스팟] 코스피 63.41포인트(1.21%) 오른 5284.58 마감") && NOISE.test("그랜드 조선 제주, 겨울 패키지 출시"), "시황 속보·호텔 제외");
  assert(!materialOf("NH투자증권도 해킹 당해").includes("투자·증설"), "투자증권은 투자 아님");
  assert(similar("[단독] 엔비디아, 삼성 HBM4 최종 승인했다", "엔비디아, 삼성 HBM4 최종 승인") >= SAME, "제목 유사도");
  const sc = (title, extra = {}) => SNP.score({ title, url: "u:" + title, theme: "반도체", ...extra }, { day: "2026-12-02", history: [{ day: "2026-12-01", title: "엔비디아, 삼성 HBM4 최종 승인", url: "x" }], names: ["삼성전자", "엠젠솔루션"], moves: { 엠젠솔루션: 17.3 }, interest: {}, labels: { "u:라벨": { p: 0, pick: false } } });
  const a = sc("엠젠솔루션, 1.25조원 규모 AI 데이터센터 수주");
  assert(a.pick && a.main === "p" && a.f === 3 && a.p === 3, `점수: 첫 재료 + 1조 수주 + 급등 반응 → 확장 탭 (${a.f}/${a.c}/${a.p} ${a.main})`);
  assert(sc("엔비디아, 삼성 HBM4 최종 승인했다…").f <= 1, "점수: 전날 나온 소식은 신선함 낮음");
  assert(sc("[코스피] 98.59p(1.87%) 오른 5383.17 출발").market && !sc("[코스피] 98.59p(1.87%) 오른 5383.17 출발").pick, "점수: 시황 기사는 탭에 안 올림");
  assert(SNP.amountOf("美 AI주 5000억달러 랠리") === 0, "점수: 계약 문맥 없는 금액은 무시");
  assert(sc("라벨").pick === false && sc("라벨").manual, "점수: 사람이 고친 값 우선");
}

if (process.argv[2] === "--test") selfTest();
else if (import.meta.url === `file://${process.argv[1]}`) await main();
