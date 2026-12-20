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
