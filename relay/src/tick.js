/* 순간체결 급증(tick.html) — 사장님 혼자 보는 잠긴 칸
 *
 * 재료가 키움 API 라 코스콤 계약 전에는 남에게 보여 주면 안 됨 → Origin 확인만으로 내주는 /v1/md 와 달리 열쇠가 있어야 함.
 *   POST /v1/tick/push        서버(server/kiwoom/src/donsan_tick.py)만. 새 체결을 붙이고 마지막 번호를 답함
 *   GET  /v1/tick/get?since=N 화면. N 뒤의 체결 + 종목 값. &day=1 이면 오늘 누적도
 * 열쇠 두 개는 DATA_TOKEN(서버와 이 Worker 가 둘 다 가진 시크릿)에서 뽑음 → 따로 넣을 시크릿 없음. 바꾸려면 v1 을 v2 로(파이썬 link_key 도 같이)
 */
import { DurableObject } from "cloudflare:workers";
import { okOrigin } from "./md.js";

const enc = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
export async function linkKey(env, what) {
  const k = await crypto.subtle.importKey("raw", enc.encode(env.DATA_TOKEN), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(`donsan-tick-${what}-v1`)));
}
// 걸린 시간으로 열쇠를 맞혀 가지 못하게 끝까지 견줌
const same = (a, b) => { let d = a.length ^ b.length; for (let i = 0; i < b.length; i++) d |= (a.charCodeAt(i) || 0) ^ b.charCodeAt(i); return d === 0; };

export async function tickRoute(req, env, pathname) {
  const origin = okOrigin(req) ? req.headers.get("Origin") : "https://donsan.kr";
  const h = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "Authorization", "Access-Control-Max-Age": "86400", Vary: "Origin", "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8" };
  const out = (o, status = 200) => new Response(typeof o === "string" ? o : JSON.stringify(o), { status, headers: h });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  const what = req.method === "POST" && pathname === "/v1/tick/push" ? "push" : req.method === "GET" && pathname === "/v1/tick/get" ? "view" : null;
  if (!what) return out({ error: "not found" }, 404);
  if (!env.TICK || !env.DATA_TOKEN) return out({ error: "tick off" }, 503);
  const tok = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!same(tok, await linkKey(env, what))) return out({ error: "auth" }, 401);
  const hub = env.TICK.get(env.TICK.idFromName("hub"));
  if (what === "push") return out({ seq: await hub.push(await req.text()) });
  const q = new URL(req.url).searchParams;
  return out(await hub.read(+q.get("since") || 0, q.get("day") === "1"));
}

const KEEP_MS = 600e3, KEEP_N = 6000, SAVE_MS = 60e3;

export class TickHub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.s = { day: "", now: 0, seq: 0, ev: [], st: {}, info: {}, tally: {}, end: false };
    this.saved = 0;
    ctx.blockConcurrencyWhile(async () => { this.s = (await ctx.storage.get("s")) || this.s; });
  }
  async push(text) {
    const b = JSON.parse(text);
    if (b.day !== this.s.day) this.s = { day: b.day, seq: 0, ev: [], st: {}, tally: {} };
    const s = this.s;
    for (const e of b.ev) if (e[0] > s.seq) { s.ev.push(e); s.seq = e[0]; }
    const old = b.now - KEEP_MS;
    let i = Math.max(0, s.ev.length - KEEP_N);
    while (i < s.ev.length && s.ev[i][0] < old) i++;
    if (i) s.ev = s.ev.slice(i);
    s.now = b.now; s.end = b.end; s.st = b.st; s.info = b.info;
    if (b.tally) s.tally = b.tally;
    // 밤·주말에도 마지막 화면이 보이게 가끔 저장(메모리는 몇 분 안 쓰면 비워짐)
    if (b.end || Date.now() - this.saved > SAVE_MS) { this.saved = Date.now(); await this.ctx.storage.put("s", s); }
    return s.seq;
  }
  read(since, day) {
    const { tally, ev, ...rest } = this.s;
    return JSON.stringify({ ...rest, at: Date.now(), ev: ev.filter((e) => e[0] > since), ...(day ? { tally } : {}) });
  }
}
