// 매크로 발표 반응 기록 (12-26 사용자 "이거좋다": 발표 날의 예상치·결과·미장·국장 반응을 같은 기준으로 자동 기록, 화면은 나중)
//  ledger-data macro/YYYY-MM-DD.json — 미국 발표일 하루에 한 장. 한 번 쓰면 안 고침(기준을 바꾸면 v 를 올림)
//   · items : 그날 美 지표 이름·예상(f)·실제(a, 첫 발표값)·이전(p)·차이(diff = 실제-예상). market.json econ(포렉스팩토리 일정 + BLS·BEA·FRED), FOMC 금리는 FRED 목표 상단
//   · fast  : 발표 직전 → 5분·30분 뒤 선물 등락률(발표 자체에 대한 반응). 하루 반응엔 다른 재료도 섞여서 따로 남김
//   · us    : 발표일 미장 마감 — 지수·금리·달러·유가, 섹터 ETF(대금은 20거래일 평균 대비 배수), 돈냄새 테마 묶음
//   · kr    : 미국 발표 다음 첫 국장 거래일 — 코스피·코스닥, 테마 일지(themes/날짜.json, 그날 분류로 고정)의 15:30 테마별 대금·비중과 직전 20거래일 평균 비중
//  ledger-data macro/why/YYYY-MM-DD.json — 그날 뉴스가 붙인 명분(12-26 사용자 "해석한 뉴스들의 명분과 근거를 보고 해석"): 발표부터 다음 날 09:00(KST)까지 우리 속보 브리핑 글·출처 주소와 마감 시황.
//     브리핑은 최근 40건만 남아 며칠 뒤엔 사라지므로 위 기록과 따로, 다음 날 아침 뒤 첫 실행에 바로 남김(주말은 kis.yml 장 밖 실행). part = 이미 앞부분이 밀려난 뒤 받음
//  대상 = 실제 값을 받을 수 있는 큰 발표만(FAM). ISM·ADP처럼 실제 값을 못 받는 민간 조사는 뺌
//  하루 한 번 테마 일지 뒤(kis.yml 19:30~). 빠진 날은 다음 실행이 채움(일정은 market.json 에 3주 남음)
//
//  node tools/macrolog.mjs        → 기록 (GH_TOKEN·DATA_TOKEN 필요)
//  node tools/macrolog.mjs why    → 명분만
//  node tools/macrolog.mjs dry    → 올리지 않고 요약만
import fs from "node:fs";
import vm from "node:vm";
import { US_SECTORS } from "./usmarket.mjs";
import { PAIRS, dayStat } from "./uskr.mjs";
import { etMs } from "./econcal.mjs";
import { logGet, logList, logPut } from "./logrepo.mjs";

// 테마 이름: 날마다 달리 적힌 같은 테마('보안주(정보)' = '정보보안/양자암호')를 레이더 화면과 같은 규칙으로 하나로. 안 합치면 평소 비중이 0으로 나옴
const RW = {};
vm.runInNewContext(fs.readFileSync(new URL("../radar.js", import.meta.url), "utf8"), { window: RW });
const canon = (t) => (t === "미분류" ? t : RW.Radar.canon(t) || t);

const BRANCH = "ledger-data", REPO = process.env.GITHUB_REPOSITORY || "donsan-4/stock-calendar";
export const FAM = [["CPI", /\bCPI\b/], ["PPI", /\bPPI\b/], ["고용", /^(Non-Farm Employment Change|Unemployment Rate|Average Hourly Earnings)/], ["PCE", /PCE Price Index/],
  ["소매판매", /Retail Sales/], ["GDP", /\bGDP q\/q/], ["FOMC", /^Federal Funds Rate/]];
const WAIT = 5;             // 실제 값이 비면 이만큼(일) 기다렸다가 빈 채로 기록
const UNIFIED = "2026-12-18"; // 이날부터 장중 대금이 KRX+NXT 통합(PR 686). 앞뒤를 섞어 평균 내지 않음
const LEVELS = [["^GSPC", "S&P500"], ["^IXIC", "나스닥"], ["^RUT", "러셀2000"], ["^VIX", "VIX"], ["^TNX", "미국채10년"], ["DX-Y.NYB", "달러인덱스"], ["CL=F", "WTI"]];
const FAST = [["ES=F", "S&P선물"], ["NQ=F", "나스닥선물"], ["ZN=F", "미국채10년선물"], ["CL=F", "WTI"], ["DX-Y.NYB", "달러인덱스"]];

const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
const pct = (a, b) => (a > 0 && b > 0 ? r2((a / b - 1) * 100) : null);
const dayIn = (tz) => (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: tz });
const etDay = dayIn("America/New_York"), krDay = dayIn("Asia/Seoul");
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

// ── 계산(시험: tests/macrolog.test.mjs)
export const num = (s) => { const m = String(s ?? "").replace(/,/g, "").match(/-?\d+(\.\d+)?/); return m ? +m[0] : null; };
export const famOf = (n) => FAM.find((f) => f[1].test(n))?.[0] || null;
// 일정 → 발표일별 묶음(큰 발표가 있는 날만). 그날의 다른 지표도 같이 남김(같은 날 반응이 섞이므로)
export function releases(list) {
  const by = new Map();
  for (const x of list || []) { if (!by.has(x.d)) by.set(x.d, []); by.get(x.d).push(x); }
  return [...by].map(([d, L]) => ({ d, fam: [...new Set(L.map((x) => famOf(x.n)).filter(Boolean))],
    items: L.map((x) => { const a = num(x.a), f = num(x.f); return { n: x.n, fam: famOf(x.n), t: x.t, i: x.i, a: x.a ?? null, f: x.f ?? null, p: x.p ?? null, diff: a == null || f == null ? null : r2(a - f), as: x.as || null }; }) }))
    .filter((e) => e.fam.length).sort((a, b) => a.d.localeCompare(b.d));
}
// 발표 뒤 첫 국장 거래일: 지수 일봉과 테마 일지 중 이른 쪽(한쪽이 하루 빠져도 다음 날 것으로 잘못 붙이지 않게)
export const nextKr = (d, bars, logs) => [bars.find((x) => x > d), logs.find((x) => x > d)].filter(Boolean).sort()[0] || null;
// 야후 일봉 → [날짜, 시가, 종가]
export function barsOf(r, day) {
  const q = r?.indicators?.quote?.[0] || {};
  return (r?.timestamp || []).map((t, i) => [day(t * 1000), q.open?.[i], q.close?.[i]]).filter((x) => x[2] > 0);
}
export function level(rows, d) {
  const i = rows.findIndex((x) => x[0] === d);
  return i < 1 ? null : { c: r2(rows[i][2]), chg: r2(rows[i][2] - rows[i - 1][2]), pct: pct(rows[i][2], rows[i - 1][2]), open: pct(rows[i][1], rows[i - 1][2]) };
}
// 5분봉 → 발표 직전 봉 종가 대비 5분·30분 뒤 등락률. 봉이 비면 null
export function fastMove(r, ts) {
  const c = r?.indicators?.quote?.[0]?.close || [], m = new Map((r?.timestamp || []).map((t, i) => [t * 1000, c[i]]));
  const b = m.get(ts - 300e3);
  const o = { m5: pct(m.get(ts), b), m30: pct(m.get(ts + 25 * 60e3), b) };
  return o.m5 == null && o.m30 == null ? null : o;
}
// 일지 한 장의 15:30 테마를 같은 이름끼리 합침. flow = [개인, 외인, 기관] 억
function merge(J) {
  const map = new Map();
  for (const t of J.at["15:30"].themes) {
    const k = canon(t.name), o = map.get(k) || { name: k, amt: 0, share: 0, amtUp: 0, n: 0, up: 0, flow: null }, f = J.flow?.themes?.[t.name];
    for (const x of ["amt", "share", "amtUp", "n", "up"]) o[x] += t[x] || 0;
    if (f) o.flow = f.map((v, i) => (v || 0) + (o.flow?.[i] || 0));
    map.set(k, o);
  }
  return map;
}
// 그날 테마 일지 + 앞선 일지들 → 테마별 대금·비중과 평소(직전 최대 20거래일) 비중
export function themeMove(J, prev) {
  const at = J?.at?.["15:30"];
  if (!at) return null;
  const unified = J.date >= UNIFIED;
  const base = prev.filter((p) => p.date < J.date && p.date >= UNIFIED === unified && p.at?.["15:30"]).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20);
  const shares = base.map((p) => merge(p)).map((m) => new Map([...m].map(([k, t]) => [k, t.share])));
  const themes = [...merge(J).values()].map((t) => {
    const avg = shares.length ? r1(shares.reduce((s, m) => s + (m.get(t.name) || 0), 0) / shares.length) : null; // 안 나온 날은 비중 0
    return { name: t.name, amt: r1(t.amt), share: r1(t.share), avg, d: avg == null ? null : r1(t.share - avg), amtUp: r1(t.amtUp), n: t.n, up: t.up, flow: t.flow?.map(r1) || null };
  }).sort((a, b) => b.amt - a.amt);
  return { snap: at.snap, basis: unified ? "KRX+NXT" : "KRX", total: at.total, baseDays: base.length, themes };
}

// 그날 명분: 아직 다음 날 09:00 전이면 null
export function whyOf(e, M, now) {
  const t = e.items.filter((x) => x.fam && x.t).map((x) => x.t).sort()[0];
  if (!t) return null;
  const from = etMs(e.d, t), to = Date.parse(`${e.d}T00:00:00Z`) + 864e5; // 다음 날 00:00 UTC = 09:00 KST
  if (now < to) return null;
  const all = M.usflash?.list || [], b = M.usbrief;
  const news = all.filter((x) => x.at >= from && x.at < to).sort((x, y) => x.at - y.at)
    .map((x) => ({ at: x.at, t: x.t, body: x.body, ...(x.mac ? { mac: 1 } : {}), src: (x.src || []).map((s) => [s.s, s.url]) }));
  const close = b?.mode === "post" && b.at > to - 5 * 36e5 && b.at < to + 12 * 36e5 ? b.lines : null; // 그날 밤 마감 시황만(04:00~21:00 KST)
  return { v: 1, d: e.d, fam: e.fam, from, to, part: !all.some((x) => x.at < from), news, close };
}

// ── 받기
async function yahoo(sym, range, interval) {
  let why = "";
  for (const host of ["query1.finance.yahoo.com", "query2.finance.yahoo.com"]) {
    const r = await fetch(`https://${host}/v8/finance/chart/${encodeURIComponent(sym)}?range=${range}&interval=${interval}`, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(20000) }).catch((e) => ({ ok: false, status: e.message }));
    const x = r.ok ? (await r.json())?.chart?.result?.[0] : null;
    if (x) return x;
    why = `HTTP ${r.status}`;
  }
  throw new Error(`야후 ${sym} ${why}`);
}
async function many(syms, range, interval) {
  const out = {}, L = [...new Set(syms)];
  for (let i = 0; i < L.length; i += 8) await Promise.all(L.slice(i, i + 8).map(async (s) => { try { out[s] = await yahoo(s, range, interval); } catch (e) { console.warn(`[매크로 기록] ${e.message}`); } }));
  return out;
}
// FOMC 결과: 발표 다음 날부터 적용되는 목표 상단(그날 값이 올라오기 전엔 null)
async function fedRate(d) {
  const key = process.env.FRED_API_KEY, next = new Date(Date.parse(d) + 864e5).toISOString().slice(0, 10);
  if (!key) return null;
  const r = await fetch(`https://api.stlouisfed.org/fred/series/observations?series_id=DFEDTARU&api_key=${key}&file_type=json&observation_start=${next}&observation_end=${next}`, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`FRED DFEDTARU ${r.status}`);
  const v = (await r.json()).observations?.[0]?.value;
  return v && v !== "." ? `${(+v).toFixed(2)}%` : null;
}
async function market() {
  const r = await fetch(`https://api.github.com/repos/${REPO}/contents/market.json?ref=market-data`, { headers: { authorization: `Bearer ${process.env.GH_TOKEN}`, accept: "application/vnd.github.raw", "user-agent": "donsan-macrolog" }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`market.json HTTP ${r.status}`);
  return r.json();
}

async function why(evs, M, done, dry) {
  for (const e of evs) {
    const o = done.has(e.d) ? null : whyOf(e, M, Date.now());
    if (!o || (!o.news.length && !o.close)) continue; // 이미 다 밀려난 지난 발표
    console.log(`${e.d} ${e.fam.join("+")} 명분: 브리핑 ${o.news.length}건${o.part ? "(앞부분 빠짐)" : ""}, 마감 시황 ${o.close ? "있음" : "없음"}`);
    if (!dry) await logPut(BRANCH, `macro/why/${e.d}.json`, JSON.stringify(o), `매크로 발표 명분 ${e.d}`);
  }
}

async function main(mode) {
  const dry = mode === "dry", M = await market();
  const today = krDay(Date.now()), evs = releases(M.econ?.list).filter((e) => e.d < today);
  const names = async (dir) => (await logList(BRANCH, dir)).map((f) => f.name).filter((n) => /^\d{4}-\d\d-\d\d\.json$/.test(n)).map((n) => n.slice(0, 10)).sort();
  await why(evs, M, new Set(await names("macro/why")), dry);
  if (mode === "why") return;
  const done = new Set(await names("macro")), logs = await names("themes");
  const todo = evs.filter((e) => !done.has(e.d));
  if (!todo.length) return console.log(`매크로 기록: 새 발표 없음(지금까지 ${done.size}장)`);

  const kr = { kospi: barsOf(await yahoo("^KS11", "3mo", "1d"), krDay), kosdaq: barsOf(await yahoo("^KQ11", "3mo", "1d"), krDay) };
  const usAll = PAIRS.flatMap((p) => p.s);
  let D = null, F = null;
  const cache = new Map(), journal = async (d) => { if (!cache.has(d)) { const g = await logGet(BRANCH, `themes/${d}.json`); cache.set(d, g ? JSON.parse(g.text) : null); } return cache.get(d); };
  for (const e of todo) {
    const fed = e.items.find((x) => x.fam === "FOMC" && !x.a);
    if (fed) { fed.a = await fedRate(e.d); if (fed.a) { fed.as = "fred"; if (num(fed.f) != null) fed.diff = r2(num(fed.a) - num(fed.f)); } }
    const empty = e.items.filter((x) => x.fam && !x.a).map((x) => x.n);
    if (empty.length && days(e.d, today) < WAIT) { console.log(`${e.d} ${e.fam.join("+")}: 실제 값 기다림(${empty.join(", ")})`); continue; }
    const k = nextKr(e.d, kr.kospi.map((x) => x[0]), logs);
    if (!k || k > today) { console.log(`${e.d} ${e.fam.join("+")}: 다음 국장 기다림`); continue; }
    if (!logs.includes(k) && days(k, today) < WAIT) { console.log(`${e.d} ${e.fam.join("+")}: ${k} 테마 일지 기다림`); continue; }

    D ||= await many(["SPY", ...LEVELS.map((x) => x[0]), ...US_SECTORS.map((x) => x[0]), ...usAll], "3mo", "1d");
    F ||= await many(FAST.map((x) => x[0]), "1mo", "5m");
    const u = barsOf(D.SPY, etDay).map((x) => x[0]).find((x) => x >= e.d); // 미장이 쉬는 날 나온 발표(성금요일 고용 등)는 다음 거래일
    if (!u || u >= today) throw new Error(`${e.d} 미장 일봉 없음`);
    const spy = dayStat(D.SPY, u);
    if (!spy) throw new Error(`${u} SPY 일봉 없음`);
    const stat = (s) => { const x = dayStat(D[s], u); return x && { pct: r2(x.pct), over: r2(x.pct - spy.pct), vol: r2(x.dv / x.avg) }; };
    const groups = PAIRS.map((p) => {
      const a = p.s.map((s) => dayStat(D[s], u)).filter(Boolean);
      if (a.length < 3) return null;
      const m = a.reduce((x, y) => x + y.pct, 0) / a.length;
      return { us: p.us, kr: canon(p.t), n: a.length, pct: r2(m), over: r2(m - spy.pct), vol: r2(a.reduce((x, y) => x + y.dv, 0) / a.reduce((x, y) => x + y.avg, 0)) };
    }).filter(Boolean);
    const fast = [...new Set(e.items.filter((x) => x.fam && x.t).map((x) => x.t))].map((t) => ({ t, fam: [...new Set(e.items.filter((x) => x.fam && x.t === t).map((x) => x.fam))],
      move: Object.fromEntries(FAST.map(([s, n]) => [n, fastMove(F[s], etMs(e.d, t))])) }));
    const prev = [];
    for (const d of logs.filter((x) => x < k).slice(-20)) { const j = await journal(d); if (j) prev.push(j); }
    const out = { v: 1, d: e.d, made: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 19), fam: e.fam, items: e.items, fast,
      us: { d: u, level: Object.fromEntries(LEVELS.map(([s, n]) => [n, level(barsOf(D[s], etDay), u)])), sectors: US_SECTORS.map(([s, n]) => ({ s, n, ...stat(s) })), groups },
      kr: { d: k, sameKr: evs.filter((x) => x.d !== e.d && nextKr(x.d, kr.kospi.map((y) => y[0]), logs) === k).map((x) => x.d), // 휴장이 끼어 같은 국장 날에 겹친 다른 발표일
        kospi: level(kr.kospi, k), kosdaq: level(kr.kosdaq, k), money: themeMove(await journal(k), prev) } };
    const top = (out.kr.money?.themes || []).filter((x) => x.name !== "미분류" && x.d != null).sort((a, b) => b.d - a.d).slice(0, 3).map((x) => `${x.name} ${x.share}%(평소 ${x.avg}%)`);
    const secs = out.us.sectors.filter((x) => x.pct != null);
    console.log(`${e.d} ${e.fam.join("+")} → 미장 ${u} · 국장 ${k}\n  ${e.items.filter((x) => x.fam).map((x) => `${x.n} ${x.a ?? "?"}/예상 ${x.f ?? "?"}`).join(", ")}\n  직후 ${JSON.stringify(fast)}\n  미장 ${JSON.stringify(out.us.level)}\n  섹터 ${secs.length}/${US_SECTORS.length}, 센 순 ${secs.sort((a, b) => b.pct - a.pct).slice(0, 3).map((x) => `${x.n} ${x.pct}%(대금 ${x.vol}배)`).join(", ")}, 묶음 ${groups.length}/${PAIRS.length}\n  국장 ${JSON.stringify([out.kr.kospi, out.kr.kosdaq])}, 평소보다 돈이 몰린 테마 ${top.join(", ") || "없음"} (비교 ${out.kr.money?.baseDays ?? 0}일, ${out.kr.money?.basis || "테마 일지 없음"})`);
    if (secs.length < US_SECTORS.length * 0.8 || !out.kr.kospi) throw new Error(`${e.d} 받은 시세가 모자라 이번엔 기록 안 함`); // 한 번 쓰면 안 고치므로 다음 실행에서 다시
    if (dry) continue;
    await logPut(BRANCH, `macro/${e.d}.json`, JSON.stringify(out), `매크로 발표 반응 ${e.d} ${e.fam.join("+")}`);
    console.log(`  올림 macro/${e.d}.json`);
  }
}
if (import.meta.url === `file://${process.argv[1]}`) await main(process.argv[2]);
