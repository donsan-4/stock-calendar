// 같이 오르는 테마부터 보기(12-29 사용자 "테마에서 종목 빠지는 근본적인 원인을 알아야 돼", "시장을 반영해야하는데 그걸 제대로 못하고 있는 느낌이야")
//  순위표에 든 종목을 하나씩 판단하던 것 → 전 종목 시세를 받아 테마사전(data/themedict.js) 갈래마다 몇 종목이 같이 오르는지 먼저 셈(증권사 테마창과 같은 방식)
//  결과는 장중 파일 스냅샷의 w(순위표 밖에서 오른 종목 줄)와 co(테마 → 종목코드, 그 테마로 10일↑ 거래된 종목은 뒤에 *)로 실려 radar.js가 씀
import fs from "node:fs";
import vm from "node:vm";

const key = (n) => String(n || "").replace(/[\s.]/g, "").toLowerCase();
// 사전은 옛 이름, 종목 목록은 새 이름인 것
const ALIAS = { 한글과컴퓨터: "한컴" };
export const UP = 2, SMALL = 5; // 같이 오른 것으로 세는 등락률(%)과 대금(억) 하한

// 사전 → [{ th, b, m: [{ code, star, days }] }]. list = [{ code, name }] 전 종목
export function dictGroups(src, list) {
  const w = {}; vm.runInNewContext(src, { window: w });
  const by = new Map(list.map((x) => [key(x.name), x.code])), out = [], miss = new Set();
  for (const T of w.THEME_DICT || []) for (const [b, names] of T.b) {
    const m = [];
    for (const s of names) {
      const n = s.replace(/[*=].*$/, "").trim(), code = by.get(key(ALIAS[n] || n));
      if (code) m.push({ code, star: /^[^=]*\*/.test(s), days: w.THEME_DAYS?.[T.n]?.[n]?.[0] || 0 }); else miss.add(n);
    }
    out.push({ th: T.n, b, m });
  }
  return { groups: out, miss: [...miss] };
}
export const readGroups = (list) => dictGroups(fs.readFileSync(new URL("../data/themedict.js", import.meta.url), "utf8"), list);

// 우리 근거만으로 본 갈래(12-30, 남의 자료 없이 독립하기): 사전의 갈래와 날 수(*)는 하승훈, 레드니케 기록이 섞여 있음.
//  갈래마다 뉴스 표(themes-hist), 업종 표와 사용자 지정(sectormap), 우리 기록(themes-own, 그날 이전)에 같은 테마가 있는 종목만 남기고, 날 수와 *(두 날↑ 또는 사용자 지정)도 거기서 셈
//  12-29, 30 10분 자료로 견줘 보니 사전 그대로일 때와 거의 같은 테마가 잡힘. 결과는 스냅샷 co2로 실려 '남의 자료 없이' 묶을 때만 씀(화면은 co 그대로)
export function ownGroups(groups, list, W, day) {
  const cn = W.Radar.canon, d8 = day.slice(2).replace(/-/g, ""), nm = new Map(list.map((x) => [x.code, x.name])), sup = new Map(), fix = new Map(), days = new Map();
  const add = (n, t) => { const c = cn(t); if (c) { const k = key(n); if (!sup.has(k)) sup.set(k, new Set()); sup.get(k).add(c); } return c; };
  for (const [n, h] of Object.entries(W.THEME_HIST || {})) for (const t of [].concat(h)) add(n, t);
  for (const [t, l] of Object.entries(W.SECTOR_MAP || {})) for (const n of l) add(n, t);
  for (const [n, t] of Object.entries(W.SECTOR_FIX || {})) fix.set(key(n), add(n, t));
  for (const [n, a] of Object.entries(W.THEME_OWN || {})) for (const [d, t] of a) if (d < d8) { const k = key(n) + "|" + add(n, t); days.set(k, (days.get(k) || 0) + 1); }
  return groups.map((g) => {
    const t = cn(g.th);
    return { ...g, m: g.m.filter((x) => sup.get(key(nm.get(x.code)))?.has(t)).map((x) => { const k = key(nm.get(x.code)), n = days.get(`${k}|${t}`) || 0; return { ...x, days: n, star: n >= 2 || fix.get(k) === t }; }) };
  }).filter((g) => g.m.length);
}
export function readOwnGroups(list, day) {
  const w = {}, c = { window: w, self: w, console };
  for (const f of ["data/sectormap.js", "data/themes-hist.js", "data/themes-own.js", "radar.js"]) vm.runInNewContext(fs.readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), c);
  return ownGroups(readGroups(list).groups, list, w, day);
}

// rows = Map(코드 → [코드, 이름, 등락률, 대금억, 고가%]) 거래된 전 종목.
//  갈래가 '같이 오른다' = 거래된 종목 중 3종목↑이 2%↑ + 절반↑(장 전체가 오르는 날은 시장 평균보다 10%p↑ 많아야) + 하나는 5%↑ + 대금 합 200억↑(11시 전엔 시각에 맞춰 낮춤)
//  prev = 바로 앞 스냅샷의 co. 한 번 묶인 갈래와 종목은 턱을 낮춰 이어 감(5%, 2% 경계를 오갈 때마다 카드가 켜졌다 꺼지고 종목이 두 테마를 오가던 것,
//   12-24 GS건설 원전↔건설, 12-28 OCI홀딩스 우주항공↔신재생에너지. 분봉으로 세 날을 다시 돌려 찾음)
export function coMove(rows, groups, hm = "11:00", prev = null) {
  const live = [...rows.values()].filter((r) => r[3] >= SMALL && r[2] <= 31);
  const mk = live.length ? live.filter((r) => r[2] >= UP).length / live.length : 0;
  const need = Math.min(0.75, Math.max(0.5, mk + 0.1)), min = +hm.slice(0, 2) * 60 + +hm.slice(3, 5);
  const sumMin = 200 * Math.max(0.3, Math.min(1, (min - 540) / 120));
  const act = [], best = new Map(), was = new Map(Object.entries(prev || {}).flatMap(([t, l]) => l.map((c) => [c.replace("*", ""), t])));
  for (const g of groups) {
    const on = g.m.map((x) => ({ ...x, r: rows.get(x.code) })).filter((x) => x.r && x.r[3] >= SMALL && x.r[2] <= 31), mine = (x) => was.get(x.code) === g.th;
    const kept = on.filter(mine).length >= 2, up = on.filter((x) => x.r[2] >= (mine(x) ? UP / 2 : UP));
    if (up.length < (kept ? 2 : 3) || up.length / on.length < need - (kept ? 0.15 : 0) || !up.some((x) => x.r[2] >= (kept ? 3.5 : 5)) || up.reduce((t, x) => t + x.r[3], 0) < sumMin * (kept ? 0.7 : 1)) continue;
    act.push({ th: g.th, b: g.b, up: up.length, n: on.length });
    // 여러 테마에 걸친 종목은 앞에서 묶인 쪽 → 시장이 가장 자주 그 테마로 산 쪽(묶인 날 수) → 같으면 더 많이 같이 오른 쪽
    for (const x of up) { const c = { th: g.th, star: x.star, days: x.days, sh: up.length / on.length, was: mine(x) }, b = best.get(x.code); if (!b || (c.was && !b.was) || c.was === b.was && (c.days > b.days || (c.days === b.days && c.sh > b.sh))) best.set(x.code, c); }
  }
  const co = {};
  for (const [code, x] of best) (co[x.th] ||= []).push(code + (x.star ? "*" : ""));
  return { co, act, mk };
}

// 순위표 밖 종목 중 파일에 실을 줄: 2%↑ 30억↑, 1%↑ 200억↑, 같이 오르는 테마 종목, 오늘 앞에서 실었던 종목(내려간 것도 알 수 있게)
export function wideRows(rows, known, co, was = new Set()) {
  const inCo = new Set(Object.values(co).flat().map((c) => c.replace("*", "")));
  return [...rows.values()].filter((r) => !known.has(r[0]) && (r[2] >= UP && r[3] >= 30 || r[2] >= 1 && r[3] >= 200 || inCo.has(r[0]) || was.has(r[0]))).sort((a, b) => b[3] - a[3]);
}
