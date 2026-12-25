// 1분미장 맨 위 시황 카드(12-10 사용자 "1분미장이 약해, 1분시황처럼 시황 콘텐츠를 전면에")
//  시간대별로 같은 자리 내용이 바뀜(미국 동부시각 기준):
//   pre  = 평일 04:00~09:30 (한국 저녁~밤 장 시작 전) "오늘 밤 관전 포인트"
//   live = 정규장 09:30~16:10 "지금 미장"
//   post = 그 밖(마감 뒤~다음 새벽, 주말) "간밤 미장 마감"
//  숫자로 규칙 3줄을 먼저 만들고, ANTHROPIC_API_KEY가 있으면 Claude가 같은 사실만으로 다시 씀(실패하면 규칙 3줄 그대로)
//  30분마다(시간대가 바뀌면 바로). 사실만, 종목 추천처럼 보이는 말 금지, '·' 금지
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { askJson } from "./claude.mjs";
import { createHash } from "node:crypto";

const etParts = (t) => {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(t));
  const g = (k) => p.find((x) => x.type === k)?.value;
  return { wd: g("weekday"), d: `${g("year")}-${g("month")}-${g("day")}`, hm: (+g("hour") % 24) * 100 + +g("minute") };
};
export function usMode(t = Date.now()) {
  const e = etParts(t), wk = !["Sat", "Sun"].includes(e.wd);
  if (wk && e.hm >= 930 && e.hm < 1610) return "live";
  if (wk && e.hm >= 400 && e.hm < 930) return "pre";
  return "post";
}
export const TITLE = { pre: "오늘 밤 관전 포인트", live: "지금 미장 흐름", post: "간밤 미장 마감" };

// 미국 동부시각 "HH:MM" → 한국 시각 "HH:MM"(서머타임 자동)
function etToKst(d, hm) {
  const [h, m] = hm.split(":").map(Number);
  for (const off of [4, 5]) {
    const t = Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), h + off, m);
    const e = etParts(t);
    if (e.d === d && e.hm === h * 100 + m) { const k = new Date(t + 9 * 36e5); return `${String(k.getUTCHours()).padStart(2, "0")}:${String(k.getUTCMinutes()).padStart(2, "0")}`; }
  }
  return null;
}

// 미국 동부 날짜·시각 → UTC ms, 한국 "12.11(금) 22:30"
function etToTs(d, hm) {
  const [h, m] = hm.split(":").map(Number);
  for (const off of [4, 5]) { const t = Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), h + off, m); const e = etParts(t); if (e.d === d && e.hm === h * 100 + m) return t; }
  return null;
}
const kstLabel = (t) => { const k = new Date(t + 9 * 36e5); return `${k.getUTCMonth() + 1}.${k.getUTCDate()}(${"일월화수목금토"[k.getUTCDay()]}) ${String(k.getUTCHours()).padStart(2, "0")}:${String(k.getUTCMinutes()).padStart(2, "0")}`; };
const nextWeekday = (d) => { let t = Date.parse(d + "T12:00:00Z"); do { t += 864e5; } while ([0, 6].includes(new Date(t).getUTCDay())); return new Date(t).toISOString().slice(0, 10); };

async function usEvents(d, file = "data/events.js") {
  try {
    const ctx = { window: {} };
    vm.createContext(ctx);
    vm.runInContext((await readFile(file, "utf8")).replace(/^\s*const\s+EVENTS\s*=/m, "window.EVENTS ="), ctx);
    const ev = ctx.window.EVENTS || ctx.EVENTS || [];
    return ev.filter((x) => x.date === d && (/^美\)/.test(x.title) || x.cat === "fed" || x.et)).map((x) => {
      const t = x.title.replace(/^美\)\s*/, "");
      const hm = x.et && /^\d{1,2}:\d{2}$/.test(x.et) ? x.et : x.et === "장전" ? "09:30" : x.et === "장후" ? "16:00" : null;
      const ts = hm ? etToTs(d, hm) : null, k = ts && /^\d/.test(x.et) ? kstLabel(ts) : null;
      return { t, when: k ? `한국 ${k}` : x.et || "", k, ts, hot: !!(x.mark || x.hot) };
    });
  } catch (e) { console.warn(`[1분미장] 일정 못 읽음: ${e.message}`); return []; }
}

const sg = (v, n = 2) => `${v > 0 ? "+" : ""}${v.toFixed(n)}%`;

// 화면·Claude가 같이 쓰는 사실 묶음
function facts(mode, items, us, fng, filter, usnews, events) {
  const by = (id) => items.find((x) => x.id === id && x.price != null);
  const ix = {};
  // 12-25: 지수와 선물 대신 QQQ, SPY(유료로 연 뒤에도 쓸 수 있는 값). 아직 자료가 없으면 예전처럼 지수
  const E = by("qqq") && by("spy");
  for (const id of [...(E ? ["qqq", "spy"] : ["ixic", "spx", "nqf", "esf", "sox"]), "usdkrw", "us10y", "vix"]) { const it = by(id); if (it) ix[id] = { p: it.price, pct: it.pct, ...(it.ext?.s === "pre" && mode === "pre" ? { pre: it.ext.pct } : {}) }; }
  const L = mode === "live" && us?.live?.at && Date.now() - us.live.at < 25 * 60e3 ? us.live : null;
  const V = L || us || {};
  const news = (usnews?.list || []).filter((x) => x.s != null && x.s >= 60).sort((a, b) => b.s - a.s).slice(0, 6).map((x) => ({ t: x.ko || x.t, k: x.k || "", tk: x.tk || "", s: x.s }));
  const lev = ((L?.lev?.length ? L.lev : us?.lev) || []).map((x) => ({ k: x.k, r: x.r, avg: x.avg }));
  return {
    mode, ix, live: !!L, d: us?.d || "",
    sec: (V.sec || []).map((x) => ({ n: x.n, pct: x.pct })), wk: (V.wk || []).map((x) => ({ n: x.n, pct: x.pct })),
    stk: (V.stk || []).slice(0, 5).map((x) => ({ s: x.s, n: x.n, k: x.k || "", pct: x.pct })),
    fng: fng?.score ?? null, vol: us?.vol ? (us.vol.qqq && us.vol.spy ? { qqq: us.vol.qqq.r, spy: us.vol.spy.r } : { ixic: us.vol.ixic?.r, spx: us.vol.spx?.r }) : null,
    filt: filter?.now ? (filter.now.qqq && filter.now.spy ? { qqq: filter.now.qqq.gap, spy: filter.now.spy.gap } : { ixic: filter.now.ixic?.gap, spx: filter.now.spx?.gap }) : null,
    lev, events, news,
  };
}

// 숫자만으로 3줄(키 없거나 Claude 실패 때)
function ruleLines(F) {
  const L = [], ix = F.ix;
  const secTxt = (a) => a.slice(0, 2).map((x) => `${x.n} ${sg(x.pct)}`).join(", ");
  const stk = F.stk[0];
  const ev = [...F.events].sort((a, b) => b.hot - a.hot);
  const evTxt = ev.slice(0, 2).map((x) => `${x.t}${x.when ? ` ${x.when}` : ""}`).join(", ");
  if (F.mode === "pre") {
    const fu = ix.qqq?.pre != null ? ["QQQ 프리장", ix.qqq.pre] : ix.nqf ? ["나스닥 선물", ix.nqf.pct] : null;
    if (fu) { const p = fu[1], w = p <= -0.5 ? "약세" : p >= 0.5 ? "강세" : "보합"; L.push(`**${fu[0]} ${sg(p)} ${w}**${ix.vix ? `, VIX ${ix.vix.p.toFixed(1)}${ix.vix.p >= 20 ? "로 불안 구간이에요" : "로 차분한 편이에요"}` : ""}`); }
    if (evTxt) L.push(`오늘 밤 일정은 ${evTxt}`);
    if (F.news[0]) L.push(`눈에 띄는 뉴스: ${F.news[0].t}`);
    else if (F.sec.length) L.push(`어젯밤 강했던 섹터는 ${secTxt(F.sec)}`);
  } else {
    const head = F.mode === "live" ? "지금" : "마감";
    if (ix.qqq && ix.spy) L.push(`**${head} QQQ ${sg(ix.qqq.pct)}, SPY ${sg(ix.spy.pct)}**${ix.us10y ? `, 미국채 10년 ${ix.us10y.p.toFixed(2)}%` : ""}`);
    else if (ix.ixic && ix.spx) L.push(`**${head} 나스닥 ${sg(ix.ixic.pct)}, S&P500 ${sg(ix.spx.pct)}**${ix.us10y ? `, 미국채 10년 ${ix.us10y.p.toFixed(2)}%` : ""}`);
    if (F.sec.length) L.push(`${F.mode === "live" && !F.live ? "어젯밤 " : ""}${F.sec[0].pct < 0 ? "덜 빠진" : "돈이 몰린"} 섹터는 **${secTxt(F.sec)}**${stk ? `, 특징 종목은 ${stk.s}(${sg(stk.pct, 1)})` : ""}`);
    if (F.wk.length) L.push(`약한 쪽은 ${secTxt(F.wk)}${F.fng != null ? `, 공포탐욕 ${F.fng}` : ""}`);
    if (F.mode === "post" && evTxt && L.length < 3) L.push(`오늘 일정은 ${evTxt}`);
  }
  return L.slice(0, 3);
}

async function aiLines(F) {
  const sys = [
    "너는 한국 개인투자자용 미국 증시 앱 '돈산 미장노트'의 1분 시황을 쓰는 사람이다.",
    "주어진 JSON 사실만 써라. 없는 숫자, 원인, 전망을 지어내지 마라.",
    "ix의 qqq = 나스닥100 ETF, spy = S&P500 ETF, pct = 정규장 등락률, pre = 프리장 등락률. 이 숫자를 쓸 땐 나스닥, S&P500 지수나 선물이라고 하지 말고 QQQ, SPY라고 써라.",
    "mode: pre = 미국 장 시작 전(한국 밤), '오늘 밤 돈이 어디를 볼까'를 남겨라. QQQ와 SPY 프리장, 오늘 일정(한국 시각), 중요 뉴스 위주.",
    "mode: live = 정규장 중, 지금 돈이 몰리는 섹터와 종목, 심리.",
    "mode: post = 마감 뒤(한국 아침), 어젯밤 결과와 돈의 방향 요약.",
    "events = 아직 안 지난 일정만(when에 한국 날짜·시각). released = 이미 발표된 지표 결과(actual 실제, forecast 예상, prev 이전). 이미 발표된 지표를 앞으로 나올 것처럼 쓰지 말고, 쓰려면 결과(예상과 비교)로 써라.",
    "macro = 최근 6시간 매크로 속보(지정학: 전쟁, 종전, 휴전, 제재 / 유가 / 금리 / 셧다운, 영어면 한국어로). 있으면 반드시 3줄 안에 넣고 첫 줄로 쓴다. 사건(예: 미 하원 이란 종전 결의안 진전)을 먼저, 유가 급락 같은 가격은 그 결과로 붙인다. 셧다운처럼 같은 기사에 묶인 소식은 한 줄로 같이 정리한다. 제목의 동사를 부풀리지 마라(advance=진전, pass=통과, consider=검토, 진전을 통과로 쓰지 않는다).",
    "형식: 정확히 3줄, 한 줄 50자 이내, 자연스러운 존댓말 구어체(~요). 가장 중요한 말 하나만 **굵게**.",
    "가운뎃점(·) 쓰지 마라. 매수, 매도, 추천, 유망 같은 투자 권유 표현 금지. 이모지 금지.",
    "섹터와 종목 이름은 한국어로(티커는 괄호 안에 써도 됨).",
    '답은 JSON 하나만: {"lines":["...","...","..."]}',
  ].join("\n");
  const r = await askJson("1분미장", sys, JSON.stringify(F), 2000);
  const lines = Array.isArray(r?.lines) ? r.lines.map((x) => String(x).replace(/·/g, ", ").trim()).filter(Boolean).slice(0, 3) : [];
  return lines.length === 3 ? lines : null;
}

export async function usBrief(prev, { items, us, fng, filter, usnews, econ, macro = [], now = Date.now(), eventsFile }) {
  const mode = usMode(now);
  // 매크로 속보(지정학, 유가, 금리, 셧다운)가 새로 들어오면 30분 안 기다리고 바로 다시 씀(12-11 사용자 "정시 하지 말고, 바로")
  const mk = macro.map((x) => x.url), fresh = mk.some((u) => !(prev?.mk || []).includes(u));
  if (prev?.mode === mode && prev.at && now - prev.at < 30 * 60e3 && !fresh) return prev;
  const d = etParts(now).d;
  // 12-11 사고("이미 CPI 나왔는데 오늘 22:30에 나온다고"): 시각이 지난 일정은 어느 시간대든 뺌. 장 마감 뒤엔 다음 거래일 일정을 봄
  let ev = (await usEvents(d, eventsFile)).filter((x) => (x.ts ? x.ts > now : mode !== "post"));
  if (mode === "post" && (etParts(now).hm >= 1610 || ["Sat", "Sun"].includes(etParts(now).wd))) ev = [...ev, ...(await usEvents(nextWeekday(d), eventsFile))];
  // 이미 발표된 지표 결과(econcal.mjs): 최근 24시간, 실제 값 있는 중요 지표
  const released = (econ?.list || []).filter((x) => x.a && x.i === "H" && x.t && (() => { const t = etToTs(x.d, x.t); return t && t <= now && now - t < 24 * 36e5; })()).slice(0, 6).map((x) => ({ n: x.n, actual: x.a, forecast: x.f, prev: x.p }));
  const F = { ...facts(mode, items, us, fng, filter, usnews, ev), released, macro: macro.slice(0, 4).map((x) => x.ko || x.en) };
  // 12-12 비용: 사실 묶음이 지난번과 같으면(주말, 마감 뒤) 다시 안 씀
  const fk = createHash("sha1").update(JSON.stringify(F)).digest("hex").slice(0, 12);
  if (prev?.mode === mode && prev.fk === fk) return prev;
  let lines = null, src = "rule";
  try { lines = await aiLines(F); if (lines) src = "ai"; } catch (e) { console.warn(`[1분미장] ${e.message}`); }
  if (!lines) lines = ruleLines(F);
  if (!lines.length) return prev || null;
  return { at: now, mode, t: TITLE[mode], lines, src, mk, ...(src === "ai" ? { fk } : {}) };
}

// 주요뉴스 맨 위 '돈산's Summary'(12-10 사용자 "번역 위에 요약 보라고, 사람들 시간 아끼게")
//  점수 높은 기사 제목(번역)만 보고 Claude가 3줄로 묶음. 기사 본문은 안 씀(제목만). 키 없거나 판정 전이면 없음
//  30분마다, 위쪽 기사 목록이 바뀌었을 때만
export async function usNewsSum(prev, usnews, now = Date.now()) {
  const top = (usnews?.list || []).filter((x) => x.s != null && x.s >= 50 && x.ko).sort((a, b) => b.s - a.s).slice(0, 12);
  if (top.length < 4) return prev || null;
  const key = top.map((x) => x.url).sort().join("|");
  if (prev?.at && (now - prev.at < 30 * 60e3 || prev.key === key)) return prev;
  const sys = [
    "너는 한국 개인투자자용 미국 증시 앱 '돈산 미장노트'의 뉴스 요약 담당이다.",
    "주어진 미국 기사 제목 목록만 보고 지금 미국 시장에서 무슨 이야기가 돌고 있는지 3줄로 묶어라.",
    "같은 주제 기사는 한 줄로 합치고, 시장 전체 이야기(금리, 지표, 연준) 먼저, 그다음 섹터와 종목.",
    "제목에 없는 숫자, 원인, 전망을 지어내지 마라. 한 줄 55자 이내, 자연스러운 존댓말(~요), 줄마다 핵심어 하나만 **굵게**.",
    "가운뎃점(·) 쓰지 마라. 매수, 매도, 추천, 유망 같은 투자 권유 표현 금지. 이모지 금지.",
    '답은 JSON 하나만: {"lines":["...","...","..."]}',
  ].join("\n");
  const r = await askJson("뉴스 요약", sys, JSON.stringify(top.map((x) => ({ t: x.ko, en: x.en, k: x.k || "", src: x.src }))), 1500);
  const lines = Array.isArray(r?.lines) ? r.lines.map((x) => String(x).replace(/·/g, ", ").trim()).filter(Boolean).slice(0, 3) : [];
  if (lines.length < 2) return prev || null;
  return { at: now, key, lines, n: top.length };
}
