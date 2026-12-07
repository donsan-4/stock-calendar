// 과거 전체 종목→테마 표 만들기 (12-07 사용자: "노가다 말고" → 키움 5년 치 급등·대금 상위 종목 + 뉴스 [특징주] 제목)
// 입력: tools/themehist-cand.json = 노트북 키움 일봉(2021-10~)에서 뽑은 종목 [이름, 횟수, 최근 급등일 12개]
//   기준: 하루 고가 +15%↑ & 거래대금 300억↑, 또는 종가 +10%↑ & 1,000억↑ 인 날이 한 번이라도 있던 종목
// 종목마다 네이버 뉴스 "종목명 특징주"를 관련도순·최신순 100개씩 보고, 그 종목 이름이 든 제목의 테마 단어를 셈
//   · 급등일 0~3일 안의 기사 3배(그날 오른 이유), [특징주] 제목 2배, 최근 1년 기사 1.5배
//   · 대표 = 최근 1년 점수가 가장 큰 테마(없으면 전체), 보조 = 나머지 중 대표 점수의 15%↑(최소 3점) 최대 3개
// 출력: movers-data themes-hist.json {종목: {th, sub, score, title, link, date}} (제목·링크만, 본문 X)
// 네이버 검색 API 하루 한도(약 2.5만 회)는 공시 시장경보·텔레 실시간 뉴스·autotheme과 함께 씀 (12-07 이 수집기가 한도를 다 써서 그것들이 멈춤)
//   → 별도 앱 키 NAVER_CLIENT_ID2/SECRET2 가 있으면 그것만 씀. 없으면 공용 키로 한 번 실행에 최대 NAVER_MAX_CALLS(기본 2,000회)까지만,
//     429(한도 초과)가 한 번이라도 오면 바로 멈추고 그때까지 저장
// 사용법: NAVER_CLIENT_ID=... NAVER_CLIENT_SECRET=... GH_TOKEN=... node tools/themehist.mjs [시작번호] [끝번호] | test 종목,종목
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO = process.env.REPO || "donsan-4/stock-calendar", BRANCH = "movers-data", GH = process.env.GH_TOKEN, OUT = "themes-hist.json";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 제목 단어 → 테마 (앞에 있을수록 우선). 이름은 장마감 기록·사람 정정(SECTOR_FIX) 표기에 맞춤
export const THEME_KW = [
  [/양자|보안|해킹|사이버|정보보호|랜섬|개인정보 유출/, "양자암호/보안"],
  [/초전도|LK-?99/, "초전도체"], [/핵융합/, "핵융합"], [/맥신/, "맥신"],
  [/광통신|광모듈|광트랜시버|광케이블|광섬유/, "광통신"],
  [/전선|전력망|변압기|송전|배전|전력기기|전력설비|초고압|구리/, "전선/전력설비"],
  [/원전|SMR|원자력|소형모듈원자로|원전해체/, "원전"],
  [/SOFC|연료전지|수소/, "SOFC/연료전지"],
  [/휴머노이드|로봇|로보틱스/, "로봇"],
  [/유리기판/, "유리기판"], [/HBM|CXL|온디바이스|뉴로모픽|반도체|파운드리|웨이퍼|패키징|D램|낸드/, "반도체"],
  [/폐배터리|2차전지|이차전지|배터리|리튬|양극재|음극재|전고체|전해질|니켈/, "2차전지"],
  [/조선|LNG선|선박|기자재|해양플랜트/, "조선/기자재"], [/해운|컨테이너선|운임|벌크/, "해운"],
  [/방산|방위산업|K-방산|미사일|탄약|전차|자주포|드론/, "방산"],
  [/우주|위성|발사체|누리호|스타링크|항공우주|UAM|도심항공/, "우주항공"],
  [/스테이블코인|가상자산|비트코인|코인|블록체인|NFT|STO|토큰증권/, "가상자산/STO"],
  [/지역화폐|핀테크|간편결제|전자결제|페이(?![지스])/, "지역화폐/핀테크"],
  [/남북|대북|북한|개성공단|DMZ/, "남북경협"],
  [/대선|정치|테마주.*(이재명|윤석열|한동훈|김문수|이낙연|안철수|홍준표|오세훈|조국)|(이재명|윤석열|한동훈|김문수|이낙연|안철수|홍준표|오세훈|조국|김동연)\s*(관련주|테마|수혜)/, "정치테마"],
  [/석유|유전|대왕고래|가스전|LNG|유가|원유|정유/, "석유/가스"],
  [/희토류|광물|텅스텐|고려아연|아연|금값|금 가격|은 가격/, "희토류/광물"],
  [/비만|GLP|위고비|마운자로/, "비만치료제"], [/치매|알츠하이머/, "치매"], [/탈모/, "탈모"],
  [/백신|코로나|엠폭스|원숭이두창|감염병|독감|진단키트|마스크/, "백신/감염병"],
  [/신약|임상|바이오|치료제|항암|기술이전|ADC|mRNA|세포치료|유전자/, "바이오"],
  [/의료AI|원격의료|비대면 진료|의료기기|미용기기|보톡스|톡신|필러/, "의료기기/미용"],
  [/재건|우크라이나|건설|SOC|시멘트|철도/, "건설/재건"],
  [/태양광|풍력|신재생|탄소배출권|탄소중립/, "신재생에너지"],
  [/자율주행|전기차|완성차|충전기|충전소|자동차/, "자동차/전기차"],
  [/화장품|K뷰티|뷰티|K푸드|라면|불닭|김밥|음식료/, "K뷰티/K푸드"],
  [/중국|한한령|면세|카지노|여행|관광|항공권/, "중국 소비/여행"],
  [/엔터|K팝|아이돌|콘서트|드라마|웹툰|영화|하이브|BTS/, "엔터/미디어"], [/게임|신작/, "게임"],
  [/저출산|출산|육아|분유/, "저출산"], [/곡물|비료|농업|스마트팜|식량/, "농업/식량"],
  [/메타버스|가상현실|VR|AR|XR|애플 비전/, "메타버스/XR"], [/6G|5G|통신장비|위성통신/, "통신장비"],
  [/데이터센터|(?<![A-Za-z])AI(?![A-Za-z])|인공지능|GPU|챗GPT|LLM|클라우드|소프트웨어/, "AI·소프트웨어"],
  [/지주사|지배구조|경영권|공개매수|밸류업|저PBR/, "지주사/밸류업"], [/증권|금융지주|은행|보험/, "증권·금융"],
];

const strip = (s) => String(s || "").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'");
const OWN_KEY = !!(process.env.NAVER_CLIENT_ID2 && process.env.NAVER_CLIENT_SECRET2);
const KEY_ID = OWN_KEY ? process.env.NAVER_CLIENT_ID2 : process.env.NAVER_CLIENT_ID, KEY_SECRET = OWN_KEY ? process.env.NAVER_CLIENT_SECRET2 : process.env.NAVER_CLIENT_SECRET;
const MAX_CALLS = +(process.env.NAVER_MAX_CALLS || (OWN_KEY ? 20000 : 2000));
let calls = 0;
class Stop extends Error {}
async function news(q, sort) {
  if (calls >= MAX_CALLS) throw new Stop(`호출 상한 ${MAX_CALLS}회 도달`);
  for (let i = 0; i < 3; i++) {
    const r = await fetch(`https://naverapihub.apigw.ntruss.com/search/v1/news?query=${encodeURIComponent(q)}&display=100&start=1&sort=${sort}&format=json`, {
      headers: { "X-NCP-APIGW-API-KEY-ID": KEY_ID, "X-NCP-APIGW-API-KEY": KEY_SECRET },
    });
    if (r.ok) return ((await r.json()).items || []).map((x) => ({ title: strip(x.title), link: x.originallink || x.link, t: Date.parse(x.pubDate) || 0 }));
    calls++;
    if (r.status === 429) throw new Stop("네이버 하루 한도 초과(429)"); // 재시도 안 함: 다른 수집기 몫까지 쓰지 않게
    if (r.status < 500) throw new Error(`네이버 HTTP ${r.status}`);
    await sleep(2000 * (i + 1));
  }
  throw new Error("네이버 응답 없음");
}

const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ymdT = (s) => Date.parse(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T00:00:00+09:00`);
export function scoreThemes(name, items, dates = []) {
  const ev = dates.map(ymdT), yearAgo = Date.now() - 365 * 864e5;
  const own = new RegExp(`${esc(name)}(?![가-힣A-Za-z0-9])`), multi = new RegExp(`[·,]\\s*${esc(name)}(?![가-힣A-Za-z0-9])|${esc(name)}\\s*·`);
  const all = new Map(), recent = new Map(), why = new Map(), seen = new Set();
  for (const it of items) {
    if (seen.has(it.title) || !own.test(it.title)) continue;
    seen.add(it.title);
    if (/오늘의 특징주|특징주 모음|마감 특징주|상한가 종목|급등주 정리/.test(it.title) || multi.test(it.title)) continue;
    const onEv = ev.some((e) => it.t >= e - 864e5 && it.t <= e + 3 * 864e5);
    const w = (/특징주/.test(it.title) ? 2 : 1) * (onEv ? 3 : 1) * (it.t >= yearAgo ? 1.5 : 1);
    const tt = it.title.split(name).join(" "); // 종목 이름 속 단어(엣지파운드리의 '파운드리')는 테마로 안 셈
    for (const [re, th] of THEME_KW) {
      if (!re.test(tt)) continue;
      all.set(th, (all.get(th) || 0) + w);
      if (it.t >= yearAgo) recent.set(th, (recent.get(th) || 0) + w);
      const b = why.get(th);
      if (!b || w > b.w || (w === b.w && it.t > b.t)) why.set(th, { ...it, w });
    }
  }
  const order = (m) => [...m.entries()].sort((a, b) => b[1] - a[1] || THEME_KW.findIndex(([, t]) => t === a[0]) - THEME_KW.findIndex(([, t]) => t === b[0]));
  const rec = order(recent), tot = order(all);
  const best = rec[0] && rec[0][1] >= 3 ? rec[0] : tot[0];
  if (!best || all.get(best[0]) < 3) return null;
  const it = why.get(best[0]);
  return {
    th: best[0], score: Math.round(all.get(best[0])),
    sub: tot.filter(([t, s]) => t !== best[0] && s >= Math.max(3, all.get(best[0]) * 0.15)).slice(0, 3).map(([t]) => t),
    title: it.title.slice(0, 120), link: it.link, date: it.t ? new Date(it.t + 9 * 3600e3).toISOString().slice(0, 10) : "",
  };
}

const ghH = () => ({ authorization: `Bearer ${GH}`, "x-github-api-version": "2022-11-28", "user-agent": "donsan-themehist" });
async function ghRead(p) {
  const r = await fetch(`https://api.github.com/repos/${REPO}/contents/${p}?ref=${BRANCH}`, { headers: { ...ghH(), accept: "application/vnd.github.raw" } });
  if (!r.ok) return null;
  try { return JSON.parse(await r.text()); } catch { return null; }
}
async function ghWrite(p, text, message) {
  for (let i = 0; i < 4; i++) {
    const g = await fetch(`https://api.github.com/repos/${REPO}/contents/${p}?ref=${BRANCH}`, { headers: ghH() });
    const sha = g.ok ? (await g.json()).sha : undefined;
    const r = await fetch(`https://api.github.com/repos/${REPO}/contents/${p}`, {
      method: "PUT", headers: { ...ghH(), "content-type": "application/json" },
      body: JSON.stringify({ message, branch: BRANCH, content: Buffer.from(text).toString("base64"), ...(sha ? { sha } : {}) }),
    });
    if (r.ok) return;
    if (r.status !== 409 && r.status !== 422) throw new Error(`업로드 실패 HTTP ${r.status}`);
    await sleep(1500 * (i + 1));
  }
  throw new Error("업로드 충돌 반복");
}

async function look(name, dates) {
  const q = `${name} 특징주`;
  const a = await news(q, "sim"); await sleep(150);
  const b = await news(q, "date"); await sleep(150);
  return scoreThemes(name, [...a, ...b], dates);
}

async function main() {
  if (!KEY_ID || !KEY_SECRET) { console.log("NAVER 키 없음 — 건너뜀"); return; }
  console.log(`${OWN_KEY ? "별도 키(NAVER_CLIENT_ID2)" : "공용 키"} · 이번 실행 호출 상한 ${MAX_CALLS}회`);
  const cand = JSON.parse(fs.readFileSync(path.join(ROOT, "tools/themehist-cand.json"), "utf8"));
  if (process.argv[2] === "test") {
    const want = process.argv.slice(3).join(" ").split(/[ ,]+/).filter(Boolean);
    for (const n of want) { const c = cand.find((x) => x[0] === n); const p = await look(n, c?.[2] || []); console.log(`시험 ${n} → ${p ? `${p.th} [${p.sub.join(",")}] ${p.score}점 · ${p.date} ${p.title}` : "못 찾음"}`); }
    return;
  }
  const from = +(process.argv[2] || 0);
  let to = Math.min(+(process.argv[3] || cand.length), cand.length);
  const out = (await ghRead(OUT)) || {};
  let found = 0, miss = 0, fail = 0;
  const save = async (i) => { if (GH) await ghWrite(OUT, JSON.stringify(out), `과거 테마 표 ${i}/${to}`); };
  for (let i = from; i < to; i++) {
    const [name, , dates] = cand[i];
    try {
      const p = await look(name, dates);
      out[name] = p || { th: null };
      p ? found++ : miss++;
      if (i % 50 === 0) console.log(`${i} ${name} → ${p ? `${p.th} [${p.sub.join(",")}]` : "못 찾음"}`);
    } catch (e) {
      if (e instanceof Stop) { console.log(`멈춤(${i}번째 ${name}): ${e.message} — 다음엔 시작번호 ${i}부터`); to = i; break; }
      fail++; console.log(`${name} 실패: ${e.message}`); if (/HTTP 4/.test(e.message) && fail > 20) break;
    }
    if ((i + 1) % 300 === 0) await save(i + 1);
  }
  await save(to);
  console.log(`끝: 찾음 ${found} · 못 찾음 ${miss} · 실패 ${fail} · 총 기록 ${Object.keys(out).length}`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main().catch((e) => console.log(`과거 테마 실패: ${e.message}`));
