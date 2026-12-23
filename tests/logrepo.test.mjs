// 내부 기록 보관처(12-23): 재료 장부·반응 기록이 옮기기 전엔 공개, 옮긴 뒤엔 비공개로만 / 공개·비공개 파일 전부 비교 / 옮기기 스크립트
import { test, describe, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { hasBranch, logTarget, logWritable, logText, logPut, gitUrl } from "../tools/logrepo.mjs";
import { compareTrees, byTop } from "../tools/mdcompare.mjs";

const SHA = "a".repeat(40);
const env = { REPO: "o/pub", DATA_REPO: "o/priv", GH_TOKEN: "g", DATA_TOKEN: "d" };
const O = { env, tries: 2, wait: 0 };
const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });
// refs = 비공개 저장소의 info/refs 답(글 또는 상태 번호), files = {"저장소 경로": 글}
function mock(refs, files = {}) {
  const calls = [];
  globalThis.fetch = async (u, o = {}) => {
    calls.push(`${o.method || "GET"} ${u}`);
    if (String(u).includes("/info/refs")) return typeof refs === "number" ? new Response("", { status: refs }) : new Response(refs);
    if (o.method === "PUT") return new Response("{}", { status: 201 });
    const m = /repos\/(o\/\w+)\/contents\/(.+)\?ref=/.exec(u);
    const t = files[`${m[1]} ${m[2]}`];
    return typeof t === "number" ? new Response("", { status: t }) : t == null ? new Response("", { status: 404 }) : new Response(t);
  };
  return calls;
}
const MOVED = `003f${SHA} refs/heads/ledger-data\n003f${SHA} refs/heads/movers-data\n`, NOT = `003f${SHA} refs/heads/movers-data\n`;

describe("logrepo 보관처 고르기", () => {
  test("브랜치 이름은 정확히 같아야", () => {
    assert.equal(hasBranch(MOVED, "ledger-data"), true);
    assert.equal(hasBranch(`${SHA} refs/heads/ledger-data-old\n`, "ledger-data"), false);
    assert.equal(hasBranch(NOT, "ledger-data"), false);
  });
  test("옮기기 전 = 공개, 옮긴 뒤 = 비공개", async () => {
    mock(NOT); assert.equal((await logTarget("ledger-data", O)).repo, "o/pub");
    mock(MOVED); assert.equal((await logTarget("ledger-data", O)).repo, "o/priv");
  });
  test("비공개를 확인 못 하면 공개로 넘어가지 않고 오류", async () => {
    for (const s of [401, 404, 500]) { mock(s); await assert.rejects(logTarget("ledger-data", O), /확인 실패/); }
  });
  test("토큰이 빠지면 쓰지 않음", async () => {
    const calls = mock(MOVED);
    await assert.rejects(logWritable("ledger-data", { env: { ...env, DATA_TOKEN: "" } }), /DATA_TOKEN 없음/);
    assert.equal(calls.length, 0);
  });
  test("옮긴 뒤 읽기·쓰기는 비공개로만, 파일 없음은 null, 읽기 실패는 오류", async () => {
    let calls = mock(MOVED, { "o/priv a.json": "x", "o/priv bad.json": 500 });
    assert.equal(await logText("ledger-data", "a.json", O), "x");
    assert.equal(await logText("ledger-data", "none.json", O), null);
    await assert.rejects(logText("ledger-data", "bad.json", O), /HTTP 500/);
    await logPut("ledger-data", "b.json", "y", "m", null, O);
    assert.ok(calls.filter((c) => c.includes("api.github.com")).every((c) => c.includes("o/priv")));
  });
  test("git 주소", () => assert.equal(gitUrl({ repo: "o/priv", token: "d" }), "https://x-access-token:d@github.com/o/priv.git"));
});

describe("mdcompare 파일 전부 비교", () => {
  const f = (p, sha, size = 1) => ({ type: "blob", path: p, sha, size });
  test("같음·다름·없음, 폴더(backtest·warn)도 다 봄", () => {
    const c = compareTrees([f("backtest/x.json", "1"), f("warn/b.json", "2"), f("intraday/l.json", "3"), { type: "tree", path: "warn", sha: "t" }], [f("backtest/x.json", "1"), f("intraday/l.json", "9"), f("new.json", "5")]);
    assert.deepEqual([c.pub, c.same, c.miss.map((x) => x.path), c.diff.map((x) => x.path), c.onlyPriv], [3, ["backtest/x.json"], ["warn/b.json"], ["intraday/l.json"], 1]);
  });
  test("폴더별 개수", () => assert.equal(byTop(["a/1", "a/2/3", "z.json"]), "(맨 위) 1, a 2"));
});

describe("logmove.sh 옮기기(가짜 저장소 두 개)", () => {
  const git = (dir, ...a) => execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@t", ...a], { stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
  const setup = () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "lm-")), [pub, priv, w] = ["pub", "priv", "w"].map((x) => path.join(d, x));
    for (const r of [pub, priv]) { fs.mkdirSync(r); git(r, "init", "-q", "--bare"); }
    fs.mkdirSync(w); git(w, "init", "-q");
    for (const b of ["ledger-data", "reaction-log"]) { git(w, "checkout", "-q", "--orphan", b); add(w, b, pub, "1"); add(w, b, pub, "2"); }
    return { pub, priv, w };
  };
  const add = (w, b, to, s) => { if (b !== git(w, "symbolic-ref", "--short", "HEAD")) git(w, "checkout", "-q", b); git(w, "commit", "-q", "--allow-empty", "-m", s); git(w, "push", "-q", to, `HEAD:refs/heads/${b}`); };
  const run = (s, mode) => { const r = spawnSync("bash", ["tools/logmove.sh", mode], { env: { ...process.env, PUB_URL: s.pub, PRIV_URL: s.priv, SETTLE: "0" } }); return { code: r.status, out: r.stdout + String(r.stderr) }; };
  const head = (r, b) => { try { return git(r, "rev-parse", "--verify", "-q", `refs/heads/${b}`); } catch { return null; } };

  test("check 는 아무것도 안 바꿈", () => {
    const s = setup(), r = run(s, "check");
    assert.equal(r.code, 0, r.out); assert.match(r.out, /아직 안 옮김/); assert.equal(head(s.priv, "ledger-data"), null);
  });
  test("move 는 기록째 복사, 다시 돌려도 비공개에 새로 쌓인 것을 안 덮음", () => {
    const s = setup(), before = head(s.pub, "ledger-data");
    assert.equal(run(s, "move").code, 0);
    assert.equal(head(s.priv, "ledger-data"), before); assert.equal(git(s.priv, "rev-list", "--count", "reaction-log"), "2");
    add(s.w, "ledger-data", s.priv, "비공개 새 기록");
    const h = head(s.priv, "ledger-data"), r = run(s, "move");
    assert.equal(r.code, 0, r.out); assert.match(r.out, /새로 쌓인 커밋 1개/); assert.equal(head(s.priv, "ledger-data"), h); assert.equal(head(s.pub, "ledger-data"), before);
  });
  test("공개에 늦게 붙은 기록은 이어 붙이고, 두 갈래로 갈렸으면 빨간불", () => {
    const s = setup(); run(s, "move");
    add(s.w, "ledger-data", s.pub, "늦은 공개 기록");
    assert.equal(run(s, "check").code, 1);
    assert.match(run(s, "move").out, /늦게 붙은/); assert.equal(head(s.priv, "ledger-data"), head(s.pub, "ledger-data"));
    add(s.w, "reaction-log", s.priv, "비공개만"); git(s.w, "reset", "-q", "--hard", "HEAD~1"); add(s.w, "reaction-log", s.pub, "공개만");
    const h = head(s.priv, "reaction-log"), r = run(s, "move");
    assert.equal(r.code, 1); assert.match(r.out, /공개에만 있는 커밋 1개/); assert.equal(head(s.priv, "reaction-log"), h);
  });
  test("비공개 저장소에 접속 못 하면 멈춤", () => {
    const s = setup(); assert.notEqual(run({ ...s, priv: s.priv + "-none" }, "move").code, 0);
  });
});
