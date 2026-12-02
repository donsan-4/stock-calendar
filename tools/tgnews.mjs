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
 * 보내는 것: 기사 제목·언론사·원문 링크뿐(본문·요약 없음). 신선·연속·확장 라벨은 앱 전용이라 넣지 않음.
 */
import fs from "node:fs";
import path from "node:path";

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

async function main() {
  const args = process.argv.slice(2);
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

main();
