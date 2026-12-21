// 실시간 자료가 잠깐 끊길 때 화면이 옛 시세로 튀지 않는지(12-22): relay.js · version-watch.js · radar.js 알림 계산
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { read, loadWin, extract } from "./_helpers.mjs";

const PUB = "a".repeat(40), P1 = "b".repeat(40), P2 = "c".repeat(40), DISC = "d".repeat(40);
const res = (status, body) => ({ ok: status === 200, status, headers: { get: () => null }, json: async () => body, text: async () => (typeof body === "string" ? body : JSON.stringify(body)) });

// 가짜 시계·가짜 fetch 위에서 relay.js 를 돌림. reply(url) 이 응답을 정함
function relay(reply) {
  const st = { now: 1_800_000_000_000, urls: [], reply };
  class D extends Date { static now() { return st.now; } }
  const win = { DS_RELAY: "https://relay.test" };
  vm.runInNewContext(read("relay.js"), {
    window: win, Date: D, AbortController, setTimeout: () => 0, console,
    fetch: async (u) => { st.urls.push(u); const r = st.reply(u); if (r instanceof Error) throw r; return r; },
  });
  return Object.assign(st, { win });
}
const head = (p) => res(200, { b: { "movers-data": PUB, "disclosure-data": DISC }, ...(p ? { p: { "movers-data": p } } : {}) });
const noPublic = (st) => assert.deepEqual(st.urls.filter((u) => /github/.test(u)), [], "movers-data 를 공개 GitHub 에서 받으면 안 됨");

describe("relay.js: 시세 원자료(movers-data)는 멈춘 공개 브랜치로 가지 않음", () => {
  test("비공개 번호가 있으면 중계 서버에서 받음", async () => {
    const st = relay((u) => (u.endsWith("/v1/head") ? head(P1) : res(200, { from: u })));
    assert.equal((await st.win.dsMovers("intraday/x.json")).from, `https://relay.test/v1/md/${P1}/intraday/x.json`);
    noPublic(st);
  });
  test("중계 서버가 끊기면 실패로 끝남", async () => {
    const st = relay(() => new Error("offline"));
    await assert.rejects(st.win.dsMovers("intraday/x.json"));
    noPublic(st);
  });
  test("비공개 번호가 빠진 답이 오면 마지막으로 받은 번호로", async () => {
    const st = relay((u) => (u.endsWith("/v1/head") ? head(P1) : res(200, { from: u })));
    await st.win.dsMovers("a.json");
    st.now += 60000;
    st.reply = (u) => (u.endsWith("/v1/head") ? head(null) : res(200, { from: u }));
    assert.match((await st.win.dsMovers("a.json")).from, new RegExp(P1));
    noPublic(st);
  });
  test("처음부터 비공개 번호가 없으면 실패, 곧이어 또 물어도 번호를 다시 안 물음", async () => {
    const st = relay((u) => (u.endsWith("/v1/head") ? head(null) : res(200, {})));
    await assert.rejects(st.win.dsMovers("a.json"));
    await assert.rejects(st.win.dsMovers("b.json"));
    assert.equal(st.urls.length, 1);
    st.now += 60000;
    st.reply = (u) => (u.endsWith("/v1/head") ? head(P2) : res(200, { from: u }));
    assert.match((await st.win.dsMovers("a.json")).from, new RegExp(P2));
    noPublic(st);
  });
  test("새로 연 화면도 기기에 적어 둔 마지막 번호로 받음(12-22 아침 빈 화면)", async () => {
    const mem = new Map(), ls = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
    const a = relay((u) => (u.endsWith("/v1/head") ? head(P1) : res(200, { from: u }))); a.win.localStorage = ls;
    await a.win.dsMovers("a.json");
    for (const h of [head(null), new Error("offline")]) {
      const b = relay((u) => (u.endsWith("/v1/head") ? h : res(200, { from: u }))); b.win.localStorage = ls;
      assert.match((await b.win.dsMovers("a.json")).from, new RegExp(P1));
      noPublic(b);
    }
    const c = relay((u) => (u.endsWith("/v1/head") ? head(null) : res(200, {}))); c.win.localStorage = ls; c.now += 25 * 3600e3;
    await assert.rejects(c.win.dsMovers("a.json")); // 하루 지난 번호는 안 씀
  });
  test("중계 물음이 한 번 실패하면 바로 한 번 더", async () => {
    let n = 0;
    const st = relay((u) => (u.endsWith("/v1/head") ? (++n === 1 ? new Error("timeout") : head(P1)) : res(200, { ok: 1 })));
    assert.equal((await st.win.dsMovers("a.json")).ok, 1);
  });
  test("끊긴 뒤 1분이면 다시 이어짐", async () => {
    const st = relay(() => new Error("offline"));
    await assert.rejects(st.win.dsMovers("a.json"));
    st.now += 60000;
    st.reply = (u) => (u.endsWith("/v1/head") ? head(P1) : res(200, { ok: 1 }));
    assert.equal((await st.win.dsMovers("a.json")).ok, 1);
  });
  test("파일 받다 한 번 실패하면 다시, 없는 파일(404)은 다시 안 물음", async () => {
    let n = 0;
    const st = relay((u) => (u.endsWith("/v1/head") ? head(P1) : ++n === 1 ? res(502, "") : res(200, { ok: 1 })));
    assert.equal((await st.win.dsMovers("a.json")).ok, 1);
    n = 0; st.reply = () => (n++, res(404, ""));
    await assert.rejects(st.win.dsMovers("none.json"));
    assert.equal(n, 1);
  });
  test("폴더 목록도 공개로 안 가고 빈 목록", async () => {
    const st = relay(() => new Error("offline"));
    assert.equal((await st.win.dsList("intraday")).length, 0);
    noPublic(st);
  });
  test("다른 자료(공시 등)는 예전처럼 공개에서 받음", async () => {
    const st = relay((u) => (/relay\.test/.test(u) ? new Error("offline") : /api\.github/.test(u) ? res(200, DISC) : res(200, { from: u })));
    assert.match((await st.win.dsFile("disclosure-data", "disclosure.json")).from, new RegExp(`${DISC}/disclosure.json`));
  });
});

describe("app.js tailGetter: 못 받거나 옛 파일이 와도 보던 자료 유지", () => {
  const F = (date, t) => ({ date, snaps: [{ t, s: [] }] });
  const make = (files) => new Function("flowGet", "FLOW_API", "FLOW_RAW", "Date", `${extract(read("app.js"), "tailGetter")}\nreturn tailGetter("full.json", "tail.json");`)(
    async (u) => files[u] ?? null, "latest.json", "latest.json", files.D);
  const clock = () => { const c = { now: 1e12 }; class D extends Date { static now() { return c.now; } } return { c, D }; };
  test("15분 뒤 전체를 다시 받다 실패해도 그대로", async () => {
    const { c, D } = clock(), files = { D, "full.json": F("2026-12-22", "10:00") }, get = make(files);
    const a = await get(); c.now += 16 * 60000; delete files["full.json"];
    assert.equal(await get(), a);
  });
  test("어제 파일이 와도 오늘 것 유지, 더 새 파일이면 바꿈", async () => {
    const { c, D } = clock(), files = { D, "full.json": F("2026-12-22", "10:00") }, get = make(files);
    const a = await get(); c.now += 16 * 60000; files["full.json"] = F("2026-12-21", "15:30");
    assert.equal(await get(), a);
    files["full.json"] = F("2026-12-22", "10:16");
    assert.equal((await get()).snaps[0].t, "10:16");
  });
});

describe("version-watch.js: 다시 불러오기", () => {
  function watch({ q = null, media = [], active = null } = {}) {
    const st = { now: Date.parse("2026-12-22T23:50:00+09:00"), reloads: 0, every: null, vis: null, ver: "donsan-v1", q, media, active };
    class D extends Date { constructor(...a) { super(...(a.length ? a : [st.now])); } static now() { return st.now; } }
    const document = { hidden: false, addEventListener: (e, f) => { st.vis = f; }, querySelector: () => st.q, querySelectorAll: () => st.media, get activeElement() { return st.active; } };
    const window = { fetch: 1 };
    vm.runInNewContext(read("version-watch.js"), { window, document, Date: D, navigator: { onLine: true }, location: { reload: () => { st.reloads = 1; } }, addEventListener() {}, setTimeout: (f) => { st.first = f; }, setInterval: (f) => { st.every = f; }, fetch: async () => res(200, `const CACHE = "${st.ver}";`) });
    st.tick = async (min) => { st.now += min * 60000; await st.every(); };
    return st;
  }
  test("같은 날·같은 버전이면 그대로, 새 버전이면 다시", async () => {
    const st = watch(); await st.first(); await st.tick(3); assert.equal(st.reloads, 0);
    st.ver = "donsan-v2"; await st.tick(3); assert.equal(st.reloads, 1);
  });
  test("한국 날짜가 바뀌면 다시", async () => {
    const st = watch(); await st.first(); await st.tick(3); assert.equal(st.reloads, 0);
    await st.tick(9); assert.equal(st.reloads, 1);
  });
  test("밤새 숨어 있던 화면은 다시 볼 때 바로", async () => {
    const st = watch(); await st.first(); st.now += 9 * 3600e3; st.vis(); assert.equal(st.reloads, 1);
  });
  test("캐스트를 듣거나 글자를 넣는 중엔 안 끊고 끝나면 다시", async () => {
    const st = watch({ q: {} }); await st.first(); st.ver = "donsan-v2"; await st.tick(3); assert.equal(st.reloads, 0);
    st.q = null; st.active = { matches: () => true }; await st.tick(3); assert.equal(st.reloads, 0);
    st.active = null; await st.tick(3); assert.equal(st.reloads, 1);
  });
});

describe("radar.js 알림 계산: 기억을 써도 결과가 같음", () => {
  test("스냅샷마다 기억 없이 계산한 build 와 같은 카드", () => {
    const names = ["가나", "다라", "마바", "사아", "자차", "카타"], th = ["로봇", "로봇", "보안", "보안", "조선", "로봇"];
    const W = loadWin("radar.js", { LEADERS: {}, SECTOR_FIX: Object.fromEntries(names.map((n, i) => [n, th[i]])) });
    const snaps = Array.from({ length: 40 }, (_, k) => {
      const m = 540 + k * 5, t = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
      const row = (n, i) => [`90000${i}`, n, ((k * (i + 3)) % 28) + 1, 100 * (i + 1) + k * 90 * ((i % 3) + 1), 29, 1, 0, 1000];
      return { t, s: names.slice(0, 4).map(row), up: names.slice(3).map((n, i) => row(n, i + 3)), vw: names.map(row) };
    });
    const file = { date: "2026-12-22", snaps }, src = read("radar.js");
    const plain = loadWin("radar.js", {}); // 기억 없는 쪽: alertsGen 이 넘기는 memo 만 뺀 같은 코드
    const code = src.replace("build(file, W, nw, t, memo)", "build(file, W, nw, t)");
    assert.notEqual(code, src);
    vm.runInNewContext(code, { window: plain, self: plain, globalThis: plain, console });
    const a = JSON.stringify(W.Radar.alerts(file, W, {})), b = JSON.stringify(plain.Radar.alerts(file, W, {}));
    assert.ok(JSON.parse(a).length > 0);
    assert.equal(a, b);
  });
});
