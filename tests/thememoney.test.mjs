// 스윙용 돈 들어온 테마(server/kiwoom/src/donsan_thememoney.py)
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const cwd = new URL("..", import.meta.url).pathname;
const py = (code, input) => JSON.parse(execFileSync("python3", ["-B", "-c", `import sys, json; sys.path.insert(0, 'server/kiwoom/src'); import donsan_thememoney as T; J = json.load(sys.stdin)\n${code}`], { input: JSON.stringify(input ?? null), cwd, encoding: "utf8" }));

const days = Array.from({ length: 40 }, (_, i) => String(20260101 + i));
// 종목 하나: 평소 400억, 마지막 날만 amt 억에 up% 움직임
const stock = (amt, up) => Object.fromEntries(days.map((d, i) => [d, i === 39 ? [100 + up, amt] : [100, 400]]));
const flat = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`F${i}`, stock(400, 0)]));
const run = (st, more = {}) => py("m, o = T.calc([('가', J['c'])], J['b'], J['d']); print(json.dumps([m, o[0]]))", { c: Object.keys(st), b: { ...flat, ...more, ...st }, d: days });

test("종목 셋이 같이 3배 늘면서 오르면 돈 들어온 날", () => {
  const [mkt, t] = run({ A: stock(1200, 5), B: stock(1200, 3), C: stock(1200, 1) });
  assert.deepEqual(t.hit, [19]); assert.equal(t.x[19], 3); assert.equal(t.amt[19], 3600); assert.equal(t.ch[19], 3); assert.equal(t.wide, 3);
  assert.ok(mkt[19] < 1.3); assert.equal(t.st[0].length, 4);
});
test("내린 날, 한 종목만 는 날, 1,000억 아래, 시장이 다 같이 는 날은 아님", () => {
  assert.deepEqual(run({ A: stock(1200, -5), B: stock(1200, -3), C: stock(1200, -1) })[1].hit, []);
  assert.deepEqual(run({ A: stock(9000, 9), B: stock(400, 1), C: stock(400, 1) })[1].hit, []);
  const small = Object.fromEntries(["A", "B", "C"].map((c) => [c, Object.fromEntries(days.map((d, i) => [d, i === 39 ? [105, 300] : [100, 100]]))]));
  assert.deepEqual(run(small)[1].hit, []);
  const all = Object.fromEntries(Object.keys(flat).map((c) => [c, stock(1200, 1)]));
  assert.deepEqual(run({ A: stock(1200, 5), B: stock(1200, 3), C: stock(1200, 1) }, all)[1].hit, []);
});
test("새로 상장해 앞 20일이 없는 종목은 안 셈", () => {
  const [, t] = run({ A: stock(1200, 5), B: stock(1200, 3), C: stock(1200, 1), N: Object.fromEntries(days.slice(30).map((d) => [d, [100, 9999]])) });
  assert.equal(t.amt[19], 3600); assert.equal(t.cnt, 3);
});
test("장중 통합 대금과 견주기: NXT 빠진 값이면 걸림", () => {
  const b = { A: { d: [1, 1000] }, B: { d: [1, 500] } };
  assert.deepEqual(py("print(json.dumps(T.gap(J, 'd', [['A','가',1,990],['B','나',1,1100]])))", b), [2, 1]);
});
test("테마사전을 읽음: 조선, 원전, 방산이 있고 점선 가지는 뺌", () => {
  const [th, codes] = py("print(json.dumps(T.read_dict(open('data/themedict.js', encoding='utf-8').read())))");
  const m = new Map(th);
  for (const n of ["조선", "원전", "방산"]) assert.ok(m.get(n).length > 15, n);
  assert.ok(m.get("조선").includes("HD현대중공업")); assert.ok(m.get("우주항공").includes("AP위성")); assert.ok(!m.get("우주항공").includes("한양디지텍"));
  assert.equal(codes["HD현대마린엔진"], "071970"); assert.ok(th.length >= 50);
});
test("앞일정(data/theme-ahead.js): 테마 이름이 사전에 있고 칸이 다 참", () => {
  const load = (f) => { const window = {}; new Function("window", readFileSync(`${cwd}${f}`, "utf8"))(window); return window; };
  const names = new Set(load("data/themedict.js").THEME_DICT.map((t) => t.n));
  for (const [n, L] of Object.entries(load("data/theme-ahead.js").THEME_AHEAD)) {
    assert.ok(names.has(n), n);
    for (const a of L) { assert.ok(a.w && a.t, n); assert.match(a.end, /^20\d\d-\d\d-\d\d$/); assert.ok(!a.src || a.src.startsWith("https://")); assert.doesNotMatch(a.t, /수혜|기대|유망/); }
  }
});
