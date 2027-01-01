/* 돈산 텔레그램 채널(@donsan4)에 08:30 '장전 핵심 뉴스' 묶음을 보냅니다.
 *
 *   TELEGRAM_BOT_TOKEN=... TELEGRAM_CHAT=@donsan4 node tools/tgnews.mjs <news-log 폴더>
 *   node tools/tgnews.mjs --dry <log json 파일>   (보내지 않고 고른 결과·메시지만 출력)
 *
 * autonews.yml 의 07:40 수집 직후 실행(넥스트 프리마켓 08:00 전). 재료는 tools/autonews.mjs 가 남긴 news-log 후보(테마별 상위 10묶음).
 * 고르는 기준 = 텔레그램 채널 5곳 분석(스톡메신저·급등일보 등)에서 뽑은 로직:
 *  · 빅네임(엔비디아·애플·스페이스X·앤트로픽 등) + 거래 동사(공급·수주·계약·납품·협업·투자) → 최우선
 *  · [단독] 가산, [속보] 소폭 가산, 제목에 금액(억·조·달러) 가산, 재료 유형(수주·투자·M&A) 가산, 여러 언론사가 다룰수록 가산
 *  · 해킹·유출·구속·적발 같은 사건 기사는 감점
 *  · 특징주·급등·상한가·마감 시황처럼 '주가가 움직인 뒤 쓴 기사'는 제외
 *  · 시장 전체 뉴스(증시·금리·환율·관세·지정학)는 합쳐 최대 2건, 테마당 최대 2건, 전체 7건
 *
 *   node tools/tgnews.mjs --live <새 상태 json> [이전 상태 json]   (실시간 속보: 네이버 최신 기사 → 기준 넘는 것만 바로 전송)
 *   node tools/tgnews.mjs --live-dry                                  (보내지 않고 지금 기준에 걸리는 기사만 출력)
 * 실시간은 .github/workflows/disclosure.yml 의 1분 루프에서 평일 07~20시에 돌고, 상태(보낸 기사)는 disclosure-data 브랜치 tgnews.json.
 *   검색어(당일뉴스 테마 검색어 + 거래·사건 낱말 + 빅네임)를 6조로 나눠 1분마다 한 조씩 조회.
 *   기준은 FastStockNews 최근 글 200개(시장 관련 159건 중 155건)·스톡메신저 제목 있는 글 62건 중 57건을 잡도록 맞춤(liveWorthy):
 *   빅네임 / 증시 정책 / 해외 증시 / 인수·매각·경영권·금액 있는 거래 / 회사가 주어인 사업 소식 / [단독]·[속보] / 테마+사건.
 *   정치·사건사고·행사·특징주는 제외. 모든 속보에 [테마·섹터]를 붙임(당일뉴스 테마 → 일반 업종 → 기타).
 *   TG_LIVE_SEND=1 이 아니면 보내지 않고 '보냈을 기사'만 기록(시험 운영).
 * 보내는 것: 기사 제목·언론사·원문 링크뿐(본문·요약 없음). 신선·연속·확장 라벨은 앱 전용이라 넣지 않음.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { similar, outletOf, companiesOf, THEMES } from "./autonews.mjs";
import { turnCand, judgeTurns, turnRule } from "./tgturn.mjs";

const TOTAL = 7, PER_THEME = 2, MARKET_MAX = 2;
const MARKET_THEMES = new Set(["증시·정책", "금리·환율", "관세·통상", "지정학·유가"]);
const BIG = /버핏|머스크|젠슨 ?황|손정의|올트먼|엔비디아|NVIDIA|애플|테슬라|스페이스X|스페이스엑스|앤트로픽|오픈AI|OpenAI|구글|알파벳|마이크로소프트|MS|아마존|메타|브로드컴|TSMC|마이크론|AMD|퀄컴|록히드|보잉|웨이모|삼성전자|SK하이닉스|하이닉스|현대차|LG에너지|빅테크|美 국방부|미 국방부|나토|NATO/;
const DEAL = /공급|수주|계약|납품|협업|협력|파트너|투자 유치|투자|공동 ?개발|채택|선정|인수|합병|지분|MOU|양해각서|독점|승인|허가|기술이전|기술수출/;
const MONEY = /\d[\d,.]*\s?(억|조|만 ?달러|억 ?달러|달러)/;
const NOISE = /해킹|유출|구속|적발|압수수색|기소|검찰|소송|사기|횡령|시세조종|사고|화재|사망/;
const REACTION = /특징주|급등|급락|상한가|하한가|강세|약세|들썩|훨훨|폭등|폭락|신고가|장중|마감|장종료|장 ?초반|주가 \d+(\.\d+)?%|\d+(\.\d+)?%\s?(상승|하락|올라|내려)|오른 \d|내린 \d|\(\d보\)/;
const OVERSEAS = /뉴욕증시|美증시|美 증시|미 증시|미국 증시|미국 특징주|美 특징주|월가|애크먼|나스닥|다우|S&P|서학개미|\(외신\)|필라델피아 ?반도체|반도체지수|美 ?AI주|퀀티넘|아이온큐|리게티/;

export function score(c) {
  let s = Math.log2(1 + (c.outlets || 1));
  if (c.exclusive) s += 3;
  if (c.breaking) s += 1;
  const big = BIG.test(c.title), deal = DEAL.test(c.title);
  if (big && deal) s += 5; else if (deal) s += 1.5; else if (big) s += 1;
  if (MONEY.test(c.title)) s += 2;
  if ((c.material || []).some((m) => /납품|수주|투자|증설|M&A|지분/.test(m))) s += 2;
  if ((c.companies || []).length) s += 1;
  if (NOISE.test(c.title)) s -= 4;   // 사건·사고·수사 기사는 재료가 아님
  return s;
}

// opts: 텔레그램 묶음은 기본(7건·테마당 2·시장 2), 앱 당일뉴스 자동 선별은 tools/autonews.mjs 가 15건·테마당 3·시장 3 으로 씀
// 돈 기준(2026-12-03 점검): 직전 거래일 주도섹터(거래대금으로 고른 것)·특징테마 종목이 나오는 기사에 가산.
// 예) 12/2 전선·전력 대원전선 2,988억 → 12/3 아침 묶음에 전선·전력 기사가 하나도 없던 문제
export function leadWords(date, file = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "data/leaders.js")) {
  const w = {};
  try { new Function("window", fs.readFileSync(file, "utf8"))(w); } catch { return { strong: [], weak: [] }; }
  const day = Object.keys(w.LEADERS || {}).filter((d) => d < date).sort().pop();
  const L = day ? w.LEADERS[day] : null;
  if (!L) return { strong: [], weak: [] };
  const strong = new Set(), weak = new Set();
  for (const s of L.sectors || []) {
    for (const x of s.name.split(/[\/·]/)) if (x.trim().length >= 2) strong.add(x.trim());
    for (const st of s.stocks || []) strong.add(st.name);
  }
  for (const t of L.themes || []) for (const st of t.stocks || []) if (!strong.has(st.name)) weak.add(st.name);
  // 어제 돈 몰린 주도섹터 → 당일뉴스 테마 이름(양자암호/보안 → 양자·보안). 트레이더는 이 테마를 깊게 봄(2026-12-09)
  const hot = [...new Set((L.sectors || []).map((s) => sectorOf(s.name)).filter((x) => x !== "기타"))];
  return { day, strong: [...strong], weak: [...weak], hot };
}
// 같은 두 주인공(테슬라·스페이스X, CJ·중앙일보, 비트코인)이 겹치면 같은 이야기로 봄(2026-12-04 합병說 3번·CJ 인사 2번)
const NAMES = (t) => new Set([...(t.match(BIG_G) || []), ...companiesOf(t), subjectOf(t)].filter(Boolean).map((x) => x.replace(/\s/g, "")));
const BIG_G = new RegExp(BIG.source, "g");
const sameTopic = (a, b) => { const A = NAMES(a), B = NAMES(b); let n = 0; for (const x of B) if (A.has(x)) n++; return n >= 2 || (A.size === 1 && B.size === 1 && [...A][0] === [...B][0] && similar(a, b) >= 0.3); };
// 같은 금액(1조·254억 등)과 같은 핵심 낱말(LNG선·수주 등)을 함께 쓰면 같은 거래로 봄
const amtOf = (t) => (t.match(/\d[\d,.]*\s?(조|억 ?달러|억|만 ?달러)/g) || []).map((x) => x.replace(/[\s,]/g, ""));
export const sameDeal = (a, b) => {
  const A = amtOf(a), B = amtOf(b);
  if (!A.some((x) => B.includes(x))) return false;
  const w = (t) => new Set(t.match(/[가-힣A-Z]{2,}/g) || []);
  const wa = w(a); let n = 0;
  for (const x of w(b)) if (wa.has(x) && !/규모|억|조원/.test(x)) n++;
  return n >= 2;
};
export function pick(log, { total = TOTAL, perTheme: PER = PER_THEME, marketMax = MARKET_MAX, lead = null } = {}) {
  const all = [];
  for (const t of log.themes || []) for (const c of t.candidates || []) {
    if (REACTION.test(c.title) || c.dupOfOtherTheme) continue;
    // 추측 기사(수혜·기대 등)는 묶음에서도 뺌. 시장 테마가 아니면서 상장사·빅네임이 없는 기사(비상장 벤처 선정 등)는 감점
    if (IMP_SPEC.test(c.title)) continue;
    let s = score(c);
    // 회사 감점은 회사 이름을 아예 못 찾을 때만(2026-12-04 'HD한국조선해양, 1조 LNG선 수주'·'SK바이오팜 7.95억달러'가 종목 사전에 없어 감점돼 빠짐)
    if (!MARKET_THEMES.has(t.theme) && !companiesOf(c.title).length && !subjectOf(c.title) && !BIG.test(c.title) && !/\[단독\]/.test(c.title)) s -= 3;
    // 실시간 속보 '재료' 기준(회사+수주·M&A·임상 등)을 통과하면 가산, 사회·사건 기사는 감점 → 중요도순이 재료 중심이 되게
    if (liveImportant(c.title)) s += 3;
    if (IMP_SOCIAL.test(c.title) || /누명|성범죄|영구정지/.test(c.title)) s -= 3;
    if (lead) {
      if (lead.strong.some((x) => c.title.includes(x))) s += 4;
      else if (lead.weak.some((x) => c.title.includes(x))) s += 1.5;
    }
    all.push({ ...c, theme: t.theme, s });
  }
  all.sort((a, b) => b.s - a.s);
  const out = [], perTheme = {}, seen = new Set();
  let market = 0;
  for (const c of all) {
    if (out.length >= total) break;
    if (seen.has(c.url)) continue;
    if (out.some((x) => sameEvent(x.title, c.title) || sameDeal(x.title, c.title))) continue; // 같은 사건(테슬라-스페이스X 합병 2건, HD현대·HD한국조선해양 같은 1조 LNG선 수주 등)은 하나만
    if ((perTheme[c.theme] || 0) >= PER) continue;
    if (MARKET_THEMES.has(c.theme) && market >= marketMax) continue;
    out.push(c); seen.add(c.url);
    perTheme[c.theme] = (perTheme[c.theme] || 0) + 1;
    if (MARKET_THEMES.has(c.theme)) market++;
  }
  return out;
}

const h = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const WD = "일월화수목금토";

export function message(log, items) {
  const d = log.date, dt = new Date(`${d}T00:00:00Z`);
  const head = `<b>📰 ${+d.slice(5, 7)}/${+d.slice(8, 10)}(${WD[dt.getUTCDay()]}) 장전 핵심 뉴스</b>`;
  const groups = [];
  for (const c of items) {
    let g = groups.find((x) => x.theme === c.theme);
    if (!g) groups.push((g = { theme: c.theme, list: [] }));
    g.list.push(c);
  }
  const body = groups.map((g) => `\n<b>[${h(g.theme)}]</b>\n` + g.list.map((c) => `· <a href="${h(c.url)}">${h(c.title)}</a> <i>${h(c.src)}</i>`).join("\n")).join("\n");
  const link = `https://donsan.kr/?ref=telegram#news/${d}`;
  return `${head}\n${body}\n\n테마별 전체 정리 👉 <a href="${link}">돈산 당일뉴스</a>`;
}

// ── 실시간 속보 ──
// 검색어 = 당일뉴스 테마 검색어 + 거래·사건 낱말 + 빅네임. 1분마다 6조 중 한 조씩 돌아가며 조회(검색어마다 6분 간격, 최신 100건).
const liveQ = () => [...new Set([
  ...THEMES.flatMap((t) => t.q),
  "단독", "속보", "공급", "수주", "계약", "납품", "협력", "투자", "인수", "합병", "지분", "증설", "양산", "허가", "특허", "목표가", "자사주", "실적",
  "사이드카", "서킷브레이커", "코스피", "코스닥", "환율", "샘플", "개발 완료", "공동개발", "미국 특징주", "美증시 특징주", "양자내성암호", "유리기판", "지역화폐", "세액공제", "예산안", "휴머노이드", "우주항공", "젠슨 황", "해킹", "엔비디아", "스페이스X", "테슬라", "애플", "앤트로픽", "구글", "메타", "머스크", "빅테크", "증안펀드", "뉴욕증시",
])];
// 2026-12-03 사용자: 중요한 기사는 잡히는 즉시 바로 보내고 하루 총량만 정함(시간당·간격 제한 없음). LIVE_PER_RUN 은 텔레그램 전송 한도(채널 분당 약 20건) 보호용
const LIVE_GROUPS = 6, LIVE_DAILY = 100, LIVE_PER_RUN = 10, SAME = 0.55;
// 2026-12-13 다른 장전 채널 글 약 8,000건과 비교: 그쪽 글의 61%가 우리 후보에 없었고 그 절반 가까이는 검색어에 걸릴 낱말이 없던 기사.
// 직후 2시간 반응이 평소보다 컸던 낱말은 '첫'(공급·수출), 투자, 수주였고 '기대·수혜·전망'은 차이가 없었음
// → 앱 당일뉴스 후보로만 쓰는 검색어를 더함(xq 표시, 텔방 발송 판단은 건너뜀 → 텔방에 나가는 글은 그대로). 네이버 한도 때문에 낱말 수는 작게
export const EXTRA_Q = ["첫 공급", "첫 수출", "첫 수주", "국내 최초", "세계 최초", "독점 공급", "인증 획득", "목표주가 상향"];
// 직전 거래일 주도섹터·주도주 이름(돈이 먼저 들어온 곳)에 붙는 뉴스를 놓치지 않게 검색어로 더함(최대 6개)
export const leadQ = (lead, base = []) => (lead?.strong || []).filter((w) => w.length >= 2 && !base.includes(w)).slice(0, 6);
// 텔레방으로 바로 보내는 건 '강한 것'만(2026-12-03 사용자 승인): 거래(인수·합병·금액 있는 계약 등), [단독], 빅네임+거래 동사, 금액 있는 수주·공급·계약. 나머지는 앱 당일뉴스로
const STRONG_DEAL = /공급|수주|계약|납품|협업|협력|파트너|공동 ?개발|채택|선정|인수|합병|지분|MOU|양해각서|독점|승인|허가|기술이전|기술수출/;
// 정부·지자체 예산·주택 공급 같은 기사가 '금액 있는 공급'으로 통과하지 않게(2026-12-03 아침 하루 100건이 09:04에 참)
const GOVT = /예산|지자체|특별시|광역시|도청|시청|군청|공적주택|공공주택|주택 ?공급|국비|투입|정부|국회|의회/;
export const liveStrong = (c) => !GOVT.test(c.title) && (c.why === "거래" || /\[단독\]/.test(c.title) || (c.why === "빅네임" && STRONG_DEAL.test(c.title)) || (/수주|공급|계약|인수/.test(c.title) && MONEY.test(c.title) && !!subjectOf(c.title)));
const JUNK = /\[(포토|사진|영상|인사|부고|게시판|광고|AD|카드뉴스|그래픽|표)\]|사설|칼럼|오피니언|기자수첩|\[기고\]|\[시론\]|운세|헤드라인|주요뉴스|브리핑|이 시각|\[마켓|\[설왕설래\]/;
const strip = (x) => String(x || "").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

// 실시간 속보 기준 (FastStockNews 최근 글 200개로 맞춤 — 그 채널이 올린 시장 관련 기사를 거의 다 잡도록 넓게)
const POLITICS = /지지율|대권|대선|총선|지방선거|특검|기소|구형|항소|선고|재판|검찰|경찰|체포|구속|민주당|국민의힘|국힘|여당|야당|낙태|수능|논술|부정행위|산재|외교부 메일|주민번호|날씨|사망사고|교통사고|살인|폭행|연예|열애|결혼|이혼|혐의자/;
const FLUFF = /봉사|기부|후원|나눔|캠페인|시상|수상|기념식|축제|채용|사회공헌|이벤트|프로모션|할인 행사|세일 행사|간담회|세미나|포럼|컨퍼런스 참가|임상경험|공유의 장/;
const EVENT = /공급|수주|계약|납품|협업|협력|파트너|투자|유치|인수|합병|매각|지분|경영권|최대주주|M&A|재편|증설|공장|생산능력|가동|양산|출시|공개|개발|특허|허가|승인|인증|선정|진출|상륙|출하|인도|수출|수입|판매|실적|영업익|영업이익|매출|흑자|적자|배당|자사주|소각|회수|목표가|매수 유지|임상|FDA|국산화|확보|돌파|성공|재조명|공략|흥행|품귀|공급난|숏티지|부족|판가|가격 인상|급증|최대|최초|독점|규제|세액공제|보조금|예산|계획|법안|의결|통과|타결|무비자|한한령|판호|휴전|회담|중재|해킹|유출|개인정보|랜섬웨어|취약점|탈취|증안펀드|밸류업|상장|IPO|시험 통과|시험비행|발사|도입|입주|임차|채택|MOU|협약|턴키|기술이전|기술수출|전망|위협|제재|협상|종전|침범|군비|승부수|전진 배치|확장|중단|전환/;
const HARD = /인수|합병|매각|경영권|최대주주|공개매수|자사주 소각|유상증자|무상증자|상장폐지|거래정지/;
const CORP = /(전자|전기|전선|바이오|제약|약품|로보틱스|로봇|에너지|에너빌리티|소재|머트리얼즈|건설|중공업|重|화학|케미칼|증권|證|테크|텍|시스템|시스템즈|반도체|산업|엔진|조선|해양|항공|우주|스페이스|모빌리티|자동차|SDI|솔루션|엔터|게임즈|소프트|홀딩스|그룹|금융|생명|카드|은행|통신|텔레콤|랩|팜|젠|셀|메디|헬스|푸드|코리아|인터내셔널|글로벌|인더스트리|이노텍|디스플레이|정밀|기계|E&A|D&A|에스엠|게이트|나비엔)$/;
const POLICY = /(대통령|정부|금융위|금감원|당정|여야|국회|기재부|산업부).*(주식시장|증시|주주|밸류업|상법|공매도|배당소득|세제|증안펀드|코스피)|(주식시장|증시|코스피).*(정부|대통령|금융위|증안펀드)/;
const PEOPLE = /김정은|김여정|시진핑|트럼프|푸틴|젤렌스키|이 대통령|李|대통령|장관|총리|위원장/;
// '자동차 생산기지로…', '반도체 소재…' 처럼 업종 낱말 자체가 첫 낱말인 경우는 회사가 아님(2026-12-03 '베트남 공장 착공·해외 인수' 통과)
const GENERIC = /^(국내|해외|글로벌|K-?|美|中|日|미국|중국|일본|베트남|인도|유럽)/;
const BREAK = /\[(단독|속보)\]|^단독[\s/]|\(단독\)/;
function subjectOf(title) {
  const t = title.replace(/^\[[^\]]+\]\s*|^[»"“'‘]+/, "");
  const comma = (t.match(/^([^\s,…·"'“‘]{2,15}),/) || [])[1];
  if (comma && !PEOPLE.test(comma) && !/정부|국회|당정|[부처청원시도군구위]$|협회|공사$|공단$|연구원$|대학|중국|미국|日|中|美/.test(comma)) return comma;
  const first = (t.match(/^([^\s,…·"'“‘]{2,15})(\s+[”"“'‘]|\s|$)/) || []);
  if (first[1] && ((CORP.test(first[1]) && first[1].replace(CORP, "").length >= 1 && !GENERIC.test(first[1])) || /[A-Z]{2,}/.test(first[1]) || /[”"“'‘]/.test(first[2] || "")) && !PEOPLE.test(first[1])) return first[1];
  return companiesOf(title)[0] || null;
}
const MONEY_POLICY = /증안펀드|증시안정|자본시장|밸류업|지역화폐|국민성장펀드|세액공제|예산안|내년 예산|우주청 예산|원안위 예산/;
const COMMODITY = /(금값|구리값|구릿값|은값|리튬 ?값|리튬 ?가격|코발트|니켈|우라늄|희토류).{0,20}(반등|급등|급락|폭등|폭락|최고|최저|\d+(\.\d+)?%)/;
const COIN_SWING = /(비트코인|이더리움|가상자산).{0,25}(폭락|폭등|급락|급등|패닉)/;
export function liveWorthy(title) {
  if (JUNK.test(title) || POLITICS.test(title) || FLUFF.test(title)) return null;
  const overseas = OVERSEAS.test(title), big = BIG.test(title);
  if (/특징주|상한가|하한가/.test(title) && !overseas) return null;
  if (POLICY.test(title)) return "정책";
  // 2026-12-06 매니저 장전 목록 157건 점검: 증안펀드·지역화폐·자본시장 개혁·예산처럼 돈이 풀리는 정책, 금·구리값, 코인 급변이 빠졌음
  if (MONEY_POLICY.test(title) && (MONEY.test(title) || /출범|확대|통과|편성|전권|개혁|납입|조기/.test(title))) return "정책";
  if (COMMODITY.test(title) || COIN_SWING.test(title)) return "시장";
  // 소문·보도를 회사가 부인한 기사('美 공장 착공 사실 아냐')도 그날 주가에 바로 영향 → 수집(혼마님 목록에 자주 나옴)
  if (/사실 ?아냐|사실무근|사실이 아니|부인했|공식 부인|확정된 바 없|결정된 바 없/.test(title) && (subjectOf(title) || companiesOf(title).length || BIG.test(title))) return "반박";
  if (REACTION.test(title) && !overseas && !big) return null;
  const sector = sectorOf(title), brk = BREAK.test(title), ev = EVENT.test(title), money = MONEY.test(title);
  if (big) return "빅네임";
  if (overseas) return "해외";
  if (HARD.test(title) || (DEAL.test(title) && money)) return "거래";
  if (subjectOf(title) && (ev || money || sector !== "기타")) return "기업";
  if (brk && (sector !== "기타" || ev)) return "단독·속보";
  if (sector !== "기타" && (ev || money)) return "테마";
  return null;
}

export async function naverLatest(query, start = 1) {
  const url = `https://naverapihub.apigw.ntruss.com/search/v1/news?query=${encodeURIComponent(query)}&display=100&start=${start}&sort=date&format=json`;
  const res = await fetch(url, {
    headers: { "X-NCP-APIGW-API-KEY-ID": process.env.NAVER_CLIENT_ID, "X-NCP-APIGW-API-KEY": process.env.NAVER_CLIENT_SECRET },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`네이버 HTTP ${res.status}`);
  return ((await res.json()).items || []).map((it) => ({ t: Date.parse(it.pubDate), title: strip(it.title), url: it.originallink || it.link }));
}

// 관련주 모음·블로그·카페 같은 곳은 모으지 않음
const BLOCK_HOST = /yeouidonews|blog|cafe|tistory|brunch|post\.naver|youtube/i;
// 기사 하나 → 후보(기준 못 넘으면 null). 이름 있는 언론사는 텔방까지, 목록에 없는 언론사도 당일뉴스 후보로는 모음(minor) — 작은 회사 공급·개발 소식을 먼저 쓰는 곳이 많아서(2026-12-06)
export function toCand(it) {
  const o = outletOf(it.url), src = o.name || o.host, minor = !o.name;
  if (!src || BLOCK_HOST.test(o.host)) return null;
  let why = liveWorthy(it.title) || (liveMarket(it.title) ? "시장" : liveFlow(it.title) ? "흐름" : null), appOnly = false;
  if (!why && (why = appMarketWhy(it.title))) appOnly = true;
  return why ? { ...it, src, why, sector: sectorOf(it.title), ...(minor ? { minor: true } : {}), ...(appOnly ? { appOnly: true } : {}) } : null;
}
// ── 당일뉴스 '시장 칸' 후보(2026-12-09 혼마 장전 목록 17건 점검) ──
// 회사·거래 낱말이 없다고 버리던 매크로(美 국채금리·세계 부채·방러 같은 지정학), '법 통과 → 수혜 업종', 테마를 흔드는 이야기('암호체계 싹 바꿔야… 美기업 패닉')를
// 앱 당일뉴스 후보로만 모음(텔방엔 안 보냄). 정치(탄핵·고발 등)는 계속 뺌(사용자 원칙)
const APP_MACRO = /국채|금리|연준|FOMC|파월|부채|인플레|CPI|PCE|고용 ?(지표|보고서)|실업|유가|원유|OPEC|환율|달러|엔화|위안화|관세|무역 ?협상|방러|방중|방미|모스크바|크렘린|휴전|종전|중동|이란|호르무즈|북한|우크라|대만|희토류|수출 ?통제|셧다운/;
const APP_LAW = /(법|법안|개정안)[^…]{0,12}(국회 ?통과|본회의 ?통과|국회통과|본회의통과|의결|시행)/;
const APP_STIR = /비상|패닉|공포|위협|충격|쇼크|확산|대응|착수|전환|규제|기소|조사|연기/;
export function appMarketWhy(t) {
  if (JUNK.test(t) || POLITICS.test(t) || APP_POLITICS.test(t) || FLUFF.test(t) || /칼럼|사설|기고|인터뷰|\?$/.test(t)) return null;
  if (APP_LAW.test(t)) return "정책";
  if (APP_MACRO.test(t)) return "매크로";
  // 빅네임·테마 낱말 + 시장을 흔드는 동사 → 이야기(내러티브) 후보
  if ((BIG.test(t) || sectorOf(t) !== "기타") && APP_STIR.test(t)) return "이슈";
  return null;
}
const APP_POLITICS = /탄핵|후보자|고발|청문회 ?(정국|파행)|대법원장|대법관|공천|비대위|당대표|원내대표/;

// 네이버 검색에 안 잡히는 '트레이더 언론사' 직접 수집(2026-12-09 싱크 점검: 데이터투자는 사용자 장전 목록 언론사 2위인데
// 네이버 후보 6,285건 중 0건). RSS 최신 50건을 매번 읽어 당일뉴스 후보(items)에만 넣음 — 텔방으로는 안 보냄
export const RSS_FEEDS = [
  ["데이터투자", "https://www.datatooza.com/rss_feed.php"],
];
export function parseRss(xml) {
  const tag = (b, k) => strip(((b.match(new RegExp(`<${k}>([\\s\\S]*?)</${k}>`)) || [])[1] || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1"));
  return [...String(xml).matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => ({ t: Date.parse(tag(m[1], "pubDate")), title: tag(m[1], "title"), url: tag(m[1], "link") }))
    .filter((x) => Number.isFinite(x.t) && x.title && /^https?:/.test(x.url));
}
export async function rssCandidates(since) {
  const out = [];
  for (const [name, url] of RSS_FEEDS) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error("HTTP " + res.status);
      for (const it of parseRss(await res.text())) if (it.t >= since) { const c = toCand(it); if (c) out.push({ ...c, src: name, rss: true }); }
    } catch (e) { console.log("RSS 실패", name, e.message); }
  }
  return out;
}
// '지금 이슈'가 언론사 수를 제대로 세게, 거르기 전 검색 결과 제목과 주소를 옆 파일에 덧붙임(WIRE_LOG 가 있을 때만, rssnews.mjs 가 가져감). 실패해도 속보는 그대로
function wireLog(items) {
  if (!process.env.WIRE_LOG || !items.length) return;
  try { fs.appendFileSync(process.env.WIRE_LOG, items.filter((x) => Date.now() - x.t < 5 * 3600e3).map((x) => JSON.stringify({ t: x.t, title: x.title, url: x.url })).join("\n") + "\n"); } catch {}
}
export async function liveCandidates(since, queries = liveQ(), extra = []) {
  const out = [];
  for (const q of [...queries, ...extra.filter((x) => !queries.includes(x))]) {
    const xq = !queries.includes(q);
    let items = [];
    // 2026-12-06 수집 점검: '투자'·'공급' 같은 흔한 검색어는 6분 사이 기사가 100건을 넘어 최신 100건만 보면 중간 기사가 빠짐
    //  → 100건이 꽉 찼는데 가장 오래된 기사도 아직 확인 구간 안이면 다음 100건을 더 받음(최대 300건)
    for (let start = 1; start <= 201; start += 100) {
      let page = [];
      try { page = await naverLatest(q, start); } catch (e) { console.log(q, e.message); break; }
      items.push(...page);
      if (page.length < 100 || Math.min(...page.map((x) => x.t).filter(Number.isFinite)) < since) break;
      await new Promise((ok) => setTimeout(ok, 120));
    }
    wireLog(items);
    for (const it of items) {
      if (!(it.t >= since) || out.some((o) => o.url === it.url)) continue;
      const c = toCand(it);
      if (c) out.push(xq ? { ...c, xq: true } : c);
    }
    await new Promise((ok) => setTimeout(ok, 150));
  }
  return out.sort((a, b) => a.t - b.t);
}

// 테마·섹터 분류: 당일뉴스 테마(제목 낱말) → 없으면 일반 업종 → 그래도 없으면 '기타'
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
let SECTORS_ = null;
const sectorList = () => SECTORS_ || (SECTORS_ = [
  ...THEMES.filter((t) => !MARKET_THEMES.has(t.name)).map((t) => [t.name, t.must]),
  ["양자·보안", ["해킹", "유출", "랜섬웨어", "탈취", "양자암호", "PQC", "보안", "암호체계", "암호 체계", "양자내성", "양자 위협"]],
  ["조선·방산", ["조선 3사", "마스가", "MASGA", "화물창", "삼성重", "조선 기자재", "KF-21", "K9"]],
  ["전력·에너지", ["터빈", "가스터빈", "핵융합", "히트펌프", "LNG 복합"]],
  ["여행·레저", ["항공권", "항공사", "저비용항공", "LCC", "여객", "여행", "면세", "카지노", "무비자", "한한령", "관광"]],
  ["지정학·유가", ["휴전", "종전", "푸틴", "젤렌스키", "후티", "예멘", "나토", "NATO", "북미 회담", "북미 대화", "북미 정상", "북·미", "북·중", "시진핑", "김정은", "김여정"]],
  ["자동차", ["자동차", "현대차", "기아", "완성차", "자율주행", "웨이모", "테슬라"]],
  ["건설·인프라", ["건설", "플랜트", "수주잔고", "인프라", "철도"]],
  ["화장품·소비재", ["화장품", "K뷰티", "뷰티", "식품", "라면", "면세"]],
  ["게임·엔터", ["게임", "엔터", "콘텐츠", "웹툰", "아이돌", "K팝", "판호", "드라마", "IP", "OTT", "애니메이션", "영화"]],
  ["금융", ["은행", "증권사", "증권주", "보험", "카드사", "금융지주", "증안펀드", "PBR"]],
  ["통신·플랫폼", ["통신", "네이버", "카카오", "플랫폼"]],
  ["철강·화학", ["철강", "포스코", "석유화학", "화학"]],
  ...THEMES.filter((t) => MARKET_THEMES.has(t.name)).map((t) => [t.name, t.must]),
].map(([name, words]) => [name, new RegExp(words.map(liveWord).join("|"), "i")]));
// 흔한 낱말 하나로 엉뚱한 테마에 걸리지 않게(2026-12-03 '애니플러스 북미 OTT'가 지정학·유가로 감)
//  영문 약어는 앞뒤가 영문이 아닐 때만(IPO 속 IP, Business 속 ESS 등 방지), 회사 이름 속 낱말(셀바이오휴먼텍의 바이오 등)은 제외,
//  '보안관'·'현대차증권'·'170억달러' 같은 다른 뜻은 빼기
const LIVE_FIX = {
  "바이오": "(?<![가-힣])바이오", "보안": "보안(?!관)", "현대차": "현대차(?!증권|證)", "달러": "원·?달러|강달러|약달러|달러 ?(강세|약세|인덱스)",
  "코인": "(?<![가-힣])코인", "항공사": "항공사(?!업)", "이란": "(?<![가-힣])이란(?![가-힣])|이란[과의은이에산]", "통상": "통상(?!적|임금)", "중동": "중동(?!역|구|신도시)", "파운드리": "(?<!바이오 ?)파운드리",
};
function liveWord(w) {
  if (LIVE_FIX[w]) return LIVE_FIX[w];
  const e = esc(w);
  return /^[A-Za-z0-9]+$/.test(w) ? `(?<![A-Za-z])${e}(?![A-Za-z])` : e;
}
// 회사 이름으로 먼저 정함(2026-12-03 셀트리온→금융·기타, 지투지바이오→기타로 감)
const BIO_CO = /바이오|제약|약품|셀트리온|메디|파마|팜$|젠$|지노믹스|진단|헬스케어|테라퓨틱스|사이언스|생명과학/;
// 업종이 아니라 지금 시장이 사고파는 테마로(12-27 '아틀라스 … 현대차 다시 CES 랠리'가 자동차로 감, 사용자 "이건로봇기사지")
//  1. 자동차로 간 기사 제목에 로봇 얘기가 있으면 로봇  2. 제목 주인공이 현대모비스, 현대오토에버, HL만도면 로봇(12-21, 12-24 사용자)
//  현대차, 기아의 판매, 관세, 수소버스처럼 차 자체 얘기는 자동차 그대로
const ROBOT_WORD = /로봇|휴머노이드|아틀라스|보스[턴톤] ?다이[나내]믹스|피지컬 ?AI|액추에이터/i;
const ROBOT_CO = /^(\s*\[[^\]]*\]\s*)*["'“‘]?(현대모비스|현대오토에버|HL만도)/;
export const marketTheme = (title, theme) =>
  (theme === "자동차" && ROBOT_WORD.test(title)) || (/^(자동차|2차전지·전기차|기타|미분류)$/.test(theme) && ROBOT_CO.test(title)) ? "로봇" : theme;
export const sectorOf = (title) => {
  const co = subjectOf(title) || companiesOf(title)[0];
  if (co && BIO_CO.test(co)) return "바이오";
  return marketTheme(title, (sectorList().find(([, re]) => re.test(title)) || ["기타"])[0]);
};

// 실시간 기사 점수(당일뉴스 자동 채우기 순위용): 장전 묶음 점수 + 기준 유형 가산
const WHY_BONUS = { "거래": 3, "빅네임": 2, "단독·속보": 2, "기업": 1.5, "정책": 1.5, "해외": 1, "테마": 0 };
export const liveScore = (c) => score({ title: c.title, outlets: 1, exclusive: /단독/.test(c.title), breaking: /속보/.test(c.title), companies: [] }) + (WHY_BONUS[c.why] || 0);

// 당일뉴스 자동 채우기: 실시간 기록(tgnews.json)에서 직전 평일 06시 ~ 지금 기사를 골라 최대 total 건, 테마(섹터)당 최대 perSector 건
// (2026-12-03 매니저 목록 39건 비교: 07시 테마 묶음 수집은 3건, 실시간 기준은 38건을 잡음 → 이쪽을 씀)
// 2026-12-06 매니저 장전 목록(11/30~12/4, 157건)과 비교: 화면 30건과 겹친 건 1%. 고친 것
//  · 기간: 전날 12시 → 직전 평일 06시부터(매니저 목록의 절반 가까이가 전날 오전·낮 기사). 월요일은 금요일 06시부터(hist 로 금·토 기사 보존)
//  · 순서: 규칙 점수(s)만 → 사람이 고른 기사로 배운 점수(rank, tools/curator.mjs) + 규칙 점수. '투자 비법'·'지자체 협력 제안'이 위로 오던 문제
//  · 자리: 뉴욕증시·美 특징주 최대 4건, 증안펀드·예산 같은 돈 정책 최대 3건은 먼저 넣음(매니저 목록은 늘 이걸로 시작)
//  · 같은 소식: 제목이 비슷한 것만 → 같은 사건·같은 거래도 하나만(울산시 협력 제안 3건이 다 올라가던 문제)
export const FILL_SLOTS = [
  ["해외 증시", /뉴욕증시|美증시|美 증시|미국 증시|미국 ?특징주|美 ?특징주|나스닥|필라델피아 ?반도체|월가/, 4],
  ["돈 정책", /증안펀드|증시안정|자본시장|밸류업|상법|공매도|지역화폐|국민성장펀드|세액공제|예산/, 3],
  // 혼마님 목록(11/30~12/2)은 국제유가·美 국채금리·백악관/트럼프 발언 같은 매크로가 늘 몇 건 들어감
  ["매크로", /국제유가|유가 \d|국채 ?\d+년물|국채 금리|국채금리|연준|FOMC|파월|백악관|트럼프 ["“']/, 3],
];
// 2026-12-06 사용자: '이런 뉴스가 많다 = 시장 참여자들이 이렇게 생각하겠구나 → 이 테마가 강세일 수 있겠다'
// → 평소보다 기사가 몰린 테마(뉴스 관심도 배수, trend.json)의 기사를 가산: 2배면 +1, 4배 이상 +2
const heatBonus = (sector, interest) => { const r = interest?.[sector]; return r > 1 ? Math.min(2, Math.log2(r)) : 0; };
// ── 트레이더 눈(2026-12-09 사용자 "그냥 뉴스 수집이 아니라 현직 트레이더가 수집하는 뉴스여야") ──
// 12-07~09 사용자 장전 목록과 비교: 사용자는 ① 종목에 바로 꽂히는 기사만(정치·지자체·대학 연구 0건) ② 어제 돈 몰린 테마를 깊게(12-09 양자·보안 12/29)
// ③ 작은 상장사의 공급망 진입·샘플·첫 공급·채택을 고름. ④ 기자 추측('수혜·기대·주목')은 좋은 재료가 아님(사용자 원칙)
const TRADER_BIG = /버핏|머스크|젠슨 ?황|올트먼|엔비디아|애플|테슬라|스페이스X|앤트로픽|오픈AI|구글|마이크로소프트|아마존|메타|브로드컴|TSMC|마이크론|AMD|삼성|SK하이닉스|하이닉스|삼전닉스|현대차|LG엔솔|LG에너지|빅테크|번스타인|노무라|골드만|모건스탠리|JP모건/;
const TRADER_MKT = /뉴욕증시|美증시|미국 증시|특징주|나스닥|필라델피아 ?반도체|반도체지수|월가|국제유가|유가|국채|연준|FOMC|증안펀드|밸류업|상법|공매도|코스피|코스닥|환율|비트코인/;
const TRADER_MAT = /공급망 (진입|합류|편입)|샘플|첫 (공급|출하|수출|양산|납품)|채택|NDA|납품|수주|공급 ?계약|단독 공급|퀄 ?(테스트|통과)|탑재|패스트트랙|품목허가|기술이전|기술수출|매물|인수|최대주주/;
// 2026-12-13 직후 반응 대조: 금액 100억~1,000억 계약(작은 회사에 큰 돈)이 가장 컸음. '첫·최초·독점'도 반응이 컸음
const TRADER_FIRST = /국내 최초|세계 최초|업계 최초|첫 (수주|계약|상용화|진출|승인|허가)|독점 (공급|계약|판매)|인증 획득|승인 획득/;
const TRADER_SPEC = /기대감?|수혜|가능성|주목$|주목…|뜯어보니|이유$|\[분석\]|\?$/;
const TRADER_OFF = /대학교?|성균관대|고려대|연세대|서울대|KAIST|카이스트|포스텍|UNIST|교수팀|연구팀|연구진|지자체|시청|도청|군청|항만공사|공사,|협회 "|노동|추미애|李대통령|대통령 "|국회의원/;
export function traderAdj(x, hot = []) {
  const t = x.title, co = krListed(t), big = TRADER_BIG.test(t), mkt = TRADER_MKT.test(t) || MARKET_WHY.has(x.why);
  let a = 0;
  if (!co && !big && !mkt) a -= 6;            // 종목·시장에 안 꽂히는 기사
  if (TRADER_OFF.test(t)) a -= 6;             // 정치·지자체·대학 연구
  if ((co || big) && TRADER_MAT.test(t)) a += 4; // 회사 단위 확정 재료
  if (co && TRADER_FIRST.test(t)) a += 1;        // 처음·독점
  const amt = co ? amtEok(t) : 0;
  if (amt >= 100 && amt < 1000 && DEAL.test(t)) a += 1; // 작은 회사에 큰 계약(조 단위 감점은 안 함: 큰 회사 투자 소식을 놓치면 안 됨)
  if (TRADER_SPEC.test(t)) a -= 2;            // 기자 추측
  if (hot.includes(x.sector)) a += 3;         // 어제 주도테마
  return a;
}
const leadBonus = (t, lead) => !lead ? 0 : lead.strong.some((w) => w.length >= 2 && t.includes(w)) ? 2 : lead.weak.some((w) => w.length >= 2 && t.includes(w)) ? 0.7 : 0;
export function fillFrom(now = Date.now()) {
  const KST = 9 * 3600e3;
  let d = Date.parse(new Date(now + KST).toISOString().slice(0, 10) + "T06:00:00+09:00") - 864e5;
  while ([0, 6].includes(new Date(d + KST).getUTCDay())) d -= 864e5;   // 직전 평일 06시
  // 일요일판(12-13 사용자 "로봇 뉴스가 새로운 게 하나도 없는 게 맞나"): 금요일 06시부터 잡으면 금요일 장중에 이미 반영된 기사가 점수로 자리를 다 차지함
  //  → 일요일은 금요일 장 마감(15:30) 뒤 기사만. 월요일은 그대로 금요일 06시부터(평일만 보는 사람용)
  if (new Date(now + KST).getUTCDay() === 0) d += 9.5 * 3600e3;
  return new Date(d + KST).toISOString().slice(0, 16);
}
// 2026-12-09 사용자 결정(혼마·지니어스G 장전 목록 비교): 기본 30건 = 시장 칸 10(혼마식: 미장·금리·유가·지정학·정책·그날 큰 이야기)
//  + 재료 칸 20(지니어스G식: 회사 단위 재료). 큰 이슈가 있는 날만 40건까지. 그날 가장 큰 이야기(빅네임)는 각도가 다르면 3건(큰 날 5건)까지 허용
export const MARKET_WHY = new Set(["매크로", "정책", "해외", "시장"]);
const NARR_BIG = 90;   // 직전 18시간 후보 중 한 빅네임이 이만큼 넘게 나오면 '큰 이슈' (12-09 엔비디아 111건, 12-07 최다 46건)
export function topNarrative(pool, now = Date.now()) {
  const from = new Date(now + 9 * 3600e3 - 18 * 3600e3).toISOString().slice(0, 16), c = {};
  for (const x of pool) if (x.t >= from) for (const w of new Set((x.title.match(BIG_G) || []).map((w) => w.replace(/\s/g, "")))) c[w] = (c[w] || 0) + 1;
  const [word, n] = Object.entries(c).sort((a, b) => b[1] - a[1])[0] || [null, 0];
  return { word, n };
}
// 시장 칸 10건은 혼마식 고정 자리로: 주제마다 1~2건만(유가 기사 3건이 자리를 다 먹던 문제), 자리마다 점수 가장 높은 기사
export const MARKET_SLOTS = [
  ["미장 마감", /뉴욕증시|나스닥|S&P|다우|美증시|美 증시|미국 증시|월가/, 2],
  ["美 특징주·반도체지수", /특징주|필라델피아 ?반도체|반도체지수|반도체 지수/, 2],
  ["금리·연준", /美 ?국채|미 국채|국채 ?금리|연준|FOMC|파월|美 ?(CPI|PCE|고용|인플레)|기대인플레/, 1],
  ["유가·원자재", /국제유가|유가 ?\d|유가.{0,6}(급락|급등|폭락|폭등|하락|상승|뚝|껑충)|브렌트|WTI|OPEC|구리값|구릿값/, 1],
  // 12-11 사용자 "지정학 이슈, 매크로 영향 주는 속보는 꼭 넣어줘"(미 하원 이란 전쟁 중단 결의안 → 유가 5% 급락): 전쟁·제재·셧다운 낱말 더하고 2자리
  ["지정학", /방러|방중|방미|모스크바|크렘린|전쟁 ?(중단|종식|확전|위기)|휴전|종전|공습|(대러|대이란|대중|美|미국|EU)[^…]{0,6}제재|중동|이란|이스라엘|가자|호르무즈|후티|북한|우크라|대만 ?해협|양안|푸틴|젤렌스키|(美|미국|미 정부|연방정부) ?셧다운|셧다운 ?(임박|돌입|우려|해제)/, 2],
  ["환율·부채·통상", /환율|원·달러|엔화|위안화|부채 \d|부채.{0,6}(사상|최대)|관세|수출 ?통제|희토류/, 1],
  ["정책", /(법|법안|개정안)[^…]{0,12}(통과|의결|시행)|증안펀드|증시안정|밸류업|상법|공매도|지역화폐|세액공제|예산|국민성장펀드|자본시장/, 2],
];
const isMarketNews = (x) => MARKET_WHY.has(x.why) || MARKET_THEMES.has(x.sector) || FILL_SLOTS.some(([, re]) => re.test(x.title));
// 2026-12-12 지니어스G 장전뉴스 4년 반 검증: 장전 기사 종목 중 전날 조용했던 종목은 당일 반응이 아무 종목과 같고(3%),
//  전날 이미 돈이 들어온 종목만 다시 움직임(13~24%) → 어제 움직인 종목(moved: 장마감 상위 목록에서 고가 +10%↑)의 기사를 가산하고 표시.
//  지니어스G 목록은 한 종목 하루 1건이 원칙(2건 이상 9%) → 재료 칸은 회사당 1건(어제 움직인 종목은 2건)
export const movedIn = (t, moved) => {
  if (!moved?.size) return null;
  for (const n of moved) {
    let i = -1;
    while ((i = t.indexOf(n, i + 1)) >= 0) {
      const pre = t[i - 1] || " ", post = t.slice(i + n.length, i + n.length + 2);
      if (/[가-힣A-Za-z0-9]/.test(pre) && n.length < 3) continue;                     // 짧은 이름은 낱말 첫머리일 때만
      if (/^[가-힣A-Za-z0-9]/.test(post) && !/^(가|이|은|는|의|도|와|과|에|향|發|,|·)/.test(post)) continue;   // HD현대 ≠ HD현대중공업
      return n;
    }
  }
  return null;
};
// 가산은 재료 기사에만 — 어제 오른 걸 전하는 시세·경보 기사(특징주·조회공시·투자경고·급등)는 가산 없음
const MOVED_REACT = /특징주|조회공시|투자경고|투자주의|상한가|급등|강세|장 ?초반|장중|주가|↑|\d%\s?(상승|올라|뛰|껑충)|증시키워드|\[공시\]|지수 상승|매수 기회|엇갈려/;
const MOVED_BONUS = 8;   // 점수(r)는 화면 30위가 45 안팎·어제 움직인 종목 기사 중앙값이 30 안팎이라, 절반쯤이 화면 근처로 오는 크기
// 당일뉴스 자동 채우기에서 아예 빼는 기사(2026-12-13 사용자 "거르기 손보자"): 기준은 '이 뉴스가 어느 종목 주가를 움직일 수 있나'
//  12-10~13 화면에 섞였던 것: 김하성·맨유 베컴(스포츠, '필라델피아'·'인수'로 통과), 이재용 자녀 행보(가십), 울산 중구·과천 예산·영암군 사회단체(지자체),
//  푸르지오 청약·상가 분양(분양 홍보), 하림 셰프 세트·학회 제품 소개(소비자 홍보)
const JUNK_SPORTS = /김하성|이정후|김혜성|손흥민|이강인|황희찬|오타니|맨유|맨체스터 ?(유나이티드|시티)|베컴|프리미어리그|EPL|MLB|NBA|NFL|KBO|KOVO|K리그|챔피언스리그|골든글러브|\bGG\b|자유계약|FA ?(계약|시장|영입|잔류)|트레이드 ?(설|루머)|구단|감독 (선임|경질)|\[(야구|축구|농구|배구|골프)\]|프로(야구|축구|농구|배구)|축구(?!장)|야구(?!장)|농구|(^|[^지])배구|외국인 투수|외인 투수|\d이닝|다저스|양키스|타이거즈|자이언츠|트윈스|랜더스|이글스|라이온즈|베어스|히어로즈|다이노스|올림픽 ?(금|메달|대표)/;
const JUNK_FAMILY = /(이재용|정의선|최태원|구광모|신동빈|김승연|정용진|이부진|이서현|회장|부회장|오너|총수|재벌)[^…]{0,25}(장남|장녀|차남|차녀|자녀|아들|딸|손자|손녀|사위|며느리|혼사|결혼|이혼|열애)|(장남|장녀|자녀|아들|딸)[은는이가의]?\s[^…]{0,20}(이재용|정의선|최태원|구광모|신동빈|회장)/;
const JUNK_LOCAL = /(^|[\s‘"])[가-힣]{2,4} (내년|20\d\d년?) ?예산 [\d,조]+억|교육청|국정원|[가-힣]{1,4}(시|군|구|도)\s?(내년|20\d\d년?)\s?(본)?예산|예산 [\d,조]+억(원)? 확정|(시|군|구|도)의회|사회단체|유치 최적/;
const JUNK_PROMO = /청약 (접수|진행|일정)|임의공급|무순위|분양 (돌입|개시|나서|예정|중)|견본주택|모델하우스|상가[^…]{0,6}(눈길|분양)|입주자 모집|셰프|세트 출시|레시피|팝업 ?스토어|기획전|할인 ?(행사|이벤트)|학회서[^…]{0,30}소개|체험단|시식/;
// 연예(12-13 일요일판에 구준엽 근황, 영화 '폭설' 소개가 섞임 — 주말엔 후보가 적어 이런 게 올라옴). '정황 포착'·'화이자와 결별' 같은 재료 기사는 남김
const JUNK_CELEB = /근황|사별|열애|파경|팬미팅|예능|드라마 종영|개봉 확정|영화 ['‘"][^'’"]{1,20}['’"]\s?["“]|영화 ['‘"][^'’"]{1,20}['’"][^…]{0,12}(합류|캐스팅|출연|개봉|티저|흥행|연속 1위|호흡)|주연(을|으로|작| 배우|한 )|출연(한|해|작| 배우| 확정)/;
export const isFillJunk = (t) => JUNK_CELEB.test(t) || (JUNK_SPORTS.test(t) && !/로봇|휴머노이드|AI|반도체/.test(t)) || (JUNK_FAMILY.test(t) && !/지분|증여|상속|승계|경영권/.test(t)) || (JUNK_LOCAL.test(t) && !BIG.test(t)) || JUNK_PROMO.test(t);   // 뉴욕시의회 아마존 규제처럼 빅네임 얽힌 건 남김
export function liveFill(state, now = Date.now(), { total = 30, marketN = 10, bigTotal = 40, perSector = 7, rank = null, ruleWeight = 0.5, lead = null, interest = null, moved = null, perCompany = 1, scored = false } = {}) {
  const from = fillFrom(now), to = new Date(now + 9 * 3600e3).toISOString().slice(0, 16);
  const seen = new Set();
  let pool = [...(state?.hist || []), ...(state?.prev || []), ...(state?.items || [])]
    .filter((x) => x.t >= from && x.t <= to && !seen.has(x.url) && seen.add(x.url))
    .filter((x) => !/관련주/.test(x.title))   // 관련주 묶음 기사는 안 씀(사용자 원칙)
    .filter((x) => !POLITICS.test(x.title) && !APP_POLITICS.test(x.title))   // 정치는 계속 뺌(12-09 사용자)
    .filter((x) => !isFillJunk(x.title));   // 스포츠·재벌가 가십·지자체 예산·분양·제품 홍보(12-13 사용자 '거르기 손보자')
  const narr = topNarrative(pool, now);
  const big = narr.n >= NARR_BIG || Object.values(interest || {}).some((r) => r >= 3);
  const nw = narr.word, inNarr = (t) => !!nw && t.replace(/\s/g, "").includes(nw);
  // 2026-12-06 사용자: '남의 목록을 따라가기보다 지금 시장에서 중요한·트렌드에 맞는 뉴스면 된다' → 최근 돈 몰린 주도섹터·주도주 낱말이 나오면 가산
  // scored: 이미 점수(r)가 매겨진 후보를 다시 고를 때(지난날 되짚기, tools/newsreplay.mjs) — 어제 움직인 종목 가산만 새로 더함
  pool = pool.map((x) => { const mv = MOVED_REACT.test(x.title) ? null : movedIn(x.title, moved); return { ...x, ...(mv ? { mv } : {}), r: +((scored ? (x.r || 0) : (rank ? rank(x.title, x.url) : 0) + ruleWeight * (x.s || 0) + leadBonus(x.title, lead) + heatBonus(x.sector, interest) + traderAdj(x, lead?.hot) + (inNarr(x.title) ? 2 : 0)) + (mv ? MOVED_BONUS : 0)).toFixed(2) }; })
    .sort((a, b) => b.r - a.r);
  const limit = big ? bigTotal : total, narrCap = big ? 5 : 3;
  const out = [], per = {}, perCo = {};
  let nN = 0;
  const coOf = (x) => x.mv || (krListed(x.title) ? subjectOf(x.title) : null);
  // 같은 소식은 하나만. 단 그날 큰 이야기는 각도가 다르면(제목이 비슷하지 않으면) 여러 건 허용
  const dup = (x) => out.some((o) => o.url === x.url || similar(o.title, x.title) >= SAME || (!(inNarr(o.title) && inNarr(x.title)) && (sameEvent(o.title, x.title) || sameDeal(o.title, x.title))));
  const add = (x, lane) => {
    const th = x.sector === "기타" ? "미분류" : x.sector;
    out.push({ theme: th, title: x.title, url: x.url, ...(x.src ? { src: x.src } : {}), date: x.t, lane, ...(x.mv ? { moved: x.mv } : {}) });
    per[th] = (per[th] || 0) + 1;
    const co = coOf(x); if (co) perCo[co] = (perCo[co] || 0) + 1;
    if (inNarr(x.title)) nN++;
  };
  const ok = (x) => {
    if (dup(x)) return false;
    if (inNarr(x.title)) return nN < narrCap;
    const co = perCompany ? coOf(x) : null;
    if (co && !isMarketNews(x) && (perCo[co] || 0) >= (x.mv ? perCompany + 1 : perCompany)) return false;   // 회사당 1건(어제 움직인 종목 2건)
    const th = x.sector === "기타" ? "미분류" : x.sector;
    // 어제 주도테마는 칸을 두 배로(트레이더는 돈 몰린 테마를 깊게 봄)
    return (per[th] || 0) < (lead?.hot?.includes(th) ? perSector * 2 : perSector);
  };
  const laneN = (l) => out.filter((o) => o.lane === l).length;
  // ① 시장 칸: 주제 자리(미장·특징주·금리·유가·지정학·환율·정책)마다 점수 가장 높은 기사, 남으면 시장 기사 점수순
  // 시장 칸은 사람 눈 점수보다 '큰 언론사가 쓴 시장 기사'를 먼저(혼마 목록은 연합·뉴스1·뉴시스 위주)
  const MAJOR = /연합뉴스|뉴스1|뉴시스|한국경제|매일경제|머니투데이|이데일리|서울경제|SBS Biz|조선비즈|연합인포맥스|파이낸셜뉴스/;
  const mpool = [...pool].sort((a, b) => ((MAJOR.test(b.src || "") ? 5 : 0) + (b.s || 0) + (inNarr(b.title) ? 2 : 0) + b.r * 0.1) - ((MAJOR.test(a.src || "") ? 5 : 0) + (a.s || 0) + (inNarr(a.title) ? 2 : 0) + a.r * 0.1));
  const used = new Set();
  // 미장·美 특징주 자리는 오늘 새벽(04시 이후) 기사만 — 전날 미장 기사가 들어가던 문제
  const dawn = to.slice(0, 10) + "T04:00";
  for (const [name, re, n] of MARKET_SLOTS) {
    let k = 0;
    for (const x of mpool) { if (k >= n || laneN("시장") >= marketN) break; if (/^(미장|美)/.test(name) && x.t < dawn) continue; if (!used.has(x.url) && re.test(x.title) && ok(x)) { add(x, "시장"); used.add(x.url); k++; } }
  }
  for (const x of pool) { if (laneN("시장") >= marketN) break; if (isMarketNews(x) && ok(x)) add(x, "시장"); }
  // ② 재료 칸: 회사·테마 재료 점수순
  for (const x of pool) { if (laneN("재료") >= total - marketN) break; if (!isMarketNews(x) && ok(x)) add(x, "재료"); }
  // ③ 큰 이슈 날만 10건 더(큰 이야기의 다른 각도 먼저, 다음 점수순)
  if (big) {
    for (const x of pool) { if (out.length >= limit) break; if (inNarr(x.title) && ok(x)) add(x, "추가"); }
    for (const x of pool) { if (out.length >= limit) break; if (ok(x)) add(x, "추가"); }
  }
  return { from, pool: pool.length, news: out, ranked: pool, big, narrative: narr };
}

// 테마별 이모지(2026-12-03 사용자: 반도체면 칩, 자동차면 차). 못 정한 기사는 [기타] 없이 🗞 만
const EMOJI = { "증시·정책": "📈", 반도체: "💾", "기판·MLCC": "🔌", "AI·데이터센터": "🤖", "전력·에너지": "⚡", "2차전지·전기차": "🔋", 로봇: "🦾", 바이오: "💊", "조선·방산": "🚢", 우주항공: "🚀", "양자·보안": "🔐", "지정학·유가": "🛢️", "금리·환율": "💱", "관세·통상": "🌐", 가상자산: "🪙", "여행·레저": "✈️", 자동차: "🚗", "건설·인프라": "🏗️", "화장품·소비재": "💄", "게임·엔터": "🎮", 금융: "🏦", "통신·플랫폼": "📡", "철강·화학": "🏭" };
const liveText = (c, lane) => lane === "시장"
  ? `🚨 <b>[시장]</b> <a href="${h(c.url)}">${h(c.title)}</a> <i>${h(c.src)}</i>`
  : lane === "전환"
  ? `🌏 <b>[시장 흐름]</b> <a href="${h(c.url)}">${h(c.title)}</a> <i>${h(c.src)}</i>`
  : lane === "내러티브"
  ? `🔥 <b>[시장 이슈]</b> <a href="${h(c.url)}">${h(c.title)}</a> <i>${h(c.src)}</i>`
  : c.sector === "기타"
  ? `🗞 <a href="${h(c.url)}">${h(c.title)}</a> <i>${h(c.src)}</i>`
  : `${EMOJI[c.sector] || "🗞"} <b>[${h(c.sector)}]</b> <a href="${h(c.url)}">${h(c.title)}</a> <i>${h(c.src)}</i>`;
// 사진 기사(뉴시스 NISI 사진, 사진 설명형 제목)는 거름
const PHOTO_URL = /NISI\d|\/photo|\/pic\/|photo\.|\/gallery/i;
const PHOTO_T = /(인사하는|미소 ?짓는|웃음 짓는|포즈 취하는|발언하는|입장하는|박수 치는|박수치는|악수하는|손 흔드는|답변하는|기념촬영|생각에 잠긴|등장하는|이동하는|참석한|모습)\s*$|\[(포토|사진|화보|PHOTO)/i;

async function send(text, silent = false) {
  const res = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT, text, parse_mode: "HTML", disable_notification: silent || undefined }),
    signal: AbortSignal.timeout(20000),
  });
  const j = await res.json();
  if (!j.ok) throw new Error(`텔레그램 실패 ${j.error_code} ${j.description}`);
}

// 같은 사건 판별: 같은 회사·빅네임이 나오고, 그 밖의 낱말(앞 3글자)이 하나라도 겹치면 같은 소식으로 봄
// 예) "구글, 조지아주에 170억달러 투자" ↔ "구글, 미국 조지아에 23조원대 데이터센터" / "벤츠-메타 협업" ↔ "벤츠, 메타와 연동"
const STOP = new Set(["美", "中", "日", "韓", "미국", "중국", "국내", "올해", "내년", "단독", "속보", "종합", "본격", "추진", "확대", "전망", "기대", "대비", "관련"]);
function entities(t) {
  const out = new Set([subjectOf(t), ...companiesOf(t), ...(t.match(new RegExp(BIG.source, "g")) || [])].filter(Boolean).map((x) => x.replace(/\s/g, "")));
  return out;
}
function stems(t, ents) {
  let x = t; for (const e of ents) x = x.split(e).join(" ");
  return new Set((x.match(/[가-힣A-Za-z0-9]{2,}/g) || []).filter((w) => !STOP.has(w) && !/^\d+$/.test(w)).map((w) => w.slice(0, 3)));
}
export function sameEvent(a, b) {
  if (similar(a, b) >= SAME) return true;
  const ea = entities(a), eb = entities(b);
  if (![...ea].some((e) => eb.has(e))) return false;
  const all = new Set([...ea, ...eb]), sa = stems(a, all), sb = stems(b, all);
  return [...sa].some((w) => sb.has(w));
}
// ── 텔레방 재료 선별(2026-12-03 사용자: "진짜 가격에 영향 줄 재료만, 건수를 조이지 말고 선별 기준을 엄격히") ──
// 회사(상장사·제목 주어)가 있고 구체적 재료가 있는 기사만. 정부·지자체 예산, 시황·전망·리포트, 행사·인터뷰는 제외
const IMP_ORDER = /수주|공급 ?계약|공급|납품|단일판매|계약/;
const IMP_START = /첫 (출하|수출|양산|공급)|양산 (돌입|개시|시작)|공급 (개시|시작)|본격 (공급|양산)/;
const IMP_MNA = /인수|합병|M&A|공개매수|경영권|최대주주 변경/;
const IMP_BIO = /임상.{0,6}(성공|달성|충족|승인)|품목허가|허가 (획득|받|뚫)|FDA.{0,8}(승인|허가)|기술수출|기술이전|라이선스 ?아웃/;
const IMP_EARN = /어닝 ?서프라이즈|깜짝 실적|사상 최대 (실적|매출|영업익)|최대 실적|흑자 ?전환|영업익.{0,12}(\d+%|배)|실적 (급증|폭증)/;
const IMP_PARTNER = /협력|파트너|MOU|공동 ?개발|채택|선정|협업|탑재/;
// 빅테크 AI를 실제로 써서 구체적 성과를 낸 기사(2026-12-03 사용자: '엑스게이트, 앤트로픽 AI 활용해 신규 보안 취약점 발굴'은 보냈어야 함)
const AI_MODEL = /클로드|Claude|제미나이|Gemini|챗GPT|ChatGPT|GPT-?\d/;
const IMP_BIGUSE = /활용|도입|적용|기반|이용|접목/, IMP_RESULT = /발굴|등재|CVE|성공|상용화|개발 완료|출시|인증|공급|납품/;
const IMP_SHARE = /자사주 소각|무상증자/;
const IMP_EXCL = /예산|지자체|특별시|광역시|공적주택|공공주택|국비|투입|전망|칼럼|기고|인터뷰|개최|참가|전시회|수상|기부|후원|봉사|채용|목표가|투자의견|ETF|펀드|코스피|증시|시황|\[모닝|리포트|브리핑|사설|(증권|證),?\s?["“]/;
// '수주 기대'·'수혜'·'가능성' 같은 추측 기사는 재료가 아님(2026-12-03 'HD현대일렉트릭·산일전기 수주 기대' 통과)
const IMP_SPEC = /기대감?|수혜|가능성|검토|모색|저울질|노린다|관심|주목|탄력|속도전|청신호|\?/;
// 2026-12-03 오후 기록에서 샌 것: 스포츠 선수 계약(구자욱 308억), 공공기관 보증 '공급', 대학 기술이전, 신평사·분석 기사, 노총
const IMP_SPORT = /FA|최대어|영입|선수|구단|감독|MLB|KBO|야구|축구|농구|배구|골프|SSG|랜더스|자이언츠|타이거즈|베어스|트윈스|이글스|라이온즈|다이노스|히어로즈|위즈/;
const IMP_PUBLIC = /신용보증기금|신보|기술보증기금|기보|보증 ?공급|대학교|[가-힣]{1,4}대,|노총|나신평|한신평|한기평|신평|막전막후|뜯어보니|비결|분수령|공정위 제재/;
// 2026-12-04 사용자 '텔방 뉴스 퀄이 떨어진다' → 그날 53건 점검에서 샌 유형
// 칼럼·기획([기자의눈]·[엔터코노미]·[현장]·'~하는 이유'), 증권사 코멘트('…-하나'), 소문(合併說·침묵), 인사(사의·선임·임원인사),
// 시상(어워드·수출의 탑), 스포츠(외인·재계약·연봉·벤투), 공공·지자체(혁신센터·투자공사·'울산시,'·무협), 행사(토론회), 목표·기회('흑자전환 목표', '기회 쑥쑥')
const IMP_MORE = /\[(기자의눈|[가-힣]*코노미|현장|분석|기획|이슈[가-힣]*|視角|시각|데스크|취재수첩)\]|이유$|이유 ?\[|["”'’]?-[가-힣A-Z]{2,6}$|說|설…|설\.\.|침묵|해명|사의|선임|임원 ?인사|전면 배치|어워드|수출의 탑|시상|외인|재계약|연봉|벤투|홍준표|혁신센터|투자공사|^[가-힣]{2,4}시[,…]|무협|토론회|세미나|목표…|목표,|목표$|기회|쑥쑥|딜레마|줄도산|발판|청사진|본궤도|시동|우상향|공략|나오나|눈 ?앞|임박/;
const IMP_SOCIAL = /대법원|대법관|법관|판사|헌재|헌법재판|탄핵|법원|국정감사|국감|의원|정당|청문회|시민단체|노조|파업|협회|학회|교육청|학교|집회|시위/;
const smallDeal = (t) => { if (!/수주|공급|계약/.test(t) || /조|억 ?달러/.test(t)) return false; const m = t.match(/([\d,.]+)\s?억/); return !!m && +m[1].replace(/,/g, "") < 50; };
export function liveImportant(t) {
  // 정치·사법·사회 기사는 [단독]이어도 제외. [단독]만으로는 통과 안 함 — 재료가 있을 때만(2026-12-03 '[단독] 국제법관협회 대법원장 탄핵' 기사가 나감)
  if (IMP_EXCL.test(t) || IMP_SPEC.test(t) || JUNK.test(t) || POLITICS.test(t) || IMP_SOCIAL.test(t) || IMP_SPORT.test(t) || IMP_PUBLIC.test(t) || IMP_MORE.test(t)) return null;
  // 작은 수주(50억 미만)는 빼기(2026-12-04 10억 레이저 절단기·36억 튜브트레일러)
  if (smallDeal(t)) return null;
  const co = companiesOf(t).length > 0 || !!subjectOf(t), big = BIG.test(t), money = MONEY.test(t);
  if (IMP_MNA.test(t) && (co || big)) return "M&A";
  if (IMP_ORDER.test(t) && (co || big) && (money || (co && big))) return "수주·계약";
  if (IMP_START.test(t) && co) return "수주·계약";
  if (IMP_BIO.test(t) && co && !/추진|목표|계획/.test(t)) return "임상·허가";
  if (IMP_EARN.test(t) && co) return "실적";
  if (IMP_SHARE.test(t) && co) return "주주환원";
  if (IMP_PARTNER.test(t) && big && (co || money)) return "빅네임 협력";
  if (IMP_BIGUSE.test(t) && IMP_RESULT.test(t) && (big || AI_MODEL.test(t)) && co) return "빅네임 협력";
  if (/CVE/.test(t) && AI_MODEL.test(t) && co) return "빅네임 협력";
  return null;
}
// ── 2026-12-04 사용자 '진짜 좋은 재료만', '내가 장 코멘트를 하니까 기사가 너무 많으면 좀 그래' ──
// 낮(07~20시) 텔방 재료는 보는 순간 기대감이 확 드는 것만: 국내 상장사(또는 빅네임)가 주인공 +
//  · 수주·계약 200억 이상(조·억 달러 포함) 또는 빅네임 상대 · M&A · 허가·승인 · 흑자전환/100% 넘는 증익/사상 최대 · 빅네임 협력
// 해외 회사끼리 거래(허쉬·F5·사모펀드 매각)와 작은 계약·평범한 실적은 앱 당일뉴스에만 남김
// 상장사 이름: data/codes.js(주도주) + DART 회사 목록(corpCode.xml, 종목코드 있는 회사)을 tgnews.json 에 7일마다 새로 받아 둠
let LISTED = null;
export function unzipFirst(buf) {
  // zip 안 첫 파일을 풂(중앙 디렉터리에서 크기를 읽음 — DART zip 은 로컬 헤더 크기가 0일 수 있음)
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  const cd = buf.readUInt32LE(e + 16), method = buf.readUInt16LE(cd + 10), size = buf.readUInt32LE(cd + 20), lh = buf.readUInt32LE(cd + 42);
  const start = lh + 30 + buf.readUInt16LE(lh + 26) + buf.readUInt16LE(lh + 28), data = buf.subarray(start, start + size);
  return method === 8 ? zlib.inflateRawSync(data) : data;
}
async function loadListed(st, now) {
  if (st.listed?.length > 1000 && now - (st.listedAt || 0) < 7 * 86400e3) return;
  if (!process.env.DART_API_KEY) return;
  // 실패하면 3시간 뒤에 다시(매 루프마다 기다리면 속보가 늦어짐). 2026-12-04 Actions에서 30초 안에 못 받아 계속 실패 → 3분까지 기다림
  if (now - (st.listedFail || 0) < 3 * 3600e3) return;
  try {
    const r = await fetch(`https://opendart.fss.or.kr/api/corpCode.xml?crtfc_key=${process.env.DART_API_KEY}`, { signal: AbortSignal.timeout(180000) });
    const xml = unzipFirst(Buffer.from(await r.arrayBuffer())).toString("utf8");
    const names = [...xml.matchAll(/<corp_name>([^<]+)<\/corp_name>(?:(?!<\/list>)[\s\S])*?<stock_code>\s*(\d{6})\s*<\/stock_code>/g)].map((m) => m[1].trim());
    if (names.length > 1000) { st.listed = [...new Set(names)]; st.listedAt = now; LISTED = null; } else st.listedFail = now;
    console.log("상장사 목록", names.length);
  } catch (e) { st.listedFail = now; console.log("상장사 목록 실패", e.message); }
}
export function listed(extra) {
  if (LISTED && !extra) return LISTED;
  LISTED = new Set(extra || []);
  try {
    const src = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), "..", "data", "codes.js"), "utf8");
    for (const m of src.matchAll(/"([^"]{2,20})"\s*:\s*"\d{6}"/g)) LISTED.add(m[1]);
  } catch {}
  // 영문 상장명 ↔ 기사 한글 표기(12-13: 'POSCO홀딩스'만 있어 '포스코홀딩스' 기사를 상장사로 못 알아봄)
  const KO = [["POSCO", "포스코"], ["NAVER", "네이버"], ["KT&G", "케이티앤지"], ["HD", "에이치디"], ["LS", "엘에스"], ["LG", "엘지"], ["SK", "에스케이"], ["CJ", "씨제이"], ["KB", "케이비"]];
  for (const n of [...LISTED]) for (const [en, ko] of KO) if (n.startsWith(en) && n.length > en.length) LISTED.add(ko + n.slice(en.length));
  LISTED.add("포스코");
  return LISTED;
}
// 목록을 아직 못 받았으면(1,000개 미만) 국내 회사 이름꼴(…전자·…바이오·…시스템 등)로 대신 판정
export const krListed = (t) => { const L = listed(); if (L.size < 1000) { const sub = subjectOf(t); if (sub && CORP.test(sub) && !GENERIC.test(sub) && /[가-힣]/.test(sub)) return true; } const names = [subjectOf(t), ...companiesOf(t)].filter(Boolean); return names.some((n) => L.has(n) || L.has(n.replace(/[,'"“”‘’]/g, ""))) || [...L].some((n) => n.length >= 3 && t.includes(n)); };
const amtEok = (t) => { let v = 0; for (const m of t.matchAll(/([\d,.]+)\s?조/g)) v = Math.max(v, +m[1].replace(/,/g, "") * 1e4); for (const m of t.matchAll(/([\d,.]+)\s?억\s?달러/g)) v = Math.max(v, +m[1].replace(/,/g, "") * 1400); for (const m of t.matchAll(/([\d,.]+)\s?억(?!\s?달러)/g)) v = Math.max(v, +m[1].replace(/,/g, "")); return v; };
export function liveGood(t) {
  // 2026-12-04 사용자 '하루 10건이라기보다 진짜 중요한거만' — 건수는 안전장치, 문턱을 올림(0~3건인 날도 괜찮음)
  const kind = liveImportant(t);
  if (!kind) return null;
  const big = BIG.test(t), kr = krListed(t), amt = amtEok(t);
  if (!kr) return null; // 국내 상장사가 주인공일 때만(해외끼리 거래·빅네임 단독 소식은 밤 규칙·앱으로)
  // 실제 계약만(누적 수출 달성 같은 이정표는 제외 — 2026-12-04 '삼양식품 수출 10억달러')
  if (kind === "수주·계약") return /수주|계약|납품|도급/.test(t) && (amt >= 1000 || big) ? kind : null;
  if (kind === "M&A") return /반발|철회|무산|결렬|해명|부인|검토|추진/.test(t) ? null : (amt >= 1000 || big || /경영권|최대주주/.test(t) ? kind : null);
  if (kind === "실적") return /사상 최대|역대 최대|최대 실적|어닝 ?서프라이즈|깜짝 실적/.test(t) ? kind : null;
  if (kind === "임상·허가") return /FDA|EMA|품목 ?허가|3상|기술 ?수출|기술 ?이전|라이선스/.test(t) && (amt >= 1000 || /FDA|EMA|품목 ?허가/.test(t)) ? kind : null;
  if (kind === "주주환원") return amt >= 1000 ? kind : null;
  return big ? kind : null; // 빅네임 협력: 국내 상장사 + 빅네임
}
// ── 2026-12-21 사용자 "텔레방 뉴스보면 건설사 수주밖에 안 뜨는 거 같은데" ──
// 그날 낮 텔방 재료 7건 중 5건이 '수주'였는데 새 계약이 아니라 누적·잔고·기획 기사였음
//  ('GS건설 도시정비 수주 11조 돌파', 'LS전선 수주 10조 시대', '비에이치아이 수주잔고 2조·수주 가시성', 'HD건설기계 1조 수주의 의미', 'K바이오 기술수출 22조 시대')
//  + 국내 아파트·정비사업 도급(HS화성 아파트 1공구, DL이앤씨 도심복합)은 건설사 일상 수주라 주가 재료가 아님
//  + 며칠 지난 기사가 네이버에 다시 올라와 새 기사처럼 나감(대우건설 12-18 기사, 더벨 12-11 기사)
const TG_TALLY = /누적|잔고|돌파|신기록|역대 ?최대|사상 ?(첫|최대)|창사 ?이래|시대|의미|가시성|청신호|성장 ?\d ?막|비전|연간|올해 ?(누적|수주|수출)|\d+ ?년 ?(연속|만)|목표 ?(초과|달성|넘)|쌍끌이|잇단|낭보|행진/;
const TG_HOUSING = /재건축|재개발|도시정비|정비사업|도심복합|아파트|공동주택|주택|리모델링|가로주택|오피스텔|지식산업센터|주상복합|공구/;
const TG_ORDERISH = /수주|수출|공급|계약|도급|납품|기술 ?이전|기술 ?수출/;
export function tgNoise(t) {
  if (TG_ORDERISH.test(t) && TG_TALLY.test(t)) return "누적·기획";
  if (/수주|도급|시공|계약/.test(t) && TG_HOUSING.test(t)) return "주택 도급";
  if (/\[(더벨|기획|분석|이슈|심층|인사이트|마켓인사이트)[^\]]*\]/.test(t)) return "기획";
  if (/목표 ?주가|목표가|투자의견/.test(t)) return "목표가";
  // 총수·CEO 말('구광모, AI 시대 빅테크 지목…핵심은 협력과 속도')은 계약이 아님
  if (/지목|강조|당부|주문했|메시지|핵심은|화두/.test(t)) return "발언";
  return null;
}
// 주소에 박힌 기사 날짜(sentv202612180162, key=202612111521…, /2026/12/21/)가 어제보다 앞이면 지난 기사
export function urlDate(url) {
  for (const m of String(url).matchAll(/(20\d\d)[\/-]?(0[1-9]|1[0-2])[\/-]?(0[1-9]|[12]\d|3[01])/g)) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}
export function staleUrl(url, now = Date.now()) {
  const d = urlDate(url);
  if (!d) return false;
  const y = new Date(now + 9 * 3600e3 - 864e5).toISOString().slice(0, 10), next = new Date(now + 9 * 3600e3 + 864e5).toISOString().slice(0, 10);
  return d < y && d >= "2020-01-01" && d <= next;
}
// ── 2026-12-03 사용자 선택: 번개맞은뉴스(t.me/stock_messenger4, 8/1~12/3 1,351개) 분석 → '재료'에 더해 두 갈래 추가 ──
// 큰 흐름: 회사 이름이 없어도 빅네임·주도테마 이야기 + 실제 진전(등장·공개·최초·조원 투자·준공…). 추측(기대·수혜·전망·검토)·목표가는 계속 뺌. 하루 5건, 1시간 간격, 테마당 하루 1건
const FLOW_SUBJ = /휴머노이드|로봇|우주|위성|발사체|저궤도|HBM|데이터센터|양자|원전|SMR|전고체|자율주행|AI ?반도체|AI ?칩|GPU|방산|조선|LNG|변압기|전력망|디스플레이|유리기판|CPO|피지컬 ?AI|AI 모델/;
const FLOW_PROG = /등장|공개|개발|출시|발표|선정|돌파|최초|처음|만에|최대|\d+조|억 ?달러|투자|준공|착공|통과|승인|양산|가동|로드맵|착수|합의|타결|체결|확정|완공|성공|첫|투입|실증|돌입|진출/;
const FLOW_EXCL = /전망|관측|우려|논란|의혹|목표가|투자의견|리포트|분석|진단|해설|인터뷰|[\[(](기고|칼럼|사설|시론|오피니언|기획)|특징주|급등|급락|상한가|하한가|강세|약세|주가/;
export function liveFlow(t, leads = []) {
  if (IMP_SPEC.test(t) || FLOW_EXCL.test(t) || JUNK.test(t) || POLITICS.test(t) || IMP_SOCIAL.test(t) || IMP_SPORT.test(t) || IMP_PUBLIC.test(t) || IMP_MORE.test(t) || /컨설팅|지원|부울경|동남권|지자체|[가-힣]{2}시,|[가-힣]{2}도,/.test(t)) return false;
  // 업종 낱말만으론 부족 — 빅네임·AI 모델·주도주/주도섹터가 있거나, 업종 낱말 + 최초·세계·1천억 넘는 금액일 때만(2026-12-04 '부울경 투자공사 500억'·'ICO 컨설팅 출시'가 나감)
  const strong = BIG.test(t) || AI_MODEL.test(t) || leads.some((w) => w.length >= 2 && t.includes(w));
  const subj = strong || (FLOW_SUBJ.test(t) && (/최초|세계|처음|만에/.test(t) || bigMoney(t)));
  return subj && FLOW_PROG.test(t);
}
// ── 2026-12-04 사용자 1순위: '증시의 흐름, 돈의 흐름, 시장의 내러티브, 센티에 영향을 주는 기사' ──
// 오늘 '오픈AI 매출 목표 20% 미달 → 코스피 5% 급락·사이드카'를 통째로 놓침(회사 재료 위주 필터라서).
// 내러티브 = 빅네임·AI 모델·매크로 낱말이 최근 90분 안에 언론사 3곳 이상에서 '시장 영향'과 함께 쏟아지는 것. 낱말마다 6시간에 1번
const MACRO = /파월|연준|FOMC|금리 ?(인하|인상|동결)|관세|국채 ?금리|엔 ?캐리|유가|CPI|PCE|고용 ?지표|셧다운|환율|위안화|엔화|트럼프/;
const IMPACT = /코스피|코스닥|증시|나스닥|S&P|반도체주|주가|시총|급락|급등|폭락|폭등|쇼크|악재|호재|충격|휘청|와르르|하락 ?전환|상승 ?전환|발 |발\)|발…|빨간불|비상|미달|하회|상회|서프라이즈|둔화|부진/;
const NARR_EXCL = /\[[^\]]*(기고|칼럼|사설|시론|오피니언|기획|인터뷰|인물|食전食후|증시|시황|브리핑|MUST|모닝|굿모닝|이모저모|마감)[^\]]*\]|\?|무슨|목표가|목표주가|리포트|證|투자의견|ETF|펀드|여행|관광|들썩|특징주/;
const MKTWORD = /코스피|코스닥|증시|나스닥|S&P|반도체주|亞 증시|시총/;
const wordsOf = (t) => [...new Set([BIG, AI_MODEL, MACRO].flatMap((re) => t.match(new RegExp(re.source, "g")) || []))];
export function narrativeOf(t, items, now) {
  // 보낼 기사 자체도 '시장이 움직였다' 또는 '실적·매출 충격'을 말해야 함(같은 회사 다른 소식 말고)
  if (JUNK.test(t) || POLITICS.test(t) || IMP_SOCIAL.test(t) || NARR_EXCL.test(t) || !(MKTWORD.test(t) || /매출|실적|가이던스|미달|하회|상회|서프라이즈|쇼크|악재/.test(t))) return null;
  for (const w of wordsOf(t)) {
    const hit = items.filter((x) => { if (x.minor) return false; const at = Date.parse(x.t + ":00+09:00"); return now - at < 90 * 60e3 && at <= now + 60e3 && x.title.includes(w) && IMPACT.test(x.title) && !NARR_EXCL.test(x.title); });
    // 시장을 실제로 움직였다는 기사(지수·증시 + 그 낱말)가 2건 이상일 때만 — 단순히 많이 나온 소식은 아님
    if (hit.length >= 4 && new Set(hit.map((x) => x.src)).size >= 3 && hit.filter((x) => MKTWORD.test(x.title)).length >= 2) return w;
  }
  return null;
}
// 시장 상황 알림: 사이드카·서킷브레이커·지수 2% 넘는 급변·환율 급변·증안펀드처럼 '지금 시장에 일어난 일'. 하루 6건
const MKT_HALT = /(사이드카|서킷 ?브레이커)/;
const MKT_IDX = /(코스피|코스닥|나스닥|닛케이|필라델피아 반도체)[^…]{0,20}?(\d+(?:\.\d+)?)%[^…]{0,12}?(급락|급등|폭락|폭등|하락|상승|빠져|올라|밀려|뛰어)/;
const MKT_LVL = /(코스피|코스닥)[^…]{0,12}?[\d,]{3,6}\s?선?[^…]{0,8}?(돌파|붕괴|탈환|회복|무너|내줘|반납|추락|후퇴)/;
const MKT_FX = /(환율|원·달러|원달러)[^…]{0,14}?[\d,]{5}(?:\.\d+)?\s?원[^…]{0,10}?(돌파|넘|급등|급락|폭등|최고|최저)/;
// 코인 5% 넘는 급변도 시장 알림(2026-12-03 20:45 '비트코인, 빅테크 성명에 11%대 급락'이 밤에 안 나감)
const MKT_COIN = /(비트코인|이더리움|가상자산|암호화폐)[^…]{0,20}?(\d+(?:\.\d+)?)%[^…]{0,12}?(급락|급등|폭락|폭등|하락|상승|빠져|올라)/;
const MKT_POLICY = /(증안펀드|증시안정).{0,12}(투입|가동|집행|출동)|공매도 (전면 )?(금지|재개)|거래 ?중단|매매 ?정지/;
export function liveMarket(t, now = Date.now()) {
  if (JUNK.test(t) || /\?|칼럼|기고|사설|인터뷰|ETF|펀드 수익|입성|상장 ?첫 ?날|상장 ?첫 ?거래|공모가|새내기|공모주|\[마감시황\]|\[[^\]]*식후\]/.test(t)) return false;
  // 국내 지수 소식은 평일 09:00~16:00(마감 직후까지)만: 12-30 05:21 어제 장마감 기사 '코스피 5,200선 회복 마감…코스닥 3%대 급등'이 나감(사용자 "쓸데없이나간거라 좀 그래"). 야간선물은 밤에도 새 소식
  const k = new Date(now + 9 * 3600e3), hm = k.getUTCHours() * 100 + k.getUTCMinutes(), dow = k.getUTCDay();
  if (/코스피|코스닥/.test(t) && !/야간/.test(t) && (hm < 900 || hm > 1600 || dow === 0 || dow === 6) && !MKT_FX.test(t) && !MKT_POLICY.test(t) && !MKT_COIN.test(t)) return false;
  // 사이드카·서킷은 '발동' 낱말이 없어도('코스피·코스닥 시장 매도 사이드카…') 잡음 — 2026-12-04 15:02 놓침
  if (MKT_HALT.test(t) && /발동|해제|\[속보\]|매도 ?사이드카|매수 ?사이드카|서킷 ?브레이커/.test(t)) return true;
  if (IMP_SPEC.test(t) || /전망|분석|진단|왜|이유|랠리|까지|에도|미지수|분수령|신중론|함구령|약정|모은|시도|\[[^\]]*\]/.test(t)) return false;
  const m = t.match(MKT_IDX);
  // 국내 지수는 3% 넘을 때만(2%대는 흔함), 해외 지수는 2%
  if (m && +m[2] >= (/코스피|코스닥/.test(m[1]) ? 3 : 2)) return true;
  const cm = t.match(MKT_COIN);
  if (cm && +cm[2] >= 5) return true;
  // 지수 '선 탈환·붕괴'는 장중(09~15:30)에만 — 장 끝난 뒤 기사는 지난 소식(2026-12-04 00:12 '코스피 5500선 탈환')
  return (MKT_LVL.test(t) && hm >= 900 && hm <= 1530) || MKT_FX.test(t) || MKT_POLICY.test(t);
}
// 같은 사건은 시간이 아니라 '새 사실'로 거름(2026-12-04 사용자: '하나만 내면 되지' + '시간으로 락을 걸면 속보가 반영이 안 되잖아')
// 사건 = 시장(국내·미국·일본·코인·환율) + 방향. 이미 보낸 것에 없는 사실(더 큰 낙폭 구간, 새 사이드카·서킷, 새 원인, 증안펀드 등)이 있을 때만 다시 보냄
const STEPS = [3, 5, 7, 10, 15, 20, 30];
export function mktFacts(t) {
  const subj = /비트코인|이더리움|가상자산|암호화폐/.test(t) ? "coin" : /환율|원·달러|원달러/.test(t) ? "fx" : /나스닥|S&P|다우|뉴욕증시|필라델피아/.test(t) ? "us" : /닛케이/.test(t) ? "jp" : /코스피|코스닥|국내 ?증시|사이드카|서킷|증안펀드|공매도/.test(t) ? "kr" : null;
  const dir = /급락|하락|폭락|매도 ?사이드카|추락|후퇴|반납|휘청|와르르|붕괴|무너|내줘|뚝|하회|검은|약세/.test(t) ? "down" : /급등|상승|폭등|매수 ?사이드카|돌파|탈환|회복|치솟|강세/.test(t) ? "up" : "";
  const f = new Set();
  const pct = Math.max(0, ...[...t.matchAll(/(\d+(?:\.\d+)?)\s?%/g)].map((m) => +m[1]));
  const step = STEPS.filter((x) => pct >= x).pop();
  if (step) f.add("p" + step);
  if (MKT_HALT.test(t)) {
    const both = /양 ?시장|코스피·코스닥|코스피와 코스닥|유가증권·코스닥/.test(t);
    if (/서킷/.test(t)) f.add("cb" + ((t.match(/(\d)단계/) || [])[1] || "1"));
    else { if (both || /코스피|유가증권/.test(t) || !/코스닥/.test(t)) f.add("sc-ks"); if (both || /코스닥/.test(t)) f.add("sc-kq"); }
    f.add("p5"); // 사이드카 = 이미 5% 안팎 급변 — 뒤따르는 '4%대 급락'은 새 사실 아님
  }
  if (/증안펀드|공매도/.test(t)) f.add("policy");
  for (const w of wordsOf(t)) f.add("w:" + w);
  return { key: subj ? subj + ":" + dir : null, facts: f };
}
// 이미 보낸 시장·이슈 알림에 비해 새 사실이 있나
// word: 시장 이슈(🔥)의 중심 낱말 — 이미 알린 원인이면 그 이야기는 끝(시장 변화는 🚨 시장 알림이 맡음)
export function newsWorthy(t, sentList, word) {
  const { key, facts } = mktFacts(t);
  const prev = sentList.filter((x) => x.lane === "시장" || x.lane === "내러티브");
  const seenWords = new Set(prev.flatMap((x) => [...mktFacts(x.title).facts].filter((y) => y.startsWith("w:"))));
  if (word) return !seenWords.has("w:" + word);
  if (!key) return [...facts].some((y) => y.startsWith("w:") && !seenWords.has(y));
  const same = prev.filter((x) => mktFacts(x.title).key === key);
  if (!same.length) return true;
  const had = new Set(same.flatMap((x) => [...mktFacts(x.title).facts]));
  for (const w of seenWords) had.add(w);
  // 낙폭 구간은 더 큰 구간일 때만 새 사실
  const maxStep = Math.max(0, ...[...had].filter((y) => /^p\d/.test(y)).map((y) => +y.slice(1)));
  return [...facts].some((y) => (/^p\d/.test(y) ? +y.slice(1) > maxStep : !had.has(y)));
}
// 시장 알림 종류(같은 종류는 몇 시간에 한 번만: 비트코인 급락이 밤새 4번 나감)
export const mktKind = (t) => MKT_COIN.test(t) ? "coin" : MKT_HALT.test(t) ? "halt" : MKT_FX.test(t) ? "fx" : /나스닥|다우|S&P|필라델피아|닛케이/.test(t) ? "us" : /코스닥/.test(t) ? "kq" : /코스피/.test(t) ? "ks" : "etc";
const MKT_DAILY = 8, NARR_DAILY = 4;
// ── 밤사이(평일 20~07시·주말) 속보 — 2026-12-03 사용자 '밤사이 중요한 뉴스도 가긴 가야지' ──
// 밤엔 정말 큰 것만: 🚨 시장(나스닥 급변·환율 등), 빅네임 재료, 1,000억 넘는 재료. 큰 흐름은 안 보냄. 날짜별 밤 최대 6건
// 22~07시엔 무음 전송(disable_notification) — 구독자 잠 깨우지 않게
const NIGHT_MAX = 6;
const bigMoney = (t) => /\d+(?:\.\d+)?\s?조/.test(t) || /(\d+(?:\.\d+)?)\s?억\s?달러/.test(t) || [...t.matchAll(/([\d,]+)\s?억/g)].some((m) => +m[1].replace(/,/g, "") >= 1000);
export const isNight = (now = Date.now()) => { const k = new Date(now + 9 * 3600e3); const h = k.getUTCHours(), dow = k.getUTCDay(); return dow === 0 || dow === 6 || h >= 20 || h < 7; };
export const isQuiet = (now = Date.now()) => { const h = new Date(now + 9 * 3600e3).getUTCHours(); return h >= 22 || h < 7; };
// 2026-12-24 사용자 "텔방은 이런거말고 시장흐름 바꾸는 지정학뉴스": 회사 하나짜리 재료·흐름 갈래는 텔방에서 뺌.
// 판이 바뀌는 소식(전환 = 시장 전체, 판도 = 섹터·테마 심리가 구조적으로 변함)만 tools/tgturn.mjs 가 골라 보냄. 앱 당일뉴스 후보 기록은 그대로
const TURN_LANES = new Set(["전환", "판도"]), TURN_DAILY = 12, TURN_MAX_AGE = 20 * 60e3, TURN_SAME_KEEP = 3 * 3600e3;
// 6분에 한 번 도는 다른 검색어와 달리 매번 보는 검색어(장중 속보가 늦지 않게)
const FAST_Q = ["속보", "트럼프"];
// 12-25: 밤(20~07시·주말)엔 5분 루프마다 검색어 91개를 전부 돌려 밤 호출만 하루 8,500번쯤 → 12-17부터 평일 밤 21:30~23:40 사이에 하루 25,000번 한도가 바닥나 자정까지 뉴스가 끊김
//  → 시장 전체를 움직이는 검색어(NIGHT_CORE)는 매번, 나머지는 3조로 나눠 세 번에 한 번(약 20분 간격). 그만큼 뒤로 더 넓게 봐서(NIGHT_BACK) 빠지는 기사는 없게
const NIGHT_CORE = new Set(["속보", "트럼프", "단독", "뉴욕증시", "코스피", "증시 정책", "반도체", "엔비디아", "SK하이닉스", "오픈AI", "환율", "국채 금리", "연준", "관세", "통상", "중동", "국제유가", "우크라이나", "북한", "비트코인", "사이드카", "서킷브레이커", "미국 특징주", "美증시 특징주", "빅테크", "테슬라"]);
const NIGHT_TURNS = 3, NIGHT_BACK = 35 * 60e3;
export const liveQueries = (turn, night, all = liveQ()) => [...new Set([...FAST_Q, ...(night ? [...all.filter((q) => NIGHT_CORE.has(q)), ...all.filter((q) => !NIGHT_CORE.has(q)).filter((_, i) => i % NIGHT_TURNS === turn % NIGHT_TURNS)] : all.filter((_, i) => i % LIVE_GROUPS === turn))])];
const LIVE_MAX_AGE = 10 * 60e3;

// 당일뉴스 자동 채우기용으로 지난 기사를 며칠 남김(2026-12-06: 월요일 아침엔 일요일 기사만 남아 금·토 기사가 빠지던 문제)
const HIST_DAYS = 4;
const kstMin = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 16);
async function live(outFile, oldFile) {
  const now = Date.now(), today = new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
  let st = {};
  try { st = JSON.parse(fs.readFileSync(oldFile, "utf8")); } catch {}
  // 날짜가 바뀌면 어제 모은 기사는 prev 로 넘김 — 08:20 당일뉴스 자동 채우기가 '전날 낮 ~ 오늘 아침' 기사를 씀(tools/autonews.mjs)
  if (st.date !== today) st = { date: today, sent: [], seen: [], items: [], prev: st.items || [], prevDate: st.date, hist: [...(st.hist || []), ...(st.items || [])].filter((x) => x.t >= kstMin(now - HIST_DAYS * 864e5)), turn: st.turn, turnSeen: st.turnSeen, prevSent: [...(st.prevSent || []), ...(st.sent || [])].filter((x) => x.at && now - x.at < (TURN_LANES.has(x.lane) ? 36 : 12) * 3600e3), listed: st.listed, listedAt: st.listedAt, listedFail: st.listedFail, moods: st.moods };
  st.items = st.items || [];
  const save = () => outFile && fs.writeFileSync(outFile, JSON.stringify(st));
  if (!process.env.NAVER_CLIENT_ID || !process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_CHAT) { console.log("키 없음 — 실시간 뉴스 건너뜀"); return save(); }
  // 처음(또는 오래 끊겼다 다시) 돌 때는 최근 10분만 봄 — 몰아서 보내지 않게
  // 검색어마다 6분에 한 번 돌므로 넉넉히 10분 겹쳐 봄(이미 본 기사는 seen 으로 거름)
  st.turn = ((st.turn ?? -1) + 1) % LIVE_GROUPS;
  const night = isNight(now);
  const since = night ? now - NIGHT_BACK : Math.max(st.last || 0, now - 10 * 60e3) - 10 * 60e3;
  st.seen = st.seen || [];
  const seen = new Set(st.seen);
  const extraQ = [...EXTRA_Q, ...leadQ(leadWords(new Date(now + 9 * 3600e3 + 86400e3).toISOString().slice(0, 10)), liveQ())];
  const cands = (await liveCandidates(since, liveQueries(st.turn, night), extraQ.filter((_, i) => i % LIVE_GROUPS === st.turn))).filter((c) => !seen.has(c.url) && !PHOTO_URL.test(c.url) && !PHOTO_T.test(c.title));
  // TG_LIVE_SEND=1 일 때만 실제로 보냄. 아니면 '보냈을 기사'만 기록(시험 운영)
  const sending = process.env.TG_LIVE_SEND === "1";
  await loadListed(st, now);
  listed(st.listed);
  let n = 0;
  const kst = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 16);
  // 트레이더 언론사 RSS: 당일뉴스 후보로만 기록(최근 24시간, 이미 있는 기사는 건너뜀)
  for (const c of await rssCandidates(now - 24 * 3600e3))
    if (!st.items.some((x) => x.url === c.url || similar(x.title, c.title) >= SAME))
      st.items.push({ t: kst(c.t), title: c.title, url: c.url, src: c.src, why: c.why, sector: c.sector, s: +liveScore(c).toFixed(1), rss: true });
  // 판이 바뀌는 소식 고르기: 이번에 새로 들어온 기사 중 후보만 AI에 한 번에 물음(비슷한 제목을 3시간 안에 이미 봤으면 다시 안 물음)
  const recentSent = [...(st.prevSent || []), ...st.sent].filter((x) => !x.dry);
  st.turnSeen = (st.turnSeen || []).filter((x) => now - x.t < TURN_SAME_KEEP);
  const turnPool = [];
  for (const c of cands) {
    if (c.minor || c.xq || now - c.t > TURN_MAX_AGE || staleUrl(c.url, now) || !turnCand(c.title)) continue;
    if ([...st.turnSeen, ...turnPool].some((x) => similar(x.title, c.title) >= 0.7)) continue;
    turnPool.push(c);
  }
  const picked = await judgeTurns(turnPool, recentSent);
  if (picked) st.turnSeen.push(...turnPool.map((c) => ({ t: now, title: c.title })));
  else console.log("텔방 속보 AI 판정 실패 — 규칙으로 대신");
  const recentNews = picked ? [] : [...st.items.map((x) => ({ ...x, t: Date.parse(x.t + ":00+09:00") })), ...cands].filter((x) => now - x.t < 3600e3);
  const turnOf = new Map((picked || turnPool.filter((c) => turnRule(c, recentNews, recentSent, now)).slice(0, 1).map((c) => ({ ...c, kind: "시장" }))).map((c) => [c.url, c]));
  for (const c of cands) {
    // 기준을 넘은 기사는 보내든 말든 모두 items 에 기록(같은 소식은 하나만)
    if (!st.items.some((x) => x.url === c.url || similar(x.title, c.title) >= SAME))
      st.items.push({ t: kst(c.t), title: c.title, url: c.url, src: c.src, why: c.why, sector: c.sector, s: +liveScore(c).toFixed(1), ...(c.minor ? { minor: true } : {}) });
  }
  // 점수 높은 기사부터 보냄(3분에 1건이라 밀리면 약한 기사가 빠짐)
  for (const c of [...cands].sort((a, b) => liveScore(b) - liveScore(a))) {
    // 한 번에·하루에 너무 많으면 남은 건 다음 차례로 미룸(seen 에 안 넣으니 버려지지 않음)
    // 시험 운영 때 '보냈을 기사'는 세지 않음. 2026-12-03은 아침 몰아 보내기로 09:04에 100건이 차서 09시부터 다시 셈(사용자 승인)
    if (c.xq) continue;   // 추가 검색어로만 잡힌 기사는 당일뉴스 후보 기록까지만. seen 에도 안 넣어 원래 검색어가 잡으면 평소대로 판단
    const real = st.sent.filter((x) => !x.dry && !(st.date === "2026-12-03" && x.t < "09:05"));
    if (sending && (real.length >= LIVE_DAILY || n >= LIVE_PER_RUN)) break;
    st.seen.push(c.url);
    if (c.minor) continue;   // 목록에 없는 언론사 기사는 당일뉴스 후보로만(텔방엔 안 보냄)
    const turn = turnOf.get(c.url);
    // 2026-12-03 사용자 승인: 나온 지 10분 넘은 기사는 안 보냄(밀린 기사 몰아 보내기 방지). 판이 바뀌는 소식은 20분까지
    if (staleUrl(c.url, now) || now - c.t > (turn ? TURN_MAX_AGE : LIVE_MAX_AGE)) continue;
    const todays = st.sent.filter((x) => !x.dry);
    // 시장 숫자(사이드카·지수 급변·환율) → 판이 바뀌는 소식 → 시장 이슈(여러 곳이 한꺼번에 전하는 증시 충격). 셋 다 아니면 앱 당일뉴스 기록에만
    const pool = [...todays, ...(st.prevSent || [])];
    let lane = null, narr = null;
    if (!c.appOnly && liveMarket(c.title, now) && (mktKind(c.title) === "halt" || todays.filter((x) => x.lane === "시장" && !x.night && mktKind(x.title) !== "halt").length < MKT_DAILY || night) && newsWorthy(c.title, pool)) lane = "시장";
    if (!lane && turn && todays.filter((x) => TURN_LANES.has(x.lane)).length < TURN_DAILY) lane = turn.kind === "섹터" ? "판도" : "전환";
    if (!lane && !c.appOnly && (narr = narrativeOf(c.title, st.items, now))) {
      if (todays.filter((x) => x.lane === "내러티브" && !x.night).length < NARR_DAILY && newsWorthy(c.title, pool, narr)) lane = "내러티브";
      else narr = null;
    }
    if (!lane) continue;
    if (night && !TURN_LANES.has(lane) && todays.filter((x) => x.night && !TURN_LANES.has(x.lane)).length >= NIGHT_MAX) continue;
    // 같은 사건 거르기: 판이 바뀌는 소식은 판정할 때 이미 보낸 제목과 견줬으므로(상원 통과 → 하원 통과는 새 소식) 거의 같은 제목만 거름
    if (pool.some((x) => x.url === c.url || (TURN_LANES.has(lane) ? similar(x.title, c.title) >= 0.92 : sameEvent(x.title, c.title) || sameDeal(x.title, c.title) || sameTopic(x.title, c.title)))) continue;
    if (sending) { try { await send(liveText(c, lane), isQuiet(now)); st.lastSend = now; } catch (e) { console.log(e.message); break; } }
    st.sent.push({ t: new Date(now + 9 * 3600e3).toISOString().slice(11, 16), at: now, lane, word: narr || undefined, turn: turn?.turnWhy || undefined, night: night || undefined, title: c.title, url: c.url, src: c.src, why: c.why, sector: c.sector, dry: !sending || undefined });
    // 1분 요약 '돈의 심리' 자동 초안용: 날짜별로 보낸 시장·시장 이슈 기사 제목을 최근 10일치 남김(사람이 쓴 mood 가 있으면 화면은 그걸 씀)
    if (sending && (lane === "시장" || lane === "내러티브")) {
      const m = (st.moods ||= {});
      (m[today] ||= []).push({ t: st.sent.at(-1).t, lane, title: c.title, url: c.url });
      for (const d of Object.keys(m).sort().slice(0, -10)) delete m[d];
    }
    if (sending) save();   // 보낸 즉시 적음 — 뒤에서 죽어도 같은 기사를 또 보내지 않게(12-29)
    n++; console.log("보냄", lane, c.why, c.title);
  }
  if (st.seen.length > 3000) st.seen = st.seen.slice(-3000);
  st.last = now;
  save();
  console.log(`실시간 뉴스 후보 ${cands.length}건, 보냄 ${n}건 (오늘 ${st.sent.length}건)`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === "--live") return live(args[1], args[2]);
  if (args[0] === "--live-dry") {
    for (const t of args.slice(1)) console.log(liveWorthy(t) || "-", sectorOf(t), t);
    if (args.length === 1) for (const c of await liveCandidates(Date.now() - 6 * 3600e3)) console.log(c.why, c.src, c.title);
    return;
  }
  if (args[0] === "--dry") {
    const log = JSON.parse(fs.readFileSync(args[1], "utf8"));
    const items = pick(log, { lead: leadWords(log.date) });
    for (const c of items) console.log(c.s.toFixed(1), c.theme, c.title);
    console.log("\n" + message(log, items));
    return;
  }
  const token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT;
  if (!token || !chat) { console.log("텔레그램 토큰·채널 없음 — 건너뜀"); return; }
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const file = path.join(args[0], "log", `${today}.json`);
  if (!fs.existsSync(file)) { console.log("오늘 기록 없음 — 건너뜀"); return; }
  const log = JSON.parse(fs.readFileSync(file, "utf8"));
  if (log.tgSent) { console.log("오늘 이미 보냄", log.tgSent); return; }
  // 2026-12-13: Claude가 고른 당일뉴스(tools/newspick.mjs)가 있으면 그중 텔방용(tg)으로 표시한 기사를 보냄 — 앱 화면과 텔방이 엇갈리지 않게
  const aiTg = log.ai ? (log.shown || []).filter((c) => c.tg).slice(0, 8).map((c) => ({ ...c, src: c.src || outletOf(c.url).host || "" })) : [];
  const items = aiTg.length >= 3 ? aiTg : pick(log, { lead: leadWords(today) });
  if (items.length < 3) { console.log("보낼 기사가 너무 적음 — 건너뜀"); return; }
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chat, text: message(log, items), parse_mode: "HTML", disable_web_page_preview: true }),
    signal: AbortSignal.timeout(20000),
  });
  const j = await res.json();
  if (!j.ok) { console.log("텔레그램 실패", j.error_code, j.description); process.exitCode = 0; return; }
  log.tgSent = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16);
  log.tgPicked = items.map((c) => c.url);
  fs.writeFileSync(file, JSON.stringify(log, null, 1));
  console.log(`장전 핵심 뉴스 ${items.length}건 보냄`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
  if (process.argv[2] === "--live") process.exit(process.exitCode || 0);   // 시간 넘긴 AI 요청이 남아 있어도 이어달리기를 붙잡지 않게
}
