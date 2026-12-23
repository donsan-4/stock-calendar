/* 재료 판정 장부 — "재료 먼저, 가격 나중" (내부 기록용 · 화면에는 안 붙임)
 * ------------------------------------------------------------
 * 12-09 사용자: "가격이 나오고 나서 재료를 붙이는 게 아니라, 재료가 나오고 나서 가격이 나왔는지 검증할 수 있지 않아?"
 *   → 이미 오른 종목에 재료를 붙이면(생존 편향) 재료가 실제보다 세 보임.
 *     기사를 모은 그 순간, 가격을 보기 전에 판정을 찍고 시각과 함께 잠가 두고, 가격은 나중에 따로 붙인다.
 *
 * 실시간 뉴스 수집(tgnews.mjs --live, disclosure.yml 이어달리기)이 모은 후보 기사(tgnews.json items) 전부를
 *   · 안 오른 것까지 포함해서 (화면에 올라갔는지와 상관없이)
 *   · 제목만 보고(가격·후속 기사·사람 정정 없이) 판정해
 * ledger-data 브랜치 ledger/YYYY-MM-DD.jsonl 에 한 줄씩 덧붙입니다. (날짜 = 판정한 날, 한국 시간)
 *
 * 잠금 방식
 *   · 덧붙이기만 함: 이미 적힌 줄은 절대 다시 쓰지 않음(같은 기사 주소는 한 번만)
 *   · 줄마다 앞 줄의 해시를 이어 붙임(h = sha256(앞 줄 h + 이 줄 내용) 앞 16자) → 중간 줄을 고치면 뒤 해시가 전부 틀어짐
 *   · ledger-data 브랜치는 강제 push 안 함 → 커밋 기록 자체가 "언제 무엇을 적었는지" 증거
 *   · 판정 규칙이 나중에 바뀌어도 지난 줄은 그대로(줄마다 규칙 버전 rv = 커밋 앞 7자리)
 *   · 사람이 고친 값(labels.js)은 여기 섞지 않음 → 나중에 정정 기록으로 따로
 *
 * 한 줄 칸
 *   id  기사 주소 해시          at   판정 시각(한국, 초까지)     t    기사 시각(한국, 수집기 기준)
 *   title·url·src·sector·why   수집기 분류 그대로
 *   kind 재료 종류(아래 KINDS)  big  빅네임 낱말들             amt  제목 속 가장 큰 금액(억 원, 달러는 1,400원)
 *   imp  liveImportant 종류(텔방 '중요' 문턱)   good liveGood 종류(낮 텔방 '확 드는' 문턱)
 *   spec 기자 추측(기대·수혜·가능성…)   ex [단독]
 *   snp  신연확 점수 {f,c,p} + tags(라벨) — strength.js, 가격·후속 기사·사람 정정 없이
 *   stocks 제목 속 상장사 이름
 *   rv 규칙 버전   prev·h 해시 사슬
 *
 * 실행
 *   node tools/ledger.mjs --sync <tgnews.json> <작업 폴더>   (disclosure.yml 루프에서. GH_TOKEN·REPO 필요, 실패해도 수집엔 영향 없음)
 *   node tools/ledger.mjs --dry <tgnews.json>               (판정만 화면에 출력)
 *   node tools/ledger.mjs --verify <ledger/날짜.jsonl>      (해시 사슬 검사)
 * 같은 브랜치 sent/YYYY-MM-DD.jsonl = 텔방 실제 발송 기록(보낸 시각·기사 시각·걸린 분). '속도' 해자 증거(12-13)
 * 결과는 참고 통계용 기록(투자 권유 아님).
 * ============================================================ */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { logWritable, gitUrl } from "./logrepo.mjs";
import { fileURLToPath } from "node:url";
import { liveImportant, liveGood, liveWorthy, listed } from "./tgnews.mjs";
import { companiesOf } from "./autonews.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SNP = (() => { const w = {}; vm.runInNewContext(fs.readFileSync(path.join(ROOT, "strength.js"), "utf8"), { window: w }); return w.SNP; })();
const KST = 9 * 3600e3;
const kstNow = (ms = Date.now()) => new Date(ms + KST).toISOString().slice(0, 19);
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const RV = (process.env.GITHUB_SHA || "").slice(0, 7) || "local";

const amtEok = (t) => { let v = 0; for (const m of t.matchAll(/([\d,.]+)\s?조/g)) v = Math.max(v, +m[1].replace(/,/g, "") * 1e4); for (const m of t.matchAll(/([\d,.]+)\s?억\s?달러/g)) v = Math.max(v, +m[1].replace(/,/g, "") * 1400); for (const m of t.matchAll(/([\d,.]+)\s?억(?!\s?달러)/g)) v = Math.max(v, +m[1].replace(/,/g, "")); return Math.round(v) || 0; };
// ── 재료 종류 ──
// 1순위: 텔방 '중요 재료' 규칙(liveImportant)이 고른 종류(빅네임 협력·수주·계약·M&A·임상·허가·실적·주주환원)
// 그다음: 수집기 분류(why)와 제목 낱말로 나머지를 나눔. 기자 추측 기사는 '추측'으로 따로(좋은 재료 = 사실, 사용자 원칙)
const BIG = /버핏|머스크|젠슨 ?황|손정의|올트먼|엔비디아|NVIDIA|애플|테슬라|스페이스X|스페이스엑스|앤트로픽|오픈AI|OpenAI|구글|알파벳|마이크로소프트|MS|아마존|메타|브로드컴|TSMC|마이크론|AMD|퀄컴|록히드|보잉|웨이모|삼성전자|SK하이닉스|하이닉스|현대차|LG에너지|빅테크|美 국방부|미 국방부|나토|NATO|일라이릴리|노보노디스크|화이자|ASML|인텔|오라클|xAI/g;
const SPEC = /기대감?|수혜|가능성|전망|검토|모색|저울질|노린다|주목|\?|뜯어보니|이유는/;
const GEO = /유가|원유|OPEC|호르무즈|중동|이란|이스라엘|우크라|러시아|북한|대만|전쟁|휴전|종전|공습|미사일/;
const RATE = /국채|금리|연준|FOMC|파월|인플레|CPI|PCE|고용 ?(지표|보고서)|실업률|환율|원[·.]?달러|달러 ?(강세|약세|인덱스|가치)|엔화|위안화/;
const COIN = /비트코인|이더리움|가상자산|암호화폐|스테이블코인|솔라나|리플|체인링크|디파이|DeFi|BTC|ETH/;
const TRADE = /관세|무역 ?협상|수출 ?통제|제재|희토류/;
const IPO = /상장 (첫날|이틀째|예정)|신규 ?상장|공모(주|가)|수요예측|청약|IPO|코스닥 입성|유가증권시장 입성/;
const DEV = /개발|출시|공개|특허|인증|양산|상용화|국산화|샘플|탑재|진출|증설|착공|가동/;
export const KINDS = ["빅네임 협력", "수주·계약", "M&A", "임상·허가", "실적", "주주환원", "정책", "미장 시황", "해외 연동", "지정학·유가", "금리·환율", "관세·통상", "가상자산", "신규상장", "반박", "빅네임 소식", "개발·출시", "추측", "시장", "기타"];
const US_MKT = /뉴욕 ?증시|미국 ?증시|美 ?증시|미 증시|(나스닥|다우|S&P ?500|러셀 ?2000|필라델피아 ?반도체|반도체지수)[^…]{0,12}(상승|하락|강세|약세|혼조|마감|출발|급등|급락|상회|하회|최고|\d)/;
const DEAL = /수주|공급 ?계약|계약|납품|낙찰/;
const DEAL_SIZE = /매출[^…]{0,8}\d+(\.\d+)?\s?%|\d+(\.\d+)?\s?% 규모/;
export function kindOf(title, why = null, hasStock = false) {
  const imp = liveImportant(title);
  if (imp) return imp;
  if (SPEC.test(title)) return "추측";
  // 금액 대신 '매출 대비 %'만 적힌 수주·계약(공시 기사)도 수주·계약
  if (hasStock && DEAL.test(title) && (DEAL_SIZE.test(title) || amtEok(title) >= 50)) return "수주·계약";
  if (US_MKT.test(title)) return "미장 시황";
  const w = why || liveWorthy(title);
  if (w === "반박") return "반박";
  if (w === "정책") return "정책";
  if (IPO.test(title)) return "신규상장";
  if (GEO.test(title)) return "지정학·유가";
  if (RATE.test(title)) return "금리·환율";
  if (COIN.test(title)) return "가상자산";
  if (TRADE.test(title)) return "관세·통상";
  if (w === "해외") return "해외 연동";
  if (w === "시장") return "시장";
  if (new RegExp(BIG.source).test(title)) return DEV.test(title) ? "개발·출시" : "빅네임 소식";
  if (DEV.test(title)) return "개발·출시";
  return "기타";
}

// 제목 속 상장사: 주도주 이름표(companiesOf) + DART 상장사 목록에서 3글자 이상 이름(긴 이름 먼저, 겹치면 긴 것만)
let NAMES_ = null;
function stocksOf(title) {
  if (!NAMES_) NAMES_ = [...listed()].filter((n) => n.length >= 3).sort((a, b) => b.length - a.length);
  const out = new Set(companiesOf(title));
  let rest = title;
  for (const n of out) rest = rest.split(n).join(" ");
  for (const n of NAMES_) if (rest.includes(n)) { out.add(n); rest = rest.split(n).join(" "); if (out.size >= 6) break; }
  return [...out];
}

// 판정 하나: 제목·수집기 칸만 씀(가격·후속 기사·사람 정정 없이)
export function judge(it, ctx) {
  const title = it.title || "";
  const s = SNP.score({ title, url: it.url }, ctx);
  const stocks = stocksOf(title);
  return {
    kind: kindOf(title, it.why, stocks.length > 0),
    big: [...new Set((title.match(BIG) || []).map((x) => x.replace(/\s/g, "")))],
    amt: amtEok(title),
    imp: liveImportant(title) || null,
    good: liveGood(title) || null,
    spec: SPEC.test(title) || undefined,
    ex: /\[단독\]|\(단독\)|^단독[\s/]/.test(title) || undefined,
    snp: { f: s.f, c: s.c, p: s.p, tags: s.tags.map((k) => SNP.NAMES[k]) },
    stocks,
  };
}

// 신선(처음 나온 소식인지) 판단용 문맥: 수집기에 남은 지난 며칠 기사(hist) + 오늘 이 기사보다 먼저 들어온 기사
function ctxFor(st, before) {
  const history = [...(st.hist || []), ...(st.items || [])].filter((h) => h.t && h.t < before && h.t.slice(0, 10) < before.slice(0, 10)).map((h) => ({ day: h.t.slice(0, 10), title: h.title, url: h.url }));
  if (!NAMES_) NAMES_ = [...listed()].filter((n) => n.length >= 3).sort((a, b) => b.length - a.length);
  return { day: before.slice(0, 10), history, later: [], names: NAMES_, moves: {}, interest: {}, labels: {} };
}

function readLines(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

// 새 기사만 판정해 덧붙일 줄을 만듦
export function newLines(st, existing, now = Date.now()) {
  const done = new Set(existing.map((x) => x.id));
  let prev = existing.length ? existing[existing.length - 1].h : "0";
  const at = kstNow(now), out = [];
  listed(st.listed || []);
  NAMES_ = null;
  const items = (st.items || []).filter((it) => it.url && it.title).sort((a, b) => (a.t || "").localeCompare(b.t || ""));
  let ctx = null;
  for (const it of items) {
    const id = sha(it.url).slice(0, 12);
    if (done.has(id)) continue;
    done.add(id);
    ctx ||= ctxFor(st, at);
    const row = { id, at, t: it.t || null, title: it.title, url: it.url, src: it.src || null, sector: it.sector || null, why: it.why || null, ...judge(it, ctx), rv: RV, prev };
    for (const k of Object.keys(row)) if (row[k] === undefined) delete row[k];
    row.h = sha(prev + JSON.stringify(row)).slice(0, 16);
    prev = row.h;
    out.push(row);
  }
  return out;
}

export function verify(rows) {
  let prev = rows.length ? rows[0].prev : "0", bad = 0;
  for (const r of rows) {
    const { h, ...rest } = r;
    if (r.prev !== prev || sha(prev + JSON.stringify(rest)).slice(0, 16) !== h) bad++;
    prev = h;
  }
  return bad;
}

// 텔방 발송 기록 sent/YYYY-MM-DD.jsonl — 오늘(sent)·어제(prevSent) 중 아직 안 적힌 것만(at+주소로 구분), 시험 발송(dry)은 뺌
//   한 줄: at(보낸 시각 ms) t(보낸 시각 한국) pub(기사 시각, 수집기 기준) lag(기사→발송 분) lane·title·url·src·why·sector·night
export function sentRows(st, dir) {
  const byFile = {};
  let n = 0;
  const pub = new Map([...(st.hist || []), ...(st.prev || []), ...(st.items || [])].filter((x) => x.url).map((x) => [x.url, x.t]));
  for (const [d, list] of [[st.prevDate, st.prevSent], [st.date, st.sent]]) {
    if (!d || !Array.isArray(list)) continue;
    const f = path.join(dir, `sent/${d}.jsonl`);
    const done = new Set(readLines(f).map((x) => `${x.at}|${x.url}`));
    for (const x of list) {
      if (x.dry || !x.url || !x.at) continue;
      const k = `${x.at}|${x.url}`;
      if (done.has(k)) continue;
      done.add(k);
      const p = pub.get(x.url) || null;
      const lag = p ? Math.round((x.at - Date.parse(p + ":00+09:00")) / 60000) : null;
      const row = { at: x.at, t: x.t, pub: p, lag: Number.isFinite(lag) ? lag : null, lane: x.lane || null, title: x.title, url: x.url, src: x.src || null, why: x.why || null, sector: x.sector || null, ...(x.night ? { night: true } : {}) };
      (byFile[f] ||= []).push(row);
      n++;
    }
  }
  return { byFile, n };
}

const git = (dir, ...a) => execFileSync("git", ["-C", dir, ...a], { stdio: ["ignore", "pipe", "pipe"], timeout: 60000 }).toString().trim();

async function sync(stFile, dir) {
  const { GH_TOKEN, REPO } = process.env;
  if (!GH_TOKEN || !REPO) { console.log("장부: GH_TOKEN·REPO 없음 — 건너뜀"); return; }
  const st = JSON.parse(fs.readFileSync(stFile, "utf8"));
  if (!st.items?.length || st.date !== kstNow().slice(0, 10)) return; // 수집기 날짜가 아직 안 바뀐 자정 직후엔 건너뜀
  const remote = process.env.LEDGER_REMOTE || gitUrl(await logWritable("ledger-data")); // 비공개로 옮겼으면 비공개(tools/logrepo.mjs). LEDGER_REMOTE = 시험용
  if (!fs.existsSync(path.join(dir, ".git"))) {
    fs.mkdirSync(dir, { recursive: true });
    git(dir, "init", "-q", "-b", "ledger-data");
    git(dir, "config", "user.name", "github-actions[bot]");
    git(dir, "config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com");
  }
  let has = true;
  try { git(dir, "fetch", "-q", "--depth", "1", remote, "ledger-data"); } catch { has = false; }
  if (has) git(dir, "reset", "-q", "--hard", "FETCH_HEAD");
  const day = kstNow().slice(0, 10), rel = `ledger/${day}.jsonl`, file = path.join(dir, rel);
  const existing = readLines(file);
  const rows = newLines(st, existing);
  // 텔방 발송 기록(12-13): tgnews.json sent는 오늘·어제치만 남고 disclosure-data는 강제 push라 지난 날이 사라짐 → 여기 날짜별로 덧붙여 보관
  const sends = sentRows(st, dir);
  if (!rows.length && !sends.n) return;
  if (rows.length) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  }
  for (const [f, list] of Object.entries(sends.byFile)) {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.appendFileSync(f, list.map((r) => JSON.stringify(r)).join("\n") + "\n");
  }
  if (!fs.existsSync(path.join(dir, "README.md"))) fs.writeFileSync(path.join(dir, "README.md"), "# 재료 판정 장부\n\n기사를 모은 순간, 가격을 보기 전에 찍은 재료 판정. 덧붙이기만 하고 고치지 않음(줄마다 해시 사슬). 만드는 코드: main 브랜치 tools/ledger.mjs. 참고 통계용 기록, 투자 권유 아님.\n");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", `판정 ${rows.length}건${sends.n ? ` · 텔방 발송 ${sends.n}건` : ""} ${day} ${kstNow().slice(11, 16)}${rows.length ? ` (끝 해시 ${rows[rows.length - 1].h})` : ""}`);
  // 강제 push 안 함: 실패하면 이번 차례는 건너뛰고 다음 차례에 새로 받아서 다시 덧붙임
  git(dir, "push", "-q", remote, "HEAD:ledger-data");
  console.log(`장부: ${rows.length}건 덧붙임 (${rel}, 누적 ${existing.length + rows.length})${sends.n ? `, 텔방 발송 ${sends.n}건` : ""}`);
}

async function main() {
  const [mode, a, b] = process.argv.slice(2);
  if (mode === "--sync") {
    // 실패해도 조용히: 오류 문구 속 토큰은 가림. 다음 차례(1분 뒤)에 다시 받아서 덧붙임
    try { await sync(a, b); } catch (e) { console.log("장부 건너뜀:", [process.env.GH_TOKEN, process.env.DATA_TOKEN].filter(Boolean).reduce((s, t) => s.split(t).join("***"), String(e.message || e)).slice(0, 300)); }
    return;
  }
  if (mode === "--dry") {
    const st = JSON.parse(fs.readFileSync(a, "utf8"));
    const rows = newLines(st, []);
    const cnt = {};
    for (const r of rows) { cnt[r.kind] = (cnt[r.kind] || 0) + 1; console.log(r.t?.slice(11) || "--:--", r.kind.padEnd(6), r.snp.tags.join("+") || "-", r.stocks.slice(0, 2).join(",") || "-", r.title); }
    console.log(`\n${rows.length}건`, cnt);
    return;
  }
  if (mode === "--verify") { const rows = readLines(a); const bad = verify(rows); console.log(`${rows.length}줄, 사슬 틀린 줄 ${bad}`); process.exitCode = bad ? 1 : 0; return; }
  console.log("사용법: --sync <tgnews.json> <폴더> | --dry <tgnews.json> | --verify <jsonl>");
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
