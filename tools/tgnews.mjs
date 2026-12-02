/* 돈산 텔레그램 채널(@donsan4)에 08:30 '장전 핵심 뉴스' 묶음을 보냅니다.
 *
 *   TELEGRAM_BOT_TOKEN=... TELEGRAM_CHAT=@donsan4 node tools/tgnews.mjs <news-log 폴더>
 *   node tools/tgnews.mjs --dry <log json 파일>   (보내지 않고 고른 결과·메시지만 출력)
 *
 * autonews.yml 의 08:20 수집 직후 실행. 재료는 tools/autonews.mjs 가 남긴 news-log 후보(테마별 상위 10묶음).
 * 고르는 기준 = 텔레그램 채널 5곳 분석(스톡메신저·급등일보 등)에서 뽑은 로직:
 *  · 빅네임(엔비디아·애플·스페이스X·앤트로픽 등) + 거래 동사(공급·수주·계약·납품·협업·투자) → 최우선
 *  · [단독] 가산, [속보] 소폭 가산, 제목에 금액(억·조·달러) 가산, 재료 유형(수주·투자·M&A) 가산, 여러 언론사가 다룰수록 가산
 *  · 해킹·유출·구속·적발 같은 사건 기사는 감점
 *  · 특징주·급등·상한가·마감 시황처럼 '주가가 움직인 뒤 쓴 기사'는 제외
 *  · 시장 전체 뉴스(증시·금리·환율·관세·지정학)는 합쳐 최대 2건, 테마당 최대 2건, 전체 7건
 *
 *   node tools/tgnews.mjs --live <새 상태 json> [이전 상태 json]   (실시간 속보: 네이버 최신 기사 → 기준 넘는 것만 바로 전송)
 *   node tools/tgnews.mjs --live-dry                                  (보내지 않고 지금 기준에 걸리는 기사만 출력)
 * 실시간은 .github/workflows/disclosure.yml 의 1분 루프에서 매번(평일 07~20시, 검색어 22개를 두 조로 번갈아) 돌고, 상태(보낸 제목)는 disclosure-data 브랜치 tgnews.json.
 * 실시간 속보도 [테마·섹터]를 붙여 보냄(당일뉴스 테마 낱말 → 일반 업종 → 없으면 기타).
 * 실시간 기준(하나라도): 빅네임+거래 동사 / [단독]+(거래·금액·빅네임) / 상장사+거래 동사+(금액·[단독]).
 *   이름 있는 언론사 기사만, 반응·사건 기사 제외, 같은 소식은 하루 한 번, 하루 최대 15건.
 * 보내는 것: 기사 제목·언론사·원문 링크뿐(본문·요약 없음). 신선·연속·확장 라벨은 앱 전용이라 넣지 않음.
 */
import fs from "node:fs";
import path from "node:path";
import { similar, outletOf, companiesOf, THEMES } from "./autonews.mjs";

const TOTAL = 7, PER_THEME = 2, MARKET_MAX = 2;
const MARKET_THEMES = new Set(["증시·정책", "금리·환율", "관세·통상", "지정학·유가"]);
const BIG = /엔비디아|애플|테슬라|스페이스X|스페이스엑스|앤트로픽|오픈AI|OpenAI|구글|알파벳|마이크로소프트|MS|아마존|메타|브로드컴|TSMC|마이크론|AMD|퀄컴|록히드|보잉|웨이모|삼성전자|SK하이닉스|하이닉스|현대차|LG에너지|빅테크|美 국방부|미 국방부|나토|NATO/;
const DEAL = /공급|수주|계약|납품|협업|협력|파트너|투자 유치|투자|공동 ?개발|채택|선정|인수|합병|지분|MOU|양해각서|독점|승인|허가|기술이전|기술수출/;
const MONEY = /\d[\d,.]*\s?(억|조|만 ?달러|억 ?달러|달러)/;
const NOISE = /해킹|유출|구속|적발|압수수색|기소|검찰|소송|사기|횡령|시세조종|사고|화재|사망/;
const REACTION = /특징주|급등|급락|상한가|하한가|강세|약세|들썩|훨훨|폭등|폭락|신고가|장중|마감|장종료|장 ?초반|\d+(\.\d+)?%\s?(↑|↓|상승|하락|올라|내려)|오른 \d|내린 \d|\(\d보\)/;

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

export function pick(log) {
  const all = [];
  for (const t of log.themes || []) for (const c of t.candidates || []) {
    if (REACTION.test(c.title)) continue;
    all.push({ ...c, theme: t.theme, s: score(c) });
  }
  all.sort((a, b) => b.s - a.s);
  const out = [], perTheme = {}, seen = new Set();
  let market = 0;
  for (const c of all) {
    if (out.length >= TOTAL) break;
    if (seen.has(c.url)) continue;
    if ((perTheme[c.theme] || 0) >= PER_THEME) continue;
    if (MARKET_THEMES.has(c.theme) && market >= MARKET_MAX) continue;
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
// 실시간 기준은 모두 '거래 동사' 또는 [단독]이 있어야 통과 → 그 낱말들을 검색어로 쓰면 새는 기사가 없음.
// 22개를 두 조로 나눠 1분마다 번갈아 조회(검색어마다 2분 간격, 최신 100건씩).
const LIVE_Q = ["단독", "공급", "수주", "계약", "납품", "협업", "협력", "파트너", "투자", "공동개발", "채택",
  "선정", "인수", "합병", "지분", "MOU", "독점", "승인", "허가", "기술이전", "기술수출", "양해각서"];
const LIVE_DAILY = 15, LIVE_PER_RUN = 3, SAME = 0.55;
const JUNK = /\[(포토|사진|영상|인사|부고|게시판|광고|AD|카드뉴스|그래픽|표)\]|사설|칼럼|오피니언|기자수첩|\[기고\]|\[시론\]|운세|헤드라인|주요뉴스|브리핑|이 시각|\[마켓/;
const strip = (x) => String(x || "").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

export function liveWorthy(title) {
  if (JUNK.test(title) || REACTION.test(title) || NOISE.test(title)) return null;
  const big = BIG.test(title), deal = DEAL.test(title), money = MONEY.test(title), excl = /\[단독\]|단독\]/.test(title);
  const cos = companiesOf(title);
  // 종목 목록(data/codes.js)이 작아서, "회사명, …" 꼴 제목의 주어도 회사로 봄 (정부·부처·지자체 제외)
  const subj = (title.replace(/^\[[^\]]+\]\s*/, "").match(/^([^\s,…·"']{2,15}),/) || [])[1];
  if (subj && !/정부|대통령|국회|[부처청원시도군구위]$|협회|공사$|공단$|연구원$|대학/.test(subj)) cos.push(subj);
  if (big && deal) return "빅네임";
  if (excl && (deal || money || big)) return "단독";
  if (cos.length && deal && (money || excl)) return "거래";
  return null;
}

async function naverLatest(query) {
  const url = `https://naverapihub.apigw.ntruss.com/search/v1/news?query=${encodeURIComponent(query)}&display=100&start=1&sort=date&format=json`;
  const res = await fetch(url, {
    headers: { "X-NCP-APIGW-API-KEY-ID": process.env.NAVER_CLIENT_ID, "X-NCP-APIGW-API-KEY": process.env.NAVER_CLIENT_SECRET },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`네이버 HTTP ${res.status}`);
  return ((await res.json()).items || []).map((it) => ({ t: Date.parse(it.pubDate), title: strip(it.title), url: it.originallink || it.link }));
}

export async function liveCandidates(since, queries = LIVE_Q) {
  const out = [];
  for (const q of queries) {
    let items = [];
    try { items = await naverLatest(q); } catch (e) { console.log(q, e.message); }
    for (const it of items) {
      if (!(it.t >= since) || out.some((o) => o.url === it.url)) continue;
      const src = outletOf(it.url).name;
      if (!src) continue;                 // 이름 있는 언론사만
      const why = liveWorthy(it.title);
      if (why) out.push({ ...it, src, why, sector: sectorOf(it.title) });
    }
    await new Promise((ok) => setTimeout(ok, 150));
  }
  return out.sort((a, b) => a.t - b.t);
}

// 테마·섹터 분류: 당일뉴스 테마(제목 낱말) → 없으면 일반 업종 → 그래도 없으면 '기타'
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const SECTORS = [
  ...THEMES.filter((t) => !MARKET_THEMES.has(t.name)).map((t) => [t.name, t.must]),
  ["자동차", ["자동차", "현대차", "기아", "완성차", "자율주행", "웨이모", "테슬라"]],
  ["건설·인프라", ["건설", "플랜트", "수주잔고", "인프라", "철도"]],
  ["화장품·소비재", ["화장품", "K뷰티", "뷰티", "식품", "라면", "면세"]],
  ["게임·엔터", ["게임", "엔터", "콘텐츠", "웹툰", "아이돌", "K팝"]],
  ["금융", ["은행", "증권사", "보험", "카드사", "금융지주"]],
  ["통신·플랫폼", ["통신", "네이버", "카카오", "플랫폼"]],
  ["철강·화학", ["철강", "포스코", "석유화학", "화학"]],
  ...THEMES.filter((t) => MARKET_THEMES.has(t.name)).map((t) => [t.name, t.must]),
].map(([name, words]) => [name, new RegExp(words.map(esc).join("|"), "i")]);
export const sectorOf = (title) => (SECTORS.find(([, re]) => re.test(title)) || ["기타"])[0];

const liveText = (c) => `🗞 <b>[${h(c.sector)}]</b> <a href="${h(c.url)}">${h(c.title)}</a> <i>${h(c.src)}</i>`;

async function send(text) {
  const res = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT, text, parse_mode: "HTML", disable_web_page_preview: true }),
    signal: AbortSignal.timeout(20000),
  });
  const j = await res.json();
  if (!j.ok) throw new Error(`텔레그램 실패 ${j.error_code} ${j.description}`);
}

async function live(outFile, oldFile) {
  const now = Date.now(), today = new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
  let st = {};
  try { st = JSON.parse(fs.readFileSync(oldFile, "utf8")); } catch {}
  if (st.date !== today) st = { date: today, sent: [] };
  const save = () => outFile && fs.writeFileSync(outFile, JSON.stringify(st));
  if (!process.env.NAVER_CLIENT_ID || !process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_CHAT) { console.log("키 없음 — 실시간 뉴스 건너뜀"); return save(); }
  // 처음(또는 오래 끊겼다 다시) 돌 때는 최근 10분만 봄 — 몰아서 보내지 않게
  const since = Math.max(st.last || 0, now - 10 * 60e3) - 3 * 60e3;
  st.turn = st.turn ? 0 : 1;
  const cands = await liveCandidates(since, LIVE_Q.filter((_, i) => i % 2 === st.turn));
  let n = 0;
  for (const c of cands) {
    if (st.sent.length >= LIVE_DAILY || n >= LIVE_PER_RUN) break;
    if (st.sent.some((x) => x.url === c.url || similar(x.title, c.title) >= SAME)) continue;
    try { await send(liveText(c)); } catch (e) { console.log(e.message); break; }
    st.sent.push({ t: new Date(now + 9 * 3600e3).toISOString().slice(11, 16), title: c.title, url: c.url, why: c.why, sector: c.sector });
    n++; console.log("보냄", c.why, c.title);
  }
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
    const items = pick(log);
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
  const items = pick(log);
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

if (import.meta.url === `file://${process.argv[1]}`) await main();
