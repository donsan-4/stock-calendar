// 당일뉴스 최종 선별을 Claude가 함 (2026-12-13 사용자 "중요한 걸 빼고 안 중요한 걸 넣으면 되냐 … 바꿔")
//  계기: 12-13 일요일판에서 규칙 점수가 '포스코홀딩스 호주 리튬광산 투자 완료'(후보 2,027위)·'오픈AI GPT-6.3 아스트라'(150위)를 빼고
//        잡기사·연예 기사를 넣음. 규칙은 후보를 넓게 모으는 데만 쓰고, 마지막 30건(큰 이슈 날 40건)은 Claude가 고름
//  흐름: ① 실시간 기록 후보(liveFill ranked, 정치·잡기사 뺀 것)를 같은 소식끼리 묶음
//        ② 빠른 모델(Haiku)이 묶음 400개씩 훑어 '고를 만한 것'만 추림
//        ③ 좋은 모델(Sonnet)이 추린 것 중 최종 30건 + 텔방 장전 묶음 7~8건을 고름
//  실패(키 없음·하루 상한·오류)면 null → 호출한 쪽은 지금 규칙 결과(liveFill)를 그대로 씀
import { askJson } from "./claude.mjs";
import { similar, movedNames } from "./autonews.mjs";
import { sameEvent, sameDeal, liveFill, leadWords, listed } from "./tgnews.mjs";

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

const RULES = `기준은 하나: "이 뉴스가 한국 증시(코스피·코스닥)의 어느 종목·테마 주가를 움직일 수 있나". 트레이더가 장 시작 전에 꼭 알아야 할 뉴스만.
- 시장 칸: 뉴욕증시 마감·美 특징주·필라델피아 반도체지수, 美 금리·연준, 유가·원자재, 환율·관세·수출통제, 지정학(전쟁·휴전·제재·중동·북한 도발·셧다운). 매크로를 움직이는 지정학 속보는 꼭 넣음.
- 재료 칸: 상장사 단위 재료(수주·공급계약·첫 공급·양산·인수합병·지분 투자 완료·임상·허가·기술이전·자사주), 빅테크 큰 소식(엔비디아·오픈AI·앤트로픽·테슬라 신제품·출시·실적)과 그 수혜 테마, 정부 돈 정책(증안펀드·밸류업·세액공제). 어제 돈이 들어온 종목(mv 표시)의 새 재료는 우선. 작은 상장사의 의미 있는 첫 공급·채택은 큰 회사의 흔한 소식보다 우선.
- 뺌: 정치(정당·선거·인사청문), 사건사고, 연예·스포츠, 재벌가 가십, 지자체 예산·행사, 분양 홍보, 소비자 상품 홍보, 수상·시상, 칼럼, 기자 추측('수혜 기대', '주목'), 해외 비상장·소형사 소식처럼 한국 종목과 이어지지 않는 것.
- 시장 심리를 움직이는 큰 그림도 넣음: 가트너·IDC·골드만삭스 같은 곳의 시장 규모 전망(예: 로봇 시장 71조원). 사람들은 '전망' 숫자에 꽂히므로 테마 심리를 움직임, 빅테크 수장·정부의 방향 발언. 특히 어제 주도테마 관련이면 우선. 작은 증권사 종목 추천·기자 추측은 뺌.
- 시각보다 중요도가 우선. 며칠 전 기사라도 아직 장에서 소화되지 않은 굵직한 재료면 넣음. 같은 소식은 하나만.`;

// ② 빠른 훑기: 묶음 대표 제목 목록 → 고를 만한 id
async function screen(groups, ctx) {
  const CH = 400, picked = new Set();
  const jobs = [];
  for (let k = 0; k < groups.length; k += CH) {
    const part = groups.slice(k, k + CH).map((g, j) => ({ i: k + j, t: g.lead.t.slice(5, 16), title: g.lead.title, n: g.n, ...(g.lead.mv ? { mv: g.lead.mv } : {}) }));
    const sys = `너는 한국 주식 단타 트레이더의 장전 뉴스 1차 선별 담당이다. ${ctx}\n${RULES}\n주어진 목록에서 최종 후보로 올릴 만한 기사만 고른다(목록의 약 10% 이내, 많아도 45개). 애매하면 넣는다(최종 선별은 다음 단계). n은 같은 소식 기사 수. 결과는 JSON 하나만: {"ids":[번호,...]}`;
    jobs.push(askJson("당일뉴스 1차", sys, JSON.stringify(part), 12000));
  }
  const res = await Promise.all(jobs);
  if (res.every((r) => !r)) return null;
  for (const r of res) for (const i of r?.ids || []) if (groups[i]) picked.add(i);
  return [...picked];
}

// ctx: { date, moved:Set, hot:[테마], total, bigTotal }
export async function aiPick(ranked, { date, moved = new Set(), hot = [], total = 30, bigTotal = 40 } = {}) {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  const groups = clusterPool(ranked);
  const dow = WD[new Date(`${date}T00:00:00Z`).getUTCDay()];
  const ctx = `오늘은 ${date}(${dow}) 한국 장 시작 전.${dow === "일" ? " 일요일판: 주말 사이 미장·지정학·매크로와 월요일 국장에 영향 줄 재료 위주." : ""}${hot.length ? ` 어제 주도테마: ${hot.join(", ")}.` : ""}${moved.size ? ` 어제 돈 들어온 종목: ${[...moved].slice(0, 40).join(", ")}.` : ""}`;
  // 점수 상위 묶음은 1차를 건너뛰고 바로 후보로(규칙이 잘 잡는 시장 기사 등), 나머지는 Haiku가 훑음
  const ids = await screen(groups, ctx);
  if (!ids) return null;
  // 안전장치(12-13 사용자 "진짜 중요한 걸 놓치면 안 돼"): 1차가 흔들려도 ① 규칙 점수 상위 60 ② 같은 회사·빅네임 이야기를 여러 언론이 다룬 확정 소식(주어 기준 4건↑)은 무조건 최종 후보로
  const subj = (t) => (String(t).replace(/^\[[^\]]{1,12}\]\s*/, "").match(/^['"‘“]?([^\s,…·'"’”]{2,12})[,\s]/) || [])[1] || "";
  const subjN = new Map();
  for (const g of groups) { const k = subj(g.lead.title); if (k) subjN.set(k, (subjN.get(k) || 0) + g.n); }
  const FACT = /완료|체결|출시|공개|선정|수주|계약|인수|합병|투자|확보|승인|허가|양산|공급|착공|발표|돌파|급등|급락|폭등|폭락|(시장|매출|규모)[^…]{0,12}\d[\d,.]*\s?(조|억|달러)/;
  const must = groups.map((g, i) => [g, i]).filter(([g]) => subjN.get(subj(g.lead.title)) >= 4 && FACT.test(g.lead.title) && !/\?|기대|전망|가능성/.test(g.lead.title)).map(([, i]) => i);
  const seenSubj = new Map(), mustOne = must.filter((i) => { const k = subj(groups[i].lead.title); const c = seenSubj.get(k) || 0; if (c >= 6) return false; seenSubj.set(k, c + 1); return true; });
  const shortIdx = [...new Set([...groups.slice(0, 60).map((_, i) => i), ...mustOne, ...ids])];
  // n = 후보 전체에서 같은 소식을 다룬 기사 수(제목 비슷한 정도로 셈, 약 10초). 많이 다뤄진 소식일수록 시장이 보고 있다는 뜻
  const cover = (t) => { let c = 0; for (const x of ranked) if (similar(t, x.title) >= 0.35) c++; return c; };
  const short = shortIdx.map((i) => ({ i, t: groups[i].lead.t.slice(5, 16), title: groups[i].lead.title, src: groups[i].lead.src || "", n: cover(groups[i].lead.title), sector: groups[i].lead.sector, ...(groups[i].lead.mv ? { mv: groups[i].lead.mv } : {}) }));
  short.sort((a, b) => b.n - a.n);
  const sys = `너는 한국 주식 단타 트레이더다. 장 시작 전 '당일뉴스' 목록을 최종으로 고른다. ${ctx}
${RULES}
- 기본 ${total}건: 시장 칸 약 10건 + 재료 칸 약 20건. 그날 시장 전체를 흔드는 큰 이슈가 있으면 big:true 로 ${bigTotal}건까지.
- 목록은 n(같은 소식을 다룬 기사 수) 많은 순. 여러 언론이 크게 다룬 확정 사실(빅테크 신제품 출시, 대기업 투자·인수 완료, 대형 계약·수주)은 관련 테마 전체를 움직이므로 반드시 넣을 것. 놓치면 안 되는 게 1순위, 잡기사를 빼는 게 2순위.
- 같은 소식(같은 회사·같은 사건)은 한 건만, 제목이 가장 구체적인 것으로.
- 순서는 중요한 것부터.
- theme 은 다음 중 하나: ${THEMES.join(", ")}. 지금 시장이 그 종목을 사고파는 테마로(업종이 아니라).
- tg: 텔레그램 채널 '장전 핵심 뉴스'에 보낼 가장 중요한 7~8건이면 true.
결과는 JSON 하나만: {"big":false,"items":[{"i":번호,"lane":"시장"|"재료","theme":"테마","tg":true|false}]}`;
  const r = await askJson("당일뉴스 최종", sys, JSON.stringify(short), 10000);
  if (!r?.items?.length) return null;
  const limit = r.big ? bigTotal : total, out = [], seen = new Set();
  for (const it of r.items) {
    const g = groups[it.i];
    if (!g || !shortIdx.includes(it.i) || seen.has(it.i) || out.length >= limit) continue;
    if (out.some((o) => sameEvent(o.title, g.lead.title) || similar(o.title, g.lead.title) >= 0.55)) continue;
    seen.add(it.i);
    const x = g.lead, th = THEMES.includes(it.theme) ? it.theme : (x.sector === "기타" ? "미분류" : x.sector);
    out.push({ theme: th, title: x.title, url: x.url, ...(x.src ? { src: x.src } : {}), date: x.t, lane: it.lane === "시장" ? "시장" : "재료", ...(x.mv ? { moved: x.mv } : {}), ...(it.tg ? { tg: true } : {}) });
  }
  if (out.length < 10) return null;
  console.log(`[당일뉴스 최종] 후보 묶음 ${groups.length}개 → 1차 ${shortIdx.length}개 → 최종 ${out.length}건${r.big ? " (큰 이슈 날)" : ""}, 텔방 ${out.filter((x) => x.tg).length}건`);
  return { news: out, big: !!r.big, shortlist: short.length, groups: groups.length, short };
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
  if (process.env.DEBUG_RE) { const re = new RegExp(process.env.DEBUG_RE); for (const x of f.ranked) if (re.test(x.title)) console.log("후보:", ai.short.some((y) => y.title === x.title) ? "1차 통과" : "1차 탈락", x.title); }
  for (const x of ai.news) console.log(`${x.tg ? "📢" : "  "} ${x.lane} | ${x.theme} | ${x.date} | ${x.title}`);
}
