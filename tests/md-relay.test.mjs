// tools/md.mjs: 토큰 없는 곳(예약 작업)은 비운 공개 브랜치가 아니라 중계 서버로 시세 원자료를 읽음(12-25)
import { test } from "node:test";
import assert from "node:assert/strict";

delete process.env.DATA_TOKEN;
const SHA = "a".repeat(40), urls = [];
let head = () => new Response(JSON.stringify({ p: { "movers-data": SHA } }));
globalThis.fetch = async (u, o) => {
  urls.push(String(u));
  assert.equal(o.headers.origin, "https://donsan.kr");
  if (/\/v1\/head$/.test(u)) return head();
  if (u.endsWith(`/v1/md/${SHA}/movers/kis-latest.json`)) return new Response('{"date":"2026-12-24"}');
  return new Response("{}", { status: 404 });
};
const { mdJson, mdBuf } = await import("../tools/md.mjs");

test("중계 서버로 받고 GitHub 공개 주소는 안 부름", async () => {
  assert.deepEqual(await mdJson("movers/kis-latest.json"), { date: "2026-12-24" });
  assert.equal((await mdBuf("movers/kis-latest.json")).toString(), '{"date":"2026-12-24"}');
  assert.equal(await mdJson("movers/none.json"), null);
  assert.deepEqual(urls.filter((u) => /github/.test(u)), []);
});

test("번호를 잠깐 못 받으면 다시 물음", async () => {
  const ok = head; let n = 0;
  head = () => (n++ ? ok() : new Response("{}", { status: 502 }));
  assert.deepEqual(await mdJson("movers/kis-latest.json"), { date: "2026-12-24" });
});
