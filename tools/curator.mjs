/* 당일뉴스 자동 선별의 "사람 눈" 점수 — 사용자가 고른 장전 기사(data/premarket.js)에서 배웁니다.
 *
 * 2026-12-06 점검: 사용자가 모아 준 남의 장전 목록(11/30~12/4, 157건)과 자동 선별을 비교하니 화면 30건 중 겹친 건 1%.
 * 규칙(빅네임·금액·투자 낱말 점수)만으로는 '투자 비법·지자체 협력 제안' 같은 기사가 위로 오고,
 * 매니저들이 고르는 '작은 회사의 공급·개발·샘플 소식, 빅테크 성명, 뉴욕증시·美 특징주, 증안펀드·예산'은 밀렸음.
 * 그래서 사람이 고른 기사(양성)와 고르지 않은 후보(음성)의 제목 낱말·두 글자 조각·언론사로 단순 베이즈 점수를 만듦.
 * 사용자가 premarket.js 에 목록을 넣을수록 저절로 더 맞아짐(따로 저장하는 모델 파일 없음 — 실행할 때마다 다시 배움).
 *
 * 저장·학습하는 것은 제목·주소뿐(본문 안 봄).
 */
import { similar, outletOf } from "./autonews.mjs";

// 네이버 뉴스 주소(n.news.naver.com/article/<언론사 번호>/...) → 언론사 주소. 매니저 목록에 네이버 주소가 많아서
const OID = {
  "001": "yna.co.kr", "003": "newsis.com", "008": "mt.co.kr", "009": "mk.co.kr", "011": "sedaily.com", "014": "fnnews.com",
  "015": "hankyung.com", "016": "heraldcorp.com", "018": "edaily.co.kr", "020": "donga.com", "023": "chosun.com", "025": "joongang.co.kr",
  "029": "dt.co.kr", "030": "etnews.com", "031": "inews24.com", "032": "khan.co.kr", "050": "hankyung.com", "056": "kbs.co.kr",
  "092": "zdnet.co.kr", "119": "dailian.co.kr", "138": "ddaily.co.kr", "215": "wowtv.co.kr", "277": "asiae.co.kr", "293": "bloter.net",
  "366": "biz.chosun.com", "374": "biz.sbs.co.kr", "421": "news1.kr", "422": "yonhapnewstv.co.kr", "448": "tvchosun.com", "648": "bizwatch.co.kr",
};
export function hostOf(url) {
  if (!url) return null;
  const m = url.match(/n\.news\.naver\.com\/(?:mnews\/)?article\/(\d{3})\//);
  if (m) return OID[m[1]] || null;
  if (/naver\.me|daum\.net/.test(url)) return null;   // 짧은 주소·다음 주소는 언론사를 모름
  return outletOf(url).host || null;
}

const clean = (t) => String(t || "").replace(/https?:\S+/g, "").replace(/\.\.\.$|…$/, "").trim();
export const sameNews = (a, b) => similar(clean(a.title), clean(b.title)) >= 0.5;

// 제목 → 낱말·두 글자 조각·금액/퍼센트 표시·[단독]·언론사
export function tokens(title, url) {
  const t = clean(title), out = new Set();
  const h = hostOf(url); if (h) out.add("h:" + h);
  for (const w of t.match(/[가-힣]+|[A-Za-z][A-Za-z0-9]*|\d[\d,.]*\s?(?:조|억|만|%|달러)?/g) || []) {
    if (/^\d/.test(w)) { out.add(/조|억|달러/.test(w) ? "w:#금액" : /%/.test(w) ? "w:#퍼센트" : "w:#숫자"); continue; }
    out.add("w:" + w.toLowerCase());
    if (/[가-힣]/.test(w) && w.length >= 2) for (let i = 0; i < w.length - 1; i++) out.add("b:" + w.slice(i, i + 2));
  }
  if (/\[?단독/.test(t)) out.add("f:단독");
  return out;
}

// picks: 사람이 고른 기사 [{title,url}], others: 고르지 않은 후보 [{title,url}] (picks 와 같은 소식은 알아서 뺌)
// 돌려주는 함수: (title, url) → 점수(0 근처가 보통, 클수록 매니저가 고를 법한 기사). 학습 자료가 모자라면 null
export function trainCurator(picks, others) {
  const pos = picks.filter((x) => x?.title);
  const neg = others.filter((x) => x?.title && !pos.some((p) => sameNews(p, x)));
  if (pos.length < 20 || neg.length < 50) return null;
  const cp = new Map(), cn = new Map();
  for (const x of pos) for (const k of tokens(x.title, x.url)) cp.set(k, (cp.get(k) || 0) + 1);
  for (const x of neg) for (const k of tokens(x.title, x.url)) cn.set(k, (cn.get(k) || 0) + 1);
  const NP = pos.length, NN = neg.length;
  const w = new Map();
  for (const k of new Set([...cp.keys(), ...cn.keys()])) {
    const a = cp.get(k) || 0, b = cn.get(k) || 0;
    const p = (a + 0.5) / (NP + 1), n = (b + 0.5) / (NN + 1);
    w.set(k, Math.log(p / n) - Math.log((1 - p) / (1 - n)));
  }
  const score = (title, url) => { let s = 0; for (const k of tokens(title, url)) s += w.get(k) || 0; return +s.toFixed(2); };
  score.size = { pos: NP, neg: NN };
  return score;
}
