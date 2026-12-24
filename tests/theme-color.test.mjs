// 테마 색(theme-color.js) — 12-24 사용자 "색깔이 없어서 눈에 안띈다", "위아래 색깔 통일 못하냐"
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { read, extract, loadWin } from "./_helpers.mjs";

const fresh = (store = {}) => {
  const css = {}, window = {};
  const localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
  vm.runInNewContext(read("theme-color.js"), { window, localStorage, document: { documentElement: { style: { setProperty: (k, v) => { css[k] = v; } } } } });
  const T = window.ThemeColor, val = (v) => css[v.slice(4, -1)];
  return { T, soft: (n) => val(T.soft(n)), deep: (n) => val(T.deep(n)), store };
};
const ORDER = [read("theme-color.js").match(/SOFT = (\[.*?\])/)[1], read("theme-color.js").match(/DEEP = (\[.*?\])/)[1]].map((x) => JSON.parse(x));
const slot = (c, n) => [ORDER[0].indexOf(c.soft(n)), ORDER[1].indexOf(c.deep(n))];
const VIEW = ["로봇", "정보보안/양자암호", "반도체", "신규상장주", "AI·소프트웨어", "우주항공", "창투사", "원전", "수소"];
const CARD = ["로봇", "양자암호/보안", "AI·소프트웨어", "반도체 대형주", "우주항공", "수소"];

test("위(조회순위)와 아래(카드)는 이름이 달라도 같은 계열 색", () => {
  const c = fresh(); c.T.show({ view: VIEW }); c.T.show({ card: CARD });
  for (const n of [...VIEW, ...CARD]) { const [s, d] = slot(c, n); assert.ok(s >= 0, n); assert.equal(s, d, n); }
  assert.deepEqual(slot(c, "정보보안/양자암호"), slot(c, "양자암호/보안"));
  assert.deepEqual(slot(c, "반도체 대형주"), slot(c, "반도체"));
  assert.equal(new Set(VIEW.map((n) => c.soft(n))).size, VIEW.length);
});
test("순위가 바뀌고 테마가 들락날락해도 색은 그대로, 새로 열어도 그대로", () => {
  const c = fresh(); c.T.show({ view: VIEW, card: CARD });
  const was = Object.fromEntries(VIEW.map((n) => [n, c.soft(n)]));
  c.T.show({ view: ["조선", ...[...VIEW].reverse()], card: ["조선", "수소"] });
  for (const n of VIEW) assert.equal(c.soft(n), was[n], n);
  const again = fresh(c.store); again.T.show({ view: ["수소", "창투사"] });
  assert.equal(again.soft("창투사"), was["창투사"]);
});
test("12개가 넘으면 카드가 먼저 색을 받고 조회순위 뒤쪽이 회색", () => {
  const c = fresh(), many = Array.from({ length: 12 }, (_, i) => `테마${i}`);
  c.T.show({ view: many }); c.T.show({ card: ["로봇", "원전"] });
  assert.ok(slot(c, "로봇")[1] >= 0 && slot(c, "원전")[1] >= 0);
  assert.equal(c.soft("테마11"), "var(--line-strong)");
  assert.equal(new Set(["로봇", "원전", ...many.slice(0, 10)].map((n) => c.soft(n))).size, 12);
});
test("이름 묶는 규칙은 radar.js canon과 같음(시장 기록의 테마 이름 전부)", () => {
  const W = loadWin("radar.js", loadWin("data/sectormap.js", loadWin("data/leaders.js"))), T = fresh().T;
  const names = new Set([...Object.keys(W.SECTOR_MAP), ...Object.values(W.SECTOR_FIX), ...Object.values(W.LEADERS).flatMap((d) => [...(d.sectors || []), ...(d.themes || [])].map((t) => t.name))]);
  assert.ok(names.size > 30);
  for (const n of names) if (n && !/^신규\s?상장/.test(n)) assert.equal(T.key(n), W.Radar.canon(n), n);
});
test("돈이 많은 테마일수록 진하게, 작은 카드도 13% 이상", () => {
  const tint = new Function(`${extract(read("radar-live.js"), "tint")}; return tint;`)();
  assert.equal(tint(900, 900), 28);
  assert.equal(tint(2700, 900), 28);
  assert.ok(tint(900, 900) > tint(300, 900) && tint(300, 900) > tint(60, 900) && tint(0, 900) === 13);
});
