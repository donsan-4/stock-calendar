// 테마사전(data/themedict.js + themes.js 검색): 자료가 깨지지 않았는지, 검색이 맞는 테마·종목을 먼저 내는지
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../", import.meta.url), read = (f) => readFileSync(new URL(f, root), "utf8");
const w = {}; vm.runInNewContext(read("data/themedict.js"), { window: w });
const g = {}; vm.runInNewContext(read("themes.js"), g);
const { index, find, split, related, ro } = g.ThemeDict, ix = index(w.THEME_DICT, w.THEME_US);
const first = (q) => { const r = find(ix, q)[0]; return r && `${r.type}:${r.name}`; };

test("우주로 검색하면 우주항공, 미래에셋벤처투자와 AP위성이 들어 있음", () => {
  for (const q of ["우주", "위성", "누리호"]) assert.equal(first(q), "theme:우주항공", q);
  const names = ix.themes.find((t) => t.name === "우주항공").branches.flatMap((b) => b.stocks.map((s) => s.name));
  for (const n of ["미래에셋벤처투자", "AP위성", "스피어", "에이치브이엠"]) assert.ok(names.includes(n), n);
});
test("종목·띄어쓰기 검색", () => {
  assert.equal(first("ap 위성"), "stock:AP위성");
  assert.equal(first("삼성전기"), "stock:삼성전기");
});
test("미국 종목으로 검색하면 엮인 국내 종목, 납품과 같이 움직임이 나뉨", () => {
  for (const [q, n] of [["스페이스x", "스페이스X"], ["SpaceX", "스페이스X"], ["RKLB", "로켓랩"], ["블룸에너지", "블룸에너지"]]) assert.equal(first(q), `theme:${n}`, q);
  const at = (n) => ix.stocks.get(n).find((a) => a.theme.name === "블룸에너지").branch.soft;
  assert.equal(at("비나텍"), false); assert.equal(at("두산퓨얼셀"), true);
});
test("재료·연관기업: 사전에 있는 종목만, 날짜와 링크가 맞는 모양", () => {
  for (const [n, x] of Object.entries(w.THEME_STOCK)) {
    assert.ok(ix.stocks.has(n), n);
    for (const [d, t, u] of x.m || []) { assert.match(d, /^\d{4}-\d\d(-\d\d)?$/, n); assert.ok(t && !/매수|추천|수혜/.test(t), n); assert.match(u, /^https?:\/\//, n); }
    for (const [k, r, u] of x.r || []) { assert.ok(k && r, n); assert.match(u, /^https?:\/\//, n); }
  }
});
test("없는 말은 빈 결과", () => { assert.equal(find(ix, "없는테마이름").length, 0); assert.equal(find(ix, "  ").length, 0); });
test("여러 테마에 걸친 종목은 자리마다 다 나옴", () => {
  const at = [...ix.stocks.get("미래에셋벤처투자")].map((a) => a.theme.name);
  for (const t of ["우주항공", "퓨리오사AI, 리벨리온", "스페이스X"]) assert.ok(at.includes(t), t);
});
test("한 테마 안에 같은 종목 두 번 없음, 빈 갈래 없음, 별칭은 테마 하나에만", () => {
  const own = new Map();
  for (const t of ix.themes) {
    const names = t.branches.flatMap((b) => b.stocks.map((s) => s.name));
    assert.equal(new Set(names).size, names.length, t.name);
    for (const b of t.branches) assert.ok(b.name && b.stocks.length, `${t.name}/${b.name}`);
    for (const k of new Set(t.keys)) { assert.ok(!own.has(k), `${k}: ${own.get(k)}, ${t.name}`); own.set(k, t.name); }
  }
});
test("설명에 매수·추천으로 읽힐 말 없음", () => {
  for (const [n, at] of ix.stocks) for (const a of at) assert.ok(!/매수|추천|유망|수혜|기대|급등|대장/.test(a.memo), `${n}: ${a.memo}`);
});
test("종목 코드는 6자리", () => { for (const [n, c] of Object.entries(w.THEME_CODES)) assert.match(c, /^[0-9A-Z]{6}$/, n); });
test("가지는 양쪽으로 나뉘고 빠지는 갈래 없음", () => {
  for (const t of ix.themes) { const [l, r] = split(t.branches); assert.equal(l.length + r.length, t.branches.length); if (t.branches.length > 1) assert.ok(l.length && r.length, t.name); }
});
test("묶인 날 기록: 사전 종목만, 굵은 종목은 10일 이상", () => {
  for (const [t, m] of Object.entries(w.THEME_DAYS)) {
    const ss = ix.themes.find((x) => x.name === t).branches.flatMap((b) => b.stocks);
    for (const [n, [c, last]] of Object.entries(m)) { assert.ok(ss.some((s) => s.name === n), n); assert.ok(c > 0); assert.match(last, /^\d{4}-\d\d-\d\d$/); }
    for (const s of ss) assert.equal(s.top, (m[s.name]?.[0] || 0) >= 10, s.name);
  }
});
test("테마·미국 종목 별칭으로 바로 찾음", () => {
  for (const [q, n] of [["로봇", "로봇"], ["HBM", "반도체"], ["SMR", "원전"], ["비트코인", "스테이블코인"], ["전기차", "2차전지"], ["엔비디아", "엔비디아"], ["테슬라", "테슬라"], ["릴리", "일라이릴리"]]) assert.equal(first(q), `theme:${n}`, q);
});
test("연관테마: 자기 자신과 미국 종목은 빼고, 2종목 이상 겹치는 테마만 많은 순", () => {
  for (const t of ix.themes.filter((x) => !x.us)) {
    const r = related(ix, t.name);
    for (const [n, ss] of r) { assert.notEqual(n, t.name); assert.ok(ss.length > 1); assert.ok(!ix.themes.find((x) => x.name === n).us); }
    for (let i = 1; i < r.length; i++) assert.ok(r[i - 1][1].length >= r[i][1].length);
  }
});
test("로, 으로", () => { assert.deepEqual(["방산", "반도체", "철강", "의료AI", "화장품", "2차전지"].map(ro), ["방산으로", "반도체로", "철강으로", "의료AI로", "화장품으로", "2차전지로"]); });
test("별칭 표(themedict-names.js)가 사전과 같음", () => {
  const n = {}; vm.runInNewContext(read("data/themedict-names.js"), { window: n });
  const want = {}, seen = new Set(), norm = g.ThemeDict.norm;
  for (const t of w.THEME_DICT) for (const k of [t.n, ...t.n.split(","), ...t.k].map(norm)) if (k && !seen.has(k)) { seen.add(k); (want[t.n] ||= []).push(k); }
  assert.deepEqual(JSON.parse(JSON.stringify(n.THEME_NAMES)), Object.fromEntries(Object.entries(want).map(([k, v]) => [k, v.join(" ")])));
});
test("실시간 카드 이름 → 사전 테마, 사전에 없으면 링크 없음", () => {
  const src = read("radar-live.js"), a = src.indexOf("  const DICT_FIX"), b = src.indexOf("  window.rdDictOf");
  assert.ok(a > 0 && b > a);
  const c = { window: {} }; vm.runInNewContext(read("data/themedict-names.js"), c); vm.runInNewContext(`${src.slice(a, b)}\nwindow.f = dictOf;`, c);
  const f = c.window.f;
  for (const [k, v] of [["양자암호/보안", "정보보안"], ["원전", "원전"], ["희토류/광물", "희토류"], ["우주항공", "우주항공"], ["반도체 대형주", "반도체"], ["반도체 소부장", "반도체"], ["전선/전력설비", "전력설비, 전선"], ["AI·소프트웨어", "AI, 소프트웨어"], ["증권·금융", "증권"], ["중국소비·여행", "여행, 항공"], ["화장품·소비재", "화장품"], ["건설", "건설, 재건"], ["창투사", "퓨리오사AI, 리벨리온"], ["신규상장주", ""], ["개별 이슈", ""], ["", ""]]) assert.equal(f(k), v, k);
  for (const n of w.THEME_DICT.map((t) => t.n)) assert.equal(f(n), n);
});
