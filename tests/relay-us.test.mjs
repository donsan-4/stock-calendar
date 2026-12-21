// 중계 서버: 도쿄에서 GitHub 가 막히면(12-22 아침 08:00·08:12 빈 화면) 미국 조각에 대신 물어 번호·파일을 줌
import { test, describe, before } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }", shortCircuit: true, format: "module" } : n(s, c); }`));

const PUB = "a".repeat(40), PRV = "b".repeat(40);
let relay, Watch, blocked, usCalls;
const cache = new Map();
globalThis.caches = { default: { match: async (r) => cache.get(r.url)?.clone(), put: async (r, v) => void cache.set(r.url, v) } };
const us = {}; // 미국 조각은 막히지 않음
let inUs = false;
globalThis.fetch = async (u) => {
  if (blocked && !inUs) return new Response("slow down", { status: 429 });
  if (/stock-calendar\.git/.test(u)) return new Response(`003f${PUB} refs/heads/movers-data\n`);
  if (/stock-data\.git/.test(u)) return new Response(`003f${PRV} refs/heads/movers-data\n`);
  if (/raw\.githubusercontent/.test(u)) return u.endsWith("none.json") ? new Response("", { status: 404 }) : new Response('{"ok":1}');
  return new Response("", { status: 404 });
};
const env = { MD_SERVE: "1", DATA_TOKEN: "t", DATA_REPO: "x/stock-data" };
const asUs = (fn) => async (...a) => { usCalls++; inUs = true; try { return await fn(...a); } finally { inUs = false; } };
env.WATCH = { idFromName: (n) => n, get: (id, o) => (id === "gh-us" ? (assert.equal(o.locationHint, "enam"), us) : { hit: async () => {} }) };
const call = (p) => relay.fetch(new Request(`https://r${p}`, { headers: { Origin: "https://donsan.kr" } }), env, { waitUntil() {} });

before(async () => {
  const m = await import("../relay/src/index.js");
  relay = m.default; Watch = m.Watch;
  const w = new Watch({}, env);
  us.ghHead = asUs(() => w.ghHead()); us.ghRaw = asUs((s, p) => w.ghRaw(s, p));
});

describe("이 지역에서 GitHub 가 막힘", () => {
  test("번호: 미국 조각에서 받아 비공개 번호까지 줌", async () => {
    blocked = true; usCalls = 0;
    const r = await call("/v1/head"), j = await r.json();
    assert.equal(r.status, 200); assert.equal(j.p["movers-data"], PRV); assert.equal(j.b["movers-data"], PUB); assert.ok(!j.stale);
    assert.equal(usCalls, 1);
  });
  test("파일: 미국 조각에서 받음, 없는 파일은 404", async () => {
    blocked = true;
    const r = await call(`/v1/md/${PRV}/intraday/x.json`);
    assert.equal(r.status, 200); assert.deepEqual(await r.json(), { ok: 1 });
    assert.equal((await call(`/v1/md/${PRV}/intraday/none.json`)).status, 404);
  });
  test("안 막혔으면 미국 조각을 안 부름", async () => {
    blocked = false; usCalls = 0;
    assert.equal((await call(`/v1/md/${PRV}/intraday/y.json`)).status, 200);
    assert.equal(usCalls, 0);
  });
});
