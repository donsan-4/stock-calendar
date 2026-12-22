// 간밤 미장의 돈·내러티브·심리 → 당일뉴스 선별의 잣대 (12-22 사용자 "너도 뉴스를 추릴 때 미장 내러티브, 센티를 반영해")
//  계기: 12-21 미장은 우주(AST 스페이스모바일 +17%)와 자동차(GM·리비안·포드)로 돈이 갔는데, 선별 단계는 미장 값을 전혀 안 받아서
//        '자동차주 순환매 랠리' 특징주 기사가 최종 후보에도 못 올라오고 우주 관련 기사도 화면에 1건뿐이었음
//  흐름: ① market.json(us·items·usnews)에서 간밤 값만 추림(usFacts, 계산만)
//        ② Claude가 그 값으로 '어디로 왜 돈이 갔나 → 국장 어느 테마로 이어지나'와 오늘 후보에서 찾아볼 낱말을 읽음(readUsFlow)
//        ③ newspick.mjs가 그 낱말이 든 기사를 최종 후보에 올리고, 읽은 흐름을 선별 프롬프트에 넣음
//  낱말은 정해 둔 목록이 아니라 그날 미장에서 매일 새로 나옴. 미장 값이 없거나 지난 날 것이면 null → 예전 방식 그대로
//  손으로 고를 때: node tools/usflow.mjs [YYYY-MM-DD]  (키 없으면 ①만 출력)
import { askJson } from "./claude.mjs";

const SRC = "https://raw.githubusercontent.com/donsan-4/stock-calendar/market-data/market.json";

// 한국 날짜 date 아침에 봐야 할 미국 거래일 = 그 전날(주말이면 금요일)
export function lastUsDay(date) {
  let t = Date.parse(date + "T00:00:00Z") - 864e5;
  while ([0, 6].includes(new Date(t).getUTCDay())) t -= 864e5;
  return new Date(t).toISOString().slice(0, 10);
}

// market.json → 간밤 미장 요약 값. 미국 거래일이 안 맞으면(휴장·수집 멈춤·지난 날짜 되짚기) null
export function usFacts(mk, date) {
  const u = mk?.us, d = lastUsDay(date);
  if (!u || u.d !== d || !(u.all || []).length) return null;
  const sign = (v) => `${v > 0 ? "+" : ""}${v}%`;
  const sec = u.all.map((x) => `${x.n} ${sign(x.pct)}`);
  const stocks = (u.mv?.length ? u.mv.map(([, n, k, pct, dv]) => ({ n, k, pct, dv })) : (u.stk || []))
    .map((x) => `${x.n}(${x.k || "기타"}) ${sign(x.pct)} ${x.dv}백만달러`);
  const px = new Map([...(mk.items || []), ...(mk.extra || [])].map((x) => [x.id, x]));
  const mood = ["ixic", "spx", "dji", "sox", "us10y", "vix", "wti", "ewy"].map((id) => px.get(id)).filter((x) => x && Number.isFinite(x.pct)).map((x) => `${x.name} ${x.price} (${sign(x.pct)})`);
  if (u.vol?.ixic?.r) mood.push(`나스닥 거래량 평소의 ${u.vol.ixic.r}배`);
  // 그날 미국 장 시작(미국 날짜 0시 UTC 뒤)부터 한국 날짜 아침 9시까지의 해외 기사만
  const from = Date.parse(d + "T12:00:00Z"), to = Date.parse(date + "T00:00:00Z");
  const news = (mk.usnews?.list || []).filter((x) => x.t >= from && x.t <= to).sort((a, b) => (b.s || 0) - (a.s || 0)).slice(0, 25).map((x) => String(x.kt || x.ko || x.en).slice(0, 140));
  const brief = mk.usbrief?.mode === "post" ? (mk.usbrief.lines || []).map((l) => String(l).replace(/\*\*/g, "")) : [];
  return { d, sec, stocks, mood, news, brief };
}

const SYS = `너는 한국 주식 단타 트레이더다. 간밤 미국장 자료를 보고 오늘 국장에서 어떤 뉴스를 앞세워 볼지 정한다.
- 등락률보다 돈: 거래대금이 크게 붙은 종목들이 같은 방향으로 여럿 오른 곳이 돈이 들어온 곳이다. 자료의 업종 이름은 거칠다(위성통신 회사가 '통신장비'로 적힘) → 종목이 실제로 하는 일로 다시 묶는다.
- flows: 돈이 들어온 흐름 2~4개, 센 순서. 한 종목만 오른 개별 이슈는 흐름이 아니다(단 그 종목이 테마 대장이고 같은 테마 ETF도 강하면 흐름).
  name = 흐름 이름, us = 근거(종목·등락률, 자료에 있는 값만), why = 왜 갔나(자료의 기사에 있는 사실만, 없으면 ""), kr = 국장에서 이어질 테마 1~3개,
  words = 오늘 국내 기사 제목에서 이 흐름과 이어지는 기사를 찾을 낱말 8~15개. 미국 회사 한글 이름, 테마 낱말, 부품·공급망 낱말, 국장에서 이 테마로 거래되는 상장사 이름을 섞는다. '전기차 부품'처럼 여러 낱말을 붙이지 말고 한 낱말씩, '기술'·'상승'·'미국'처럼 아무 기사에나 나오는 낱말은 쓰지 않는다.
- out: 돈이 빠진 곳 0~2개(name, us).
- mood: 심리 한 줄(지수·금리·VIX·거래량으로, 겁내는지 기대하는지).
JSON 하나만: {"flows":[{"name":"","us":"","why":"","kr":[""],"words":[""]}],"out":[{"name":"","us":""}],"mood":""}`;

const STR = (v, n) => String(v || "").replace(/\s+/g, " ").trim().slice(0, n);
export function cleanFlow(r, d) {
  const flows = (r?.flows || []).filter((f) => f?.name).slice(0, 4).map((f) => ({
    name: STR(f.name, 30), us: STR(f.us, 160), why: STR(f.why, 120), kr: (f.kr || []).map((x) => STR(x, 20)).filter(Boolean).slice(0, 3),
    words: [...new Set((f.words || []).map((x) => STR(x, 20)).filter((x) => x.length >= 2))].slice(0, 15),
  }));
  return flows.length ? { d, flows, out: (r.out || []).filter((x) => x?.name).slice(0, 2).map((x) => ({ name: STR(x.name, 30), us: STR(x.us, 100) })), mood: STR(r.mood, 120) } : null;
}

// date 아침 기준 미장 흐름. 실패하면 null(선별은 예전 방식으로 계속)
export async function readUsFlow(date, mk = null) {
  try {
    if (!mk) mk = await (await fetch(SRC, { signal: AbortSignal.timeout(15000) })).json();
    const f = usFacts(mk, date);
    if (!f) { console.log(`[미장 흐름] ${lastUsDay(date)} 미장 값이 없음(휴장 또는 지난 값) → 미장 없이 고름`); return null; }
    const flow = cleanFlow(await askJson("당일뉴스 미장", SYS, JSON.stringify(f), 4000), f.d);
    if (flow) console.log(`[미장 흐름 ${f.d}] ${flow.flows.map((x) => `${x.name}(${x.us}) → ${x.kr.join("·")} [${x.words.join(", ")}]`).join(" / ")} | 빠진 곳: ${flow.out.map((x) => x.name).join(", ") || "-"} | ${flow.mood}`);
    return flow;
  } catch (e) { console.log(`[미장 흐름] 실패 → 미장 없이 고름: ${e.message}`); return null; }
}

// 짧은 영문 이름(GM·AST)은 다른 낱말 속(GMO·KGM)에 걸리지 않게 앞뒤 영문을 막음
const hit = (title, w) => /^[A-Za-z0-9&.-]+$/.test(w)
  ? new RegExp(`(?<![A-Za-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z0-9])`, "i").test(title)
  : title.includes(w);
// 제목이 몇 번째 흐름과 이어지나(없으면 -1)
export const flowOf = (title, flow) => (flow?.flows || []).findIndex((f) => f.words.some((w) => hit(title, w)));

// 오늘 후보에 너무 흔한 낱말은 뺌(12-22 시험: '보안'·'로봇'·'현대차'가 수백 건에 걸려 흐름 표시가 뜻이 없어짐). 흔한지는 그날 후보 수로만 정함
export function narrowFlow(flow, titles, max = 60) {
  if (!flow) return flow;
  const ok = (w) => { let n = 0; for (const t of titles) if (hit(t, w) && ++n > max) return false; return true; };
  return { ...flow, flows: flow.flows.map((f) => ({ ...f, words: f.words.filter(ok) })) };
}

// 선별 프롬프트에 넣을 글
export function flowText(flow) {
  if (!flow) return "";
  return `\n간밤 미장(${flow.d})에서 돈이 간 곳(센 순서):\n${flow.flows.map((f, i) => `${i + 1}) ${f.name}: ${f.us}${f.why ? `, 이유: ${f.why}` : ""} → 국장 ${f.kr.join("·")}`).join("\n")}${flow.out.length ? `\n돈이 빠진 곳: ${flow.out.map((x) => `${x.name}(${x.us})`).join(", ")}` : ""}${flow.mood ? `\n심리: ${flow.mood}` : ""}`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const date = process.argv[2] || new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
  const mk = await (await fetch(SRC)).json();
  console.log(JSON.stringify(usFacts(mk, date), null, 1));
  if (process.env.ANTHROPIC_API_KEY) await readUsFlow(date, mk);
}
