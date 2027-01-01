// 당일뉴스 최종 선별을 Claude가 함 (2026-12-13 사용자 "중요한 걸 빼고 안 중요한 걸 넣으면 되냐 … 바꿔")
//  계기: 12-13 일요일판에서 규칙 점수가 '포스코홀딩스 호주 리튬광산 투자 완료'(후보 2,027위)·'오픈AI GPT-6.3 아스트라'(150위)를 빼고
//        잡기사·연예 기사를 넣음. 규칙은 후보를 넓게 모으는 데만 쓰고, 마지막 30건(큰 이슈 날 40건)은 Claude가 고름
//  흐름: ① 실시간 기록 후보(liveFill ranked, 정치·잡기사 뺀 것)를 같은 소식끼리 묶음
//        ② 빠른 모델(Haiku)이 묶음 400개씩 훑어 '고를 만한 것'만 추림
//        ③ 좋은 모델(Sonnet)이 추린 것 중 최종 30건 + 텔방 장전 묶음 7~8건을 고름
//  실패(키 없음·하루 상한·오류)면 null → 호출한 쪽은 지금 규칙 결과(liveFill)를 그대로 씀
import fs from "node:fs";
import path from "node:path";
import { askJson } from "./claude.mjs";
import zlib from "node:zlib";
import { mdJson, mdBuf } from "./md.mjs";
import { createDecipheriv } from "node:crypto";
import { newsType } from "./newslabels.mjs";
import { similar, movedNames } from "./autonews.mjs";
import { readUsFlow, narrowFlow, flowOf, flowText } from "./usflow.mjs";
import { sameEvent, sameDeal, liveFill, leadWords, listed, sectorOf, krListed, marketTheme } from "./tgnews.mjs";

const WD = "일월화수목금토";
const THEMES = ["증시·정책", "금리·환율", "지정학·유가", "관세·통상", "반도체", "기판·MLCC", "AI·데이터센터", "전력·에너지", "2차전지·전기차", "로봇", "바이오", "조선·방산", "우주항공", "양자·보안", "자동차", "건설·인프라", "화장품·소비재", "게임·엔터", "금융", "통신·플랫폼", "철강·화학", "가상자산", "여행·레저", "미분류"];

// 같은 소식끼리 가볍게 묶기(제목 앞 14글자가 같으면 같은 묶음). 후보가 3천 건이 넘어 문장 비교로 다 묶으면 몇 분 걸림 → 남은 중복은 Claude가 걸러냄
const keyOf = (t) => String(t).replace(/\[[^\]]{0,12}\]|\([^)]{0,10}\)/g, "").replace(/[^\p{L}\p{N}]/gu, "").slice(0, 14);
export function clusterPool(ranked) {
  const groups = [], byKey = new Map();
  for (const x of ranked) {
    const k = keyOf(x.title), g = byKey.get(k);
    if (g) { g.n++; if (x.mv && !g.lead.mv) g.lead = { ...g.lead, mv: x.mv }; continue; }
    const ng = { lead: x, n: 1 };
    groups.push(ng); byKey.set(k, ng);
  }
  return groups;
}

const RULES = `맨 위 기준(12-18 사용자): "딱 보고 대중이 봤을 때도 혹하는 기사". 제목만 읽고 개인 투자자가 '어, 이거 오르겠는데?' 하고 기대감(상승 기대 심리)이 드는가.
  혹함 예: 자화전자 '글로벌 휴머노이드 TOP3' 동시 입성 임박, 메타 최고 파트너사 1위로 매드업 선정, 엔비디아 12% 폭등, 4대 은행 다 해킹, 삼기 휴머노이드 프레임 6배 추가 수주, 한국피아이엠 美 휴머노이드 소재 양산.
  안 혹함 예: 보험사 해약환급금준비금 제도 세부, 지방 산단 예산, 정책 기금 출범 일반론, 대기업 계열사 지분 정리, 홍보성 포부·행사 기사.
왜 고르나(지니어스G 4년 반 치에서 읽은 이유): 사람은 그때 시장을 끌고 가는 내러티브(시황)의 키워드를 따라 고른다. 큰 사건 → 그 사건 때문에 국내에서 수혜·반사이익을 볼 회사로 이어지는 기사를 고른다(예: 중동 헬륨 공급 우려 → 국내 헬륨 추출 기술 회사, AI 데이터센터 전력 병목 → 전력 부품 공급망 진입 회사, 금융권 AI 해킹 사태 → 보안주, 젠슨 황 방한 → 로봇·AI, 中 희토류 통제 → 희토류 재활용). 그래서 아래 '지금 시황 키워드'와 이어지는 기사, 그 키워드의 국내 수혜 회사 기사를 먼저 본다.
그다음 기준: "이 뉴스가 한국 증시(코스피·코스닥)의 어느 종목·테마 주가를 움직일 수 있나". 트레이더가 장 시작 전에 꼭 알아야 할 뉴스만.
- 시장 칸: 뉴욕증시 마감·美 특징주·필라델피아 반도체지수, 美 금리·연준, 유가·원자재, 환율·관세·수출통제, 지정학(전쟁·휴전·제재·중동·북한 도발·셧다운). 매크로를 움직이는 지정학 속보는 꼭 넣음.
- 재료 칸: 상장사 단위 재료(수주·공급계약·첫 공급·양산·인수합병·지분 투자 완료·임상·허가·기술이전·자사주), 빅테크 큰 소식(엔비디아·오픈AI·앤트로픽·테슬라 신제품·출시·실적)과 그 수혜 테마, 정부 돈 정책(증안펀드·밸류업·세액공제). 어제 돈이 들어온 종목(mv 표시)의 새 재료는 우선. 작은 상장사의 의미 있는 첫 공급·채택은 큰 회사의 흔한 소식보다 우선.
- 정치가 아님(12-17 사용자 "트럼프 기사는 왜 없슴", "시장의 맥락을 읽어야돼"): 美 대통령·각국 정상의 경제 발언(반도체 수출·관세·통상·AI), 정상회담·순방에서 나온 산업 협력(조선·방산·원전·LNG·AI), 美 장관의 한국 기업 관련 발언은 시장 재료. 어제 국장을 움직인 발언·사건의 밤사이 후속 발언은 꼭 넣음.
- 수급·심리 이벤트도 시장 칸: MSCI·ETF 분배금·리밸런싱·보호예수 해제·증안펀드·외국인 연속 매도, 美 국채금리 수준(10년물·30년물), 빅테크 IPO(오픈AI·앤트로픽 등), 금융당국·정부의 새 조직·규제(보안·AI 등 테마로 이어짐).
- 뺌: 정치(정당·선거·인사청문·국내 정쟁), 사건사고, 연예·스포츠, 재벌가 가십, 지자체 예산·행사, 분양 홍보, 소비자 상품 홍보, 수상·시상, 칼럼, 기자 추측('수혜 기대', '주목'), 해외 비상장·소형사 소식처럼 한국 종목과 이어지지 않는 것.
- 시장 심리를 움직이는 큰 그림도 넣음: 가트너·IDC·골드만삭스 같은 곳의 시장 규모 전망(예: 로봇 시장 71조원). 사람들은 '전망' 숫자에 꽂히므로 테마 심리를 움직임, 빅테크 수장·정부의 방향 발언. 특히 어제 주도테마 관련이면 우선. 작은 증권사 종목 추천·기자 추측은 뺌.
- 시각보다 중요도가 우선. 며칠 전 기사라도 아직 장에서 소화되지 않은 굵직한 재료면 넣음. 같은 소식은 하나만.
- 단 뉴욕증시·美 지수 마감 기사는 가장 최근 장(오늘 새벽 마감) 것만. 그 전날 마감 기사는 방향이 반대일 수 있어 절대 넣지 않음.
- 재료 칸 구성(지니어스G 장전뉴스 4년 반 48,660건 분석, 12-18 사용자 "선별이 중요해"): 하루 목록의 약 40%는 국내 상장사 한 곳의 재료 기사다. 제목 맨 앞이 국내 상장사 이름이고 수주·공급계약·첫 공급·양산 공급·글로벌 기업 공급망 진입(휴머노이드·빅테크·완성차 협력사)·추가 수주·증설·특허·인가·흡수합병·라이선스·임상 성공이면 기본으로 넣는다. 금액이 작아도 시총 작은 회사의 첫 공급·공급망 진입은 넣는다.
- 어제 돈이 든 테마(아래 '어제 주도 테마')의 공급망·후속 기사는 테마마다 4~6건까지 깊게 넣는다(예: 로봇이 주도면 자화전자·삼기·한국단자·HL만도 같은 휴머노이드 부품 공급 기사 여러 건). 트레이더는 어제 돈 들어온 테마를 깊게 본다.
- 빅테크·美 반도체 큰 소식(엔비디아·마이크론·애플·스페이스X·브로드컴 협력·실적)과 美 대통령의 반도체·AI칩 수출 발언은 시장 칸에 넣는다.
- 뺄 것(12-18 사용자 점검): 제목만 보고 '오늘 거래대금 상위에 올 국내 종목'이 떠오르지 않는 기사. 비상장사 제품 출시, 대기업 계열사 지분 정리, 정책 기금 일반론, 대형주 시총에 비해 작은 수주(삼성바이오 795억 같은 것), 해외 소형 인수. 같은 테마 안에서는 작은 상장사의 구체적 재료가 대형주의 흔한 소식보다 우선.
- 핵심은 '상승 기대 심리': 장 시작 전 참여자가 "오늘 어디가 오르겠다"고 기대하게 만드는 뉴스. 밤사이 미장 결과 → 어제 주도 재료의 후속 → 금리·환율·수급 → 오늘 일정 → 종목 재료 순으로 맥락을 읽고 고름.`;

// ② 빠른 훑기: 묶음 대표 제목 목록 → 고를 만한 id
async function screen(groups, ctx, ex = []) {
  const CH = 400, picked = new Map();
  const jobs = [];
  for (let k = 0; k < groups.length; k += CH) {
    const part = groups.slice(k, k + CH).map((g, j) => ({ i: k + j, t: g.lead.t.slice(5, 16), title: g.lead.title, n: g.n, ...(g.lead.mv ? { mv: g.lead.mv } : {}) }));
    // 12-17: 예전엔 '고를 만한 것'을 한 덩어리로 받아 최종 후보가 1,300개가 넘었고(최종 모델이 n 많은 것만 봄) 혼마 목록 11건 중 9건이 후보에 있고도 빠짐
    //  → a(꼭 넣어야 할 것)·b(넣을 만한 것) 두 등급으로 받아, 최종 단계엔 a 전부 + b 일부만 넘김
    const sys = `너는 한국 주식 단타 트레이더의 장전 뉴스 1차 선별 담당이다. ${ctx}\n${RULES}\n${ex.length ? `사람 트레이더가 최근 실제로 고른 기사 제목(이런 결은 놓치지 말 것):\n  ${ex.join("\n  ")}\n` : ""}주어진 목록을 두 등급으로 고른다. a = 트레이더가 장 전에 꼭 봐야 할 것(많아도 15개), b = 넣을 만한 것(많아도 40개). 나머지는 버림. 1차는 놓치지 않는 게 목적이라, 국내 상장사 이름이 제목 앞에 오는 구체적 재료(수주·공급·첫 양산·공급망 진입·특허·인가·합병·임상·투자)는 애매해도 b에 넣는다. n은 같은 소식 기사 수. 결과는 JSON 하나만: {"a":[번호,...],"b":[번호,...]}`;
    jobs.push(askJson("당일뉴스 1차", sys, JSON.stringify(part), 12000));
  }
  const res = await Promise.all(jobs);
  if (res.every((r) => !r)) return null;
  for (const r of res) {
    for (const i of r?.a || []) if (groups[i]) picked.set(i, 2);
    for (const i of [...(r?.b || []), ...(r?.ids || [])]) if (groups[i] && !picked.has(i)) picked.set(i, 1);
  }
  return picked;
}

// 뉴욕증시 마감 기사: 가장 최근 마감 기사보다 12시간 넘게 앞선 것(전날 아침 마감)은 뺌 — 12-17 맨 위에 전날 '뉴욕증시 하락' 기사가 올라 밤사이 반등과 방향이 반대였음
const WRAP = /(뉴욕증시|뉴욕 증시|美\s?증시|미\s?증시|미국증시|뉴욕마감|나스닥|다우|S&P|필라델피아)/;
const WRAP_MOVE = /(마감|하락|상승|급등|급락|반등|혼조|약세|강세|↑|↓)/;
export function dropStaleWraps(ranked) {
  const isWrap = (x) => WRAP.test(x.title) && WRAP_MOVE.test(x.title) && !/편입|퇴출|전망|유망|상장/.test(x.title);
  const last = ranked.filter(isWrap).map((x) => Date.parse(x.t + ":00+09:00")).filter(Number.isFinite).sort((a, b) => b - a)[0];
  if (!last) return ranked;
  return ranked.filter((x) => !isWrap(x) || last - Date.parse(x.t + ":00+09:00") <= 12 * 3600e3);
}

// 판단 맥락(12-17 사용자 "시장의 맥락을 읽어야돼"): 어제 테마별 오른 이유 + 사람이 최근 고른 기사(정답 예시)
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
function loadWin(file) { const w = {}; try { new Function("window", fs.readFileSync(path.join(ROOT, file), "utf8"))(w); } catch { /* 없음 */ } return w; }
export function marketContext(date) {
  const L = loadWin("data/leaders.js").LEADERS || {}, A = loadWin("data/leaders-auto.js").LEADERS_AUTO || {};
  const day = [...new Set([...Object.keys(L), ...Object.keys(A)])].filter((d) => d < date).sort().pop();
  const D = day ? (L[day] || A[day]) : null;
  const why = D ? [...(D.sectors || []), ...(D.themes || [])].filter((t) => t.name && t.reason && t.name !== "개별 이슈").slice(0, 7).map((t) => `${t.name}: ${t.reason.slice(0, 90)}`) : [];
  const P = loadWin("data/premarket.js").PREMARKET || {};
  const ex = Object.keys(P).filter((d) => d < date).sort().slice(-3).flatMap((d) => (P[d].news || []).map((n) => n.title)).slice(-45);
  // 어제 돈이 든 테마 전부(주도섹터 + 특징테마, 12-18: 로봇이 특징테마에만 있어 '어제 주도테마'에서 빠졌음) → 당일뉴스 테마 이름
  const hotThemes = D ? [...new Set([...(D.sectors || []), ...(D.themes || [])].filter((t) => t.name && t.name !== "개별 이슈").map((t) => sectorOf(t.name)).filter((x) => x && x !== "기타" && x !== "미분류"))].slice(0, 6) : [];
  // 최근 주도 테마(12-18 사용자 "지금으로 하면 안 되고 최근이라고 해야"): 최근 10거래일 leaders 테마를 날짜 수로 셈 + 최근 주도 종목
  const days10 = [...new Set([...Object.keys(L), ...Object.keys(A)])].filter((d) => d < date).sort().slice(-10);
  const cnt = new Map(), stocks = new Set();
  for (const d of days10) {
    const X = L[d] || A[d]; const seen = new Set();
    for (const t of [...(X.sectors || []), ...(X.themes || [])]) {
      if (!t.name || t.name === "개별 이슈") continue;
      const sc = sectorOf(t.name); if (sc && sc !== "기타" && sc !== "미분류" && !seen.has(sc)) { seen.add(sc); cnt.set(sc, (cnt.get(sc) || 0) + 1); }
      for (const st of t.stocks || []) if (st.name) stocks.add(st.name);
    }
  }
  const recentThemes = [...cnt].sort((a, b) => b[1] - a[1]).filter(([, n]) => n >= 2).slice(0, 8).map(([k, n]) => `${k}(${n}일)`);
  return { day, why, ex, hotThemes, recentThemes, recentStocks: [...stocks].slice(0, 80) };
}

// 칸 배분(12-18 사용자 "자리를 정해 두기 … 이게 진짜 중요하다고"): 기본 40건 = 주도 테마 공급망 12 + 작은 상장사 재료 12 + 美 빅테크·반도체 8 + 매크로·지정학 8
//  → 12-18 사용자 "퍼센티지를 니가 매기지 말고": 칸은 종류 표시로만 쓰고 건수는 정하지 않음(그날 시황 따라 AI가 정함)
export const SLOT = { 주도: 1, 상장사: 1, 빅테크: 1, 매크로: 1 };

// 규칙 점수 상위(그룹 앞쪽 = liveFill 점수 순) 중 '어제 주도 테마의 국내 상장사 재료' 또는 '어제 움직인 종목 재료'를 골라 AI 결과에 없으면 되살림
const MAT = /수주|공급|계약|양산|납품|진입|입성|합병|인수|증설|투자|특허|인가|허가|승인|라이선스|기술이전|기술수출|임상|3상|첫|최초|독점|협력|파트너|채택|선정|통과/;
const SOFT = /\?|기대감|가능성|주목|수혜|전망|\[칼럼|\[사설|기고|포토|인사\]|부고/;
export function keepRuleWinners(groups, out, { hot = [], top = 80, perTheme = 4, maxAdd = 10 } = {}) {
  const hotSet = new Set(hot), add = [], per = new Map();
  for (const o of out) if (hotSet.has(o.theme)) per.set(o.theme, (per.get(o.theme) || 0) + 1);
  for (const g of groups.slice(0, top)) {
    if (add.length >= maxAdd) break;
    const x = g.lead, t = x.title;
    if (SOFT.test(t) || !MAT.test(t)) continue;
    const corp = x.why === "기업" || krListed(t) || x.mv;
    if (!corp) continue;
    const th = x.sector && x.sector !== "기타" ? x.sector : sectorOf(t);
    const inHot = hotSet.has(th);
    if (!inHot && !x.mv) continue;
    if (inHot && (per.get(th) || 0) >= perTheme + 2) continue;
    if ([...out, ...add].some((o) => o.url === x.url || sameEvent(o.title, t) || similar(o.title, t) >= 0.5)) continue;
    per.set(th, (per.get(th) || 0) + 1);
    add.push({ theme: THEMES.includes(th) ? th : "미분류", title: t, url: x.url, ...(x.src ? { src: x.src } : {}), date: x.t, lane: "재료", slot: inHot ? "주도" : "상장사", ...(x.mv ? { moved: x.mv } : {}), kept: true });
  }
  return add;
}

// 버림 예시(12-18 사용자 "선별이 중요해"): 최근 사람 목록이 있는 날, 자동이 화면에 올렸지만 사람은 안 고른 기사 제목
export async function rejectExamples(date, n = 3) {
  const P = loadWin("data/premarket.js").PREMARKET || {};
  const days = Object.keys(P).filter((d) => d < date && (P[d].news || []).length >= 10).sort().slice(-n);
  const out = [];
  for (const d of days) {
    try {
      const j = await (await fetch(`https://raw.githubusercontent.com/donsan-4/stock-calendar/news-log/log/${d}.json`, { signal: AbortSignal.timeout(15000) })).json();
      const human = P[d].news.map((x) => x.title);
      for (const x of j.shown || []) if (!human.some((h) => similar(h, x.title) >= 0.4 || sameEvent(h, x.title))) out.push(x.title);
    } catch { /* 없음 */ }
  }
  return out.slice(-30);
}

// 지금 시황 키워드(12-18 사용자 "왜 이 기사를, 왜 이 키워드를 골랐나가 핵심", "키워드 위주로, 시황 위주로"):
//  지니어스G 4년 반 치를 달별로 보니 고른 기사는 그때 시장을 끌던 내러티브의 키워드를 따라감
//  (25-10 희토류·APEC·조선 / 26-03 이란·호르무즈·헬륨 / 26-06 젠슨·피지컬AI·MLCC / 26-10~11 해킹·앤트로픽·데이터센터 / 26-12 양자내성암호·휴머노이드·공급망)
//  → 최근 10일 사람이 고른 기사 제목에서 '오늘 후보 전체보다 유난히 자주 나온 낱말'을 뽑아 지금 시황 키워드로 씀(정해 둔 목록 아님, 매일 바뀜)
const KSTOP = new Set("기자 뉴스 단독 속보 종합 오늘 올해 내년 전년 대비 관련 국내 글로벌 최대 확대 추진 강화 개발 시장 기업 사업 위해 통해 이후 지난 최근 가장 위한 대한 따른 것으로 규모 억원 조원 만에".split(" "));
export const kwToks = (t) => { const out = new Set(); for (let w of String(t).replace(/\[[^\]]*\]|\([^)]*\)/g, " ").match(/[가-힣A-Za-z0-9]+/g) || []) { w = w.replace(/(은|는|이|가|을|를|의|에|에서|으로|로|와|과|도|만|까지|부터|한|된|하는)$/, ""); if (w.length >= 2 && !KSTOP.has(w) && !/^\d+$/.test(w)) out.add(w); } return out; };
export function marketKeywords(date, pool, days = 10) {
  const P = loadWin("data/premarket.js").PREMARKET || {};
  const ds = Object.keys(P).filter((d) => d < date).sort().slice(-days);
  const pc = new Map(), dayOf = new Map(); let pn = 0;
  for (const d of ds) for (const n of P[d].news || []) { pn++; for (const w of kwToks(n.title)) { pc.set(w, (pc.get(w) || 0) + 1); (dayOf.get(w) || dayOf.set(w, new Set()).get(w)).add(d); } }
  const cc = new Map(); for (const x of pool) for (const w of kwToks(x.title)) cc.set(w, (cc.get(w) || 0) + 1);
  const N = pool.length || 1;
  return [...pc].filter(([w, k]) => k >= 3 && dayOf.get(w).size >= 2)
    .map(([w, k]) => [w, (k / pn) / (((cc.get(w) || 0) + 3) / N)]).filter(([, r]) => r >= 3)
    .sort((a, b) => b[1] - a[1]).slice(0, 40).map(([w]) => w);
}

// 지니어스G 4년 반 고른 기사(12-18 사용자 "예시라는 게 지니어스G 거잖아", "얼마나 많이 줘야 하냐"):
//  비공개 자료라 GENIUS_KEY(저장소 시크릿)로 암호화해 movers-data genius/picks.enc 에 둠. 행 = [날짜, 제목, 유형, 표현]
let GEN = null;
export async function loadGenius() {
  if (GEN) return GEN;
  const k = process.env.GENIUS_KEY; if (!k) return (GEN = []);
  try {
    const b = await mdBuf("genius/picks.enc", "donsan-newspick"); if (!b) throw new Error("picks.enc 없음");
    const d = createDecipheriv("aes-256-gcm", Buffer.from(k.trim(), "base64"), b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28));
    GEN = JSON.parse(zlib.gunzipSync(Buffer.concat([d.update(b.subarray(28)), d.final()])).toString());
  } catch (e) { console.log("지니어스G 자료 못 읽음", e.message); GEN = []; }
  return GEN;
}
const noCo = (ty) => String(ty || "기타").split("+").filter((x) => x !== "회사").join("+") || "기타";
// 유형 배수: 최근 1년 지니어스G가 고른 유형 비율 ÷ 오늘 후보의 유형 비율(1보다 크면 사람이 더 자주 고르는 유형)
export function typeLift(gen, date, groups) {
  const from = new Date(Date.parse(date + "T00:00:00Z") - 365 * 864e5).toISOString().slice(0, 10);
  const g = gen.filter((r) => r[0] < date && r[0] >= from), gc = new Map(), pc = new Map(), ge = new Map(), pe = new Map();
  for (const r of g) { const t = noCo(r[2]); gc.set(t, (gc.get(t) || 0) + 1); for (const e of String(r[3] || "").split("·").filter(Boolean)) ge.set(e, (ge.get(e) || 0) + 1); }
  for (const x of groups) { const nt = newsType(x.lead.title); x.ty = nt; const t = noCo(nt.type); pc.set(t, (pc.get(t) || 0) + 1); for (const e of nt.expr) pe.set(e, (pe.get(e) || 0) + 1); }
  const G = g.length || 1, P = groups.length || 1;
  const lift = (m1, m2, k) => ((m1.get(k) || 0) + 1) / G / (((m2.get(k) || 0) + 5) / P);
  for (const x of groups) { let v = Math.log(lift(gc, pc, noCo(x.ty.type))); for (const e of x.ty.expr) v += 0.5 * Math.log(lift(ge, pe, e)); x.tl = +v.toFixed(2); }
}
// 비슷한 시황이던 과거 날: 오늘 후보 상위 제목의 낱말과 그날 지니어스G 고른 제목 낱말이 많이 겹친 날 3일
export function similarDays(gen, date, groups, mkw = [], n = 3, per = 30) {
  const T = new Map();
  for (const g of groups.slice(0, 300)) for (const w of kwToks(g.lead.title)) T.set(w, (T.get(w) || 0) + 1);
  for (const w of mkw) T.set(w, (T.get(w) || 0) + 5);
  const top = new Set([...T].sort((a, b) => b[1] - a[1]).slice(0, 150).map(([w]) => w));
  const byDay = new Map(); for (const r of gen) if (r[0] < date) (byDay.get(r[0]) || byDay.set(r[0], []).get(r[0])).push(r);
  const sc = [...byDay].map(([d, rs]) => { let s = 0; for (const r of rs) for (const w of kwToks(r[1])) if (top.has(w)) s++; return [d, s / Math.sqrt(rs.length), rs]; }).sort((a, b) => b[1] - a[1]).slice(0, n);
  return sc.map(([d, , rs]) => ({ d, titles: rs.map((r) => r[1]).slice(0, per) }));
}

// 반응 예시(12-18 사용자 "여태까지 뉴스 쌓은 게 있는데 주가 반응 있을 만한 뉴스는 니가 보면 알지 않어?"):
//  movers-data backtest/newsreact/날짜.json(우리가 올린 기사 → 그날 제목 종목 반응)에서 오늘 전 날짜만
//  움직인 기사 = 제목 종목 고가 +10%↑·대금 평소 2배↑, 반응 없던 기사 = 고가 +3% 미만·대금 1.2배 미만. 12-18 사용자 "반응이 있었다 없었다는 니가 알 수가 없을 거야" → 정답이 아니라 참고 예시로만
export async function reactionExamples(date, days = 12) {
  const up = [], dn = [];
  for (let k = 1; k <= days + 6 && up.length + dn.length < 400; k++) {
    const d = new Date(Date.parse(date + "T00:00:00Z") - k * 864e5).toISOString().slice(0, 10);
    try {
      const j = await mdJson(`backtest/newsreact/${d}.json`, "donsan-newspick");
      if (!j) continue;
      for (const x of j.news || []) for (const c of x.cos || []) {
        if (c.h >= 10 && c.amtX >= 2) up.push(`${x.title} → ${c.name} 고가 +${Math.round(c.h)}%`);
        else if (c.h < 3 && c.amtX < 1.2) dn.push(`${x.title} → ${c.name} 고가 ${c.h >= 0 ? "+" : ""}${c.h.toFixed(1)}%`);
      }
    } catch { /* 없음 */ }
  }
  return { up: [...new Set(up)].slice(0, 40), dn: [...new Set(dn)].slice(0, 30) };
}

// ctx: { date, moved:Set, hot:[테마], total, bigTotal }
// 12-18 사용자 "40건이어도 되는데 선별이 중요해" → 기본 40건, 큰 날 45건
// 회사 재료가 아니어도 시장 전체가 보는 기사(중앙은행·금리 결정, 신규 상장일)
const MARKET_MUST = /연준|FOMC|파월|ECB|BOJ|일본은행|日銀|일은|한은|한국은행|기준금리|금리 (인상|인하|동결)|국채 ?금리|증시 데뷔|상장 첫날|코스닥 상장|코스피 상장|신규 상장|공모가 확정|수요예측|일반청약/;
export async function aiPick(ranked, { date, moved = new Set(), hot = [], total = 40, bigTotal = 45, rejects = null, us = undefined } = {}) {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  const groups = clusterPool(dropStaleWraps(ranked));
  const mc = marketContext(date);
  const dow = WD[new Date(`${date}T00:00:00Z`).getUTCDay()];
  const mkw = marketKeywords(date, ranked);
  const gen = await loadGenius();
  if (gen.length) typeLift(gen, date, groups);
  const simDays = gen.length ? similarDays(gen, date, groups, mkw) : [];
  const hotAll = [...new Set([...hot, ...mc.hotThemes, ...mc.recentThemes.map((x) => x.replace(/\(\d+일\)$/, ""))])];
  // 간밤 미장의 돈·내러티브·심리(12-22 사용자): us 를 안 주면 직접 읽음, null 이면 미장 없이(되짚기 비교용)
  const flow = narrowFlow(us === undefined ? await readUsFlow(date) : us, groups.map((g) => g.lead.title));
  const ctx = `오늘은 ${date}(${dow}) 한국 장 시작 전.${dow === "일" ? " 일요일판: 주말 사이 미장·지정학·매크로와 월요일 국장에 영향 줄 재료 위주." : ""}${hotAll.length ? ` 어제 주도 테마: ${hotAll.join(", ")}.` : ""}${mc.recentThemes.length ? ` 최근 10거래일 주도 테마(주도한 날 수): ${mc.recentThemes.join(", ")}.` : ""}${mc.recentStocks.length ? ` 최근 주도 종목: ${mc.recentStocks.join(", ")}.` : ""}${mkw.length ? `\n지금 시황 키워드(최근 사람이 고른 기사에 유난히 자주 나온 낱말, 매일 바뀜): ${mkw.join(", ")}.` : ""}${moved.size ? ` 어제 돈 들어온 종목: ${[...moved].slice(0, 40).join(", ")}.` : ""}${mc.why.length ? `\n어제(${mc.day}) 국장 테마별 오른 이유(이 재료의 후속 뉴스가 오늘 기대 심리를 만든다):\n- ${mc.why.join("\n- ")}` : ""}${flowText(flow)}`;
  // 점수 상위 묶음은 1차를 건너뛰고 바로 후보로(규칙이 잘 잡는 시장 기사 등), 나머지는 Haiku가 훑음
  const ids = await screen(groups, ctx, [...mc.ex, ...simDays.flatMap((x) => x.titles.slice(0, 20))]);
  if (!ids) return null;
  // 안전장치(12-13 사용자 "진짜 중요한 걸 놓치면 안 돼"): 1차가 흔들려도 ① 규칙 점수 상위 60 ② 같은 회사·빅네임 이야기를 여러 언론이 다룬 확정 소식(주어 기준 4건↑)은 무조건 최종 후보로
  const subj = (t) => (String(t).replace(/^\[[^\]]{1,12}\]\s*/, "").match(/^['"‘“]?([^\s,…·'"’”]{2,12})[,\s]/) || [])[1] || "";
  const subjN = new Map();
  for (const g of groups) { const k = subj(g.lead.title); if (k) subjN.set(k, (subjN.get(k) || 0) + g.n); }
  const FACT = /완료|체결|출시|공개|선정|수주|계약|인수|합병|투자|확보|승인|허가|양산|공급|착공|발표|돌파|급등|급락|폭등|폭락|(시장|매출|규모)[^…]{0,12}\d[\d,.]*\s?(조|억|달러)/;
  const must = groups.map((g, i) => [g, i]).filter(([g]) => subjN.get(subj(g.lead.title)) >= 4 && FACT.test(g.lead.title) && !/\?|기대감|가능성/.test(g.lead.title)).map(([, i]) => i);
  const seenSubj = new Map(), mustOne = must.filter((i) => { const k = subj(groups[i].lead.title); const c = seenSubj.get(k) || 0; if (c >= 6) return false; seenSubj.set(k, c + 1); return true; });
  // 최종 후보: 규칙 상위 60 + 확정 소식 + 1차 a등급 전부 + b등급은 규칙 점수 순으로 채워 많아야 SHORT_MAX개(예전엔 1,300개라 최종 모델이 n 많은 것만 봄)
  const SHORT_MAX = 420;
  const base = [...new Set([...groups.slice(0, 60).map((_, i) => i), ...mustOne, ...[...ids].filter(([, g]) => g === 2).map(([i]) => i)])];
  // 시황 키워드가 든 묶음은 1차 등급이 없어도 최종 후보로(키워드 수 많은 순 최대 120)
  const kwSet = new Set(mkw);
  const kwIdx = groups.map((g, i) => [i, [...kwToks(g.lead.title)].filter((w) => kwSet.has(w)).length]).filter(([i, k]) => k >= 1 && !base.includes(i)).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 120).map(([i]) => i);
  base.push(...kwIdx);
  // 사람이 4년 반 동안 후보보다 유난히 자주 고른 유형(배수 큰 순) 최대 120
  if (gen.length) base.push(...groups.map((g, i) => [i, g.tl || 0]).filter(([i, v]) => v >= 1 && !base.includes(i)).sort((a, b) => b[1] - a[1]).slice(0, 120).map(([i]) => i));
  // 시장 기사 지키기(12-18 혼마 목록: BOJ 금리 7,252위·다비오 상장일 4,365위로 규칙 점수가 회사 재료 위주라 묻힘) → 중앙은행·금리·신규 상장일 기사 묶음은 최종 후보로(묶음 큰 순 40)
  base.push(...groups.map((g, i) => [i, g]).filter(([i, g]) => !base.includes(i) && MARKET_MUST.test(g.lead.title)).sort((a, b) => (b[1].n || 1) - (a[1].n || 1)).slice(0, 40).map(([i]) => i));
  // 간밤 미장 흐름과 이어지는 묶음은 1차 등급이 없어도 최종 후보로(흐름마다 규칙 점수 순 최대 40, 12-22: '자동차주 순환매 랠리' 기사가 1차에서 버려짐)
  const usOf = new Map();
  if (flow) groups.forEach((g, i) => { const k = flowOf(g.lead.title, flow); if (k >= 0) usOf.set(i, k); });
  for (let k = 0; k < (flow?.flows.length || 0); k++) base.push(...[...usOf].filter(([i, v]) => v === k && !base.includes(i)).slice(0, 40).map(([i]) => i));
  const rest = [...ids].filter(([i, g]) => g === 1 && !base.includes(i)).map(([i]) => i).sort((a, b) => a - b);
  const shortIdx = [...base, ...rest].slice(0, Math.max(SHORT_MAX, base.length));
  const grade = (i) => ids.get(i) || (i < 60 || mustOne.includes(i) ? 1 : 0);
  // n = 후보 전체에서 같은 소식을 다룬 기사 수(제목 비슷한 정도로 셈, 약 10초). 많이 다뤄진 소식일수록 시장이 보고 있다는 뜻
  const cover = (t) => { let c = 0; for (const x of ranked) if (similar(t, x.title) >= 0.35) c++; return c; };
  // 처음 나온 소식인가: 같은 소식이 이번 실행보다 30시간 넘게 앞서 이미 나왔으면 rep:1(반복)
  const newest = Math.max(...ranked.map((x) => Date.parse(x.t + ":00+09:00")).filter(Number.isFinite));
  const old = ranked.filter((x) => newest - Date.parse(x.t + ":00+09:00") > 30 * 3600e3);
  const rep = (t) => old.some((x) => x.title !== t && similar(x.title, t) >= 0.45) ? { rep: 1 } : {};
  const short = shortIdx.map((i) => ({ i, g: grade(i), ...rep(groups[i].lead.title), t: groups[i].lead.t.slice(5, 16), title: groups[i].lead.title, src: groups[i].lead.src || "", n: cover(groups[i].lead.title), ...(groups[i].ty ? { ty: noCo(groups[i].ty.type), tl: groups[i].tl } : {}), sector: groups[i].lead.sector, ...(usOf.has(i) ? { us: usOf.get(i) + 1 } : {}), ...(groups[i].lead.mv ? { mv: groups[i].lead.mv } : {}) }));
  short.sort((a, b) => b.g - a.g || b.n - a.n);
  const sys = `너는 한국 주식 단타 트레이더다. 장 시작 전 '당일뉴스' 목록을 최종으로 고른다. ${ctx}
${RULES}
- 자리 종류(12-18 사용자 "이게 진짜 중요하다고", 단 "퍼센티지를 니가 매기지 말고"): 기본 ${total}건을 아래 네 종류로 채우되 몇 건씩인지는 정하지 않는다. 그날 시황이 어디에 쏠렸는지에 따라 정한다. 칸마다 slot 으로 표시:
  1) slot "주도": 어제 돈이 몰린 주도 테마(${hotAll.join(", ") || "어제 주도 테마"})의 공급망·수주·후속 기사. 테마마다 여러 건, 상장사 이름이 제목 앞에 오는 구체적 재료 우선
  2) slot "상장사": 그 밖의 국내 작은 상장사 첫 공급·양산·수주·공급망 진입·인가·합병·임상
  3) slot "빅테크": 美 빅테크·반도체(엔비디아·마이크론·애플·스페이스X·필라델피아 반도체지수·삼성/하이닉스 대형 투자)
  4) slot "매크로": 뉴욕증시·금리·환율·유가·지정학·美 대통령 경제 발언·관세·수급 이벤트
  상장사 재료(1·2칸)는 다 넣을 수 없으니 세 기준으로 거른다(12-18 사용자): ① 최근 주도 테마(위 '최근 10거래일 주도 테마'·'최근 주도 종목')와 이어지는가 ② 회사 크기 대비 재료 크기(작은 회사의 첫 공급·양산·대형 수주·글로벌 공급망 진입은 O, 대형주의 흔한 계약·작은 금액은 X) ③ 처음 나온 소식인가(rep:1 = 30시간 전에 이미 나온 소식이면 새 사실이 없는 한 X, 홍보·포부 기사 X). ②·③은 꼭 통과, ①은 이어지면 우선(최근 주도 테마가 아니어도 ②가 크면 넣음).
  한 칸이 모자라면 다른 칸으로 채우되, 홍보성·추측 기사로 자리를 채우지 않는다(차라리 적게). 그날 시장 전체를 흔드는 큰 이슈가 있으면 big:true 로 ${bigTotal}건까지.
- 목록은 g(1차 등급, 2=꼭 볼 것) 높은 순, 같은 등급 안에서 n(같은 소식을 다룬 기사 수) 많은 순. n이 적어도 g=2거나 맥락상 중요한 기사(밤사이 후속 발언·수급 이벤트·금리)는 넣을 것. 여러 언론이 크게 다룬 확정 사실(빅테크 신제품 출시, 대기업 투자·인수 완료, 대형 계약·수주)은 관련 테마 전체를 움직이므로 반드시 넣을 것. 놓치면 안 되는 게 1순위, 잡기사를 빼는 게 2순위.
- 같은 소식(같은 회사·같은 사건)은 한 건만, 제목이 가장 구체적인 것으로.
- ★ 이미 터진 큰 사건(n 큰 소식: 미장 급등, 해킹 사고, 큰 투자 발표 등)은 사건 하나당 1~2건만. 같은 사건을 다른 각도(속보·후속·당국 대응·특징주·해설)로 여러 건 넣지 않는다. 시장·정책 '설명' 기사(수급 해설, 기금 운용, 외국인 매도 집계)도 꼭 필요한 것만.
- ★ 남는 자리는 사람이 끌리는 '씨앗'으로 채운다(12-18 사람 목록 vs AI 비교에서 찾은 차이): 아직 덜 알려졌는데 지금 시황 키워드에서 다음으로 번질 것 같은 낯선 연결(빅테크·큰 사건이 국내 다른 업종·회사로 이어지는 고리), 작은 회사가 처음 보여 주는 재료(첫 기술 검증·국내 최초 인가·특허·글로벌 업체 공급·새 사업 진입). n이 작아도(1~3건) 이런 기사가 먼저다. 기대감은 '이미 아는 것'이 아니라 '남보다 먼저 보는 연결'에서 생긴다.
${flow ? `- ★ 간밤 미장을 먼저 읽고 고른다(12-22 사용자 "뉴스를 추릴 때 미장 내러티브, 센티를 반영해"). 트레이더는 이렇게 생각한다: 미장에서 돈이 어디로 갔나 → 그 돈이 국장 어느 테마·종목으로 이어지나 → 어제 국장에서 이미 강했던 곳이면 관성이 붙나, 아직 안 움직인 부품·공급망으로 번지나.
  위 '돈이 간 곳'마다 ① 미장에서 무슨 일이 있었는지 알려 주는 기사(美 특징주·섹터 랠리) ② 그 흐름을 이어받을 국내 테마·상장사 기사를 후보에서 찾아 앞세운다. us 숫자 = 그 흐름 번호(낱말로 찾은 것이라 관계없는 기사도 섞여 있으니 제목을 보고 판단).
  흐름과 이어져도 홍보·행사·생활 기사는 넣지 않는다. 맞는 기사가 없으면 억지로 채우지 않는다. 돈이 빠진 곳은 그 이유를 알려 주는 기사 위주로, 심리가 겁내는 쪽이면 금리·위험 기사를 앞에 둔다.
` : ""}- 순서는 중요한 것부터. items 는 ${total + 20}건까지 중요한 순으로 내도 된다(같은 사건이 겹치면 뒤에서 잘라 씀).
- theme 은 다음 중 하나: ${THEMES.join(", ")}. 지금 시장이 그 종목을 사고파는 테마로(업종이 아니라). 회사 이름이 아니라 기사 내용으로(예: 포스코퓨처엠 음극재 공급 = 2차전지·전기차, 철강·화학 아님). 현대차그룹은 지금 시장이 로봇으로 사는 종목: 아틀라스·보스턴다이나믹스·CES·주가 랠리 기사는 로봇, 판매·관세·수소차처럼 차 자체 얘기만 자동차.
- tg: 텔레그램 채널 '장전 핵심 뉴스'에 보낼 가장 중요한 7~8건이면 true.
- ty = 기사 유형(빅테크+실적, 삼성·하이닉스+M&A·지분 등), tl = 그 유형을 사람(지니어스G 4년 반)이 후보보다 얼마나 더 자주 골랐나(로그, 클수록 더 자주). 참고 신호.
${simDays.length ? `- ★ 오늘과 시황이 비슷했던 과거 날, 지니어스G(4년 반 매일 장전뉴스를 고른 트레이더)가 실제로 고른 기사 제목. 이 사람이 비슷한 시황에서 무엇에 끌렸는지 보고 오늘 후보에서 같은 결을 고른다:\n${simDays.map((x) => `  [${x.d}]\n  ${x.titles.join("\n  ")}`).join("\n")}\n` : ""}${mc.ex.length ? `- 참고: 사람 트레이더가 최근 실제로 고른 기사 제목(이런 결의 기사를 고름):\n  ${mc.ex.join("\n  ")}\n` : ""}결과는 JSON 하나만: {"big":false,"items":[{"i":번호,"slot":"주도"|"상장사"|"빅테크"|"매크로","lane":"시장"|"재료","theme":"테마","tg":true|false}]}`;
  const rej = rejects || await rejectExamples(date);
  const rx = await reactionExamples(date);
  const sys2 = sys.replace("결과는 JSON 하나만:", `${rej.length ? `- 참고: 자동이 올렸지만 사람 트레이더가 고르지 않은 기사 제목(이런 결은 뺌):\n  ${rej.join("\n  ")}\n` : ""}${rx.up.length ? `- 참고만(시장 상황 따라 다름): 우리 기록에서 그날 제목 종목이 크게 움직인 기사:\n  ${rx.up.join("\n  ")}\n` : ""}${rx.dn.length ? `- 참고만(반응 없었다고 무조건 뺄 기사는 아님, 혹하는지가 기준): 우리 기록에서 제목 종목이 반응 없던 기사:\n  ${rx.dn.join("\n  ")}\n` : ""}결과는 JSON 하나만:`);
  const r = await askJson("당일뉴스 최종", sys2, JSON.stringify(short), 12000);
  if (!r?.items?.length) return null;
  const limit = r.big ? bigTotal : total, out = [], seen = new Set();
  const slotN = {};
  for (const it of r.items) {
    const g = groups[it.i];
    const sl = SLOT[it.slot] ? it.slot : (it.lane === "시장" ? "매크로" : "상장사");
    if (!g || !shortIdx.includes(it.i) || seen.has(it.i) || out.length >= limit) continue;
    if (out.some((o) => sameEvent(o.title, g.lead.title) || similar(o.title, g.lead.title) >= 0.55)) continue;
    // 같은 사건 다른 각도는 2건까지(12-18: 보안 해킹 7건·미장 급등 속보 5건이 자리를 먹음)
    if (out.filter((o) => similar(o.title, g.lead.title) >= 0.25 || sameDeal(o.title, g.lead.title)).length >= 2) continue;
    seen.add(it.i);
    const x = g.lead;
    let th = THEMES.includes(it.theme) ? it.theme : (x.sector === "기타" ? "미분류" : x.sector);
    // 회사 이름만 보고 업종으로 보내지 않게: AI가 철강·화학이라 해도 제목 낱말이 다른 테마(배터리·음극재 등)면 그쪽
    //  (12-19 '포스코퓨처엠 음극재 4209억 공급'이 철강·화학으로 감, 사용자 "이건 2차전지 아니냐")
    if (th === "철강·화학" && x.sector && x.sector !== "기타" && x.sector !== "철강·화학" && THEMES.includes(x.sector)) th = x.sector;
    th = marketTheme(x.title, th);   // 현대차 아틀라스 기사가 자동차로 가던 일(12-27)
    slotN[sl] = (slotN[sl] || 0) + 1;
    out.push({ theme: th, title: x.title, url: x.url, ...(x.src ? { src: x.src } : {}), date: x.t, lane: it.lane === "시장" ? "시장" : "재료", slot: sl, ...(x.mv ? { moved: x.mv } : {}), ...(it.tg ? { tg: true } : {}) });
  }
  if (out.length < 10) return null;
  // 지키기(12-18): 규칙 점수 상위인 '어제 주도 테마의 상장사 재료'를 AI가 버리면 되살림.
  //  12-18 사용자 목록 44건 중 7건(한국피아이엠 1위·하나에어로 2위·자화전자 7위·삼기 16위·윈스테크넷 43위 등)이 규칙 50위 안이었는데 최종에서 빠졌고,
  //  그날 장중 돈은 바로 그 로봇·보안으로 감(자화전자 +10%, 윈스테크넷 고가 +16%)
  const added = keepRuleWinners(groups, out, { hot: hotAll });
  const cap = Math.max(limit, Math.min(bigTotal + 8, out.length + added.length));
  for (const x of added) {
    if (out.length >= cap) {
      // 자리가 없으면 맨 뒤(덜 중요)의 재료 칸 기사 중 지킬 대상이 아닌 것부터 뺌
      let k = -1; for (let j = out.length - 1; j >= 0; j--) if (out[j].lane !== "시장" && !out[j].kept && !out[j].moved) { k = j; break; }
      if (k < 0) break;
      out.splice(k, 1);
    }
    out.push(x);
  }
  if (added.length) console.log(`[당일뉴스 지키기] 규칙 상위 주도 테마 재료 ${added.length}건 되살림: ${added.map((x) => x.title.slice(0, 18)).join(" / ")}`);
  console.log(`[당일뉴스 최종] 후보 묶음 ${groups.length}개 → 1차 ${shortIdx.length}개 → 최종 ${out.length}건${r.big ? " (큰 이슈 날)" : ""}, 텔방 ${out.filter((x) => x.tg).length}건`);
  return { news: out, big: !!r.big || out.length > total, shortlist: short.length, groups: groups.length, short, a: short.filter((x) => x.g === 2).length, ...(flow ? { us: flow } : {}) };
}

// 시험: node tools/newspick.mjs --dry [YYYY-MM-DDTHH:MM] — 지금 실시간 기록으로 고르기만 하고 출력(아무것도 안 올림)
if (import.meta.url === `file://${process.argv[1]}` && process.argv[2] === "--dry") {
  const now = process.argv[3] ? Date.parse(process.argv[3] + ":00+09:00") : Date.now();
  const date = new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
  const st = await (await fetch("https://raw.githubusercontent.com/donsan-4/stock-calendar/disclosure-data/tgnews.json")).json();
  listed(st.listed);
  const lead = leadWords(date), moved = await movedNames(date);
  const f = liveFill(st, now, { lead, moved });
  console.log(`규칙: 후보 ${f.pool}건 → ${f.news.length}건`);
  const ai = await aiPick(f.ranked, { date, moved, hot: lead?.hot || [] });
  if (!ai) { console.log("Claude 선별 실패"); process.exit(1); }
  if (process.env.DEBUG_RE) { const re = new RegExp(process.env.DEBUG_RE); const seen = new Set(); for (const x of f.ranked) if (re.test(x.title) && !seen.has(x.title)) { seen.add(x.title); const y = ai.short.find((z) => z.title === x.title); console.log("후보:", y ? `최종후보 g${y.g}` : "1차 탈락", ai.news.some((z) => z.title === x.title) ? "→ 화면 ✅" : "", x.t, x.title); } }
  for (const x of ai.news) console.log(`${x.tg ? "📢" : "  "} ${x.lane} | ${x.theme} | ${x.date} | ${x.title}`);
}
