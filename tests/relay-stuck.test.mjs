// 중계 서버: 먼저 물은 방문자가 끊겨 그 요청이 영영 안 끝나도(12-22 09:05 화면 전체 멈춤) 다음 방문자는 새 번호를 받아야 함
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject {}", shortCircuit: true, format: "module" } : n(s, c); }`));

const SHA = "c".repeat(40), NEW = "d".repeat(40);
let hang = true, sha = SHA;
globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
globalThis.fetch = (u) => (hang ? new Promise(() => {}) : Promise.resolve(new Response(/\.git\//.test(u) ? `003f${sha} refs/heads/movers-data\n` : "", { status: /\.git\//.test(u) ? 200 : 404 })));
const env = { MD_SERVE: "1", DATA_TOKEN: "t", DATA_REPO: "x/stock-data", WATCH: { idFromName: (n) => n, get: () => ({ hit: async () => {}, ghHead: () => new Promise(() => {}) }) } };

test("끊긴 첫 요청이 다음 요청들을 붙잡지 않음", async (t) => {
  const relay = (await import("../relay/src/index.js")).default;
  const waits = [];
  const call = () => relay.fetch(new Request("https://r/v1/head"), env, { waitUntil: (p) => waits.push(p) });
  const soon = (p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("멈춤")), 1000))]);
  call(); // 끝나지 않는 요청(방문자가 끊김)
  await new Promise((r) => setTimeout(r, 20));
  hang = false;
  const j = await (await soon(call())).json();
  assert.equal(j.p["movers-data"], SHA);
  // 한 번 받은 뒤 또 누가 끊겨도: 잠깐은 직전 답, 그 뒤엔 새 번호
  const real = Date.now; let add = 6000; t.after(() => { Date.now = real; });
  Date.now = () => real() + add;
  hang = true; call(); await new Promise((r) => setTimeout(r, 20));
  assert.equal((await soon(call())).status, 200);
  hang = false; sha = NEW; add += 20000;
  const k = await (await soon(call())).json();
  assert.equal(k.p["movers-data"], NEW); assert.ok(!k.stale);
  assert.ok(waits.length > 0);
});
