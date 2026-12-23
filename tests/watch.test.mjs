// 컨트롤타워(relay/src/watch.js) 시험 항목: main 머지 뒤 마지막 시험 결과 → 초록·빨강
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { pickFns } from "./_helpers.mjs";

const NOW = Date.parse("2026-12-20T09:00:00Z");
const { testRun } = pickFns("relay/src/watch.js", ["testRun"], { ACT: "https://x/actions/workflows", ago: (t, n) => `${Math.round((n - t) / 60e3)}분 전` });
const ctx = (runs) => ({ now: NOW, gh: async () => ({ workflow_runs: runs }) });
const run = (wf, status, conclusion, min = 10) => ({ path: `.github/workflows/${wf}`, status, conclusion, created_at: new Date(NOW - min * 60e3).toISOString(), html_url: `https://x/run/${wf}` });

describe("testRun", () => {
  test("통과 = 초록", async () => {
    const r = await testRun("e2e.yml")(ctx([run("e2e.yml", "completed", "success")]));
    assert.equal(r.lv, "ok"); assert.match(r.v, /통과/);
  });
  test("실패 = 빨강 + 그 실행 주소", async () => {
    const r = await testRun("unit.yml")(ctx([run("unit.yml", "completed", "failure")]));
    assert.equal(r.lv, "bad"); assert.equal(r.u, "https://x/run/unit.yml"); assert.ok(r.fix);
  });
  test("취소·시간 초과도 빨강", async () => {
    for (const c of ["cancelled", "timed_out"]) assert.equal((await testRun("unit.yml")(ctx([run("unit.yml", "completed", c)]))).lv, "bad");
  });
  test("도는 중 = 초록", async () => {
    assert.equal((await testRun("e2e.yml")(ctx([run("e2e.yml", "in_progress", null)]))).lv, "ok");
  });
  test("가장 최근 것만 봄(앞의 통과가 뒤의 실패를 덮음)", async () => {
    const r = await testRun("unit.yml")(ctx([run("unit.yml", "completed", "success", 5), run("unit.yml", "completed", "failure", 60)]));
    assert.equal(r.lv, "ok");
  });
  test("다른 워크플로 결과는 안 섞임", async () => {
    const r = await testRun("e2e.yml")(ctx([run("unit.yml", "completed", "failure"), run("smoke.yml", "completed", "failure")]));
    assert.equal(r.lv, "off");
  });
  test("이름 끝만 같은 워크플로(xe2e.yml)는 다른 것", async () => {
    assert.equal((await testRun("e2e.yml")(ctx([run("xe2e.yml", "completed", "failure")]))).lv, "off");
  });
  test("기록 없음 = 회색", async () => {
    assert.equal((await testRun("unit.yml")(ctx([]))).lv, "off");
    assert.equal((await testRun("unit.yml")({ now: NOW, gh: async () => ({}) })).lv, "off");
  });
});

// 12-21: 키움 조회순위는 시간대마다 서버가 쓰는 파일이 다름(장전 kw-pre · 장중 latest · 20시 뒤 kw-view)
describe("kwView", () => {
  const { kwView, kisView } = pickFns("relay/src/watch.js", ["hm", "inWin", "kw", "SERVER_FIX", "LIGHTSAIL", "fresh", "KW_VIEW", "KIS_VIEW", "bySlot", "kwView", "kisView"], { ACT: "https://x/actions/workflows", ago: (t, n) => `${Math.round((n - t) / 60e3)}분 전`, krOpen: async (c) => c.k.dow >= 1 && c.k.dow <= 5 && !(await c.holiday()) });
  const K = (s) => Date.parse(`${s}:00+09:00`);
  const at = (now, files) => {
    const d = new Date(now + 9 * 3600e3);
    const seen = [];
    return { seen, now, k: { day: d.toISOString().slice(0, 10), dow: d.getUTCDay(), m: d.getUTCHours() * 60 + d.getUTCMinutes() }, holiday: async () => false,
      changed: async (b, p) => { seen.push(p); return files[p] || 0; } };
  };
  const OLD = K("2026-12-18T23:55"); // 금요일 밤 마지막 kw-view
  test("월요일 장전: kw-pre.json 을 봄(옛 kw-view 날짜로 빨간불 안 냄)", async () => {
    const c = at(K("2026-12-21T08:40"), { "intraday/kw-pre.json": K("2026-12-21T08:39"), "intraday/kw-view.json": OLD });
    const r = await kwView(c);
    assert.equal(r.lv, "ok"); assert.deepEqual(c.seen, ["intraday/kw-pre.json"]); assert.match(r.v, /장전/);
  });
  test("장중: latest.json", async () => {
    const c = at(K("2026-12-21T10:00"), { "intraday/latest.json": K("2026-12-21T09:59") });
    assert.equal((await kwView(c)).lv, "ok"); assert.deepEqual(c.seen, ["intraday/latest.json"]);
  });
  test("20시 뒤: kw-view.json, 멈추면 빨강", async () => {
    const c = at(K("2026-12-21T21:00"), { "intraday/kw-view.json": K("2026-12-21T20:30") });
    assert.equal((await kwView(c)).lv, "bad"); assert.deepEqual(c.seen, ["intraday/kw-view.json"]);
  });
  test("장전에 진짜 멈추면 빨강", async () => {
    assert.equal((await kwView(at(K("2026-12-21T08:40"), { "intraday/kw-pre.json": K("2026-12-21T08:00") }))).lv, "bad");
  });
  test("새벽·주말 = 회색", async () => {
    assert.equal((await kwView(at(K("2026-12-21T03:00"), { "intraday/kw-view.json": OLD }))).lv, "off");
    assert.equal((await kwView(at(K("2026-12-20T10:00"), { "intraday/latest.json": OLD }))).lv, "off");
  });
  test("한투 장중: kis-latest.json (kis-view 는 장중엔 안 씀)", async () => {
    const c = at(K("2026-12-21T09:30"), { "intraday/kis-latest.json": K("2026-12-21T09:30"), "intraday/kis-view.json": K("2026-12-21T08:54") });
    assert.equal((await kisView(c)).lv, "ok"); assert.deepEqual(c.seen, ["intraday/kis-latest.json"]);
  });
  test("한투 장후: kis-view.json", async () => {
    const c = at(K("2026-12-21T17:00"), { "intraday/kis-view.json": K("2026-12-21T16:59") });
    assert.equal((await kisView(c)).lv, "ok"); assert.deepEqual(c.seen, ["intraday/kis-view.json"]);
  });
});

describe("chain (이어달리기)", () => {
  const ACTIVE = ["in_progress", "queued", "pending", "waiting", "requested"];
  const { chain } = pickFns("relay/src/watch.js", ["chain"], { ACT: "https://x", ACTIVE, ago: (t, n) => `${Math.round((n - t) / 60e3)}분 전` });
  const r = (status, start, end) => ({ status, conclusion: status === "completed" ? "success" : null, created_at: new Date(NOW - start * 60e3).toISOString(), updated_at: new Date(NOW - (end ?? 0) * 60e3).toISOString() });
  const go = (rs) => chain("kis.yml")({ now: NOW, runs: async () => rs });
  test("한 번짜리 실행이 먼저 끝나 있어도 이어달리기가 돌면 초록", async () => assert.equal((await go([r("completed", 23, 21), r("completed", 26, 24), r("in_progress", 29)])).lv, "ok"));
  test("도는 게 없고 21분 전 끝났으면 빨강", async () => assert.equal((await go([r("completed", 60, 21)])).lv, "bad"));
  const once = (x) => ({ ...x, display_title: "한투 장중 수집 (한 번: newsreact)" });
  test("이어달리기가 진짜 끊겼으면 한 번짜리가 돌고 있어도 빨강", async () => assert.equal((await go([once(r("in_progress", 5)), r("completed", 60, 21)])).lv, "bad"));
  test("한 번짜리가 21분 전 끝났어도 이어달리기가 막 넘기는 중이면 초록", async () => assert.equal((await go([once(r("completed", 30, 21)), r("completed", 40, 1)])).lv, "ok"));
  test("7시간째 도는 실행은 빨강", async () => assert.equal((await go([r("in_progress", 420)])).lv, "bad"));
});
