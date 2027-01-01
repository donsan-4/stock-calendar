// 실시간 주도테마 레이더(radar.html)용 '오늘 왜 오르나' 뉴스 수집 (12-07 사용자: 티마 레이더처럼, 하지만 더 좋게)
// 오늘 거래대금 상위(한투 1분 수집 kis-latest.json, 시장별 30 = 60종목) + 등락률 상위 중 대금 300억↑ 종목 가운데
// 오른 종목만 네이버 뉴스에서 "종목명 특징주"를 찾아, 그날 나온 기사 중 종목 이름이 들어간 제목 1개를 고름
//   → movers-data intraday/radar-news-YYYY-MM-DD.json  { 종목명: { t: 찾은 시각, title, link, th: 제목의 테마 단어 } }
// 저장은 제목·링크만(본문 X). 한 번에 최대 12종목, 못 찾은 종목은 30분 뒤 다시 찾음
// 사용법: NAVER_CLIENT_ID=... NAVER_CLIENT_SECRET=... GH_TOKEN=... node tools/radarnews.mjs [dry] [YYYY-MM-DD(지난 날 다시 채우기)]
import { THEME_KW } from "./autotheme.mjs";
import { askJson } from "./claude.mjs";
import { todayList, articleText, parseRadar } from "./infostock.mjs";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mdJson, mdWrite } from "./md.mjs";
import { OWN_FILE, ownRows, addDay, ownPrev, saveDay, hasDay } from "./ownlog.mjs";
import { badLine, readEvents } from "./cardline.mjs";
let EVS = null;
const lineBad = (w, day, src) => { try { return badLine(w, day, (EVS ||= readEvents()), src); } catch (e) { console.log(`재료 줄 거르기 실패: ${e.message}`); return ""; } };
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const REPO = process.env.REPO || "donsan-4/stock-calendar", BRANCH = "movers-data", GH = process.env.GH_TOKEN;
const args = process.argv.slice(2);
const DRY = args.includes("dry");
const DAY = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) || null; // 지난 날 채우기(그날 장중 파일 intraday/날짜.json 사용)
const MAX = DAY ? 40 : 12;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const kNow = () => new Date(Date.now() + 9 * 3600e3);
const kDay = () => kNow().toISOString().slice(0, 10);
const kHM = () => kNow().toISOString().slice(11, 16);
const ETF = /^(KODEX|TIGER|ACE|RISE|SOL|PLUS|HANARO|KIWOOM|KOSEF|ARIRANG|TIMEFOLIO|TIME|1Q|BNK|WON|KCGI|UNICORN|TRUSTON|FOCUS|VITA|HK|마이다스|에셋플러스|파워|히어로즈)\b|ETN|레버리지|인버스|스팩/;

const ghH = () => ({ ...(GH ? { authorization: `Bearer ${GH}` } : {}), "x-github-api-version": "2022-11-28", "user-agent": "donsan-radarnews" });
// 12-20: movers-data 는 공개 저장소 + 비공개 저장소(DATA_TOKEN 있을 때) 두 곳 — tools/md.mjs
const ghRead = (p) => mdJson(p, "donsan-radarnews");
const ghWrite = (p, text, message) => mdWrite(p, text, message, "donsan-radarnews");

const strip = (s) => String(s || "").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'");
async function news(q, sort = "date") {
  const url = `https://naverapihub.apigw.ntruss.com/search/v1/news?query=${encodeURIComponent(q)}&display=${DAY ? 100 : 50}&start=1&sort=${sort}&format=json`;
  let r;
  for (let i = 0; i < 3; i++) { // 429(초당·하루 한도)는 조금 쉬었다 다시
    r = await fetch(url, { headers: { "X-NCP-APIGW-API-KEY-ID": process.env.NAVER_CLIENT_ID, "X-NCP-APIGW-API-KEY": process.env.NAVER_CLIENT_SECRET } });
    if (r.status !== 429) break;
    await sleep(1500 * (i + 1));
  }
  if (!r.ok) throw new Error(`네이버 HTTP ${r.status}`);
  return ((await r.json()).items || []).map(item);
}
// 요약(description)은 '이 기사에 그 종목이 나오나'·테마 단어 보기에만 쓰고 저장하지 않음(본문 복사 금지, 제목·링크만 저장)
const item = (x) => ({ title: strip(x.title), desc: strip(x.description), link: x.originallink || x.link, pub: x.pubDate ? new Date(Date.parse(x.pubDate) + 9 * 3600e3).toISOString() : "" });

// 12-14 사용자 "급등 종목은 그날 뉴스를 찾아 재료와 테마를 바로 붙이는 거, 진짜 중요": 제목의 'OO 관련주·수혜주·테마주'는 시장이 부르는 테마 이름 그대로 씀
//  (리벨리온 3000억 투자 → '리벨리온 관련주'). 흔한 낱말(AI·반도체 등)은 아래 THEME_KW가 이미 이름을 맞춰 주니 빼고, 고유 이름만
const HUB_SKIP = /^(관련|국내|대표|주요|일부|이|그|해당|테마|정책|중소형|대형|코스닥|코스피|바이오|반도체|AI|로봇|원전|조선|방산|2차전지|보안|양자|우주|건설|게임|엔터|화장품|증권|은행|금융|수혜|대장)$/i;
export function hubTheme(text) {
  const m = String(text || "").match(/([가-힣A-Za-z0-9&]{2,12})\s*(?:관련주|수혜주|테마주)/);
  return m && !HUB_SKIP.test(m[1]) && !/^\d/.test(m[1]) ? m[1] : null;
}
const kwTheme = (text) => hubTheme(text) || (THEME_KW.find(([re]) => re.test(text)) || [])[1] || null;
// 기사의 '재료' 낱말(시세 말고 왜 오르는지를 말하는 제목)
// 모회사·계열사 이름(12-15 위메이드맥스: 오늘 기사는 모회사 '위메이드' 중국 매각 임시주총뿐인데 제목에 '위메이드맥스'가 없어 못 찾음 → +4.9%→+12.4%)
//  종목 이름 앞부분이 다른 상장사 이름(3자↑)이면 그 회사를 모회사 후보로. 자기 기사가 없을 때만 모회사 기사를 후보로 보고 Claude가 판단
const LISTED = (() => { try { return new Set(JSON.parse(fs.readFileSync(path.join(ROOT, "tools/bars-names.json"), "utf8")).filter(([, c]) => c).map(([n]) => n)); } catch { return new Set(); } })();
// 12-24: 이름 앞부분만 같은 남남(비에이치아이 = 발전설비, 비에이치 = 기판)은 모회사로 안 봄 → 비에이치 휴머노이드 기사가 비에이치아이에 붙어 로봇으로 감
//  12-28: 디아이씨(변속기)에 디아이의 'HBM4 장비 수주' 기사가 붙어 반도체 카드로 감 → 상장사 이름이 겹치는 80쌍을 훑어 남남을 모두 적음
const NOT_PARENT = new Set(["비에이치아이", "디아이씨", "디아이티", "에스엘에스바이오", "에스엠벡셀", "에스엠씨지", "에스엠코어", "에스텍파마", "에이프로젠", "엔케이맥스", "인바이오젠", "유진테크놀로지", "STX엔진"]);
// 그 전에 이미 붙은 남남 회사 기사인가(제목에 자기 이름은 없고 앞부분 이름만 있음) → 떼고 다시 찾음
export const strayParent = (n, c) => NOT_PARENT.has(n) && !!c?.title && !c.fix && !c.title.includes(n) && [...n].some((_, i) => i >= 2 && LISTED.has(n.slice(0, i)) && c.title.includes(n.slice(0, i)));
export const parentOf = (n) => { if (NOT_PARENT.has(n)) return null; for (let k = n.length - 1; k >= 3; k--) if (LISTED.has(n.slice(0, k))) return n.slice(0, k); return null; };
const WHY_RE = /특징주|상한가|급등|강세|껑충|들썩|쑥|수혜|기대|계약|수주|공급|승인|돌파|최초|협력|MOU|인수|합병|출시|선정|흑자|최대|투자|지분|개발|허가|임상|관련주/;

// 기사에서 흔히 쓰는 이름(12-25 사용자 "삼성에스디에스는 보안 아니냐": 상장 이름 '삼성에스디에스'로만 찾아 '삼성SDS, 보안 급부상에…' 같은 자기 기사를 하나도 못 찾음
//  → 재료가 빈칸이라 남의 기사(새만금 AI 데이터센터)로 AI·소프트웨어에 묶임). 상장 이름과 기사 이름이 다른 종목만 적음
export const PRESS = {
  삼성에스디에스: ["삼성SDS"], LG씨엔에스: ["LG CNS"], NAVER: ["네이버"], POSCO홀딩스: ["포스코홀딩스"], LG에너지솔루션: ["LG엔솔"], 한화에어로스페이스: ["한화에어로"],
  HD현대일렉트릭: ["HD현대일렉"], 에스엠: ["SM엔터"], 와이지엔터테인먼트: ["YG엔터"], 한국항공우주: ["KAI"], SK이노베이션: ["SK이노"],
  포스코인터내셔널: ["포스코인터"], 레인보우로보틱스: ["레인보우로보"], LIG디펜스앤에어로스페이스: ["LIG넥스원", "LIG D&A"], 두산에너빌리티: ["두산에너빌"],
};
export const pressNames = (n) => [n, ...(PRESS[n] || [])];
const PRESS_BACK = Object.entries(PRESS).flatMap(([n, a]) => a.map((x) => [x, n]));
const CAND = new Map(); // 이번 실행에서 종목별로 모은 오늘 기사 후보(요약 포함, 저장 X)
let SWEPT = []; // 이번 실행에서 훑은 오늘 [특징주] 기사들(같은 테마 다른 종목 기사로 '왜'를 찾을 때)
const reEsc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// 그날(전날 16시~당일 장중) 기사 중 종목 이름이 들어간 제목. [특징주]·상한가·급등 제목 먼저, 여러 종목 묶음 제목은 뺌
export function pick(name, items, day, strict = false) {
  const from = new Date(Date.parse(day + "T00:00:00Z") - 8 * 3600e3).toISOString().slice(0, 16); // 전날 16:00(한국 시각)
  const to = day + "T23:59";
  // 이름 뒤 조사(아주IB투자도·에이디테크놀로지가)는 허용, 다른 글자가 이어지면(삼성전자우·LG화학적) 다른 이름
  const own = new RegExp(`${reEsc(name)}(?:(?:은|는|이|가|을|를|도|의|와|과|에|로|만)?(?![가-힣A-Za-z0-9]))`);
  const inDay = (it) => it.pub && it.pub.slice(0, 16) >= from && it.pub.slice(0, 16) <= to;
  let ok = items.filter((it) => inDay(it) && own.test(it.title)
    && !/오늘의 특징주|특징주 모음|마감 특징주|장마감|마감시황|\[마감/.test(it.title)
    // 자동 시세 기사(주가 ○원 상승·거래대금 ○억·순매수·○위 상승률 등)는 '왜'가 없어 뺌(12-08)
    && !/주가,? \d+월 \d+일|\d[\d,]*원(에)?\s*(마감|상승|하락|…|\.\.\.|,)|\d+(\.\d+)?% (상승|하락|올라|내려)|거래대금 [\d,]+억|순매[수도]|외국인 ['‘]|기관 ['‘]|상승률|하락률|만주 거래|\[상한가 종목\]|\[하한가|상한가 종목|급등주|급락주|52주 신고가 종목/.test(it.title)
    && (it.title.replace(/^\s*\[[^\]]{0,10}\]\s*/, "").search(own) <= 12 || !new RegExp(`[·,]\\s*${reEsc(name)}|${reEsc(name)}\\s*·`).test(it.title))); // 12-08: "[특징주] 종목, …" 쉼표 뒤는 흔한 꼴이라 허용
    // 12-14: 여러 종목 나열 제목은 빼되, 제목 맨 앞 주어로 나란히 나온 것("화신, 화신정공 '보스턴다이나믹스 관련'…")은 그 회사들 기사라 살림
  if (strict) ok.splice(0, ok.length, ...ok.filter((it) => WHY_RE.test(it.title)));
  // 12-14: 제목에 종목 이름이 없어도 요약에 나오면 그 기사가 재료(리벨리온 3000억 투자 기사 → 요약에 SV인베·에이디테크 등).
  //  제목 기사가 없을 때만, 제목이 재료 낱말을 말하고 시세 모음·여러 종목 등락 나열 기사가 아닐 때만. via:"d"로 표시
  let via = null;
  if (!ok.length) {
    ok = items.filter((it) => inDay(it) && it.desc && own.test(it.desc) && WHY_RE.test(it.title)
      && !/오늘의 특징주|특징주 모음|마감 특징주|장마감|마감시황|\[마감|시황|코스피|코스닥|증시|지수|상승률|하락률|급등주|급락주|상한가 종목|외국인|기관|순매[수도]|공매도/.test(it.title)
      && !/\(\+?\d+(\.\d+)?%\)/.test(it.desc.slice(Math.max(0, it.desc.search(own) - 2), it.desc.search(own) + name.length + 12))
      // 12-24: 전날 저녁에 나온 '전날 장 정리' 기사(제목이 '…주 강세', 'OO 상한가')는 오늘 오른 이유가 아님.
      //  HD현대일렉트릭·효성중공업·LS ELECTRIC에 12-23 19:01 '중국 희토류 수출 제한 우려에 전기장비주 강세…LS에코에너지 상한가' 요약이 붙음(오늘 실제 재료는 美 전력망 확충)
      && !(it.pub.slice(0, 10) < day && /강세|약세|급등|급락|상한가|하한가|껑충|들썩|↑|↓/.test(it.title))
      // 12-29: '미 반도체 수출통제 강화에 희토류주 급등 [애프터마켓 리뷰]'(07:51) 요약에 나온 알테오젠, 삼천당제약이 반도체로 감(사용자 "왜 반도체에 삼천당이 가있냐", "이딴실수 하지말랬지").
      //  장 정리, 장전 브리핑 기사는 여러 종목을 훑을 뿐이라 날짜와 상관없이 요약만으로는 재료로 안 씀
      && !/\[[^\]]*(리뷰|브리핑|체크|정리|요약|마감|프리뷰)[^\]]*\]|애프터마켓|프리마켓|장전|개장 ?전|출발|마감/.test(it.title)); // 요약 속 'OO(+6.70%)' 같은 등락 나열은 '왜'가 아님
    if (ok.length) via = "d";
  }
  if (!ok.length) return null;
  const score0 = (it) => (/특징주/.test(it.title) ? 4 : 0) + (/상한가|급등|강세|껑충|들썩|↑|쑥|뛴|오름|상승/.test(it.title) ? 2 : 0) + (it.pub.slice(0, 10) === day ? 1 : 0);
  CAND.set(name, ok.slice().sort((a, b) => score0(b) - score0(a) || b.pub.localeCompare(a.pub)).slice(0, 6)); // Claude 판정용 후보(아래 judge)
  const score = (it) => (/특징주/.test(it.title) ? 4 : 0) + (/상한가|급등|강세|껑충|들썩|↑|쑥|뛴|오름|상승/.test(it.title) ? 2 : 0) + (it.pub.slice(0, 10) === day ? 1 : 0);
  const best = ok.slice().sort((a, b) => score(b) - score(a) || b.pub.localeCompare(a.pub))[0];
  // 테마는 대표 제목 하나가 아니라 그날 제목 전체로 투표(12-08 사용자 "에스피소프트 뉴스를 보면 양자보안 관련 뉴스가 있거든" — 대표 제목은 'AI 테마')
  const vote = new Map();
  // 12-14: 제목이 '…반도...'처럼 잘려 테마 낱말이 빠지는 일(에이디테크 'AI 가속기 기업과 273억 규모 반도...' → AI로 감) → 제목에 없으면 요약 낱말로 보충
  const cut = (t) => /(\.\.\.|…)\s*$/.test(t);
  // 12-14: 'OO도 관련주'처럼 그 종목 이름(+조사)이 'OO 관련주' 자리에 오면 테마 이름이 아님(아이씨티케이 → 테마 '아이씨티케이도'로 뜬 일)
  const self = new RegExp(`^${reEsc(name)}(?:은|는|이|가|도|의|와|과)?$`);
  const thOf0 = (text) => { const t = kwTheme(text); return t && self.test(t) ? (THEME_KW.find(([re]) => re.test(text)) || [])[1] || null : t; };
  // 12-29 'OCI홀딩스, 국내외 태양광 정책 훈풍...'이 요약의 '건설' 때문에 건설로 감 → 잘린 제목이라도 테마가 또렷하면 제목이 먼저(흔한 AI만 요약으로 다시 봄)
  const own1 = (t) => { const x = thOf0(t); return x && x !== "AI·소프트웨어" ? x : null; };
  const thOf = (it) => own1(it.title) || (cut(it.title) && it.desc ? thOf0(it.title.replace(/(\.\.\.|…)\s*$/, "") + " " + it.desc) : thOf0(it.title)) || (it.desc ? thOf0(it.desc) : null);
  for (const it of ok) { const t = thOf(it); if (t) vote.set(t, (vote.get(t) || 0) + score(it) + 1); }
  const top = [...vote.entries()].sort((a, b) => b[1] - a[1])[0];
  const th0 = thOf(best);
  const th = top && top[1] > (vote.get(th0) || 0) ? top[0] : th0;
  const hub = th && ok.some((it) => hubTheme(it.title) === th || (it.desc && hubTheme(it.desc) === th)) ? 1 : 0; // 시장이 부르는 'OO 관련주' 이름 → 레이더가 옛 테마로 안 옮김
  return { title: best.title.slice(0, 140), link: best.link, th, pub: best.pub.slice(0, 16), ...(via ? { via } : {}), ...(hub ? { hub } : {}) };
}

// 상장 이름으로 못 찾으면 기사 이름으로도. 후보(CAND)는 상장 이름으로 모음
export function pickAny(name, items, day, strict = false) {
  for (const a of pressNames(name)) { const p = pick(a, items, day, strict); if (p) { if (a !== name) CAND.set(name, CAND.get(a)); return p; } }
  return null;
}
// 12-23 사용자 "왜올랐는지는 니가 잘 서치해야지": 점검이 기사를 떼면 그 종목 재료가 빈칸으로 남던 일
//  ① ownFeature: 제목이 '[특징주] 그 종목'으로 시작하면 자기 기사 → 점검이 못 뗌(강원에너지 "[특징주] 강원에너지, 원전 테마 매수세…"를 남의 기사로 뗀 일)
//  ② open: 뗀 링크(nb)는 고르기 전에 후보에서 뺌 → 다음 기사로 넘어감(라온시큐어: 엑스게이트 기사를 뗀 뒤 PQC 솔루션 출시 기사를 안 봄)
export function ownFeature(name, title) {
  const nm = String(name || "").replace(/\d?우[B-C]?$/, "");
  return !!nm && pressNames(nm).some((a) => new RegExp(`^\\s*\\[[^\\]]{0,12}특징주[^\\]]{0,6}\\]\\s*['"‘“]?${reEsc(a)}(?:은|는|이|가|도|의)?(?![가-힣A-Za-z0-9])`).test(String(title || "")));
}
export const open = (name, items, nb = []) => (nb?.length ? items.filter((it) => !nb.includes(it.link) || ownFeature(name, it.title)) : items);
// 한 번 뗀 적 있는 종목은 요약에만 이름이 나온 기사(via "d")를 규칙만으로 붙이지 않고 Claude 판정 후보로만 넘김(12-23 다시 돌려 보니 두산에 프로야구 기사가 붙음)
export const sure = (p, nb = []) => (p?.via === "d" && nb?.length ? null : p);
// 점검이 뗄 기사 고르기: 재료 기사가 있고 사람·인포스탁 고정(fix)이 아니고 자기 [특징주] 기사가 아닌 것만
// 자동 검사·점검이 건드리면 안 되는 종목(사용자 말이 먼저): cur = 지금 카드, peers = 그 카드의 다른 종목 [{n, rate}]
//  1) 그날 사용자가 직접 정한 종목(SECTOR_TODAY): 화면은 어차피 안 바뀌는데 점검이 하루 종일 옮기려 하고 기록만 어지러웠음(12-24 현대오토에버, 대우건설)
//  2) 우주주가 같이 오르는 날의 아주IB투자, 미래에셋벤처투자(12-24 "우주애들움직이면 우주로묶어"): 점검이 10:07, 14:12에 창투사로 되돌리려 함.
//     카드에 둘만 남고 진짜 우주주가 안 오르면 해당 없음
const SPACE_VC = new Set(["아주IB투자", "미래에셋벤처투자"]);
export const userSet = (W, day, n, cur, peers = []) => {
  const t = W.SECTOR_TODAY?.[day] || {};
  if (t[n] || t[n.replace(/\d?우[B-C]?$/, "")]) return true;
  return SPACE_VC.has(n) && cur === "우주항공" && peers.some((x) => !SPACE_VC.has(x.n) && x.rate > 0);
};
export const strippable = (name, c) => !!c?.title && !c.fix && !ownFeature(name, c.title);

// [특징주] 기사 전체 훑기(12-08 사용자 "코난테크·솔트룩스·셀바스AI 얘넨 재료 이슈에도 있을텐데?"):
//  종목 이름으로만 찾으면 레이더 목록(대금 상위·등락률 상위 300억↑) 밖 종목은 뉴스가 있어도 못 끌어옴
//  → 그날 '[특징주] 종목명, …' 제목을 통째로 훑어 종목 이름을 뽑고 sw:1로 저장 → kis.mjs snap이 멀티시세로 대금·등락률을 붙여 레이더 목록에 넣음(nws)
const SW_SKIP = /^(코스피|코스닥|증시|국내|뉴욕|미국|외인|기관|개인|반도체|2차전지|조선|방산|원전|바이오|로봇|AI|양자|보안|관련주|테마|오늘|오전|오후|장중|상한가|급등주|신고가)$/;
async function sweep(day, cache, now, names = []) {
  const items = [];
  for (const start of DAY ? [1, 101, 201, 301, 401, 501, 601, 701, 801, 901] : [1, 101]) {
    const url = `https://naverapihub.apigw.ntruss.com/search/v1/news?query=${encodeURIComponent("[특징주]")}&display=100&start=${start}&sort=date&format=json`;
    const r = await fetch(url, { headers: { "X-NCP-APIGW-API-KEY-ID": process.env.NAVER_CLIENT_ID, "X-NCP-APIGW-API-KEY": process.env.NAVER_CLIENT_SECRET } });
    if (!r.ok) { console.log(`[특징주] 훑기 HTTP ${r.status}`); break; }
    const got = ((await r.json()).items || []).map(item);
    items.push(...got);
    if (!got.length || got.at(-1).pub.slice(0, 10) < day) break; // 그날보다 앞선 기사까지 왔으면 그만
    await sleep(250);
  }
  const by = new Map();
  for (const it of items) {
    if (it.pub.slice(0, 10) !== day) continue;
    const head = it.title.replace(/^\s*\[특징주\]\s*['"‘“]?/, "");
    const al = /^\s*\[특징주\]/.test(it.title) && PRESS_BACK.find(([a]) => head.startsWith(a) && !/[가-힣A-Za-z0-9]/.test(head.charAt(a.length).replace(/[은는이가도의]/, ""))); // '[특징주] 삼성SDS, …' → 삼성에스디에스
    const m = al ? [null, al[1]] : it.title.match(/^\s*\[특징주\]\s*([^\s,·…'"‘’“”()\[\]!?]{2,20})/);
    if (!m) continue;
    const n = m[1]; // '솔트룩스가'처럼 조사가 붙은 건 kis.mjs가 종목 목록과 맞춰 볼 때 떼어 봄
    if (SW_SKIP.test(n) || /[0-9]+%|억|원$/.test(n)) continue;
    (by.get(n) || by.set(n, []).get(n)).push(it);
  }
  let add = 0;
  for (const [n, its] of by) {
    if (cache[n]?.title) continue;
    const p = pickAny(n, open(n, its, cache[n]?.nb), day); // 점검이 뗀 남의 기사는 빼고(12-15)
    if (!p) continue;
    cache[n] = { t: now, ...p, sw: 1, ...(cache[n]?.nb ? { nb: cache[n].nb } : {}) };
    add++;
  }
  // 12-14: 훑은 [특징주] 기사 요약에 레이더 종목 이름이 나오면(제목엔 다른 종목) 그 기사를 재료로 — 네이버 호출 추가 없이
  //  (리벨리온 3000억 투자 특징주 제목은 SV인베인데 요약에 아주IB투자·에이디테크가 나옴). 자기 기사가 이미 있으면 안 건드림
  let viaD = 0;
  const today = items.filter((it) => it.pub.slice(0, 10) === day);
  SWEPT = today;
  for (const n of names) {
    if (cache[n]?.title || ETF.test(n)) continue;
    const nm = n.replace(/\d?우[B-C]?$/, "");
    const p = sure(pickAny(nm, open(nm, today, cache[n]?.nb), day), cache[n]?.nb); // 점검이 뗀 남의 기사는 빼고(12-15)
    if (!p) continue;
    cache[n] = { t: now, ...p, ...(cache[n]?.nb ? { nb: cache[n].nb } : {}) };
    viaD++;
  }
  console.log(`[특징주] 훑기: 기사 ${items.length} · 그날 종목 ${by.size} · 새로 ${add} · 요약에서 찾은 레이더 종목 ${viaD}`);
}

async function main() {
  if (!process.env.NAVER_CLIENT_ID || !process.env.NAVER_CLIENT_SECRET) { console.log("NAVER 키 없음 — 건너뜀"); return; }
  const day = DAY || kDay();
  const latest = await ghRead("intraday/kis-latest.json");
  let src = DAY ? (await ghRead(`intraday/kis-${DAY}.json`)) || (await ghRead(`intraday/${DAY}.json`)) || (latest?.date === DAY ? latest : null) : latest;
  // 12-17 사용자 "반도체쪽 재료붙여", "시장을 바라봐": 장전(NXT 프리마켓 08:00~)엔 장중 파일이 어제 것이라 카드 재료 줄이 비었음 → 오늘 프리마켓 파일로
  if (src?.date !== day && !DAY) { const p = await ghRead("intraday/kis-pre.json"); if (p?.date === day && p.snaps?.length) src = { ...p, src: "pre" }; }
  if (src?.date !== day) { console.log(`${day} 장중 자료 없음 — 건너뜀`); return; }
  const OUT = `intraday/radar-news-${day}.json`;
  const cache = (await ghRead(OUT)) || {};
  for (const [n, c] of Object.entries(cache)) if (strayParent(n, c)) { console.log(`${n}: 이름만 비슷한 회사 기사라 뗌 (${c.title})`); cache[n] = { t: "00:00", nb: [...(c.nb || []), c.link].filter(Boolean) }; }
  const before = Object.fromEntries(Object.entries(cache).map(([n, v]) => [n, JSON.stringify(v)])); // dry 때 달라진 종목만 보여 줌
  // 레이더에 들어갈 종목: 그날 스냅샷 전체에서 한 번이라도 대금 상위였던 오른 종목 + 등락률 상위 중 대금 300억↑ (대금 큰 순)
  const best = new Map();
  for (const sn of src.snaps || []) {
    for (const r of sn.s || []) if (r[2] >= 2) best.set(r[1], Math.max(best.get(r[1]) || 0, r[3]));
    for (const r of sn.up || []) if (r[2] >= 5 && r[3] >= 300) best.set(r[1], Math.max(best.get(r[1]) || 0, r[3]));
  }
  // 조회순위(한투 마지막 스냅샷 + 키움 latest)에서 3%↑ 오른 종목도 — 앱 조회순위 테마도 '오늘 특징주 뉴스 테마'를 먼저 쓰게(12-08 사용자)
  const kw = DAY ? null : await ghRead("intraday/latest.json");
  for (const f of [src, kw]) { const sn = (f?.date === day ? f.snaps || [] : []).filter((x) => x.view?.length).pop(); for (const r of sn?.view || []) if (r[2] >= 3 && !best.has(r[1])) best.set(r[1], 0); }
  // 12-17 사용자 "아시아나idt 실시간조회순위 찾아서 넣어": 15:40 뒤 NXT 애프터에 튄 종목(16:37 공시로 +20%)은 재료가 안 붙었음 →
  //  장 끝난 뒤엔 애프터 조회순위(kis-view.json)와 NXT 애프터 레이더(kis-after.json)의 오른 종목도 후보로
  if (!DAY && kHM() >= "15:30") {
    const kv = await ghRead("intraday/kis-view.json").catch(() => null);
    for (const r of (kv?.date === day ? (kv.snaps || []).at(-1)?.view : null) || []) if (r[2] >= 3 && !best.has(r[1])) best.set(r[1], 0);
    const ka = await ghRead("intraday/kis-after.json").catch(() => null);
    for (const r of (ka?.date === day ? (ka.snaps || []).at(-1)?.s : null) || []) if (r[2] >= 5 && r[3] >= 300) best.set(r[1], Math.max(best.get(r[1]) || 0, r[3]));
  }
  const now = kHM(), mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  try { await sweep(day, cache, DAY ? "15:30" : now, [...best.keys()]); } catch (e) { console.log(`[특징주] 훑기 실패: ${e.message}`); }
  // 12-14 사용자 "화신정공 이 뉴스로 갔다고"(11:25에 못 찾고 11:38 기사가 나옴): 10%↑·대금 300억↑인데 재료 못 찾은 종목은 30분 말고 10분마다 다시
  const info0 = new Map(); for (const r of [...((src.snaps || []).at(-1)?.s || []), ...((src.snaps || []).at(-1)?.up || [])]) if (r[1] && !info0.has(r[1])) info0.set(r[1], r[2]);
  const todo = [...best.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n)
    .filter((n) => !ETF.test(n) && !cache[n]?.fix && (!cache[n] || (DAY ? !cache[n].title : mins(now) - mins(cache[n].t || "00:00") >= (cache[n].title && cache[n].via !== "s" ? 60 : (best.get(n) || 0) >= 300 && (info0.get(n) ?? 0) >= 10 ? 10 : 30)))).slice(0, MAX); // 찾은 것도 1시간마다 새 기사로 다시(테마 투표 갱신)
  console.log(`${day} 후보 ${best.size} · 새로 찾을 것 ${todo.length}: ${todo.join(", ")}`);
  const touched = new Set(Object.keys(cache).filter((n) => cache[n]?.t === now && cache[n].title)); // 이번 훑기에서 새로 찾은 종목
  let fails = 0;
  for (const n of todo) {
    try {
      const nm = n.replace(/\d?우[B-C]?$/, "");
      // 12-08: '종목 특징주' 최신순은 다른 종목 특징주에 밀려 대부분 못 찾음 → 이름을 따옴표로 묶고, 없으면 이름만 최신순
      const nb = cache[n]?.nb || []; // 점검이 '남의 기사'로 뗀 링크는 다시 안 붙임(12-15). 고르기 전에 빼서 다음 기사로 넘어감(12-23)
      let p = null;
      for (const a of pressNames(nm)) { if (a !== nm) await sleep(250); p = pickAny(nm, open(nm, await news(`"${a}" 특징주`), nb), day); if (p) break; }
      if (!p) for (const a of pressNames(nm)) { if (a !== nm) await sleep(250); p = pickAny(nm, open(nm, await news(`"${a}"`), nb), day, true); if (p) break; } // 이름만 검색은 재료 낱말 있는 제목만
      const par = !p && parentOf(nm);
      if (par) { // 모회사 기사(재료 낱말 있는 제목만) → 이 종목 후보로. 규칙만으론 확정 안 하고(via:"p") Claude 판정이 이유로 고를 때만 씀
        await sleep(250);
        const pp = pick(par, open(par, await news(`"${par}"`), nb), day, true);
        if (pp) { CAND.set(nm, (CAND.get(par) || []).map((it) => ({ ...it, parent: par }))); p = { ...pp, via: "p", parent: par }; }
      }
      p = sure(p, nb);
      cache[n] = p ? { t: now, ...p, ...(nb.length ? { nb } : {}) } : cache[n]?.title ? { ...cache[n], t: now } : { t: now, ...(nb.length ? { nb } : {}) }; // 다시 찾다 못 찾으면 앞서 찾은 재료 유지
      console.log(`${n} → ${p ? `${p.th || "-"} · ${p.title}` : "못 찾음"}`);
      touched.add(n);
      fails = 0;
    } catch (e) {
      console.log(`${n} 검색 실패: ${e.message}`);
      if (++fails >= 3) { console.log("연속 실패 — 이번 회차는 멈춤(하루 한도일 수 있음)"); break; }
    }
    await sleep(250);
  }
  try { await infostock(day, now, src, cache, DRY || !GH); } catch (e) { console.log(`인포스탁 오전장 특징주 실패: ${e.message}`); }
  // 12-14 사용자 "니가 그 정도는 볼 수 있잖아": 규칙은 후보 모으기만, 마지막 고르기(이 종목이 왜 오르나·어느 테마 재료인가)는 Claude가 기사를 읽고 판단
  const last = (src.snaps || []).at(-1) || {};
  const info = new Map();
  for (const r of [...(last.s || []), ...(last.up || []), ...(last.nws || []), ...(last.view || [])]) if (r[1] && !info.has(r[1])) info.set(r[1], { rate: r[2], amt: r[3] });
  try { await judge(day, now, cache, [...touched], info, DRY || !GH); } catch (e) { console.log(`Claude 판정 실패(규칙 결과 유지): ${e.message}`); }
  try { await themeJudge(day, now, src, cache, DRY || !GH); } catch (e) { console.log(`테마 공통 재료 실패: ${e.message}`); }
  try { await groupJudge(day, now, src, cache, DRY || !GH); } catch (e) { console.log(`그날 재료 묶음 실패: ${e.message}`); }
  if (DRY) for (const n of Object.keys(cache).filter((k) => JSON.stringify(cache[k]) !== before[k])) console.log(`결과 ${n}: ${cache[n]?.title ? `${cache[n].th || "-"} · ${cache[n].w || "(한 줄 없음)"} · ${cache[n].title} · ${cache[n].link}` : "빈칸"}`);
  if (DRY || !GH) { console.log("(업로드 생략)"); return; }
  await ghWrite(OUT, JSON.stringify(cache), `레이더 뉴스 ${day} ${now}`);
}

// Claude 판정: 이번 회차에 찾은(또는 못 찾은) 종목마다 오늘 기사 후보(제목+요약 앞부분)를 보여 주고
//   ① 오늘 이 종목이 오르는 이유를 가장 타당하게 말하는 기사 하나(없으면 같은 날 다른 종목 [특징주] 기사 중 같은 재료를 말하는 것, 그래도 없으면 없음)
//   ② 그 재료로 시장이 묶는 테마 이름 ③ 테마 설명력(fit 1~3) ④ 재료 한 줄(제 말로, 기사 문장 복사 X)
//  저장은 제목·링크·테마·한 줄만(요약은 판단에만 쓰고 버림). 키 없음·하루 상한·실패면 규칙 결과 그대로
//  비용: Haiku, 한 회차 1번(최대 15종목), 하루 최대 AI_MAX번 — 회차 기록 intraday/radar-ai-날짜.json
const AI_MAX = +(process.env.RADAR_AI_MAX || 250);
const THEME_NAMES = [...new Set(THEME_KW.map(([, t]) => t))];
async function judge(day, now, cache, names, info, dry) {
  if (!process.env.ANTHROPIC_API_KEY) return;
  const hot = (n) => { const x = info.get(n); return x && (x.rate >= 5 || x.amt >= 500); };
  // 기사 후보가 있는 종목 + 못 찾았어도 많이 오른 종목(8%↑, 같은 테마 다른 종목 기사로 이유를 찾아 봄)
  const list = names.filter((n) => !ETF.test(n) && !cache[n]?.fix && (CAND.get(n.replace(/\d?우[B-C]?$/, ""))?.length ? hot(n) || cache[n]?.sw : (info.get(n)?.rate ?? 0) >= 8)).slice(0, 15);
  if (!list.length) return;
  const LOG = `intraday/radar-ai-${day}.json`;
  const led = (dry ? null : await ghRead(LOG)) || { calls: 0 };
  if (led.calls >= AI_MAX) { console.log(`Claude 판정: 오늘 ${led.calls}번 써서 건너뜀`); return; }
  const shared = SWEPT.slice(0, 80).map((it, i) => ({ i, title: it.title }));
  const stocks = list.map((n) => {
    const x = info.get(n) || {};
    return { n, rate: x.rate ?? null, amt: x.amt ?? null, arts: (CAND.get(n.replace(/\d?우[B-C]?$/, "")) || []).map((it, i) => ({ i, t: it.pub.slice(11, 16), title: it.title, sum: (it.desc || "").slice(0, 160), ...(it.parent ? { parent: it.parent } : {}) })) };
  });
  const themesToday = [...new Set(Object.values(cache).map((v) => v?.th).filter(Boolean))];
  const sys = `너는 한국 주식 단타 트레이더의 장중 보조다. 오늘 급등하거나 거래대금이 몰린 종목마다 '왜 오르나'(재료)와 '시장이 그 재료로 묶는 테마'를 정한다.
원칙:
- 오늘 재료가 그 종목의 옛 테마보다 우선. 업종이 아니라 지금 시장이 그 종목을 사고파는 테마(현대차가 로봇 재료로 오르면 로봇).
- arts(그 종목 이름이 제목이나 요약에 나온 오늘 기사) 중 오늘 오르는 이유를 가장 타당하게 설명하는 기사 하나를 a로. 종목 이름만 나오고 이유가 아닌 기사(시세 나열, 다른 회사 이야기, 시황 모음, 악재)는 고르지 마.
- arts에 parent가 붙은 기사는 그 종목의 모회사·계열 회사 기사다. 모회사 소식(매각, 최대주주 변경, 합병, 지배구조)이 자회사 주가를 움직이는 게 분명하면 a로 고르고 th는 그 재료 이름(예: '위메이드 매각')으로.
- arts에 이유가 없으면 shared(오늘 다른 종목 [특징주] 제목) 중 이 종목에도 같은 재료가 확실히 해당하는 것을 s로(예: 같은 업종 신약 승인 소식에 비만약주 동반 강세). 확실하지 않으면 a=-1, s=-1.
- th: 테마 이름. 가능하면 목록(themes)의 이름을 그대로 쓰고, 시장이 'OO 관련주'라 부르는 고유 재료(예: 리벨리온)면 그 이름을 씀. 모르겠으면 null.
- fit: 고른 기사가 그 테마 움직임을 얼마나 잘 설명하나 3=핵심 재료, 2=관련, 1=약함.
- 돈이 왜 이 테마로 가는지 시장 흐름으로 봐(12-17 사용자 "시장을 바라봐", "왜 돈이 그렇게 움직이는지"): 오늘 주도 테마(lead)나 간밤 미장 강한 섹터와 같은 수요 사슬로 이어지면 그 연결을 써(u=true).
  예: 반도체가 주도고 美 데이터센터·전력장비주(GE버노바 등)가 올랐으면 전력설비 카드는 "반도체 강세에 AI 인프라 전력설비 동반 상승"(사용자 문구: "~라" 말고 "~에"). 연결 근거(us·lead)가 없으면 쓰지 마.
- 시장 맥락(arts에도 us에도 공통 재료가 없을 때만): idx(지수 등락률)와 peers(같은 테마인데 카드 밖 대금 상위 종목의 등락률)를 보고 오늘 시장 속 이 카드의 위치를 사실로만 한 줄 써(k=true, a=-1, u=false).
  예: 하이닉스·삼성전자가 빠지는데 카드 종목만 오르면 "반도체 대형주 조정 속 일부 반도체주 강세", 코스피가 2% 넘게 빠지면 "코스피 급락 속 OO 역행 강세". 오른 이유를 지어내지 마(가격 사실만). 쓸 게 없으면 w="".
- w: 재료 한 줄, 20자 안팎, 네 말로(기사 문장 복사 금지), 가운뎃점 쓰지 말 것. 추측·전망 말고 사실.
- 제목이 "..."나 "…"로 잘렸으면 잘린 뒤를 짐작하지 마. 늘었는지 줄었는지(개선, 증가, 감소 등)는 제목이나 요약(sum)에 그 말이 보일 때만 써(12-23 삼표시멘트 "영업이익 32% ..."는 실제로 32% 감소였는데 '개선'으로 씀).
JSON만: {"r":[{"n":"종목","a":번호또는-1,"s":번호또는-1,"th":"테마"|null,"fit":1~3,"w":"한 줄"}]}`;
  const user = JSON.stringify({ day, themes: [...new Set([...THEME_NAMES, ...themesToday])], stocks, shared });
  const res = await askJson("레이더 재료 판정", sys, user, 8000); // 12-23: 2,500이면 15종목 답이 잘려(JSON 없음) 판정이 통째로 버려짐
  led.calls++;
  if (!dry) await ghWrite(LOG, JSON.stringify(led), `레이더 AI 판정 ${day} ${now}`).catch(() => {});
  if (!res?.r?.length) { console.log("Claude 판정 없음 — 규칙 결과 유지"); return; }
  let n = 0;
  for (const r of res.r) {
    if (!list.includes(r.n)) continue;
    const arts = CAND.get(r.n.replace(/\d?우[B-C]?$/, "")) || [];
    // 12-14: 다른 종목 기사(shared)를 빌려 쓰는 건 Claude가 확신(fit 2↑)할 때만(화신정공에 오리엔트정공 거래재개 기사가 fit 1로 붙은 일)
    let it = Number.isInteger(r.a) && r.a >= 0 ? arts[r.a] : Number.isInteger(r.s) && r.s >= 0 && r.fit >= 2 ? SWEPT[r.s] : null;
    if (it && !open(r.n, [it], cache[r.n]?.nb).length) it = null; // 점검이 뗀 남의 기사
    const th = typeof r.th === "string" && r.th.trim() ? r.th.trim().slice(0, 20) : null;
    let w = typeof r.w === "string" ? r.w.replace(/·/g, ", ").trim().slice(0, 40) : "";
    const fit = [1, 2, 3].includes(r.fit) ? r.fit : 1;
    // 12-23 삼표시멘트 "영업이익 32% ..."(잘린 제목, 실제는 32% 감소)를 '영업이익 개선'으로 지어낸 일: 재료 줄의 방향 낱말(개선, 증가, 감소…)은
    //  기사 제목이나 요약에 그 말이 실제로 있을 때만 씀. 없으면 재료 줄을 비우고 화면은 기사 제목을 그대로 보여 줌
    if (it && w) {
      const src = `${it.title || ""} ${it.desc || ""}`;
      const DIR = /개선|증가|급증|확대|성장|상승|호조|흑자|턴어라운드|감소|급감|축소|악화|부진|하락|적자|역성장/g;
      if ((w.match(DIR) || []).some((d) => !src.includes(d))) { console.log(`${r.n} 재료 줄 방향 낱말이 기사에 없어 뺌: ${w}`); w = ""; }
    }
    if (!it) { // Claude가 '이유 기사 없음'이라 본 종목: 규칙이 붙인 기사도 이유가 아니면 떼어 냄(종목 이름만 맞는 기사 방지)
      if (cache[r.n]?.title && !cache[r.n].sw) { cache[r.n] = { t: cache[r.n].t, ai: 1, ...(cache[r.n].nb ? { nb: cache[r.n].nb } : {}) }; n++; }
      continue;
    }
    cache[r.n] = { ...(cache[r.n]?.sw ? { sw: 1 } : {}), ...(cache[r.n]?.nb ? { nb: cache[r.n].nb } : {}), t: now, title: it.title.slice(0, 140), link: it.link, pub: it.pub.slice(0, 16), th, ai: 1, fit, ...(w ? { w } : {}),
      ...(th && !THEME_NAMES.includes(th) ? { hub: 1 } : {}), ...(Number.isInteger(r.s) && r.s >= 0 && !(r.a >= 0) ? { via: "s" } : {}) };
    n++;
  }
  console.log(`Claude 판정: ${list.length}종목 중 ${n}개 반영 (오늘 ${led.calls}번째)`);
}
// 테마 공통 재료(12-14 사용자 "로봇은 다들 튀어오르니까 CES 기대감이 낫지 않냐"):
//  한 테마에서 여러 종목이 같이 오르는 날엔 종목 하나 기사보다 테마 전체를 움직이는 공통 재료가 카드 재료 줄로 맞음
//  → 화면과 같은 엔진(radar.js)으로 지금 카드를 만들고, 5%↑ 종목이 3개 이상인 카드마다 네이버 '"테마" 관련주'(테마당 1시간에 1번)로 오늘 기사를 모아
//    Claude가 '여러 종목을 같이 움직이는 공통 재료'가 있는지 판단. 있으면 그 한 줄+기사, 없으면 null(카드는 종목 기사 중 가장 타당한 것)
//  저장 intraday/radar-theme-날짜.json { 테마: { t, w, title, link, pub } | { t } }
// own = 남의 자료(하승훈 9개월, 레드니케 3년, 장마감 표) 없이 돌려 보기(12-25 시험용, 평소엔 안 씀)
const OWN = args.includes("own");
let OWNLOG = null; // 시험 중 쌓아 가는 우리 기록(groupTest chain)
let GROUP = null; // 묶음만 시험하는 날(groupTest)
function engine(answers = false) {
  const ctx = { window: {}, console };
  ctx.self = ctx.window;
  for (const f of ["data/sectormap.js", "data/leaders.js", "data/leaders-auto.js", "data/themes-hist.js", "data/themes-recent.js", "data/themes-long.js", OWN_FILE, "radar.js"]) {
    const fp = path.join(ROOT, f);
    if (fs.existsSync(fp)) try { vm.runInNewContext(fs.readFileSync(fp, "utf8"), ctx); } catch (e) { console.log(`${f} 읽기 실패: ${e.message}`); }
  }
  if (OWN) Object.assign(ctx.window, { LEADERS: {}, THEME_RECENT: {}, THEME_LONG: {} });
  if (OWNLOG) ctx.window.THEME_OWN = OWNLOG;
  if (GROUP && !answers) for (const k of ["SECTOR_TODAY", "SECTOR_TODAY_W"]) if (ctx.window[k]) ctx.window[k] = Object.fromEntries(Object.entries(ctx.window[k]).filter(([d]) => d < GROUP)); // 시험 날 사람이 정한 답은 안 보여 줌
  return ctx.window;
}
async function themeJudge(day, now, src, cache, dry) {
  if (!process.env.ANTHROPIC_API_KEY) return;
  const W = engine();
  if (!W.Radar?.build) return;
  W.AUTO_TH = (await ghRead("themes-auto.json")) || {};
  const R = W.Radar.build(src, W, cache);
  const OUT = `intraday/radar-theme-${day}.json`;
  const tc = (await ghRead(OUT)) || {};
  const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  // 12-15 사용자 "뉴스 있으면 붙이고 없으면 지금 시장 상황이 반도체 조정이잖아, '반도체 조정 중 일부 반도체주 강세' 이런 거":
  //  재료 줄이 빈 카드(2종목 카드 포함)도 검사, 공통 재료가 없으면 시장 맥락 한 줄(지수, 같은 테마 대형주 흐름). 빈 줄은 20분마다 다시 봄
  const pre = src.src === "pre"; // 장전엔 오른 폭이 작아도 재료 줄 빈 카드는 다 봄(12-17 전선/전력설비 +3%대 카드가 비었던 일)
  const cards = (R?.themes || []).filter((t) => t.stocks.filter((x) => !x.big && x.rate >= 5).length >= 3 || (!t.why && (pre || t.stocks.filter((x) => !x.big && x.rate >= 5).length >= 1)))
    .filter((t) => !tc[t.name]?.fix && (!tc[t.name] || mins(now) - mins(tc[t.name].t || "00:00") >= (tc[t.name].w ? 60 : 20))).slice(0, 5); // 12-17 사용자 "카드재료에 4대은행 해킹 써줘": 사람이 고정(fix)한 재료 줄은 엔진이 안 덮음
  // 12-22 사용자 "서연이화, 명신산업 이거 '조회순위 2종목, 관심은 많은데 돈은 작은 테마' 이런 식으로 쓰지 말고 다각적으로 보고 써라, 미장까지 보라고":
  //  앱이 빈칸을 채우는 카드(함께 오른 테마 minor, 조회순위 같은 테마 2종목↑)도 같은 판정(기사·간밤 미장·시장 맥락)으로 재료 줄을 받게 함
  const due = (n) => !tc[n]?.fix && (!tc[n] || mins(now) - mins(tc[n].t || "00:00") >= (tc[n].w ? 60 : 20));
  {
    const D0 = W.Radar.dict(W, day), thOf0 = (n) => { try { return W.Radar.canon(W.Radar.cands(n, D0, cache).list?.[0] || "") || ""; } catch { return ""; } };
    const have = new Set([...(R?.themes || []), ...(R?.mega ? [R.mega] : [])].map((t) => t.name));
    const extra = (R?.minor || []).filter((t) => !t.why && !have.has(t.name));
    const lastS = (src.snaps || []).filter((x) => x.s?.length || x.view?.length).pop() || {};
    let vrows = lastS.view || [];
    if (!vrows.length) { try { vrows = (await ghRead("intraday/kis-view.json"))?.snaps?.filter((x) => x.view?.length).pop()?.view || []; } catch { vrows = []; } }
    const g = new Map();
    for (const r of vrows) { if (!r?.[1] || !(+r[2] > 0)) continue; const th = thOf0(r[1]); if (!th || have.has(th) || extra.some((t) => t.name === th)) continue; if (!g.has(th)) g.set(th, []); g.get(th).push({ code: r[0], name: r[1], rate: +r[2], amt: +r[3] || 0 }); }
    for (const [th, xs] of g) if (xs.length >= 2) extra.push({ name: th, stocks: xs, why: null });
    for (const t of extra) if (cards.length < 7 && due(t.name)) cards.push(t);
  }
  if (!cards.length) return;
  const LOG = `intraday/radar-ai-${day}.json`;
  const led = (dry ? null : await ghRead(LOG)) || { calls: 0 };
  if (led.calls >= AI_MAX) return;
  const from = new Date(Date.parse(day + "T00:00:00Z") - 8 * 3600e3).toISOString().slice(0, 16);
  const pack = [];
  // 시장 맥락 재료: 지수 등락 + 같은 테마인데 카드 밖(대금 상위, 내리거나 덜 오른) 종목
  const last = (src.snaps || []).filter((x) => x.s?.length).pop() || {}, D = W.Radar.dict(W, day);
  const idx = Object.fromEntries(Object.entries(last.idx || {}).map(([k, v]) => [k, v?.[1]]));
  const thOf = (n) => { try { return W.Radar.canon(W.Radar.cands(n, D, cache).list?.[0] || "") || ""; } catch { return ""; } };
  for (const t of cards) {
    let arts = [];
    // 12-14 사용자 "반도체 재료는 가온칩스 저게 맞아?": 테마 전체를 미는 재료는 '관련주' 기사 말고 '반도체주 강세' 같은 시황 기사에 있음 → 두 갈래로 모음
    const tn = t.name.replace(/\/.*/, "");
    // 12-14 하승훈 비교: 바이오 재료가 美 바이오시밀러 규제완화 법안 상원 통과였는데 못 잡음 → 법안·정책 기사도 한 갈래 더
    for (const q of [`"${tn}" 관련주`, `${tn}주 강세`, `${tn} 법안 정책`]) {
      try { for (const it of await news(q)) if (it.pub.slice(0, 16) >= from && !arts.some((a) => a.link === it.link)) arts.push(it); } catch (e) { console.log(`${t.name} 테마 기사 실패: ${e.message}`); }
      await sleep(250);
    }
    arts = arts.slice(0, 16);
    pack.push({ th: t.name, stocks: t.stocks.filter((x) => !x.big).slice(0, 8).map((x) => ({ n: x.name, rate: +x.rate.toFixed(1), why: cache[x.name]?.w || cache[x.name]?.title || null })),
      peers: (last.s || []).filter((r) => !t.stocks.some((x) => x.code === r[0] || x.name === r[1]) && thOf(r[1]) === t.name).slice(0, 6).map((r) => ({ n: r[1], rate: +(+r[2]).toFixed(1), amt: Math.round(r[3]) })),
      arts: arts.map((it, i) => ({ i, t: it.pub.slice(5, 16), title: it.title, sum: (it.desc || "").slice(0, 140) })), _arts: arts });
  }
  const mk = await (async () => { try { const r = await fetch(`https://api.github.com/repos/${REPO}/contents/market.json?ref=market-data`, { headers: { ...ghH(), accept: "application/vnd.github.raw" } }); return r.ok ? JSON.parse(await r.text()) : null; } catch { return null; } })();
  const us = mk ? { brief: (mk.usbrief?.lines || []).map((l) => String(l).replace(/\*\*/g, "")), strong: (mk.us?.sec || []).map((x) => `${x.n} ${x.pct}%`), weak: (mk.us?.wk || []).map((x) => `${x.n} ${x.pct}%`), d: mk.us?.d } : null;
  const sys = `너는 한국 주식 단타 트레이더의 장중 보조다. 테마 카드마다 여러 종목이 같이 오르고 있다. 이 테마 종목들을 '같이' 움직이는 공통 재료가 오늘 기사(arts)에 있는지 판단한다.
- 공통 재료 = 테마 전체에 기대를 주는 사실이나 행사(예: CES 앞둔 로봇 기대감, 정부 정책, 빅테크 발표, 업황 지표). 종목 하나의 개별 계약은 공통 재료가 아님.
- 법안 통과, 규제 완화, 정부 정책, 종전 협상 같은 정책·지정학 사실이 기사에 있으면 그게 가장 센 공통 재료일 때가 많음(예: 美 바이오시밀러 규제완화 법안 상원 통과 → 바이오). 먼저 확인해.
- 종목 하나의 계약·수주·공급 기사(예: 가온칩스 296억 계약, OO억 검사장비 공급)를 테마 카드 재료로 고르지 마. 그건 그 종목 재료일 뿐. 지금 대금이 큰 대장 종목들이 같이 오른 이유여야 함.
- 간밤 미장(us: 마감 요약, 강한·약한 섹터)이 그 테마를 미는 게 분명하면(예: 美 반도체지수 급등 → 국장 반도체 동반 강세) u=true로 하고 w에 그걸 써. 이때 a는 그걸 말하는 기사가 arts에 있으면 그 번호, 없으면 -1.
- arts에도 us에도 근거가 없거나 공통 재료가 약하면 지어내지 말고 a=-1, u=false, w="" ("뚜렷한 재료 없음" 같은 말을 w에 쓰지 마). 기자 추측성 '수혜 기대'만 있는 기사도, 실제로 여러 종목이 같이 오르는 오늘엔 공통 재료로 볼 수 있음(행사·발표 일정 등 사실이 있을 때).
- 돈이 왜 이 테마로 가는지 시장 흐름으로 봐(12-17 사용자 "시장을 바라봐", "왜 돈이 그렇게 움직이는지"): 오늘 주도 테마(lead)나 간밤 미장 강한 섹터와 같은 수요 사슬로 이어지면 그 연결을 써(u=true).
  예: 반도체가 주도고 美 데이터센터·전력장비주(GE버노바 등)가 올랐으면 전력설비 카드는 "반도체 강세에 AI 인프라 전력설비 동반 상승"(사용자 문구: "~라" 말고 "~에"). 연결 근거(us·lead)가 없으면 쓰지 마.
- 시장 맥락(arts에도 us에도 공통 재료가 없을 때만): idx(지수 등락률)와 peers(같은 테마인데 카드 밖 대금 상위 종목의 등락률)를 보고 오늘 시장 속 이 카드의 위치를 사실로만 한 줄 써(k=true, a=-1, u=false).
  예: 하이닉스·삼성전자가 빠지는데 카드 종목만 오르면 "반도체 대형주 조정 속 일부 반도체주 강세", 코스피가 2% 넘게 빠지면 "코스피 급락 속 OO 역행 강세". 오른 이유를 지어내지 마(가격 사실만). 쓸 게 없으면 w="".
- day가 오늘 날짜다. 아직 안 열린 행사는 "앞두고"로 쓰고 "이후"라고 쓰지 마. 행사 뒤를 내다보는 전망 기사(예: "CES 이후 대형주 주목")는 오늘 오른 이유가 아니니 고르지 마.
- w: 재료 한 줄, 20자 안팎, 네 말로(기사 문장 복사 금지), 가운뎃점 쓰지 말 것.
JSON만: {"r":[{"th":"테마","a":번호또는-1,"u":true또는false,"k":true또는false,"w":"한 줄"}]}`;
  const res = await askJson("레이더 테마 공통 재료", sys, JSON.stringify({ day, us, idx, lead: (R?.themes || []).slice(0, 2).map((t) => ({ th: t.name, w: tc[t.name]?.w || t.why || "" })), cards: pack.map(({ _arts, ...x }) => x) }), 1500);
  led.calls++;
  if (!dry) await ghWrite(LOG, JSON.stringify(led), `레이더 AI 판정 ${day} ${now}`).catch(() => {});
  for (const p of pack) {
    const r = (res?.r || []).find((x) => x.th === p.th);
    const it = r && Number.isInteger(r.a) && r.a >= 0 ? p._arts[r.a] : null;
    let w = typeof r?.w === "string" ? r.w.replace(/·/g, ", ").trim().slice(0, 40) : "";
    if (/약함|없음|뚜렷하지|불분명|확인 안|모름/.test(w) || /\d[\d,]*억.{0,12}(계약|수주|공급)/.test(w)) w = ""; // 종목 하나 계약은 테마 재료 아님 // '공통 재료 약함' 같은 말은 재료가 아님
    { const lb = lineBad(w, day, [it?.title]); if (lb) { console.log(`${p.th} 공통 재료 버림(${lb}): ${w}`); w = ""; } }
    tc[p.th] = it && w ? { t: now, w, title: it.title.slice(0, 140), link: it.link, pub: it.pub.slice(0, 16), ...(r.u === true ? { u: 1 } : {}) }
      : r?.u === true && w ? { t: now, w, link: "", u: 1 } : r?.k === true && w ? { t: now, w, link: "", k: 1 } : { t: now }; // k = 뉴스 없을 때 시장 맥락 한 줄 // 간밤 미장이 근거면 기사 링크 없이 한 줄만
  }
  console.log(`테마 공통 재료: ${pack.map((p) => `${p.th}=${tc[p.th].w || "없음"}`).join(", ")}`);
  if (!dry) await ghWrite(OUT, JSON.stringify(tc), `레이더 테마 재료 ${day} ${now}`);
}

// 그날 재료로 한 테마 묶기(12-14 사용자 "하승훈 거 보면 다 뭉뚱그려서 하나로 묶잖아, 그거 알면서 왜 그렇게 안 해?"):
//  하승훈 '오늘의 핫한 특징테마'처럼 같은 재료로 움직인 종목은 한 테마로, 테마 이유는 그날 공통 재료 한 줄. 업종식으로 잘게 쪼개지 않음
//  → 10분마다 Claude가 지금 레이더 종목 전체(등락·대금·종목 재료 한 줄·지금 카드)와 간밤 미장을 보고 다시 묶음.
//    예시는 사용자가 직접 정한 묶음(userExamples). 개별 재료 종목은 '개별 이슈'(묶지 않음)
//  저장 intraday/radar-group-날짜.json { t, groups: [{ name, w, stocks: [종목] }] } → radar.js가 사람 고정표 다음, 종목 테마 후보보다 먼저 씀
// 12-25 사용자 "우린 우리가 보는 대로 제공하는 거", "우리가 분류하는 로직 엔진을 갖춰야돼": 예시를 하승훈 표 대신 사용자가 직접 정한 묶음으로
//  = 그날 지정(sectormap.js SECTOR_TODAY + 재료 줄 SECTOR_TODAY_W, 그날 이전만, 2종목↑). 새로 지정할 때마다 예시도 저절로 늘어남
//  + 지정표가 생기기 전(12-14~15) 사용자가 말로 정한 묶음
const USER_GROUPS = [
  { d: "2026-12-14", name: "창투사", reason: "리벨리온 3000억 투자 유치에 지분 보유 창투사 강세", stocks: ["SV인베스트먼트", "미래에셋벤처투자", "캡스톤파트너스", "아주IB투자"] },
  { d: "2026-12-15", name: "스테이블코인", reason: "원화 스테이블코인, 지역화폐, 전자결제로 같이 움직이는 결제주", stocks: ["쿠콘", "코나아이", "웹케시", "더즌", "헥토파이낸셜"] },
];
// 묶음 다듬기(12-25 사용자 "종목이 아니라 시장을 봐라", "항상 숲을 보고 나무를 봐", "우리 테마 엔진의 기틀이야 이게", "로직 제대로 짜"):
//  Claude가 묶어 온 결과를 규칙으로 한 번 더 거름. 12월 열 하루를 다시 묶어 보고 나온 세 가지를 막음
//  1) 사람이 정한 테마(SECTOR_FIX)로 오늘 돈이 들어오고 있는데 자기 기사도 없이 딴 테마로 묶인 종목
//     (12-24 삼성에스디에스: 보안이 2위 테마인 날 남의 기사로 'AI 데이터센터'). 정한 테마가 오늘 죽어 있으면 그날 묶음을 따름(창투사가 조용한 날 우주로 묶인 미래에셋벤처투자)
//     같은 갈래(반도체 소부장과 반도체)는 다른 테마로 안 봄
//  2) 자기 기사가 있어도 그 기사 테마가 묶음과 다르면 근거로 안 침(12-23 제이에스링크: 희토류 기사인데 로봇에 묶임)
//     (테마 이름만으로 '닿는 근거 없음'을 가려 빼는 규칙은 넣었다가 뺌: 원전의 한전기술, 바이오의 펩트론처럼 이름 갈래가 달라 멀쩡한 종목이 빠졌음)
//  3) 공통 재료가 없다고 스스로 적은 묶음("업종 약세 속 개별 강세", "엇갈림 속 일부 강세"): 남은 종목을 쓸어 담은 것이라 지움. 지금 돈이 몰린 테마(flow)면 둠
export const DEAL_T = /수주|공급\s*계약|공급계약|계약\s*체결|\d[\d,.]*\s*억.{0,10}(공급|계약|수주)|납품/;
export const VAGUE_W = /개별\s*(종목\s*)?강세|일부\s*(종목\s*)?강세|엇갈|혼조|차별화/;
export function tidyGroups(groups, { W, cache = {}, flow = [] } = {}) {
  const canon = W?.Radar?.canon || ((x) => x), cn = (x) => canon(x) || x;
  const rel = (a, b) => { a = cn(a); b = cn(b); return !!a && !!b && (a === b || a.includes(b) || b.includes(a)); };
  const alive = [...groups.map((g) => g.name), ...flow];
  const out = [], cut = [], move = [];
  for (const g of groups) {
    if (VAGUE_W.test(g.w || "") && !flow.some((f) => rel(f, g.name))) { cut.push(`${g.name}(공통 재료 없음: ${g.stocks.join(", ")})`); continue; }
    const st = g.stocks.filter((n) => {
      const b = n.replace(/\d?우[B-C]?$/, ""), fx = W?.SECTOR_FIX?.[n] || W?.SECTOR_FIX?.[b], nw = cache[n]?.title ? cache[n] : cache[b];
      // 자기 기사가 있어도 그 기사 테마가 묶음과 다르면 근거로 안 침(12-23 제이에스링크: 희토류 기사인데 로봇에 묶임)
      //  종목 하나의 수주, 계약, 공급 기사도 근거로 안 침: 기사에 딴 테마 낱말이 있어도 그 종목이 파는 물건은 그대로
      //  (12-23 제이에스링크 "북미 휴머노이드 로봇용 영구자석 100억 공급" → 로봇에 묶임. 사용자 "영구자석이 뭔데 임마": 영구자석은 희토류, 그날 이슈도 희토류였음)
      const own = !!nw?.title && (!nw.th || rel(nw.th, g.name)) && !DEAL_T.test(nw.title);
      if (own) return true;
      if (W?.SECTOR_WITH?.[n] && rel(W.SECTOR_WITH[n], g.name)) return true; // 우주가 움직이면 우주로 가는 종목(아주IB투자 등)은 정한 테마(창투사)로 되돌리지 않음(12-30 다시 묶다가 찾음)
      if (fx && !rel(fx, g.name) && alive.some((a) => rel(a, fx))) { cut.push(`${n}(정한 테마 ${fx}, 묶음 ${g.name})`); move.push([n, fx]); return false; }
      return true;
    });
    if (st.length >= 2) out.push({ ...g, stocks: st }); else if (st.length) cut.push(`${g.name}(한 종목만 남음: ${st[0]})`);
  }
  // 뺀 종목은 정해 둔 테마의 묶음이 오늘 있으면 거기로(그냥 빼면 화면 쪽에서 자기 기사 테마로 다시 끌려감)
  for (const [n, fx] of move) { const g = out.find((x) => rel(x.name, fx)); if (g && !g.stocks.includes(n)) g.stocks.push(n); }
  return { groups: out, cut };
}
// 시황의 흐름(12-25 사용자 "이슈를 중심으로 니가 생각을 안하고 있는거야", "하루하루 우리가 시황을 보잖아. 그 시황의 흐름에 맞춰서 종목들의 움직임을 트래킹해야하는거지",
//  "결국 주가의 움직임이라는건 내러티브와 센티안에서 움직이잖아". 제이에스링크, 유니온머티리얼즈 = 美 대중국 AI칩 규제 법안 → 中 희토류 규제 얘기로 같이 가는 종목인데 로봇, AI에 묶임):
//  묶기 전에 읽힐 이야기 = 오늘 장전 시황 한 줄과 장전뉴스(data/premarket.js, 사람이 고른 것), 앞선 이틀의 시황 한 줄, 앞선 거래일들의 묶음(테마, 재료, 종목)
export function storyOf(day, PM = {}, prev = []) {
  const t = PM[day] || {}, days = Object.keys(PM).filter((d) => d < day).sort();
  return {
    today: { mood: t.mood || null, news: (t.news || []).slice(0, 30).map((x) => `[${x.theme || "미분류"}] ${x.title}`) },
    before: days.slice(-2).map((d) => ({ d, mood: PM[d].mood || null })).filter((x) => x.mood),
    recent: prev.map((x) => ({ d: x.d, themes: (x.groups || []).slice(0, 8).map((g) => ({ name: g.name, w: g.w || "", stocks: (g.stocks || []).slice(0, 8) })) })).filter((x) => x.themes.length),
  };
}
function premarket() {
  const ctx = { window: {} };
  try { vm.runInNewContext(fs.readFileSync(path.join(ROOT, "data/premarket.js"), "utf8"), ctx); } catch (e) { console.log(`장전 시황 읽기 실패: ${e.message}`); }
  return ctx.window.PREMARKET || {};
}
// 시황 구조화 결과 다듬기: 테마 이름 있는 것만, 칸마다 짧게, 여덟 개까지(12-25 사용자 "시황을 다각화해서 바라보고 분석하는 그 구조화능력을 바탕으로 종목을 테마로 분류해라")
export function issuesOf(a) {
  const cut = (x, n) => (typeof x === "string" ? x.replace(/·/g, ", ").trim().slice(0, n) : "");
  return (Array.isArray(a) ? a : []).filter((x) => x && typeof x.theme === "string" && x.theme.trim()).slice(0, 8)
    .map((x) => ({ theme: cut(x.theme, 20), chain: cut(x.chain, 90), ...Object.fromEntries(["geo", "macro", "us", "news", "carry"].map((k) => [k, cut(x[k], 70)]).filter(([, v]) => v)) }));
}
export function userExamples(W, day) {
  const out = USER_GROUPS.filter((x) => x.d < day);
  for (const d of Object.keys(W.SECTOR_TODAY || {}).filter((x) => x < day).sort()) {
    const by = new Map();
    for (const [n, t] of Object.entries(W.SECTOR_TODAY[d])) if (!/개별|^신규/.test(t)) by.set(t, [...(by.get(t) || []), n]);
    for (const [name, stocks] of by) if (stocks.length >= 2) out.push({ d, name, reason: W.SECTOR_TODAY_W?.[d]?.[name]?.w || "", stocks: stocks.slice(0, 5) });
  }
  return out.slice(-14);
}
// 자동 분류표(themes-auto). 지난 날을 다시 묶을 때는 그날까지 적힌 것만
async function autoTh() {
  const a = (await ghRead("themes-auto.json")) || {};
  return GROUP ? Object.fromEntries(Object.entries(a).filter(([, v]) => (v?.at || "").slice(0, 10) <= GROUP)) : a;
}
async function groupJudge(day, now, src, cache, dry) {
  if (!process.env.ANTHROPIC_API_KEY) return;
  const OUT = `intraday/radar-group-${day}.json`;
  const old = (dry ? null : await ghRead(OUT)) || {};
  const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  if (old.t && mins(now) - mins(old.t) < 10) return;
  const W = engine();
  if (!W.Radar?.build) return;
  W.AUTO_TH = await autoTh();
  W.RADAR_GROUP = null; // 지난 묶음에 끌려가지 않게 원래 엔진 결과를 보여 줌
  const R = W.Radar.build(src, W, cache);
  if (!R) return;
  const LOG = `intraday/radar-ai-${day}.json`;
  const led = (dry ? null : await ghRead(LOG)) || { calls: 0 };
  if (led.calls >= AI_MAX) return;
  // 종목마다 시장에서 불려 온 테마 후보(사람 고정표·정정, 엔진 후보, 3년 이력 최근 것, 오늘 기사 테마) → Claude가 오늘 상황에 맞는 걸 고름
  const candOf = (x) => {
    const b = x.name.replace(/\d?우[B-C]?$/, ""), a = [];
    const add = (t) => { if (t && !a.includes(t)) a.push(t); };
    add(W.SECTOR_FIX?.[x.name] || W.SECTOR_FIX?.[b]); add(W.AUTO_TH?.[x.name]?.th);
    (x.c?.list || []).forEach(add);
    (W.THEME_LONG?.[b] || []).slice(-6).reverse().forEach((r) => add(r[1]));
    add(cache[x.name]?.th);
    return a.slice(0, 6);
  };
  const fixOf = (x) => W.SECTOR_FIX?.[x.name] || W.SECTOR_FIX?.[x.name.replace(/\d?우[B-C]?$/, "")] || null;
  const row = (x, card) => ({ n: x.name, rate: +(+x.rate).toFixed(1), amt: Math.round(x.amt), card, ...(fixOf(x) ? { fix: fixOf(x) } : {}), cands: candOf(x), why: cache[x.name]?.w || cache[x.name]?.title || null });
  const stocks = [];
  for (const t of [...(R.themes || []), ...(R.minor || [])]) for (const x of t.stocks) if (!x.big) stocks.push(row(x, t.name));
  for (const x of R.solo || []) stocks.push(row(x, "개별"));
  if (stocks.length < 4) return;
  const mk = GROUP ? null : await (async () => { try { const r = await fetch(`https://api.github.com/repos/${REPO}/contents/market.json?ref=market-data`, { headers: { ...ghH(), accept: "application/vnd.github.raw" } }); return r.ok ? JSON.parse(await r.text()) : null; } catch { return null; } })();
  const us = mk ? { brief: (mk.usbrief?.lines || []).map((l) => String(l).replace(/\*\*/g, "")), strong: (mk.us?.sec || []).map((x) => `${x.n} ${x.pct}%`), weak: (mk.us?.wk || []).map((x) => `${x.n} ${x.pct}%`) } : null;
  // 지금 돈이 몰린 테마 순서(엔진 결과 그대로). 묶기 전에 시장부터 보게 함
  const flow = (R.themes || []).slice(0, 6).map((t, i) => ({ no: i + 1, theme: t.name, amt: Math.round(t.sum), top: t.stocks.filter((x) => !x.big).slice(0, 3).map((x) => x.name) }));
  // 시황의 흐름: 오늘 장전 시황과 앞선 거래일 묶음(이어지는 이슈)
  //  남의 자료 없이 묶을 때(own)는 앞선 날도 우리 기록으로
  const PM = premarket(), prev = OWN ? ownPrev(W.THEME_OWN, day) : [];
  if (!OWN) for (const d of Object.keys(PM).filter((x) => x < day && ![0, 6].includes(new Date(x + "T00:00:00Z").getUTCDay())).sort().slice(-3)) { try { const g = await ghRead(`intraday/radar-group-${d}.json`); if (g?.groups?.length) prev.push({ d, groups: g.groups }); } catch { /* 없으면 건너뜀 */ } }
  const story = storyOf(day, PM, prev);
  const sys = `너는 한국 주식 단타 트레이더의 장중 보조다. 지금 오르는 종목들을 '그날 재료' 기준으로 테마로 묶는다. 묶는 방식은 examples(사람이 직접 정한 묶음)를 따른다:
- 주가는 내러티브와 센티 안에서 움직인다. 종목을 보기 전에 story부터 읽고 오늘 시장을 움직이는 이슈를 두세 개로 정리해:
  story.today(오늘 장전 시황 한 줄 mood, 장전뉴스), story.before(앞선 이틀 시황), story.recent(앞선 거래일들의 테마, 재료, 종목).
  시황은 지정학, 매크로(금리, 국채금리, 환율, 유가), 실적 같은 장세 흐름, 정책, 여러 뉴스와 재료가 한데 녹아 있는 것이다. 테마와 재료는 종목 하나의 기사가 아니라 이 최근 시황 안에서 판단해.
  이슈는 사슬로 이어진다(예: 美 대중국 AI칩 수출통제 법안 → 中 희토류 수출 규제 맞대응 우려 → 희토류 대체 공급망주가 같이 감). 종목은 그 이슈 사슬 안에서 읽어.
  어제까지 어떤 이슈로 같이 가던 종목(story.recent)이 오늘도 그 무리와 같이 오르면 오늘도 그 이슈의 테마다. 자기 기사가 새 재료를 말할 때만 옮겨.
  여러 테마에 걸친 종목(cands가 여럿)은 단편적으로 고르지 말고 최근 시황에서 가장 많이 회자되고 돈이 들어온 이슈 쪽 테마로 읽어
  (예: 아주IB투자, 미래에셋벤처투자 = 창투사, 리벨리온 투자, 우주 / 미래에셋증권 = 금융, 우주(스페이스X 지분). 스페이스X 기사가 며칠째 쏟아지고 미장에서 우주 섹터로 돈이 들어온 때에 이 종목들이 오르면 창투사나 금융이 아니라 우주항공).
  종목 하나의 수주, 계약 기사에 딴 테마 낱말이 있어도 그 종목이 파는 물건으로 읽어(예: 희토류 영구자석 회사가 '휴머노이드 로봇용 영구자석'을 수주 → 로봇이 아니라 희토류. 그날 희토류 이슈로 같은 무리가 같이 오르면 더더욱).
  오늘 이슈와 이어지지 않는 테마에 종목을 뜬금없이 넣지 마. 이슈로 설명이 안 되고 자기 기사도 없으면 묶지 말고 빼(개별 이슈).
  w(테마 이유)도 오늘 이슈에서 가져와. story에 없는 사실은 지어내지 마.
- 종목이 아니라 시장부터 봐. flow는 지금 돈이 몰린 테마 순서(amt 억)다. 오늘 시장의 주도 테마(flow 1, 2위)가 무엇인지 먼저 정하고, 종목은 그 흐름 안에서 읽어.
  종목의 후보(cands)나 사람이 정한 테마(fix)가 주도 테마에 닿으면 그 테마로 묶어. 종목에 붙은 옛 꼬리표(업종, 과거 테마)만 보고 주도 테마 밖에 뜬금없는 테마를 새로 세우지 마
  (예: 로봇과 보안으로 돈이 몰린 날, 보안으로 정해 둔 SI 대형주를 'AI 데이터센터'로 따로 묶지 않는다).
- 주도 테마와 다른 테마를 따로 세우려면 그 종목들 자기 기사(why)가 그 재료를 직접 말하고, 2종목 이상이 그 재료로 같이 올라야 해. 다른 회사 얘기인 기사로 묶지 마. why가 없는 종목은 fix나 주도 테마 쪽으로.
- fix(사람이 정한 테마)가 있는 종목은 자기 기사(why)가 다른 재료를 말할 때만 다른 테마로 옮겨.
- 남은 종목을 넓은 이름(AI·소프트웨어, 기타 등)으로 쓸어 담지 마. 공통 재료를 한 줄로 못 쓰면 묶지 말고 빼(개별 이슈). \"개별 강세\", \"일부 강세\"는 재료가 아님.
- w는 그 테마 종목들의 재료와 맞아야 해. 다른 테마의 재료(예: 해킹 재료를 AI 테마에, 희토류 재료를 전력설비에)를 붙이지 마. 그 재료로 오른 종목이면 그 재료의 테마로 묶어.
- 같은 재료로 같이 움직인 종목은 하나의 테마로 뭉뚱그려 묶는다. 업종식으로 잘게 쪼개지 않는다(반도체 장비·반도체 설계를 따로 두지 말고 그날 같은 이유면 '반도체').
- 테마 이름은 짧게, 시장이 부르는 이름(로봇, 반도체, 양자암호/보안, 창투사, 자동차/부품 등). 지금 카드 이름(card)이 맞으면 그대로 써서 화면이 흔들리지 않게.
- 테마 이유 w는 그 테마 전체를 움직인 공통 재료 한 줄(예: "CES 2027 로봇 사업 공개 기대감 지속", "美 반도체지수 급등에 반도체주 강세"). 종목 하나의 계약 기사는 테마 이유가 아님. 근거(why, us)에 없는 사실은 지어내지 마. 모르면 w는 "".
- 자기만의 재료로 혼자 오른 종목은 묶지 말고 빼(개별 이슈). 한 테마는 2종목 이상. 액면병합·거래재개·신규상장·감자 같은 테마와 무관한 이유로 오른 종목도 개별 이슈.
- w는 지금 그 테마에서 돈(amt)이 가장 많이 몰리고 가장 많이 오른 종목들이 오른 이유와 맞아야 함. 아침 재료가 지금 대장들과 안 맞으면 지금 대장들의 공통 이유로(news: 오늘 [특징주] 제목들, themeNews: 테마별 공통 재료 후보 참고).
- 종목 하나의 계약·수주·공급 기사(예: "OO억 검사장비 공급계약")는 테마 이유가 아님.
- 한 테마 안에 돈이 몰린 흐름이 둘이면(예: 바이오에서 면역항암 임상 기대 종목들과 비만약 반등 종목들) 쪼개지 말고 한 테마로 묶어(12-14 사용자 "바이오로 돈이 들어오는지 아닌지를 알아야 하잖아"), 대금이 큰 흐름을 앞에 두고 w에 둘 다 짧게 써(예: "면역항암 임상 기대, 비만약주도 반등").
- w에 종목 이름을 쓰지 마. "OO 상한가 후 동반 강세"처럼 종목 하나를 이유로 삼지 말고, 그 테마 전체가 오른 바깥 재료(정책, 해외 소식, 업황, 행사)를 써. 그런 재료가 근거에 없으면 w는 "".
- 한 종목은 한 테마에만. 대금(amt, 억)이 큰 종목이 테마를 정하는 중심.
- 한 종목이 여러 테마에 걸리면(cands: 시장에서 그 종목을 불러 온 테마 후보들, 사람이 붙인 것 포함) 기록 순서가 아니라 오늘 시장 상황에 가장 맞는 테마로. 같은 후보를 가진 종목들이 오늘 같이 오르고 그 재료 기사가 있으면 그 테마(예: 미래에셋벤처투자 = 우주항공, 리벨리온, 창투사 후보 → 리벨리온 투자 소식에 창투사들이 같이 오르는 날이면 창투사, 스페이스X 소식에 우주주가 같이 오르는 날이면 우주항공. 아주IB투자도 스페이스X 투자사라 똑같이).
- 테마 이유는 정책·법안·지정학 사실(policy: 오늘 법안 통과, 규제 완화, 종전 기대 같은 기사 제목)을 먼저 확인해. 예: 美 바이오시밀러 규제완화 법안 상원 통과 → 바이오, 미-이란·러-우 종전 기대 → '전후 재건'(철강, 건설기계, 건설 종목을 한 테마로).
- infostock(있으면): 증권정보 전문사 인포스탁의 오늘 오전장 특징주(stocks: 종목, 테마, 이유)와 오전 테마 강약(theme). 사람이 시장을 보고 쓴 정답에 가까우니 그 종목의 테마와 재료는 이것을 따르고, 같은 재료로 오른 다른 종목도 그 테마로 묶어.
- w는 30자 안팎, 네 말로, 가운뎃점 쓰지 말 것.
- 답은 두 단계로 적어. 먼저 issues(오늘 시황을 구조화한 것), 그다음 groups(그 이슈로 같이 움직인 종목 묶음).
  issues: 오늘 오른 테마 하나하나를 '현상'으로 놓고, 그 현상을 둘러싼 요인이 어떻게 작용했는지 큰 틀에서 적어. 요인 칸은 근거가 있는 것만 채우고 없으면 "":
   geo(지정학, 통상, 정책), macro(금리, 국채금리, 환율, 유가), us(간밤 미장에서 돈이 몰리거나 빠진 섹터), news(국내 뉴스와 재료), carry(어제까지 이어져 온 흐름).
   chain은 그 요인들이 이 테마 상승으로 이어진 사슬 한 줄(예: "美 대중국 AI칩 수출통제 법안 → 中 희토류 규제 맞대응 우려 → 대체 공급망주").
  groups: 묶음마다 어느 이슈(issue = issues의 theme)로 묶었는지 적어. 이슈에 못 붙이는 묶음은 만들지 마. 같은 이슈로 같이 움직인 종목끼리 묶어.
JSON만(설명·코드블록 없이, 개별 이슈 종목은 적지 마): {"issues":[{"theme":"테마","chain":"사슬 한 줄","geo":"","macro":"","us":"","news":"","carry":""}],"groups":[{"name":"테마","issue":"테마","w":"이유 한 줄","stocks":["종목",...]}]}`;
  // 12-14 하승훈 비교: '전후 재건'(종전 기대)·바이오(美 규제완화 법안) 같은 정책·지정학 재료를 못 봄 → 그날 정책·법안·종전 기사 제목도 같이 줌
  const from = new Date(Date.parse(day + "T00:00:00Z") - 8 * 3600e3).toISOString().slice(0, 16);
  const policy = [];
  if (!GROUP) for (const q of ["법안 통과 관련주", "규제 완화 수혜주", "종전 기대감 관련주", "정부 정책 수혜 강세"]) {
    try { for (const it of await news(q)) if (it.pub.slice(0, 16) >= from && !policy.some((p) => p.link === it.link)) policy.push(it); } catch (e) { console.log(`정책 기사 실패(${q}): ${e.message}`); }
    await sleep(250);
  }
  const res = await askJson("레이더 그날 재료 묶음", sys, JSON.stringify({ day, now, story, flow, us, policy: policy.slice(0, 30).map((it) => `${it.pub.slice(11, 16)} ${it.title}`), examples: userExamples(W, day), themeNews: Object.fromEntries(Object.entries((await ghRead(`intraday/radar-theme-${day}.json`)) || {}).filter(([, v]) => v.w).map(([k, v]) => [k, v.w])), infostock: IS_HINT, news: SWEPT.slice(0, 60).map((it) => `${it.pub.slice(11, 16)} ${it.title}`), stocks: stocks.sort((a, b) => b.amt - a.amt).slice(0, 70) }), 16000); // 12-14: 3,000토큰에서 JSON이 잘려 실패 12-30: 8,000에서도 잘린 날이 있어 늘림
  led.calls++;
  if (!dry) await ghWrite(LOG, JSON.stringify(led), `레이더 AI 판정 ${day} ${now}`).catch(() => {});
  if (GROUP && !res) return; // 답이 없으면 시험, 기록 모두 건너뜀
  const names = new Set(stocks.map((x) => x.n)), used = new Set();
  const issues = issuesOf(res?.issues);
  const groups = [];
  for (const g of res?.groups || []) {
    const name = typeof g.name === "string" ? g.name.trim().slice(0, 20) : "";
    const st = (Array.isArray(g.stocks) ? g.stocks : []).filter((n) => names.has(n) && !used.has(n));
    if (!name || /개별/.test(name) || st.length < 2) continue;
    st.forEach((n) => used.add(n));
    let w = typeof g.w === "string" ? g.w.replace(/·/g, ", ").trim().slice(0, 50) : "";
    // 12-14 사용자 "자동차에 오리엔트정공 상한가 재료가 붙었는데 이건 좀": 테마 이유에 종목 이름이 들어가면 개별 재료라 지움(그럼 테마 공통 재료 파일 쪽 한 줄이 보임)
    if ([...names].some((n) => n.length >= 2 && w.includes(n.replace(/\d?우[B-C]?$/, ""))) || /상한가 후|약함|없음|\d[\d,]*억.{0,12}(계약|수주|공급)/.test(w)) w = "";
    groups.push({ name, w, stocks: st });
  }
  { const t = tidyGroups(groups, { W, cache, flow: flow.map((f) => f.theme) }); if (t.cut.length) console.log(`묶음 다듬기: ${t.cut.join(" / ")}`); groups.splice(0, groups.length, ...t.groups); }
  for (const g of groups) { const lb = lineBad(g.w, day); if (lb) { console.log(`${g.name} 묶음 이유 버림(${lb}): ${g.w}`); g.w = ""; } }
  if (!groups.length) console.log("그날 재료 묶음: 결과 없음 — 엔진 결과 유지");
  else console.log(`그날 재료 묶음: ${groups.map((g) => `${g.name}(${g.stocks.length}) ${g.w}`).join(" / ")}`);
  // 묶음 다음 카드 검사(12-15): 묶음 결과로 화면 카드를 다시 만들고, 카드마다 종목의 오늘 재료가 카드 재료와 맞는지 Claude가 한 번 더 봄
  let out = {};
  try { out = await cardCheck(day, now, src, cache, W, groups, led, dry); } catch (e) { console.log(`카드 검사 실패(묶음만 씀): ${e.message}`); }
  for (const g of groups) g.stocks = g.stocks.filter((n) => !(n in out) || out[n] === g.name);
  for (const [n, to] of Object.entries(out)) { const g = to && groups.find((x) => x.name === to); if (g && !g.stocks.includes(n)) g.stocks.push(n); }
  const keep = groups.filter((g) => g.stocks.length >= 2);
  if (GROUP) { console.log("ISSUEJSON " + JSON.stringify({ day, issues })); console.log("WHYJSON " + JSON.stringify({ day, why: Object.fromEntries(keep.flatMap((g) => g.stocks).map((n) => [n, (cache[n]?.title || "").slice(0, 60)]).filter(([, v]) => v)) })); console.log("GROUPJSON " + JSON.stringify({ day, tag: args.filter((a) => /^(own|hsh)$/.test(a)).join("+") || "new", groups: keep, out })); return { groups: keep, out }; }
  if (!keep.length && !Object.keys(out).length) return;
  // 자동 점검(audit) 고침은 묶음을 다시 만들어도 남김(12-15)
  if (!dry) { const cur = (await ghRead(OUT)) || {}; await ghWrite(OUT, JSON.stringify({ t: now, groups: keep, ...(issues.length ? { issues } : {}), ...(Object.keys(out).length ? { out } : {}), ...(cur.audit ? { audit: cur.audit } : {}), ...(cur.auditWarn ? { auditWarn: cur.auditWarn } : {}), ...(cur.auditW ? { auditW: cur.auditW } : {}) }), `레이더 재료 묶음 ${day} ${now}`); }
}

// 묶음만 시험(12-25): node tools/radarnews.mjs group [own] [chain] 2026-12-22 2026-12-23 …: 저장해 둔 그날 자료로 묶음과 카드 검사만 돌려 로그에 찍음. 저장·네이버 검색 안 함
//  own = 남의 자료(하승훈, 레드니케, 인포스탁) 없이. chain = 우리 기록을 빈 표에서 시작해 날마다 쌓아 가며(앞선 날 결과가 다음 날 근거), nolog = 우리 기록도 없이
//  own save [날짜] = 그날(안 적으면 오늘) 묶은 결과를 우리 기록(data/themes-own.js)에 올림. kis.yml이 장마감 뒤 하루 한 번
async function groupTest() {
  const save = OWN && args.includes("save"), days = args.filter((a) => /^\d{4}-\d{2}-\d{2}$/.test(a));
  if (args.includes("chain") || args.includes("nolog")) OWNLOG = {};
  for (const d of days.length || !save ? days : [kDay()]) {
    GROUP = d;
    if (save && hasDay(engine().THEME_OWN, d)) { console.log(`우리 기록 ${d}: 이미 있음`); continue; }
    const src = await ghRead(`intraday/kis-${d}.json`), cache = (await ghRead(`intraday/radar-news-${d}.json`)) || {};
    if (!src) { console.log(`${d} 자료 없음`); if (save) process.exitCode = 1; continue; }
    if (OWN) for (const [n, v] of Object.entries(cache)) if (v.is || strayParent(n, v)) delete cache[n]; // 인포스탁도 남의 자료
    if (OWN) for (const sn of src.snaps || []) { if (sn.co2) sn.co = sn.co2; else delete sn.co; } // 우리 근거로 센 것(co2)이 있으면 그걸로. 같이 오르는 테마(co)는 테마사전에서 나오고, 사전의 갈래와 날 수가 하승훈, 레드니케 기록 바탕이라 뺌(12-30). 전 종목 시세(w)는 그대로 씀
    const res = await groupJudge(d, "15:30", src, cache, true);
    if (!res) { if (save) process.exitCode = 1; continue; } // AI 답이 없으면 기록하지 않음(다음 회차에 다시)
    if (!OWN) continue;
    const W = engine(true); // 그날 사용자가 정한 테마까지 넣은 마감 화면
    W.AUTO_TH = await autoTh(); W.RADAR_GROUP = res;
    const rows = ownRows(W.Radar.build(src, W, cache), W, cache, d);
    console.log("OWNROW " + JSON.stringify({ day: d, rows }));
    if (args.includes("chain")) OWNLOG = addDay(OWNLOG, d, rows);
    if (save && Object.keys(rows).length) console.log(`우리 기록 ${d} ${Object.keys(rows).length}종목: ${await saveDay(d, rows, { repo: REPO, token: GH, file: path.join(ROOT, OWN_FILE) })}`);
  }
}

// 카드 검사(12-15 독자 지적: 매드업(재료 없음)이 로봇 카드 맨 위, RFHIC(통신장비)가 AI 소프트웨어 카드에. 사용자 "이러면 내가 장중 계속 봐야돼잖아",
//  "테마분류는 시장따라 가야된다고, 니가 시장을 봐야돼"):
//  화면과 같은 엔진으로 지금 카드를 만들고, 카드마다 '이 종목이 오늘 이 카드 재료로 움직이나'를 Claude가 검사.
//  근거 = 종목의 오늘 기사 재료(why), 시장이 최근 그 종목을 산 테마(mkt), 같은 카드 동료들의 재료, 카드 공통 재료(w)
//  안 맞으면 맞는 다른 카드(to) 또는 개별(null). 결과는 radar-group 파일 out에 → radar.js가 다른 모든 후보보다 먼저 씀
// 재료가 약한 기사(Claude가 fit 1로 본 것: 수상 이력·주가 정리 기사 등)는 '오늘 오른 이유'로 치지 않음
//  (12-15 매드업: 13시 '주가 24% 급등…메타·네이버·카카오 수상' 기사가 why로 들어가 AI 카드에서 빠짐)
const weakWhy = (x) => !!x && x.ai && +x.fit > 0 && +x.fit < 2;
async function cardCheck(day, now, src, cache, W, groups, led, dry) {
  if (led.calls >= AI_MAX) return {};
  W.RADAR_GROUP = { groups };
  const R = W.Radar.build(src, W, cache);
  if (!R) return {};
  const tc = (await ghRead(`intraday/radar-theme-${day}.json`)) || {};
  const D = W.Radar.dict(W, day);
  const last = (src.snaps || []).filter((x) => x.s?.length).pop() || {}, rows = new Map();
  for (const k of ["s", "up", "up2", "nws", "view", "vw", "w"]) for (const r of last[k] || []) if (!rows.has(r[1])) rows.set(r[1], r);
  const info = (n) => rows.get(n);
  // 카드에 뜨는 종목만이 아니라 엔진이 테마를 붙인 모든 종목(카드 대금 하한 아래 작은 종목 포함 = 앱 조회순위에 쓰이는 테마)을 테마별로 검사(12-15 사용자 "실시간조회순위에서는 분류가 돼야지")
  const bigs = new Set((R.bigs || []).map((x) => x.name)), by = new Map();
  for (const [n, th] of Object.entries(R.all || {})) { if (!th || bigs.has(n)) continue; if (!by.has(th)) by.set(th, []); by.get(th).push(n); }
  const amt = (n) => R.amtOf?.[n] || 0;
  const cards = [...by.entries()].map(([th, ns]) => [th, ns.sort((a, b) => amt(b) - amt(a))]).sort((a, b) => b[1].reduce((t, n) => t + amt(n), 0) - a[1].reduce((t, n) => t + amt(n), 0)).slice(0, 20).map(([th, ns]) => ({
    th, w: groups.find((g) => W.Radar.canon(g.name) === th)?.w || tc[th]?.w || "",
    stocks: ns.slice(0, 10).map((n) => { const x = info(n); return { n, rate: x ? +(+x[2]).toFixed(1) : null, amt: Math.round(amt(n)), why: weakWhy(cache[n]) ? null : cache[n]?.w || cache[n]?.title || null, mkt: [...(W.Radar.cands(n, D, cache).mk || [])].slice(0, 5) }; }),
  }));
  if (!cards.length) return {};
  const sys = `너는 한국 주식 단타 트레이더의 장중 검수자다. 실시간 테마 카드에 잘못 들어간 종목을 골라낸다. 독자가 보고 "이 종목이 왜 이 테마냐"고 지적하는 실수를 막는 게 목적.
판단 기준은 업종이나 본업이 아니라 '오늘 시장이 그 종목을 무슨 재료로 사고 있나'다(현대차가 로봇 재료로 오르면 로봇이 맞음).
종목마다 근거:
- why: 오늘 그 종목이 오른 이유 기사(없으면 null)
- mkt: 시장이 최근 그 종목을 실제로 사고판 테마들(특징테마·장마감 기록)
- 카드 w(카드 공통 재료)와 같은 카드 다른 종목들의 why
빼야 하는 경우(out에 넣음):
1. why가 카드 재료와 다른 재료를 말함(예: 로봇 카드인데 why가 실적·계약·유증·액면병합 등 자기만의 다른 이유).
2. why가 null이고 mkt에도 카드 테마가 없음(옛 기록 곁가지로 끌려온 것).
(why가 null이어도 mkt에 카드 테마가 있으면 그대로 둠: 자기 기사 없이 테마 돈을 타고 오르는 대장도 많음. 12-15 매드업 = 기사 없이 '모두의 AI' AI 관련주 대금 1위였는데 검사가 빼버린 일. 본업으로 판단하지 마.)
- news(오늘 [특징주]·시황 기사 제목)에서 시장이 그 종목을 어느 묶음으로 부르는지 확인해. 성격이 둘인 종목(예: 피지컬 AI 순찰로봇 = 로봇이자 AI)은 오늘 기사·시황이 그 종목을 같이 묶어 부르는 쪽 카드로(예: '모두의 AI 출시에 AI 관련주 강세'에 함께 나오면 AI 카드로 옮김).
옮길 곳: 다른 카드 테마가 그 종목 why나 mkt와 확실히 맞으면 to에 그 카드 이름(cards의 th 그대로), 아니면 to=null(개별 이슈).
근거(why, mkt)로 카드 재료와 이어지는 게 보이지 않으면 뺀다(애매하면 개별). 이어지면 그대로 둔다.
out에는 빼거나 옮길 종목만 넣어(그대로 둘 종목은 적지 마). 설명 없이 JSON만: {"out":[{"n":"종목","to":"카드 이름"|null}]}`;
  // 12-15 첫 실행: 1,500토큰에서 JSON이 잘려 '뺄 종목 없음'으로 끝남 → 여유 있게
  if (process.env.RADAR_DEBUG) console.log(JSON.stringify(cards, null, 0));
  const res = await askJson("레이더 카드 검사", sys, JSON.stringify({ day, now, cards: cards.filter((c) => c.stocks.length), news: SWEPT.slice(0, 60).map((it) => `${it.pub.slice(11, 16)} ${it.title}`) }), 4000); // 12-30: 종목 많은 날엔 답이 잘려 버려짐(이날 37번 중 11번). 늘려서 사흘 치를 다시 돌리니 맞는 수가 늘지 않아(에코프로를 반도체로 옮기는 등) 그대로 둠
  led.calls++;
  if (!dry) await ghWrite(`intraday/radar-ai-${day}.json`, JSON.stringify(led), `레이더 AI 판정 ${day} ${now}`).catch(() => {});
  const names = new Set(cards.flatMap((c) => c.stocks.map((x) => x.n))), ths = new Set(cards.filter((c) => c.stocks.length >= 2).map((c) => c.th)), out = {};
  for (const o of res?.out || []) {
    if (!names.has(o?.n)) continue;
    const to = typeof o.to === "string" && ths.has(o.to) ? o.to : null;
    if (to && cards.find((c) => c.th === to)?.stocks.some((x) => x.n === o.n)) continue; // 지금 그 카드면 그대로
    // 사람이 정해 둔 테마(SECTOR_FIX)와 같은 카드면 검사로 빼지 않음(12-15 더즌: 사용자가 '스테이블코인'으로 묶으라 한 종목이 지역화폐/핀테크 카드에서 빠진 일)
    const fx = W.SECTOR_FIX?.[o.n] || W.SECTOR_FIX?.[o.n.replace(/\d?우[B-C]?$/, "")], cur = cards.find((c) => c.stocks.some((x) => x.n === o.n));
    if (fx && cur && W.Radar.canon(fx) === W.Radar.canon(cur.th)) continue;
    // 기사 없이 시장 기록에 그 카드 테마가 있는 종목은 빼지 않음(12-15 매드업: 프롬프트로 막아도 Haiku가 계속 뺌 → 코드로 막음)
    const row = cur?.stocks.find((x) => x.n === o.n);
    if (userSet(W, day, o.n, W.Radar.canon(cur?.th || ""), cur?.stocks)) continue; // 사용자가 정한 종목은 검사가 안 건드림
    if (!to && row && !row.why && row.mkt.includes(cur.th)) continue;
    // 12-29 알테오젠, 삼천당제약: 요약에 이름만 나온 기사(via d) 하나로 시장 기록에 없는 카드로 옮기지 않음(바이오 → 반도체)
    if (to && cache[o.n]?.via === "d" && !(row?.mkt || []).includes(to)) continue;
    out[o.n] = to;
  }
  console.log(`카드 검사: ${Object.keys(out).length ? Object.entries(out).map(([n, t]) => `${n}→${t || "개별"}`).join(", ") : "뺄 종목 없음"}`);
  return out;
}

// ── 자동 점검(12-15 사용자 "니가 자체적으로 한번씩 점검하게 못하니", "장중 5분도 가능?"):
//  독자·사용자가 지적하던 오분류(오늘 재료와 안 맞는 카드, 약한 기사로 재료가 덮임, 카드에서 빠진 주도 종목)를
//  지금 화면과 같은 엔진 결과(묶음·카드 검사·이전 점검 고침 반영)를 보고 Claude가 다시 잡음.
//  kis.yml 이어달리기에서 08:00~20:00(NXT 프리·KRX·NXT 애프터) 5분마다 Haiku, 09:00~15:30은 30분마다 Sonnet 한 번 더(node tools/radarnews.mjs audit [sonnet] [dry])
//  고침은 radar-group 파일 audit { 종목: { to: 카드|null, t, by: "h"|"s", r: 이유 } } → radar.js가 카드 검사(out)보다 먼저 씀
//  Haiku는 Sonnet 고침을 못 뒤집음. 확신 없는 '이상한 것'은 고치지 않고 auditWarn에만 남김
//  사용자 12-15 "고치거나 이상한 건 여기서 바로 얘기해줘": 고침과 이상한 것은 Claude 프로젝트 스레드가 주기적으로 이 파일을 읽어 대화로 알림(텔레 X)
//  비용(12-15 추정): Haiku 1회 약 $0.003 x 144 = 하루 약 $0.4, Sonnet 1회 약 $0.05 x 13 = 약 $0.65 (하루 상한 $2 장부 안)
const AUDIT_MAX = 8; // 한 회차 최대 고침 수(한 번에 화면이 크게 흔들리지 않게)
async function auditSrc(day) {
  const latest = await ghRead("intraday/kis-latest.json");
  let src = latest?.date === day && latest.snaps?.length ? latest : null;
  if (src && kHM() >= "15:31") { // NXT 애프터: KRX 마감 뒤에 애프터 스냅샷을 이어 붙임(앱 radar-live.js와 같은 방식)
    const a = await ghRead("intraday/kis-after.json");
    const lt = (src.snaps.filter((x) => x.s?.length).pop() || {}).t || "";
    if (a?.date === day && a.snaps?.length) src = { ...src, src: "after", snaps: [...src.snaps, ...a.snaps.filter((x) => x.t > lt && x.s?.length)] };
  }
  if (!src) { const p = await ghRead("intraday/kis-pre.json"); if (p?.date === day && p.snaps?.length) src = { ...p, src: "pre" }; }
  return src;
}
async function audit() {
  const day = DAY || kDay(), now = kHM();
  if (!process.env.ANTHROPIC_API_KEY) { console.log("점검: ANTHROPIC 키 없음 — 건너뜀"); return; }
  const sonnet = args.includes("sonnet");
  const src = await auditSrc(day);
  if (!src) { console.log(`점검: ${day} 장중 자료 없음`); return; }
  const W = engine();
  if (!W.Radar?.build) return;
  W.AUTO_TH = (await ghRead("themes-auto.json")) || {};
  const GF = `intraday/radar-group-${day}.json`;
  const G = (await ghRead(GF)) || {};
  W.RADAR_GROUP = G; // 지금 화면과 같은 상태(묶음·카드 검사·이전 점검 고침 모두 반영)
  const cache = (await ghRead(`intraday/radar-news-${day}.json`)) || {};
  const tc = (await ghRead(`intraday/radar-theme-${day}.json`)) || {};
  const R = W.Radar.build(src, W, cache);
  if (!R) { console.log("점검: 카드 없음"); return; }
  const D = W.Radar.dict(W, day);
  const why = (n) => (weakWhy(cache[n]) ? null : cache[n]?.w || cache[n]?.title || null);
  const mkt = (n) => [...(W.Radar.cands(n, D, cache).mk || [])].slice(0, 5);
  const row = (x) => ({ n: x.name, rate: +(+x.rate).toFixed(1), amt: Math.round(x.amt), why: why(x.name), mkt: mkt(x.name) });
  const cards = [...(R.themes || []), ...(R.minor || [])].filter((t) => t.stocks?.some((x) => !x.big)).slice(0, 16)
    .map((t) => ({ th: t.name, w: t.why?.title || "", stocks: t.stocks.filter((x) => !x.big).slice(0, 10).map(row) }));
  const solo = (R.solo || []).filter((x) => !ETF.test(x.name)).sort((a, b) => b.amt - a.amt).slice(0, 25).map(row);
  if (!cards.length) { console.log("점검: 카드 없음"); return; }
  const news = Object.entries(cache).filter(([, v]) => v?.title && (v.pub || "").slice(0, 10) >= day.slice(0, 8)).sort((a, b) => (b[1].pub || "").localeCompare(a[1].pub || "")).slice(0, 60).map(([n, v]) => `${(v.pub || "").slice(11, 16)} [${n}] ${v.title}`);
  const sys = `너는 한국 주식 단타 트레이더의 실시간 테마 레이더 최종 검수자다. 지금 독자에게 보이는 카드를 보고, 독자가 "이 종목이 왜 이 테마냐", "이 종목이 왜 이 카드에 없냐"고 지적할 실수만 골라 고친다.
판단 기준은 업종·본업이 아니라 '오늘 시장이 그 종목을 무슨 재료로 사고 있나'다(현대차가 로봇 재료로 오르면 로봇).
종목 근거: why = 오늘 오른 이유 기사(약한 기사는 이미 뺌, 없으면 null), mkt = 시장이 최근 그 종목을 실제로 사고판 테마들(특징테마·장마감 기록).
잡을 실수 세 가지:
1. 카드에 잘못 들어간 종목: why가 카드 재료(w)·같은 카드 동료들의 why와 다른 재료를 말함(예: 로봇 카드인데 why가 실적·유증·액면병합·다른 업종 계약). → 맞는 다른 카드(to) 또는 개별(to=null). 단 그 카드 업종 안의 자기 재료(반도체 카드의 반도체 장비 계약·시설투자·양산 공급, 전력설비 카드의 변압기 생산투자)는 같은 테마의 개별 재료라 카드에 그대로 둬(빼지 마). 테마가 같이 오르는 날 대장주를 자기 기사가 있다고 빼면 안 된다(12-17 한미반도체·심텍·테스 오류).
2. 카드에서 빠진 주도 종목: solo(개별 이슈로 빠진 종목) 중 why나 mkt가 어떤 카드 재료와 확실히 맞고 대금(amt, 억)이 큰 종목 → 그 카드(to).
3. 성격이 둘인 종목(예: 의료AI = 바이오이자 AI, 순찰로봇 = 로봇이자 AI)이 오늘 기사·시황이 같이 묶어 부르는 쪽과 다른 카드에 있음 → 오늘 묶어 부르는 쪽 카드로.
고치지 말 것:
- why가 null인데 mkt에 지금 카드 테마가 있는 종목(기사 없이 테마 돈을 타는 대장이 많음. 12-15 매드업을 AI 카드에서 뺀 실수).
- 다른 카드로 옮기는 건 확신이 있을 때만. 하지만 카드 재료와 이어지는 근거(why, mkt, 오늘 기사)가 약한 종목은 망설이지 말고 개별이슈로 빼(to=null). 모든 종목을 카드에 넣을 필요 없다(12-15 사용자 "모든 걸 다 반영할 수는 없어. 개별이슈로 뺄 거는 빼. 니가 시장 보고").
to는 cards의 th 이름을 그대로 쓰거나, 카드가 없지만 그 종목과 같은 재료로 오른 종목이 둘 이상 보이면 시장이 부르는 짧은 테마 이름. r은 고친 이유 15자 안팎(네 말로, 가운뎃점 금지).
4. why가 그 종목 이야기가 아닌 남의 기사(다른 회사 공시나 기사, 여러 종목 시황 모음, ETF 동향 기사 등)면 bad에 그 종목 이름(예: 레인보우로보틱스 why가 "에스피지 현금배당 결정" 기사). 같은 재료로 같이 움직인 걸 분명히 말하는 다른 종목 [특징주]는 남의 기사가 아님.
5. 카드 재료 줄(w)이 지금 그 카드 대장들(대금 크고 많이 오른 종목)의 why와 다른 재료를 말하거나 비어 있으면 cardw에 고친 줄. 대장들 why와 news에서 확인되는 공통 재료로 30자 안팎, 네 말로, 종목 이름·종목 하나의 계약 금액 쓰지 말 것, 가운뎃점 금지. 근거가 없으면 w는 ""(빈 줄이 틀린 줄보다 낫다). 지금 줄이 맞으면 적지 마. day가 오늘 날짜다. 아직 안 열린 행사는 "앞두고"로 쓰고 "이후"라고 쓰지 마. 전망, 관측, 예상 기사는 "전망"을 빼고 일어난 일처럼 쓰지 마(12-30 "CES 이후 로봇 자금 대형주 이동" 오류).
고칠 종목만, 최대 ${AUDIT_MAX}개. warn은 네가 고칠 수 없는 것만, 최대 3개(카드 재료 줄은 cardw로 직접 고쳐). 같은 재료로 오른 종목이 둘 이상 카드 없이 흩어져 있으면 warn 말고 fix로 그 종목들을 같은 새 테마 이름(to)으로 묶어 카드를 만들어(예: 자율주행 종목 여럿 → to "자율주행"). 종목 하나가 카드와 안 맞는 건 warn 말고 개별이슈로 빼.
맞는 카드가 없어 solo(개별이슈)에 남은 종목은 정상이다(12-15 사용자 "개별이슈라고 해서 넣어버려"). 대금이 커도 같은 재료 카드가 없으면 개별이슈가 맞으니 warn에 쓰지 마.
news에만 있고 cards, solo에 없는 종목은 덜 올랐거나 대금이 작아서 빠진 것이다. 시세 자료가 없다고 warn에 쓰지 마.
같은 테마 종목이 같이 오르면 재료 기사가 없어도 그 카드에 둬(12-24 사용자 "무조건 재료 있을 필요 없으니까 테마나 잘 묶어"). 혼자 움직이고 재료가 애매한 종목은 억지로 카드에 넣지 말고 개별이슈(to=null)로(12-24 사용자 "재료 애매하거나 개별이슈는 개별이슈로").
같이 움직이는 카드에 있는 종목을 그 회사 기사 하나(공장 선정, 인사, 신사업 협력 등)로 다른 카드로 옮기지 마. 여러 종목을 같은 재료로 묶어 부르는 기사가 있을 때만 옮겨(12-24 HL만도, 현대오토에버, 대우건설).
우주주가 같이 오르는 날 우주항공 카드에 있는 아주IB투자, 미래에셋벤처투자는 그대로 둬(12-24 사용자 "우주애들 움직이면 우주로 묶어").
방산과 우주항공은 다른 카드다(12-22 사용자 "방산 우주 따로해라"). 국방비, 무기 수출 재료 종목을 우주항공 카드로, 위성, 발사체 재료 종목을 방산 카드로 옮기지 마.
설명 없이 JSON만: {"fix":[{"n":"종목","to":"카드"|null,"r":"이유"}],"bad":["종목"],"cardw":[{"th":"카드","w":"재료 한 줄"}],"warn":["한 줄"]}`;
  if (process.env.RADAR_DEBUG) console.log(`점검 입력: 카드 ${cards.length}, 개별 ${solo.length}, 기사 ${news.length}\n${JSON.stringify({ cards, solo }).slice(0, 3000)}`);
  const res = await askJson(sonnet ? "레이더 점검 정밀" : "레이더 점검", sys, JSON.stringify({ day, now, cards, solo, news, themeNews: Object.fromEntries(Object.entries(tc).filter(([, v]) => v?.w).map(([k, v]) => [k, v.w])) }), 8000); // 12-15: 3,000토큰이면 Haiku 응답이 잘려(JSON 없음) 5분 점검 대부분이 헛돎
  const names = new Map([...cards.flatMap((c) => c.stocks.map((x) => [x.n, { cur: c.th, x }])), ...solo.map((x) => [x.n, { cur: null, x }])]);
  const ths = new Set(cards.map((c) => c.th));
  const audit = { ...(G.audit || {}) }, done = [], keepArt = [];
  for (const o of (res?.fix || []).slice(0, AUDIT_MAX)) {
    const hit = names.get(o?.n);
    if (!hit) continue;
    if (userSet(W, day, o.n, W.Radar.canon(hit.cur || ""), cards.find((c) => c.th === hit.cur)?.stocks)) continue; // 사용자가 정한 종목은 점검이 안 건드림
    let to = typeof o.to === "string" && o.to.trim() && !/개별/.test(o.to) ? o.to.trim().slice(0, 20) : null;
    if (to) to = ths.has(to) ? to : W.Radar.canon(to) || to;
    if ((to && W.Radar.canon(to) === W.Radar.canon(hit.cur || "")) || (!to && !hit.cur)) continue; // 지금 그대로
    if (!sonnet && audit[o.n]?.by === "s") continue; // Sonnet 고침은 Haiku가 못 뒤집음
    // 12-16 미래에셋벤처투자 리벨리온→창투사→AI, PS일렉트로닉스 로봇↔개별처럼 5분마다 왔다 갔다 하던 일: Haiku는 30분 안에 고친 종목을 다시 안 건드림
    const mm = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
    if (!sonnet && audit[o.n]?.t && mm(now) - mm(audit[o.n].t) < 30) continue;
    // 12-17 LG전자·현대모비스 로봇→개별(10시대)→로봇(11시대)처럼 30분 지나 되돌리던 일: Haiku는 앞선 점검이 옮기기 전 자리로 되돌리지 않음(Sonnet만)
    if (!sonnet && audit[o.n] && "prev" in audit[o.n] && W.Radar.canon(to || "") === W.Radar.canon(audit[o.n].prev || "")) continue;
    // 12-18 두산 반도체→개별(12:42)→반도체(14:12), 현대건설 원전→개별→원전: 정밀 점검도 같은 날 정밀 점검이 옮긴 종목을 옮기기 전 자리로 되돌리지 않음
    if (sonnet && audit[o.n]?.by === "s" && "prev" in audit[o.n] && W.Radar.canon(to || "") === W.Radar.canon(audit[o.n].prev || "")) continue;
    // 이유엔 '개별'이라 쓰고 카드로 옮기는 모순 답(12-18 현대건설 "기사는 정비수주라 개별" → to 원전)은 버림
    if (to && typeof o.r === "string" && /개별/.test(o.r)) continue;
    // 12-21 삼성생명 증권·금융→로봇('돌아온 로봇 기대감…현대차그룹 나란히 강세'를 빌려 온 기사 하나로): 남의 기사(via, 제목에 자기 이름 없음)만으로는 다른 카드로 못 옮김
    if (to && cache[o.n]?.via && !(cache[o.n].title || "").includes(o.n.replace(/\d?우[B-C]?$/, ""))) continue;
    // 12-22 사용자 "방산 우주 따로해라"(한화에어로스페이스, LIG디펜스앤에어로스페이스를 방산→우주항공으로 옮긴 일): 방산과 우주항공 사이는
    //  그 종목 자기 기사(빌려 온 기사 말고)가 옮길 쪽 재료(우주=위성, 발사체 / 방산=국방, 무기 수출)를 말할 때만 옮김
    {
      const DS = { "방산": /방산|국방|방위|무기|미사일|천궁|전차|자주포|잠수함|전투기|K9|K2/, "우주항공": /우주|위성|발사체|누리호|로켓/ };
      const ct = W.Radar.canon(to || ""), cf = W.Radar.canon(hit.cur || "");
      const other = (DS[cf] && cf !== ct) || (hit.x.mkt || []).some((t) => { const c = W.Radar.canon(t); return DS[c] && c !== ct; });
      const own = cache[o.n]?.via ? "" : `${cache[o.n]?.title || ""} ${cache[o.n]?.w || ""}`;
      if (to && DS[ct] && other && !DS[ct].test(own)) continue;
    }
    // 12-24 HL만도 로봇→자동차(베이징 공장 탄소제로 선정), 현대오토에버 로봇→AI(사장 인사), 대우건설 건설→수소(보령시 연료전지 협력): 회사 기사 하나로 같이 움직이는 카드에서 빼 가던 일.
    //  지금 카드에 동료가 둘 이상 같이 있으면, 자기 회사 기사(여러 종목을 묶어 부르는 'OO 관련주' 기사 말고)만으로는 다른 카드로 못 옮김(빼기는 위 규칙대로)
    if (to && hit.cur && !cache[o.n]?.hub && (cards.find((c) => c.th === hit.cur)?.stocks.filter((x) => x.n !== o.n).length || 0) >= 2) continue;
    const fx = W.SECTOR_FIX?.[o.n] || W.SECTOR_FIX?.[o.n.replace(/\d?우[B-C]?$/, "")];
    // 12-28 사람이 그날 정한 테마(SECTOR_TODAY: 미래나노텍 희토류, 강원에너지 원전)를 점검이 2차전지로 옮긴다고 기록하던 일: 화면엔 사람 값이 먼저라 안 바뀌지만 기록이 헷갈림 → 아예 안 건드림
    if (W.SECTOR_TODAY?.[day]?.[o.n] || W.SECTOR_TODAY?.[day]?.[o.n.replace(/\d?우[B-C]?$/, "")]) continue;
    if (fx && hit.cur && W.Radar.canon(fx) === W.Radar.canon(hit.cur)) continue; // 사람이 정한 테마 카드면 안 뺌
    if (fx && to && W.Radar.canon(fx) !== W.Radar.canon(to)) continue; // 사람이 정한 테마와 다른 카드로는 안 옮김(12-16 미래에셋벤처투자 창투사→AI 오류)
    // 12-18 한화오션 조선→보안(함정 수주 보안 기사 하나로): Haiku는 시장 기록 테마(mkt) 카드에 있는 종목을 mkt에 없는 카드로 못 옮김(빼기·mkt 안 옮기기만, 다른 카드로는 Sonnet만)
    if (!sonnet && to && hit.cur && hit.x.mkt.map((t) => W.Radar.canon(t)).includes(W.Radar.canon(hit.cur)) && !hit.x.mkt.map((t) => W.Radar.canon(t)).includes(W.Radar.canon(to))) continue;
    if (!to && hit.cur && !hit.x.why && hit.x.mkt.includes(hit.cur)) continue; // 기사 없이 시장 기록 테마를 타는 종목은 안 뺌(매드업)
    // 12-18 에이프릴바이오(+14%, 바이오 동반 상승)를 최대주주 담보계약 정정 공시 하나로 바이오→개별로 뺀 일, 사용자 "같이 둬도 되지 않냐 바이오": 시장 기록 테마가 지금 카드와 같은 종목은 빼지 않고 무관한 기사만 뗌
    if (!to && hit.cur && hit.x.mkt.map((t) => W.Radar.canon(t)).includes(W.Radar.canon(hit.cur))) { if (hit.x.why) keepArt.push(o.n); continue; }
    if (!to && !hit.cur) continue;
    audit[o.n] = { to, t: now, by: sonnet ? "s" : "h", prev: hit.cur || null, ...(typeof o.r === "string" && o.r.trim() ? { r: o.r.replace(/·/g, ", ").trim().slice(0, 30) } : {}) };
    done.push(`${o.n}: ${hit.cur || "개별"}→${to || "개별"}${audit[o.n].r ? ` (${audit[o.n].r})` : ""}`);
  }
  // 남의 기사가 재료 줄에 붙은 종목(12-15 레인보우로보틱스=에스피지 배당, 삼현=ETF 시황 모음, 엘리스=네오사피엔스): 그 기사를 떼고 링크를 nb에 남겨 다시 안 붙게
  const bad = [...new Set([...(Array.isArray(res?.bad) ? res.bad : []), ...keepArt])].filter((n) => typeof n === "string" && names.has(n) && strippable(n, cache[n])).slice(0, AUDIT_MAX);
  if (bad.length) {
    console.log(`남의 기사 뗌: ${bad.map((n) => `${n}(${cache[n].title.slice(0, 30)})`).join(", ")}`);
    if (!DRY && GH) {
      const NF = `intraday/radar-news-${day}.json`, nc = (await ghRead(NF)) || {};
      for (const n of bad) { const o = nc[n] || cache[n]; if (!strippable(n, o)) continue; nc[n] = { ai: 1, ...(o.sw ? { sw: 1 } : {}), nb: [...(o.nb || []), o.link].filter(Boolean).slice(-12) }; } // t를 비워 다음 회차에 바로 다시 찾음(12-23, 전엔 10~30분 빈칸)
      await ghWrite(NF, JSON.stringify(nc), `레이더 점검 남의 기사 뗌 ${day} ${now}`).catch((e) => console.log(`기사 떼기 실패: ${e.message}`));
    }
    for (const n of bad) done.push(`${n}: 남의 기사 뗌`);
  }
  // 카드 재료 줄 고침(12-16 사용자 "카드재료줄도 고치게해"): radar-group auditW { 테마: { w, t, by } } → radar.js가 카드 재료 줄로 맨 먼저 씀
  const allN = [...names.keys()].map((n) => n.replace(/\d?우[B-C]?$/, "")).filter((n) => n.length >= 2);
  const cw = {};
  for (const o of (Array.isArray(res?.cardw) ? res.cardw : []).slice(0, 5)) {
    const c = cards.find((x) => x.th === o?.th);
    if (!c || typeof o.w !== "string") continue;
    let w = o.w.replace(/·/g, ", ").trim().slice(0, 50);
    if (allN.some((n) => w.includes(n)) || /\d[\d,]*억.{0,12}(계약|수주|공급)|약함|없음|불분명/.test(w)) w = "";
    // 12-30: 틀린 줄이면 버림. 지금 떠 있는 줄도 틀렸으면 빈 줄로
    const lb = lineBad(w, day, [tc[c.th]?.w, tc[c.th]?.title, ...c.stocks.map((x) => x.why)]);
    if (lb) { console.log(`${c.th} 재료 줄 버림(${lb}): ${w}`); w = lineBad(c.w, day) ? "" : c.w; }
    if (w === c.w || (!w && !c.w)) continue;
    if (!sonnet && G.auditW?.[c.th]?.by === "s") continue; // Sonnet 고침은 Haiku가 못 뒤집음
    cw[c.th] = { w, t: now, by: sonnet ? "s" : "h", m: c.stocks.slice(0, 3).map((x) => x.n) }; // m = 이 줄을 쓸 때 대장들(다른 카드로 옮겨 가면 radar.js가 이 줄을 안 씀)
    done.push(`${c.th} 재료 줄: ${c.w || "(빈 줄)"} → ${w || "(빈 줄)"}`);
  }
  const warn = (Array.isArray(res?.warn) ? res.warn : []).filter((x) => typeof x === "string" && x.trim()).slice(0, 3).map((x) => x.replace(/·/g, ", ").trim().slice(0, 80));
  console.log(`레이더 점검(${sonnet ? "Sonnet" : "Haiku"}, ${now}): ${done.length ? done.join(", ") : "고칠 것 없음"}${warn.length ? ` / 이상: ${warn.join(" | ")}` : ""}`);
  if ((!done.length && !warn.length) || DRY || !GH) return;
  const cur = (await ghRead(GF)) || {}; // 그사이 묶음이 새로 써졌을 수 있어 다시 읽고 audit만 바꿈
  const aw = (cur.auditWarn || []).concat(warn.map((w) => ({ t: now, by: sonnet ? "s" : "h", w }))).slice(-40);
  await ghWrite(GF, JSON.stringify({ ...cur, audit: { ...(cur.audit || {}), ...Object.fromEntries(Object.entries(audit).filter(([n]) => !cur.audit?.[n] || audit[n].t === now)) }, auditWarn: aw, ...(Object.keys(cw).length || cur.auditW ? { auditW: { ...(cur.auditW || {}), ...cw } } : {}) }), `레이더 자동 점검 ${day} ${now}`);
}

// 인포스탁 오전장 특징주(12-15 사용자 "키움증권 오전장 특징주 나오잖아", "그게 키가 될 듯, 그 시간대 확인해서 바로 재분류")
//  인포스탁데일리 '[MMDD시황레이더]'(보통 11:20~11:45) + '[테마시황]'(10:50쯤)을 10:40~15:40에 5분마다 RSS로 확인(tools/infostock.mjs)
//  새 글이 뜨면: 오른 종목마다 테마·재료 한 줄을 Claude가 우리 말로 정해 레이더 뉴스(cache)에 '정답'으로 넣음
//   → { is:1, fix:1, ai:1, fit:3 } 이라 규칙·Claude 재판정이 덮지 않고, radar.js는 사람 고정표(SECTOR_FIX) 종목만 빼고 이 테마로 먼저 잠금(사람 기록이 늘 우선)
//   테마시황 요약과 종목 정답은 그날 재료 묶음(groupJudge)에 infostock으로 넘겨 같은 재료 종목도 같이 묶이게
//  저장 intraday/radar-is-날짜.json { t, radar:{link,pub}, theme:{link,pub,w}, stocks:{ 종목: {code, th, w, dir} } }(원문 문장 저장 X)
let IS_HINT = null;
async function infostock(day, now, src, cache, dry) {
  if (DAY) return;
  const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  const OUT = `intraday/radar-is-${day}.json`;
  const st = (await ghRead(OUT)) || { stocks: {} };
  const apply = () => {
    for (const [n, x] of Object.entries(st.stocks || {})) {
      if (x.dir < 0) continue;
      cache[n] = { t: x.t || now, title: `[인포스탁 오전장 특징주] ${n}`, link: st.radar?.link, pub: (st.radar?.pub || "").replace(" ", "T"), ...(x.th ? { th: x.th } : {}), ai: 1, fit: 3, ...(x.w ? { w: x.w } : {}), is: 1, fix: 1 };
    }
    const ss = Object.entries(st.stocks || {}).filter(([, x]) => x.dir >= 0).map(([n, x]) => ({ n, th: x.th || null, w: x.w || "" }));
    IS_HINT = ss.length || st.theme?.w ? { theme: st.theme?.w || null, stocks: ss } : null;
  };
  apply();
  if (mins(now) < mins("10:40") || mins(now) > mins("15:40")) return;
  if (st.radar && st.theme) return; // 둘 다 받음
  if (st.t && mins(now) - mins(st.t) < 5) return;
  const { radar, theme } = await todayList(day);
  st.t = now;
  const newRadar = !st.radar && radar[0], newTheme = !st.theme && theme[0];
  if (!newRadar && !newTheme) { if (!dry) await ghWrite(OUT, JSON.stringify(st), `인포스탁 확인 ${day} ${now}`).catch(() => {}); console.log("인포스탁: 새 글 없음"); return; }
  // 오늘 장중 자료의 코드→이름(레이더와 같은 이름으로 넣기)
  const byCode = new Map();
  for (const sn of src.snaps || []) for (const k of ["s", "up", "nws", "view"]) for (const r of sn[k] || []) if (r[0] && r[1]) byCode.set(String(r[0]).replace(/^A/, ""), { n: r[1], rate: r[2], amt: r[3] });
  let rows = [], themeTxt = "";
  if (newRadar) rows = parseRadar(await articleText(newRadar.link)).map((x) => ({ ...x, n: byCode.get(x.code)?.n || x.n, rate: byCode.get(x.code)?.rate ?? null }));
  if (newTheme) themeTxt = (await articleText(newTheme.link)).replace(/^\[[^\]]*\]\s*/, "").slice(0, 900);
  console.log(`인포스탁: ${newRadar ? `시황레이더 ${newRadar.pub} ${rows.length}종목(${rows.map((x) => `${x.n}${x.dir < 0 ? "↓" : ""}`).join(", ")})` : ""} ${newTheme ? `테마시황 ${newTheme.pub}` : ""}`);
  let res = null;
  if (process.env.ANTHROPIC_API_KEY) {
    const LOG = `intraday/radar-ai-${day}.json`;
    const led = (dry ? null : await ghRead(LOG)) || { calls: 0 };
    if (led.calls < AI_MAX) {
      const themesToday = [...new Set(Object.values(cache).map((v) => v?.th).filter(Boolean))];
      const sys = `너는 한국 주식 단타 트레이더의 장중 보조다. 증권정보 전문사 인포스탁의 오늘 오전장 특징주(stocks: 종목, 이유 제목, 본문 앞부분)와 오전 테마 시황(themeTxt)을 읽고 정리한다.
- 종목마다 th: 지금 시장이 그 재료로 그 종목을 사고파는 테마 이름(업종 말고 재료 기준, 짧게). 가능하면 themes 목록 이름을 그대로, 목록에 없으면 시장이 부르는 이름. 테마와 무관한 개별 이유(실적 전망, 목표가, 거래재개 등)면 null.
- 종목마다 w: 오르는(내리는) 이유 한 줄, 20자 안팎, 네 말로 줄여 쓰기(기사 문장 복사 금지), 가운뎃점 쓰지 말 것, 사실만.
- theme: themeTxt가 있으면 오전 테마 강약 한 줄, 40자 안팎, 네 말로(예: "AI 챗봇 로봇 강세, 반도체 전력 약세"). 없으면 "".
JSON만: {"r":[{"n":"종목","th":"테마"|null,"w":"한 줄"}],"theme":""}`;
      res = await askJson("인포스탁 오전장 특징주", sys, JSON.stringify({ day, themes: [...new Set([...THEME_NAMES, ...themesToday])], stocks: rows.map((x) => ({ n: x.n, rate: x.rate, why: x.why, body: x.body.slice(0, 300) })), themeTxt }), 2000);
      led.calls++;
      if (!dry) await ghWrite(LOG, JSON.stringify(led), `레이더 AI 판정 ${day} ${now}`).catch(() => {});
    }
  }
  if (newRadar) {
    st.radar = { link: newRadar.link, pub: newRadar.pub };
    for (const x of rows) {
      const r = (res?.r || []).find((y) => y.n === x.n) || {};
      const th = typeof r.th === "string" && r.th.trim() ? r.th.trim().slice(0, 20) : x.dir >= 0 ? kwTheme(x.why) : null;
      const w = typeof r.w === "string" ? r.w.replace(/·/g, ", ").trim().slice(0, 40) : "";
      st.stocks[x.n] = { code: x.code, dir: x.dir, t: now, ...(th ? { th } : {}), ...(w ? { w } : {}) };
    }
  }
  if (newTheme) st.theme = { link: newTheme.link, pub: newTheme.pub, w: typeof res?.theme === "string" ? res.theme.replace(/·/g, ", ").trim().slice(0, 60) : "" };
  apply();
  console.log(`인포스탁 반영: ${Object.entries(st.stocks).map(([n, x]) => `${n}=${x.th || "-"}(${x.w || ""})`).join(" / ")}${st.theme?.w ? ` · 테마시황 ${st.theme.w}` : ""}`);
  if (!dry) await ghWrite(OUT, JSON.stringify(st), `인포스탁 오전장 특징주 ${day} ${now}`);
}

export const __test = { judge, groupJudge, cardCheck, audit, engine, CAND, setSwept: (a) => { SWEPT = a; } }; // 시험용
if (!process.env.RADAR_NO_MAIN) (args.includes("audit") ? audit() : args.includes("group") ? groupTest() : main()).catch((e) => { console.log(`레이더 ${args.includes("audit") ? "점검" : "뉴스"} 실패: ${e.message}`); if (args.includes("save")) process.exitCode = 1; });
