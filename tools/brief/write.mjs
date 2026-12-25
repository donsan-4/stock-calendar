// 1분 시황 대본 자동 작성 (Claude API)
// 지금 운영(12-06 사용자 "돈 안 쓰고 싶다"): API 대신 예약 작업 Claude가 --dry 로 자료·지시문을 받아 직접 대본을 쓰고 --check 로 검사.
//   API 키(ANTHROPIC_API_KEY)가 생기면 아래 Claude 호출 부분을 그대로 쓸 수 있음.
// 사용: node tools/brief/write.mjs <pre|post> <출력 대본.json> [--date YYYY-MM-DD] [--dry] [--revise 이전대본.json --feedback "고칠 점"]
//   pre  = 장전(밤사이 미국장 → 오늘 국장에서 돈이 볼 곳), post = 장후(오늘 국장 돈의 양·방향·심리 → 내일 볼 곳)
//   --dry = Claude에 보낼 자료·지시문만 찍고 끝 (API 키 없이 점검용)
// 자료: market-data/market.json, movers-data/movers/latest.json, disclosure-data/tgnews.json (raw),
//       data/leaders.js · premarket.js · events.js (저장소), 사장님 문체 샘플 tools/brief/samples/*.md
// 나온 대본은 render.mjs 가 카드뉴스·영상으로 그림. 사람 확인 전엔 공개하지 않음(publish 단계에서).
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm"; import { fileURLToPath } from "node:url";
import { mdJson } from "../md.mjs";
import { lastUsDay } from "../usflow.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, "../..");
const args = process.argv.slice(2), DRY = args.includes("--dry");
const [mode, outPath] = args.filter((a, i) => !a.startsWith("--") && !["--date", "--revise", "--feedback", "--check"].includes(args[i - 1]));
const di = args.indexOf("--date"), ri = args.indexOf("--revise"), fi = args.indexOf("--feedback");
const REV = ri >= 0 ? fs.readFileSync(args[ri + 1], "utf8") : null, FEEDBACK = fi >= 0 ? args[fi + 1] : "";
const today = di >= 0 ? args[di + 1] : new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
if (!["pre", "post"].includes(mode) || !outPath) { console.error("사용: write.mjs <pre|post> <출력.json> [--date YYYY-MM-DD] [--dry]"); process.exit(1); }

const RAW = "https://raw.githubusercontent.com/donsan-4/stock-calendar";
const getJson = async (u) => { try { const r = await fetch(u, { cache: "no-store" }); return r.ok ? await r.json() : null; } catch { return null; } };
const loadWin = (f, key) => { try { const w = {}; vm.runInNewContext(fs.readFileSync(path.join(ROOT, "data", f), "utf8"), { window: w }); return w[key]; } catch { return null; } };
const WD = "일월화수목금토";
const dlabel = (d) => { const x = new Date(d + "T00:00:00Z"); return `${x.getUTCMonth() + 1}.${x.getUTCDate()}(${WD[x.getUTCDay()]})`; };
const addDays = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

// ── 자료 모으기
const [market, mvKiwoom, mvKis, tg, kwIntra] = await Promise.all([
  getJson(`${RAW}/market-data/market.json`), mdJson("movers/latest.json", "donsan-brief"), mdJson("movers/kis-latest.json", "donsan-brief"), getJson(`${RAW}/disclosure-data/tgnews.json`),
  mdJson("intraday/latest.json", "donsan-brief"),
]);
// 장마감 거래대금: 한투(15:45쯤)·키움(16:10쯤) 중 날짜가 최신인 것, 같으면 한투(12-17: 키움 movers는 시장 합계가 틀리고
// 16시 넘어 NXT 애프터 가격이 섞임 → 한투를 바탕(KRX 종가·시장 합계)으로 두고 종목 대금만 아래에서 키움 통합으로 덮음)
const movers = [mvKiwoom, mvKis].filter((m) => m?.date).sort((a, b) => b.date.localeCompare(a.date) || (b.source === "kis") - (a.source === "kis"))[0];
if (!movers) console.error("※ 국장 거래대금 자료를 못 받음(휴장일이라는 뜻이 아님) — tools/mdget.sh movers/kis-latest.json 으로 확인");
const LEADERS = loadWin("leaders.js", "LEADERS") || {}, PRE = loadWin("premarket.js", "PREMARKET") || {}, EVENTS = loadWin("events.js", "EVENTS") || [];
const lastLeaderDay = Object.keys(LEADERS).filter((d) => (mode === "post" ? d <= today : d < today)).sort().pop();
const L = lastLeaderDay ? LEADERS[lastLeaderDay] : null;

const ctx = [];
if (market) {
  const pct = (it) => (it.chg / (it.price - it.chg)) * 100;
  ctx.push(`## 시장 지표 (market.json, 갱신 ${new Date(market.updated + 9 * 3600e3).toISOString().slice(0, 16).replace("T", " ")} KST)`);
  for (const it of [...(market.items || []), ...(market.extra || [])])
    ctx.push(`- ${it.id}${it.name ? " " + it.name : ""}: ${it.price}${it.kind === "yield" ? "%" : ""} (${it.kind === "yield" ? `${(it.chg * 100).toFixed(0)}bp` : `${pct(it) >= 0 ? "+" : ""}${pct(it).toFixed(2)}%`})`);
  if (market.fng) ctx.push(`- CNN 공포탐욕: ${JSON.stringify(market.fng)}`);
  const days = market.money?.days || [];
  if (days.length) { const last = days.slice(-60), avg = (k) => last.reduce((s, d) => s + (d[k] || 0), 0) / last.length;
    ctx.push(`- 국장 거래대금(억) 최근 5일: ${days.slice(-5).map((d) => `${d.d} 코스피 ${d.kospi} 코스닥 ${d.kosdaq} (5천억↑ ${d.n5k}종목)`).join(" / ")}`);
    ctx.push(`- 60거래일 평균: 코스피 ${avg("kospi").toFixed(0)}억, 코스닥 ${avg("kosdaq").toFixed(0)}억 (1.2배↑ 많음, 0.8배↓ 적음)`); }
  ctx.push("- 야간선물: 자동 자료 없음(숫자 지어내지 말 것)");
  // 12-11 사용자 "지정학 이슈, 매크로 영향 주는 속보는 꼭 넣어줘": 미장노트가 모은 해외 매크로 속보(최근 18시간)를 따로 넘김
  const MACRO = /전쟁|휴전|종전|결의안|공습|미사일|제재|이란|이스라엘|중동|호르무즈|우크라|러시아|북한|대만 ?해협|유가|원유|OPEC|국채|금리|연준|FOMC|파월|관세|셧다운/;
  const mac = (market.usnews?.list || []).filter((x) => x.ko && x.s >= 50 && (x.b || MACRO.test(x.ko)) && Date.now() - (x.fs || x.t) < 18 * 3600e3).sort((a, b) => (b.b || 0) - (a.b || 0) || b.s - a.s).slice(0, 6);
  if (mac.length) { ctx.push(`\n## 밤사이 매크로 속보 (지정학, 유가, 금리, 관세, 정책. 해외 기사 제목 번역)`); for (const x of mac) ctx.push(`- ${new Date(x.t + 9 * 3600e3).toISOString().slice(11, 16)} ${x.b ? "[속보] " : ""}${x.ko} (${x.src})`); }
}
// 12-22 사용자 "유의미한 미장의 돈의 흐름, 트레이더들한테 되게 필수적": 간밤 미국에서 돈이 크게 붙은 섹터가 있을 때만 장전에 한 장 (규칙·검증 근거는 tools/uskr.mjs)
const usKr = mode === "pre" && market?.us?.kr?.d === lastUsDay(today) ? (market.us.kr.f || []).slice(0, 2) : [];
if (usKr.length) {
  ctx.push(`\n## 돈냄새: 간밤 미장 돈 → 오늘 국장에서 볼 곳 (평소의 1.5배 넘는 거래대금이 붙고 크게 오른 섹터만)`);
  for (const f of usKr) ctx.push(`- 미국 ${f.us} 종목 평균 +${f.pct}%, 거래대금 평소의 ${f.vol}배 (${f.top.map(([s, p]) => `${s} ${p > 0 ? "+" : ""}${p}%`).join(", ")}) → 국장 ${f.t}: ${f.kr.join(", ")}`);
  ctx.push("- 24년 2월부터 세어 보니 이런 다음 날 국장 같은 테마가 상승률 상위 5위 안에 든 건 31%(평소 14%). 대신 오른 폭은 대부분 시가에 이미 반영됨");
}
if (movers) {
  // 12-17 사용자 "안랩이 4천억이 맞아?": 한투 종목 대금은 KRX만이라 NXT 거래 많은 종목(안랩 3,805억 vs 통합 7,627억)이 반토막.
  // 사장님이 보는 키움앱·장마감표는 KRX+NXT 통합 → 키움 장중 스냅샷(ka10032) 15:35 값으로 종목 대금을 덮음. 등락률도 그 시각 값(= KRX 종가, 한투 자료가 장 뒤 다시 받히면 NXT 애프터 가격이 섞임).
  let all = (movers.top_amount || movers.top_rate || []).map((x) => ({ ...x })), basis = movers.source === "kis" ? "KRX 정규장만" : "키움";
  const kwSnap = kwIntra?.date === movers.date ? (kwIntra.snaps || []).filter((x) => x.t <= "15:35").pop() : null;
  if (kwSnap && kwSnap.t >= "15:30") {
    const byCode = new Map(all.map((x) => [x.code, x])), byName = new Map(all.map((x) => [x.name, x]));
    for (const [code, name, rate, amt] of kwSnap.s || []) {
      const x = byCode.get(code) || byName.get(name);
      if (x) { x.amt_eok = Math.round(amt); if (rate != null) x.ret = rate; } else all.push({ code, name, ret: rate, amt_eok: Math.round(amt) });
    }
    basis = `KRX+NXT 통합(키움 ${kwSnap.t}), 등락률은 KRX 종가`;
  }
  const top = all.sort((a, b) => b.amt_eok - a.amt_eok).slice(0, 20);
  ctx.push(`\n## 국장 거래대금 상위 (${movers.date}, 억·등락률, 종목 대금 기준: ${basis})`);
  if (movers.market_amt_eok) ctx.push(`- 그날 시장 거래대금(KRX 정규장, 60일 평균과 같은 기준): 코스피 ${movers.market_amt_eok.KOSPI}억, 코스닥 ${movers.market_amt_eok.KOSDAQ}억`);
  ctx.push(`- 5천억↑ 종목(통합 기준): ${top.filter((x) => x.amt_eok >= 5000).map((x) => x.name).join(", ") || "없음"}. 대본에 종목 대금을 쓸 땐 'NXT 포함'을 밝힌다`);
  ctx.push(top.map((x) => `${x.name} ${x.amt_eok}억 ${x.ret >= 0 ? "+" : ""}${x.ret}%`).join(", "));
}
if (L) {
  ctx.push(`\n## 사장님이 고른 주도테마·주도주 (${lastLeaderDay})`);
  for (const s of L.sectors || []) ctx.push(`- ${s.name}: ${s.reason || ""} / ${(s.stocks || []).map((x) => `${x.name}${x.amount ? " " + x.amount + "억" : ""}${x.rate != null ? " " + x.rate + "%" : ""}`).join(", ")}`);
  for (const t of (L.themes || []).slice(0, 8)) ctx.push(`- 특징테마 ${t.name}: ${t.reason || ""}`);
  if (L.mood) ctx.push(`- 사장님 한 줄(돈의 심리): ${L.mood}`);
  if (L.comment) ctx.push(`- 사장님 장마감 코멘트:\n${L.comment.replace(/^---$/m, "")}`);
}
const P = PRE[today];
if (P) {
  ctx.push(`\n## 오늘 당일뉴스 (사장님이 고른 기사 제목)`);
  if (P.mood) ctx.push(`- 사장님 한 줄: ${P.mood}`);
  for (const n of (P.news || []).slice(0, 30)) ctx.push(`- [${n.theme || "미분류"}] ${n.title}`);
}
// 텔방에 실제로 보낸 것(시장 이슈·재료)만: 오늘·어제 보낸 목록 + 시장 이슈(moods)
const tgItems = [...Object.values(tg?.moods || {}).flat(), ...(tg?.prevSent || []), ...(tg?.sent || [])].filter((x) => x?.title).slice(-30);
if (tgItems.length) { ctx.push(`\n## 돈산 텔방에 보낸 뉴스 (최근, 시각 KST)`); for (const x of tgItems) ctx.push(`- ${x.t || ""} [${x.lane || ""}] ${x.title}`); }
const evs = EVENTS.filter((e) => e.date >= today && e.date <= addDays(today, 8)).slice(0, 15);
if (evs.length) { ctx.push(`\n## 다가오는 일정`); for (const e of evs) ctx.push(`- ${dlabel(e.date)}${e.time ? " " + e.time : ""} ${e.title}${e.hot || /FOMC|CPI|TSMC/.test(e.title) ? " ★" : ""}`); }

// ── 지시문
const style = fs.readFileSync(path.join(HERE, "style.md"), "utf8");
const samples = fs.readdirSync(path.join(HERE, "samples")).filter((f) => f.endsWith(".md")).sort().slice(-3)
  .map((f) => `### ${f}\n${fs.readFileSync(path.join(HERE, "samples", f), "utf8")}`).join("\n\n");
const SPEC = `## 출력 형식 (JSON 하나만, 앞뒤 설명 없이)
{"label": "1분 시황 · ${dlabel(today).replace(/\(.\)/, "")}", "title": "표지 제목 한 줄(사이트 목록용)", "text": "텔레그램용 줄글 시황(샘플 말투, 짧은 문단, 15~30줄)",
 "sources": ["참고한 기사 URL", ...],${mode === "pre" || mode === "post" ? `
 "audio": "브리핑 듣기 대본(귀로 듣는 3분 안팎, 1,200~1,900자). 규칙은 style.md '브리핑 듣기 대본'${mode === "post" ? "(장후 흐름)" : ""}",` : ""}
 "scenes": [ 장면, ... ]}
장면 종류:
- {"kind":"hook","kicker":"빨간 꼬리표 2~8자","title":"후킹 제목(\\n로 2줄, 한 줄 9자 안팎)","big":{"k":"숫자 이름","v":"-3.07%"},"sub":"아래 한 줄(궁금증 남기기)","alt":"요약 한 문장"}  ← 반드시 맨 첫 장면. 규칙은 style.md '첫 장(후킹 표지)'
- {"kind":"numbers","eyebrow":"밤사이 숫자 · 12.4 미국장 마감","title":"그날 숫자에 맞는 제목(\\n로 2줄 가능)"}  ← 숫자는 프로그램이 market.json으로 채움. 장전에만 맨 앞에. title 필수: 그날 숫자의 대비를 살린 말(예: "나스닥 올랐는데\\n한국 ETF만 [[-뒷걸음]]"). "방향이 엇갈렸습니다"처럼 매번 쓰는 말 금지, 최근 회차 제목과 겹치지 않게(12-21 사장님 "표현 다양하게").
- {"eyebrow":"작은 머리말","title":"큰 제목(\\n로 2줄)","small":false,"alt":"이 장면 요약 한 문장","blocks":[블록,...]}
- {"kind":"end","title":"마무리 인사(\\n 가능)","alt":"돈산 국장노트 donsan.kr"}
블록(한 장면에 2~4개, 위에서 아래 순서):
 {"stats":[{"k":"나스닥","v":"-2.4%"}]} 큰 숫자 1~2칸 | {"vs":[{"k":"EWY 한국 ETF","v":"-4.6%"},{"k":"야간선물","v":"+1.6%"}]} 두 숫자 맞대기
 {"rows":[["이름","+20%"],["이유","짧은 글"]]} 표 줄 | {"chips":["MS","아마존"]} + 앞에 {"label":"엮여 있는 회사들"}
 {"flow":["~~기술주~~","방어주"]} 돈 이동 | {"schedule":[["화·수","FOMC"]]} 일정 | {"tag":"보도"}
 {"sub":"작은 설명"} {"cap":"설명 2~3줄, **핵심은 굵게**"} {"quote":"“따옴표 한 줄”"} {"ask":"질문형 마무리"} {"note":"**제 기준**, ..."} {"more":"카드에만 보이는 보충 한 줄"}
글자 수: 장면당 화면 글자 60자 이내. 장면은 hook·numbers·end 포함 10~12개.`;
const dow = new Date(today + "T00:00:00Z").getUTCDay();
const FLOW = mode === "pre" && dow === 6
  ? `오늘은 ${dlabel(today)} 주말 시황이다(국장 휴장). 구성: hook(후킹 표지) → numbers → 표지(금요일 밤 미국장 한 줄 결론+큰 숫자 2개) → 밤사이 핵심 재료 1~2장 → 돈은 어디로 → 국장 관련 꼭 볼 뉴스 → EWY vs 야간선물 → 월요일 볼 것 → 다음 주 일정 → 정리(제 기준) → end("주말 푹 쉬시고\\n[[월요일에 뵙겠습니다]]").
웹 검색으로 금요일 미국 증시 마감 이유와 한국 관련 뉴스를 확인하라. 숫자는 market.json 값을 우선한다.`
  : mode === "pre"
  ? `오늘은 ${dlabel(today)} 장전 시황이다. 구성: hook(후킹 표지) → numbers → 표지(밤사이 한 줄 결론+큰 숫자 2개) → 밤사이 핵심 재료 1~2장(왜 움직였나) → 돈은 어디로(미국 돈 이동) → 국장 관련 꼭 볼 뉴스 → EWY vs 야간선물 → 오늘 국장에서 볼 것(돈이 붙을 테마·확인할 것) → 이번 주 일정 → 정리(제 기준) → end("오늘도 [[돈 붙는 곳만]]" 같은 인사).
${usKr.length ? `'돈냄새' 장면(간밤 미장에서 돈이 간 곳, 12-22 사장님이 정한 이름)을 "돈은 어디로" 자리에 반드시 한 장 넣는다. eyebrow 는 "돈냄새", title 은 "간밤 미장 돈은\\n[[${usKr[0].us}]]로" 꼴(조사는 맞게), blocks 는 {"rows":[미국 대표 종목 2~3개와 등락률, 회사 이름은 한글로]} → {"label":"국장에서 볼 곳"} → {"chips":[국장 종목 3~4개]} → {"cap":"다음 날 상위권에 든 건 **셋 중 한 번**, 시가에 이미 오른 날이 많습니다"}. 국장 종목은 자료의 목록에서 고르되 어제 주도테마·당일뉴스에 같은 테마로 나온 종목을 앞에 둔다. 오른다고 단정하지 않는다.\n` : ""}지정학(전쟁, 휴전, 제재), 유가, 금리, 관세, 미국 정부 셧다운처럼 시장 전체를 움직인 매크로 속보가 '밤사이 매크로 속보'나 웹 검색에 있으면 반드시 '밤사이 핵심 재료' 장면 하나로 넣고, 이어진 자산 반응(WTI, 미국채 금리, 야간선물, 환율)과 국장에서 영향받을 업종을 같이 쓴다. 웹 검색으로 사실을 다시 확인한다.
웹 검색으로 밤사이(한국시간 어제 22:30~오늘 06:00) 미국 증시 마감 이유와 한국 관련 뉴스를 확인하라. 숫자는 market.json 값을 우선한다.`
  : `오늘은 ${dlabel(today)} 장후(마감) 시황이다. 구성: hook(후킹 표지) → 표지(오늘 장 한 줄 결론+코스피·코스닥 등락) → 돈의 양(거래대금이 평균 대비 많았나 적었나, 5천억↑ 종목 수) → 돈의 방향 1~2장(돈 몰린 테마와 대장주, 거래대금 숫자로) → 왜(재료) → 장 성격(돈의 심리) → 내일 볼 것 → 다가오는 일정 → 정리(제 기준) → end("내일 아침에 [[다시 뵙겠습니다]]").
사장님이 고른 주도테마·코멘트가 있으면 그것을 1순위로 따른다. 웹 검색은 오늘 국장 마감 이유 확인에만 쓴다.`;
const system = `${style}\n\n## 사장님 글 샘플(말투만 참고, 내용 재사용 금지)\n${samples}`;
let user = `${FLOW}\n\n# 오늘 자료\n${ctx.join("\n")}\n\n${SPEC}`;
if (REV) user += `\n\n# 이전 대본(사장님이 확인함)\n${REV}\n\n# 사장님 고칠 점\n${FEEDBACK}\n\n이전 대본을 바탕으로 고칠 점만 반영해 전체 JSON을 다시 써라. 고칠 점에 없는 부분은 그대로 둔다. 사장님이 준 숫자·사실은 그대로 믿고 쓴다.`;

const BLOCKS = ["tag", "sub", "cap", "more", "quote", "ask", "note", "label", "chips", "flow", "stats", "vs", "rows", "schedule"];
function check(sc) {
  const err = [];
  if (!Array.isArray(sc.scenes) || sc.scenes.length < 6) err.push("scenes 가 6개 미만");
  for (const [i, s] of (sc.scenes || []).entries()) {
    if (s.kind && !["hook", "numbers", "page", "end"].includes(s.kind)) err.push(`장면 ${i + 1}: 모르는 kind ${s.kind}`);
    if (s.kind === "hook" && i) err.push(`장면 ${i + 1}: hook 은 맨 첫 장면에만`);
    for (const b of s.blocks || []) { const k = Object.keys(b); if (k.length !== 1 || !BLOCKS.includes(k[0])) err.push(`장면 ${i + 1}: 잘못된 블록 ${JSON.stringify(b).slice(0, 60)}`); }
  }
  // 12-15 사용자: 첫 장은 더 자극적인 후킹 표지
  const hk = sc.scenes?.[0];
  if (hk?.kind !== "hook") err.push("첫 장면이 hook(후킹 표지)이 아님");
  else {
    if (!hk.title) err.push("hook 제목 없음");
    else if (hk.title.split("\n").some((l) => l.replace(/\[\[-?|\]\]|~~|\*\*/g, "").length > 11)) err.push("hook 제목 한 줄이 11자 넘음(2줄, 한 줄 9자 안팎)");
    if (!hk.big?.v) err.push("hook 큰 숫자(big) 없음");
  }
  if (mode === "pre" && !JSON.stringify(sc).includes("EWY")) err.push("장전인데 EWY 장면이 없음");
  if (usKr.length && !(sc.scenes || []).some((x) => /돈냄새/.test(x.eyebrow || ""))) err.push(`간밤 미국 ${usKr.map((f) => f.us).join(", ")}에 돈이 붙었는데 eyebrow "돈냄새" 장면이 없음`);
  // 12-21 사장님 "방향이 엇갈렸습니다 5번 반복, 표현 다양하게": 숫자 장면 제목은 그날 대본이 직접 쓴다
  for (const [i, s] of (sc.scenes || []).entries()) if (s.kind === "numbers") {
    const t = String(s.title || "").replace(/\[\[-?|\]\]|~~|\*\*/g, "");
    if (!t.trim()) err.push(`장면 ${i + 1}: numbers 제목(title) 없음, 그날 숫자에 맞게 직접 쓸 것`);
    else if (/방향이\s*엇갈렸|전부\s*(상승|하락)으로\s*끝났/.test(t)) err.push(`장면 ${i + 1}: numbers 제목이 매번 쓰던 말("${t}"), 다르게 쓸 것`);
  }
  // 12-17 사용자 "매일 자동으로 가즈아": 장전엔 브리핑 듣기 대본(audio) 필수. 같은 날 "장후도 ㅇㅇ 오케이" → 장후도 필수
  if (mode === "pre" || mode === "post") {
    const au = String(sc.audio || "").trim(), n = au.replace(/\s/g, "").length;
    if (!au) err.push(`${mode === "pre" ? "장전" : "장후"}인데 audio(브리핑 듣기 대본)가 없음`);
    else {
      if (n < 900 || n > 2300) err.push(`audio 길이 ${n}자(공백 빼고 900~2300자, 3분 안팎)`);
      if (/\[\[|\]\]|~~|\*\*/.test(au)) err.push("audio 에 강조 표시([[ ]] ~~ **)가 있음(귀로 듣는 글)");
      if (/·/.test(au)) err.push("audio 에 가운뎃점 · 있음");
    }
  }
  if (/매수하세요|사세요|팔으세요|매도하세요|추천 ?종목/.test(JSON.stringify(sc))) err.push("매매 권유 표현");
  return err;
}
// --check 대본.json : 형식 검사만 (예약 작업 Claude가 쓴 대본을 올리기 전에)
const ci = args.indexOf("--check");
if (ci >= 0) { const e = check(JSON.parse(fs.readFileSync(args[ci + 1], "utf8"))); console.log(e.length ? "문제: " + e.join(" / ") : "형식 OK"); process.exit(e.length ? 1 : 0); }
if (DRY) { console.log("=== SYSTEM ===\n" + system + "\n\n=== USER ===\n" + user); process.exit(0); }

// ── Claude 호출 (웹 검색 포함, 검색이 길어져 pause_turn 오면 이어서)
const { default: Anthropic } = await import("@anthropic-ai/sdk"); const client = new Anthropic();
const messages = [{ role: "user", content: user }];
let sc = null, usage = [];
for (let round = 0; round < 6 && !sc; round++) {
  const res = await client.beta.messages.create({
    model: "claude-opus-5-5", max_tokens: 16000, system,
    output_config: { effort: "high" },
    betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    tools: REV ? undefined : [{ type: "web_search_20260318", name: "web_search", max_uses: 6, user_location: { type: "approximate", country: "KR", timezone: "Asia/Seoul" } }],
    messages,
  });
  usage.push(res.usage);
  if (res.stop_reason === "refusal") throw new Error("Claude가 작성을 거절: " + JSON.stringify(res.stop_details));
  messages.push({ role: "assistant", content: res.content });
  if (res.stop_reason === "pause_turn") continue;
  const txt = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  const j = txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1);
  let cand = null, err = [];
  try { cand = JSON.parse(j); err = check(cand); } catch (e) { err = ["JSON을 읽을 수 없음: " + e.message]; }
  if (!err.length) { sc = cand; break; }
  console.error("대본 다시 요청:", err.join(" / "));
  messages.push({ role: "user", content: `대본에 문제가 있어 다시 써 달라: ${err.join(" / ")}. 같은 형식의 JSON 하나만.` });
}
if (!sc) throw new Error("대본을 만들지 못함");
sc.date = today; sc.mode = mode; sc.made = new Date().toISOString();
fs.writeFileSync(outPath, JSON.stringify(sc, null, 1));
const tin = usage.reduce((s, u) => s + (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0), 0), tout = usage.reduce((s, u) => s + (u.output_tokens || 0), 0);
console.log(`대본 완성: 장면 ${sc.scenes.length}개 → ${outPath} (입력 ${tin} / 출력 ${tout} 토큰, 약 $${((tin * 4 + tout * 20) / 1e6).toFixed(2)})`);
