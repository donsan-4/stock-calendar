/* 순간체결 급증(tick.html) — 사장님 혼자 보는 잠긴 칸
 *
 * 재료가 키움 API 라 코스콤 계약 전에는 남에게 보여 주면 안 됨 → Origin 확인만으로 내주는 /v1/md 와 달리 열쇠가 있어야 함.
 *   POST /v1/tick/push        서버(server/kiwoom/src/donsan_tick.py)만. 새 체결을 붙이고 마지막 번호를 답함
 *   GET  /v1/tick/get?since=N 화면. N 뒤의 체결 + 종목 값. &day=1 이면 오늘 누적도
 * 다시보기(하루 체결을 30분 조각 gzip 으로, 최근 60거래일):
 *   POST /v1/tick/part?d=날짜&p=0900   서버만. 같은 조각은 덮어씀
 *   GET  /v1/tick/days                 화면. {날짜: {조각: 크기}}
 *   GET  /v1/tick/part?d=날짜&p=0900   화면. gzip 그대로(화면이 풂)
 * 성적표(그날 첫 돈으로 뜬 종목과 그 뒤 고가·마감, 최근 90거래일. 전부는 비공개 저장소 tick/날짜-card.json. 다시보기의 첫 돈 표시에도 씀):
 *   POST /v1/tick/card?d=날짜          서버만. 같은 날은 덮어씀
 *   GET  /v1/tick/cards                화면. {날짜: [[코드, 이름, 시각, …]]}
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
  const what = { "POST /v1/tick/push": "push", "POST /v1/tick/part": "push", "POST /v1/tick/card": "push", "GET /v1/tick/cards": "view", "GET /v1/tick/get": "view", "GET /v1/tick/days": "view", "GET /v1/tick/part": "view" }[`${req.method} ${pathname}`];
  if (!what) return out({ error: "not found" }, 404);
  if (!env.TICK || !env.DATA_TOKEN) return out({ error: "tick off" }, 503);
  const tok = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!same(tok, await linkKey(env, what))) return out({ error: "auth" }, 401);
  const hub = env.TICK.get(env.TICK.idFromName("hub"));
  const q = new URL(req.url).searchParams;
  if (pathname === "/v1/tick/days") return out(await hub.days());
  if (pathname === "/v1/tick/cards") return out(await hub.cards());
  if (pathname === "/v1/tick/card") {
    const d = q.get("d") || "", b = await req.text();
    if (!/^\d{4}-\d\d-\d\d$/.test(d)) return out({ error: "bad name" }, 400);
    if (b.length > CARD_MAX) return out({ error: "size" }, 413);
    let rows; try { rows = JSON.parse(b); } catch { return out({ error: "json" }, 400); }
    await hub.putCard(d, rows);
    return out({ ok: 1 });
  }
  if (pathname === "/v1/tick/part") {
    const d = q.get("d") || "", p = q.get("p") || "";
    if (!/^\d{4}-\d\d-\d\d$/.test(d) || !/^\d\d[03]0$/.test(p)) return out({ error: "bad name" }, 400);
    if (what === "push") {
      const b = new Uint8Array(await req.arrayBuffer());
      if (!b.length || b.length > PART_MAX) return out({ error: "size" }, 413);
      await hub.putPart(d, p, b);
      return out({ ok: 1 });
    }
    const b = await hub.part(d, p);
    return b ? new Response(b, { headers: { ...h, "Content-Type": "application/octet-stream" } }) : out({ error: "not found" }, 404);
  }
  if (what === "push") return out({ seq: await hub.push(await req.text()) });
  return out(await hub.read(+q.get("since") || 0, q.get("day") === "1"));
}

const KEEP_MS = 600e3, KEEP_N = 10000, SAVE_MS = 60e3, PART_MAX = 1.9e6, KEEP_DAYS = 60, CARD_MAX = 20e3, CARD_DAYS = 90; // 성적표 90일 × 20KB 이하도 저장 칸 하나가 2MB 까지

const BIG = new Set(["005930", "005935", "000660"]); // 화면(tick.js OUT)에서 빼는 종목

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
    // 조용할 때 연 화면도 비지 않게, 10분이 지난 것 가운데 화면 기준(500억, 5%, 1초 3억 매수)에 드는 마지막 네 줄은 남김
    const left = s.ev.slice(0, i).filter((e) => !e[6] && e[4] > 0 && e[5] >= 3e4 && e[7] >= 5 && e[8] >= 500 && !BIG.has(e[2])).slice(-4);
    if (i) s.ev = [...left, ...s.ev.slice(i)];
    s.now = b.now; s.end = b.end; s.st = { ...Object.fromEntries(left.filter((e) => s.st[e[2]]).map((e) => [e[2], s.st[e[2]]])), ...b.st }; s.info = b.info; s.first = b.first || []; s.hot = b.hot || []; s.days = b.days || {};
    if (b.tally) s.tally = b.tally;
    // 밤·주말에도 마지막 화면이 보이게 가끔 저장(메모리는 몇 분 안 쓰면 비워짐)
    if (b.end || Date.now() - this.saved > SAVE_MS) { this.saved = Date.now(); await this.ctx.storage.put("s", s); }
    return s.seq;
  }
  // 다시보기 조각: "p:날짜:0900" 에 gzip, 목록은 "days" 하나에 따로(조각을 다 읽지 않게)
  async days() { return (await this.ctx.storage.get("days")) || {}; }
  part(d, p) { return this.ctx.storage.get(`p:${d}:${p}`); }
  async putPart(d, p, b) {
    await this.ctx.storage.put(`p:${d}:${p}`, b);
    const days = await this.days();
    (days[d] ||= {})[p] = b.length;
    for (const old of Object.keys(days).sort().slice(0, -KEEP_DAYS)) {
      for (const s of Object.keys(days[old])) await this.ctx.storage.delete(`p:${old}:${s}`);
      delete days[old];
    }
    await this.ctx.storage.put("days", days);
  }
  async cards() { return (await this.ctx.storage.get("cards")) || {}; }
  async putCard(d, rows) {
    const all = await this.cards();
    all[d] = rows;
    for (const old of Object.keys(all).sort().slice(0, -CARD_DAYS)) delete all[old];
    await this.ctx.storage.put("cards", all);
  }
  read(since, day) {
    const { tally, ev, ...rest } = this.s;
    return JSON.stringify({ ...rest, at: Date.now(), ev: ev.filter((e) => e[0] > since), ...(day ? { tally } : {}) });
  }
}
