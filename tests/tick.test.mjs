// 순간체결 급증(tick.html): 열쇠 없이는 아무것도 안 나감, 체결이 빠지거나 겹치지 않고 이어짐, 서버·중계·화면이 같은 값을 씀
import { test, describe, before } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { register } from "node:module";

register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }", shortCircuit: true, format: "module" } : n(s, c); }`));
const py = (...a) => execFileSync("python3", ["-B", new URL("./tick_book.py", import.meta.url).pathname, ...a], { encoding: "utf8" }).trim();
const store = new Map();
const env = { DATA_TOKEN: "secret" };
let relay, tick, hub, PY;
const call = (path, key, o = {}) => relay.fetch(new Request(`https://r/v1/tick/${path}`, { ...o, headers: { Origin: "https://donsan.kr", ...(key ? { Authorization: `Bearer ${key}` } : {}) } }), env, { waitUntil() {} });
const push = (b, key = PY.push) => call("push", key, { method: "POST", body: JSON.stringify({ day: "2026-12-28", now: 1e6, end: false, ev: [], st: {}, info: {}, ...b }) });
const get = async (since = 0, more = "") => (await call(`get?since=${since}${more}`, PY.view)).json();
const newHub = () => new tick.TickHub({ blockConcurrencyWhile: (f) => f(), storage: { get: async (k) => structuredClone(store.get(k)), put: async (k, v) => void store.set(k, structuredClone(v)), delete: async (k) => store.delete(k) } }, env);

before(async () => {
  PY = JSON.parse(py("info"));
  relay = (await import("../relay/src/index.js")).default;
  tick = await import("../relay/src/tick.js");
  hub = newHub();
  env.TICK = { idFromName: (n) => n, get: () => hub };
});

test("고르고 세는 규칙(파이썬)", () => assert.match(py(), /(^|\n)ok$/));
test("금액 칸이 서버와 화면에서 같음", () => {
  const js = readFileSync(new URL("../tick.js", import.meta.url), "utf8");
  const arr = (n) => JSON.parse(new RegExp(`const ${n} = (\\[[^\\]]+\\])`).exec(js)[1]);
  assert.deepEqual(arr("WON"), PY.won);
});

describe("잠금", () => {
  test("열쇠가 없거나 틀리거나 서로 바뀌면 401", async () => {
    for (const k of [null, "x", PY.push, PY.view.slice(0, -1), PY.view + "0"]) assert.equal((await call("get", k)).status, 401);
    for (const k of [null, PY.view]) assert.equal((await push({}, k)).status, 401);
    assert.equal((await call("get", PY.view)).status, 200);
  });
  test("시크릿이 없으면 빈 열쇠로도 안 열림", async () => {
    env.DATA_TOKEN = "";
    assert.equal((await call("get", PY.view)).status, 503);
    env.DATA_TOKEN = "secret";
  });
  test("브라우저 사전 확인: 열쇠 머리글 허용, 우리 화면 주소만", async () => {
    const r = await relay.fetch(new Request("https://r/v1/tick/get", { method: "OPTIONS", headers: { Origin: "https://evil.example" } }), env, {});
    assert.equal(r.status, 204); assert.match(r.headers.get("Access-Control-Allow-Headers"), /Authorization/); assert.equal(r.headers.get("Access-Control-Allow-Origin"), "https://donsan.kr");
  });
});

describe("이어 받기", () => {
  const e = (n) => [n, "100000", "A", 1000, 10000, 1000, 0];
  test("겹쳐 보내도 한 번만, since 뒤만", async () => {
    assert.deepEqual(await (await push({ ev: [e(999001), e(999002)], tally: { A: ["가", 1, 1, 1, {}] } })).json(), { seq: 999002 });
    await push({ ev: [e(999002), e(999003)] });
    const j = await get();
    assert.deepEqual(j.ev.map((x) => x[0]), [999001, 999002, 999003]); assert.ok(!j.tally);
    assert.deepEqual((await get(999002, "&day=1")).ev.map((x) => x[0]), [999003]);
    assert.ok((await get(0, "&day=1")).tally.A);
  });
  test("10분 지난 체결은 버리고, 꺼졌다 켜져도 마지막 화면이 남음", async () => {
    await push({ now: 999002 + 600e3, ev: [], end: true });
    assert.deepEqual((await get()).ev.map((x) => x[0]), [999002, 999003]);
    hub = newHub(); await new Promise((r) => setTimeout(r));
    assert.equal((await get()).seq, 999003);
  });
  test("조용해도 기준에 드는 큰 매수 마지막 네 줄은 남음", async () => {
    const at = 999002 + 1200e3, big = (n, c, won = 30000, qty = 10) => [n, "101000", c, 1000, qty, won, 0, 6, 700];
    await push({ now: at, st: { B: ["나", 1, 6, 700] }, ev: [big(at - 9, "B"), big(at - 8, "005930"), big(at - 7, "B", 29000), big(at - 6, "B", 30000, -10), ...[5, 4, 3, 2].map((i) => big(at - i, "B"))] });
    await push({ now: at + 700e3, st: {}, ev: [] });
    const j = await get();
    assert.deepEqual(j.ev.map((x) => x[0]), [5, 4, 3, 2].map((i) => at - i)); assert.equal(j.st.B[0], "나", "이름도 남음");
    await push({ now: at + 1400e3, st: {}, ev: [] });
    assert.equal((await get()).st.B[0], "나"); assert.equal((await get()).ev.length, 4);
  });
  test("새 날이면 비움", async () => {
    await push({ day: "2026-12-29", now: 9e7, ev: [e(9e7)] });
    assert.deepEqual((await get()).ev.map((x) => x[0]), [9e7]);
  });
});

describe("다시보기 조각", () => {
  const put = (d, p, body = "gz", key = PY.push) => call(`part?d=${d}&p=${p}`, key, { method: "POST", body });
  test("서버만 올리고 열쇠로만 받음, 같은 이름은 덮어씀", async () => {
    assert.equal((await put("2026-12-24", "0900", "a")).status, 200);
    assert.equal((await put("2026-12-24", "0900", "abc")).status, 200);
    for (const k of [null, PY.view]) assert.equal((await put("2026-12-24", "0930", "x", k)).status, 401);
    for (const path of ["days", "part?d=2026-12-24&p=0900"]) for (const k of [null, PY.push]) assert.equal((await call(path, k)).status, 401);
    assert.deepEqual(await (await call("days", PY.view)).json(), { "2026-12-24": { "0900": 3 } });
    assert.equal(await (await call("part?d=2026-12-24&p=0900", PY.view)).text(), "abc");
    assert.equal((await call("part?d=2026-12-24&p=0930", PY.view)).status, 404);
    assert.equal((await put("../x", "0900")).status, 400); assert.equal((await put("2026-12-24", "0910")).status, 400);
    assert.equal((await put("2026-12-24", "0900", "x".repeat(2e6))).status, 413);
  });
  test("60일만 보관", async () => {
    for (let i = 0; i < 61; i++) await put(new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10), "0900");
    const days = Object.keys(await (await call("days", PY.view)).json()).sort();
    assert.equal(days.length, 60); assert.equal(days[0], "2027-01-02"); assert.ok(!store.has("p:2026-12-24:0900") && !store.has("p:2027-01-01:0900"));
  });
});

describe("성적표", () => {
  const put = (d, body, key = PY.push) => call(`card?d=${d}`, key, { method: "POST", body });
  const row = ["A", "가", "091012", 18.4, 15.5, 400, 25, "093000", 20];
  test("서버만 올리고 열쇠로만 받음, 90일 보관", async () => {
    for (const k of [null, PY.view]) assert.equal((await put("2026-12-24", "[]", k)).status, 401);
    for (const k of [null, PY.push]) assert.equal((await call("cards", k)).status, 401);
    assert.equal((await put("../x", "[]")).status, 400); assert.equal((await put("2026-12-24", "x")).status, 400);
    assert.equal((await put("2026-12-24", " ".repeat(3e4))).status, 413);
    await put("2026-12-24", "[]"); await put("2026-12-24", JSON.stringify([row]));
    assert.deepEqual(await (await call("cards", PY.view)).json(), { "2026-12-24": [row] });
    for (let i = 0; i < 90; i++) await put(new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10), "[]");
    const days = Object.keys(await (await call("cards", PY.view)).json());
    assert.equal(days.length, 90); assert.ok(!days.includes("2026-12-24"));
  });
  test("실시간 첫 돈은 체결과 같이 옴", async () => {
    await push({ now: 9e7 + 1, first: [row] }); assert.deepEqual((await get()).first, [row]);
    await push({ now: 9e7 + 2 }); assert.deepEqual((await get()).first, []);
    await push({ now: 9e7 + 3, hot: [row], days: { A: [1, []] } }); const j = await get(); assert.deepEqual([j.hot, j.days], [[row], { A: [1, []] }]);
  });
});

describe("테마 돈쏠림(tick-theme.js)", () => {
  const TH = { a: "로봇", b: "로봇", c: "보안", d: null };
  let Bursts, T;
  before(async () => { globalThis.window = {}; await import("../tick-theme.js"); T = window.TickTheme; Bursts = T.Bursts; delete globalThis.window; });
  const run = (evs) => { const b = new Bursts((c) => TH[c], (e) => e[7] >= 2); for (const [s, c, eok, o = {}] of evs) b.push([s * 1000, "", c, 1, o.sell ? -1 : 1, eok * 10000, o.auc || 0, o.up ?? 6, 1]); return b.all.map((g) => [g.th, g.at / 1000, g.last / 1000, Object.fromEntries([...g.st].map(([k, v]) => [k, v / 1e4]))]); };
  test("30초 안에 두 종목 이상, 합쳐서 20억이 넘으면 한 묶음, 이어지는 돈도 더함", () => {
    assert.deepEqual(run([[1000, "a", 6], [1004, "a", 6], [1020, "b", 9], [1025, "a", 1]]), [["로봇", 1020, 1025, { a: 13, b: 9 }]]);
  });
  test("테마 하루 거래대금: 순위표 값과 방금 체결까지의 값 가운데 큰 쪽, 카드에 없는 테마는 보고 있는 종목 합", () => {
    const n = Object.assign(new T.Names("2026-12-24"), { view: () => ({ amt: new Map([["로봇", [["가", 700], ["나", 300]]]]) }) }), now = new Map([["가", 720], ["나", 290], ["다", 505]]);
    assert.equal(n.sum("로봇", "09:05", now, () => []), 1020);
    assert.equal(n.sum("보안", "09:05", now, () => ["다", "없음"]), 505);
  });
  test("다른 테마, 테마 없는 종목, 매도, 동시호가, 덜 오른 종목, 30초 넘게 벌어진 것, 돈이 모자란 것은 아님", () => {
    for (const second of [[1010, "c", 15], [1010, "d", 15], [1010, "b", 15, { sell: 1 }], [1010, "b", 15, { auc: 1 }], [1010, "b", 15, { up: 1.5 }], [1031, "b", 15], [1010, "b", 2.9], [1010, "b", 4], [1010, "a", 30]]) assert.deepEqual(run([[1000, "a", 15.5], second]), []);
  });
  test("늘 돈이 도는 종목도 금액이 되면 뜸(평소 대비 배수는 안 봄)", () => {
    const usual = Array.from({ length: 120 }, (_, i) => [1000 + i * 5, "a", 4]);
    assert.equal(run([...usual, [1596, "b", 5]]).length, 1);
  });
  test("한 종목이 세게 터진 것도 테마 줄로, 그때 같이 산 종목도 적고, 1분 안에 이어지면 한 줄", () => {
    const e = (s, c, eok, up = 6) => [s * 1000, "", c, 1, 1, eok * 1e4, 0, up, 1], solo = (s, code, eok) => ({ at: s * 1000, code, th: TH[code], man: eok * 1e4 });
    const mix = (all, solos, ev = []) => T.mix(all, solos, ev, (c) => TH[c]).map((g) => [g.th, g.at / 1000, g.last / 1000, g.pair, Object.fromEntries([...g.st].map(([k, v]) => [k, v / 1e4]))]);
    assert.deepEqual(mix([], [solo(1000, "a", 16)], [e(990, "b", 2), e(995, "b", 1, 1.5), e(996, "c", 5), e(1100, "b", 4)]), [["로봇", 1000, 1000, false, { a: 16, b: 2 }]]);
    const g = { th: "로봇", at: 1030e3, last: 1040e3, st: new Map([["a", 12e4], ["b", 9e4]]) };
    assert.deepEqual(mix([g], [solo(1000, "a", 16), solo(1200, "a", 20)]), [["로봇", 1000, 1040, true, { a: 16, b: 9 }], ["로봇", 1200, 1200, false, { a: 20 }]]);
    assert.equal(g.st.get("a"), 12e4, "원래 묶음은 안 바뀜");
  });
  test("1분 넘게 쉬었다 다시 쏠리면 새 묶음", () => assert.equal(run([[1000, "a", 15], [1001, "b", 6], [1100, "a", 15], [1101, "b", 6]]).length, 2));
});
