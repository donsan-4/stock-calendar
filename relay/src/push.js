/* 돈산 푸시 알림 (중계 서버 /v1/push/…) — 아이폰 앱(APNs)과 웹·안드로이드 앱(Web Push) 공용
 *
 * 받는 쪽 등록(누구나, 앱·사이트가 부름):
 *   POST /v1/push/register   {"kind":"apns","token":"<hex>","topics":["brief","alert"]}
 *                            {"kind":"web","sub":{"endpoint":"https://fcm.googleapis.com/…"},"topics":[…]}   topics 가 비면 지움
 *   POST /v1/push/unregister {"kind":"apns","token":…} | {"kind":"web","sub":{"endpoint":…}}
 *   GET  /v1/push/vapid      → {"key":"<웹 푸시 공개키>"}   (개인키는 처음 부를 때 서버가 스스로 만들어 보관, 사람 손 X)
 *   GET  /v1/push/latest     → 마지막 알림 {title, body, url, topic, at}  (웹 푸시는 내용 없이 '깨우기'만 보내고, 서비스워커가 이걸 받아 보여 줌)
 *   GET  /v1/push/stats      → 종류·주제별 구독 수(숫자만)
 * 보내기(돈산 GitHub Actions 만):
 *   POST /v1/push/send  Authorization: Bearer <GitHub Actions OIDC 토큰(audience donsan-relay, main 브랜치)>
 *        {"topic":"brief","title":"…","body":"…","url":"https://donsan.kr/…"}  → 40개씩 나눠 차례로 보냄(무료 요금제 하위요청 한도)
 *   보내는 도구: tools/push.mjs, 손으로 시험: Actions → "푸시 보내기"
 * APNs 열쇠(Cloudflare Worker 시크릿, relay.yml 이 GitHub 시크릿에서 옮겨 넣음): APNS_KEY_P8 · APNS_KEY_ID · APPLE_TEAM_ID — 없으면 아이폰 앱 쪽만 건너뜀
 */
import { DurableObject } from "cloudflare:workers";

export const TOPICS = ["brief", "alert", "event"]; // ios/Donsan/Push.swift 와 이름 맞출 것
const BUNDLE = "kr.donsan.app";
const REPO = "donsan-4/stock-calendar";
const OIDC_ISS = "https://token.actions.githubusercontent.com";
const AUDIENCE = "donsan-relay";
const BATCH = 40;
const WEB_HOSTS = /^(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/;

const enc = new TextEncoder();
export const b64u = (buf) => {
  const a = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
export const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const jpart = (o) => b64u(enc.encode(JSON.stringify(o)));

async function signES256(header, payload, key) {
  const data = jpart(header) + "." + jpart(payload);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(data));
  return data + "." + b64u(sig); // WebCrypto ECDSA 서명은 r||s(64바이트) = JWT 형식 그대로
}

// 한국 시간 22~07시면 소리 없이
const quietNow = () => { const h = (new Date().getUTCHours() + 9) % 24; return h >= 22 || h < 7; };

// ── GitHub Actions OIDC 토큰 확인: 이 저장소 main 에서 돈 워크플로만 보낼 수 있음 ──
let jwks = null, jwksAt = 0;
export async function verifyGithub(token) {
  try {
    const [h, p, s] = String(token).split(".");
    const header = JSON.parse(new TextDecoder().decode(fromB64u(h)));
    const c = JSON.parse(new TextDecoder().decode(fromB64u(p)));
    if (header.alg !== "RS256") return null;
    if (!jwks || Date.now() - jwksAt > 3600e3 || !jwks.keys.some((k) => k.kid === header.kid)) {
      const r = await fetch(OIDC_ISS + "/.well-known/jwks");
      if (!r.ok) return null;
      jwks = await r.json(); jwksAt = Date.now();
    }
    const jwk = jwks.keys.find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, fromB64u(s), enc.encode(h + "." + p));
    const now = Date.now() / 1000;
    if (!ok || c.iss !== OIDC_ISS || c.aud !== AUDIENCE || c.repository !== REPO || c.ref !== "refs/heads/main" || !(c.exp > now) || c.nbf > now + 60) return null;
    return c;
  } catch {
    return null;
  }
}

const out = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });

export class PushHub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env;
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS subs(id TEXT PRIMARY KEY, kind TEXT NOT NULL, target TEXT NOT NULL, topics TEXT NOT NULL, at INTEGER NOT NULL, fails INTEGER NOT NULL DEFAULT 0)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS msgs(id INTEGER PRIMARY KEY AUTOINCREMENT, topic TEXT, title TEXT, body TEXT, url TEXT, at INTEGER, sent INTEGER DEFAULT 0, failed INTEGER DEFAULT 0, cursor TEXT DEFAULT '', done INTEGER DEFAULT 0)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT)`);
    this.webJwt = new Map(); // aud → {jwt, at}
  }

  async fetch(req) {
    const { pathname } = new URL(req.url);
    const route = pathname.replace(/^\/v1\/push\//, "");
    try {
      if (req.method === "GET" && route === "vapid") return out({ key: (await this.vapid()).pub });
      if (req.method === "GET" && route === "latest") {
        const m = this.sql.exec(`SELECT topic, title, body, url, at FROM msgs ORDER BY id DESC LIMIT 1`).toArray()[0];
        return out(m || {});
      }
      if (req.method === "GET" && route === "stats") {
        const rows = this.sql.exec(`SELECT kind, topics, COUNT(*) AS n FROM subs GROUP BY kind, topics`).toArray();
        const s = {};
        for (const r of rows) {
          s[r.kind] ??= { total: 0 };
          s[r.kind].total += r.n;
          for (const t of r.topics.split(",").filter(Boolean)) s[r.kind][t] = (s[r.kind][t] || 0) + r.n;
        }
        const last = this.sql.exec(`SELECT id, topic, title, at, sent, failed, done FROM msgs ORDER BY id DESC LIMIT 5`).toArray();
        return out({ subs: s, last, apns: !!this.env.APNS_KEY_P8 });
      }
      if (req.method !== "POST") return out({ error: "method" }, 405);
      const b = await req.json().catch(() => null);
      if (!b || typeof b !== "object") return out({ error: "json" }, 400);
      if (route === "register" || route === "unregister") {
        const t = this.target(b);
        if (!t) return out({ error: "bad target" }, 400);
        const topics = route === "register" && Array.isArray(b.topics) ? TOPICS.filter((x) => b.topics.includes(x)) : [];
        if (!topics.length) {
          this.sql.exec(`DELETE FROM subs WHERE id = ?`, t.id);
          return out({ ok: true, topics: [] });
        }
        this.sql.exec(`INSERT INTO subs(id, kind, target, topics, at, fails) VALUES(?, ?, ?, ?, ?, 0)
          ON CONFLICT(id) DO UPDATE SET topics = excluded.topics, at = excluded.at, fails = 0`, t.id, t.kind, t.target, "," + topics.join(",") + ",", Date.now());
        return out({ ok: true, topics });
      }
      if (route === "send") { // 인증은 index.js 에서 끝남
        const topic = TOPICS.includes(b.topic) ? b.topic : null;
        const title = String(b.title || "").slice(0, 80), body = String(b.body || "").slice(0, 240);
        let url = String(b.url || "https://donsan.kr/");
        if (!/^https:\/\/(www\.)?donsan\.kr\//.test(url)) url = "https://donsan.kr/";
        if (!topic || !title) return out({ error: "topic/title" }, 400);
        const n = this.sql.exec(`SELECT COUNT(*) AS n FROM subs WHERE topics LIKE ?`, `%,${topic},%`).toArray()[0].n;
        if (b.dry) return out({ ok: true, dry: true, targets: n });
        this.sql.exec(`INSERT INTO msgs(topic, title, body, url, at) VALUES(?, ?, ?, ?, ?)`, topic, title, body, url, Date.now());
        this.sql.exec(`DELETE FROM msgs WHERE id <= (SELECT MAX(id) FROM msgs) - 200`);
        await this.ctx.storage.setAlarm(Date.now() + 50);
        return out({ ok: true, targets: n });
      }
      return out({ error: "not found" }, 404);
    } catch (e) {
      return out({ error: String(e && e.message || e) }, 500);
    }
  }

  target(b) {
    if (b.kind === "apns" && /^[0-9a-f]{64,200}$/i.test(b.token || "")) {
      const tk = b.token.toLowerCase();
      return { kind: "apns", target: tk, id: "apns:" + tk };
    }
    if (b.kind === "web" && b.sub && typeof b.sub.endpoint === "string" && b.sub.endpoint.length < 1000) {
      try {
        const u = new URL(b.sub.endpoint);
        if (u.protocol === "https:" && WEB_HOSTS.test(u.hostname)) return { kind: "web", target: u.href, id: "web:" + u.href };
      } catch {}
    }
    return null;
  }

  // 보낼 알림이 남아 있으면 40개씩 보내고 다시 알람
  async alarm() {
    const m = this.sql.exec(`SELECT * FROM msgs WHERE done = 0 ORDER BY id LIMIT 1`).toArray()[0];
    if (!m) return;
    if (Date.now() - m.at > 6 * 3600e3) { this.sql.exec(`UPDATE msgs SET done = 1 WHERE id = ?`, m.id); return this.next(); }
    const subs = this.sql.exec(`SELECT id, kind, target FROM subs WHERE topics LIKE ? AND id > ? ORDER BY id LIMIT ?`, `%,${m.topic},%`, m.cursor, BATCH).toArray();
    const quiet = quietNow();
    const res = await Promise.allSettled(subs.map((s) => (s.kind === "apns" ? this.sendApns(s.target, m, quiet) : this.sendWeb(s.target))));
    let ok = 0, bad = 0;
    res.forEach((r, i) => {
      const v = r.status === "fulfilled" ? r.value : "fail";
      const id = subs[i].id;
      if (v === "ok") { ok++; this.sql.exec(`UPDATE subs SET fails = 0 WHERE id = ?`, id); }
      else if (v === "skip") {}
      else if (v === "gone") { bad++; this.sql.exec(`DELETE FROM subs WHERE id = ?`, id); }
      else { bad++; this.sql.exec(`UPDATE subs SET fails = fails + 1 WHERE id = ?`, id); }
    });
    this.sql.exec(`DELETE FROM subs WHERE fails >= 10`);
    const last = subs.length ? subs[subs.length - 1].id : m.cursor;
    this.sql.exec(`UPDATE msgs SET sent = sent + ?, failed = failed + ?, cursor = ?, done = ? WHERE id = ?`, ok, bad, last, subs.length < BATCH ? 1 : 0, m.id);
    return this.next();
  }

  async next() {
    const more = this.sql.exec(`SELECT COUNT(*) AS n FROM msgs WHERE done = 0`).toArray()[0].n;
    if (more) await this.ctx.storage.setAlarm(Date.now() + 200);
  }

  // ── 아이폰 앱: APNs(HTTP/2, 토큰 인증) ──
  async apnsJwt() {
    const e = this.env;
    if (!e.APNS_KEY_P8 || !e.APNS_KEY_ID || !e.APPLE_TEAM_ID) return null;
    if (this.apns && Date.now() - this.apns.at < 40 * 60e3) return this.apns.jwt; // 애플: 20~60분마다 새로
    const der = fromB64u(e.APNS_KEY_P8.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "").replace(/\+/g, "-").replace(/\//g, "_"));
    const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    const jwt = await signES256({ alg: "ES256", kid: e.APNS_KEY_ID.trim() }, { iss: e.APPLE_TEAM_ID.trim(), iat: Math.floor(Date.now() / 1000) }, key);
    this.apns = { jwt, at: Date.now() };
    return jwt;
  }

  async sendApns(token, m, quiet) {
    const jwt = await this.apnsJwt();
    if (!jwt) return "skip";
    const aps = { alert: { title: m.title, body: m.body }, "thread-id": m.topic };
    if (!quiet) aps.sound = "default";
    const r = await fetch(`https://api.push.apple.com/3/device/${token}`, {
      method: "POST",
      headers: {
        authorization: `bearer ${jwt}`,
        "apns-topic": BUNDLE,
        "apns-push-type": "alert",
        "apns-priority": quiet ? "5" : "10",
        "apns-expiration": String(Math.floor(Date.now() / 1000) + 6 * 3600),
        "content-type": "application/json",
      },
      body: JSON.stringify({ aps, url: m.url, topic: m.topic }),
    });
    if (r.ok) return "ok";
    const j = await r.json().catch(() => ({}));
    if (r.status === 410 || (r.status === 400 && /BadDeviceToken|DeviceTokenNotForTopic/.test(j.reason || ""))) return "gone";
    if (r.status === 403) this.apns = null; // 토큰 만료 등 → 다음 번에 새로 만듦
    return "fail";
  }

  // ── 웹(안드로이드 앱·크롬·아이폰 홈화면 앱): 내용 없는 Web Push + VAPID ──
  async vapid() {
    if (this.vk) return this.vk;
    const row = this.sql.exec(`SELECT v FROM kv WHERE k = 'vapid'`).toArray()[0];
    let saved = row && JSON.parse(row.v);
    if (!saved) {
      const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
      saved = { jwk: await crypto.subtle.exportKey("jwk", kp.privateKey), pub: b64u(await crypto.subtle.exportKey("raw", kp.publicKey)) };
      this.sql.exec(`INSERT INTO kv(k, v) VALUES('vapid', ?)`, JSON.stringify(saved));
    }
    const { d, x, y } = saved.jwk;
    const key = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", d, x, y, ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    this.vk = { key, pub: saved.pub };
    return this.vk;
  }

  async sendWeb(endpoint) {
    const { key, pub } = await this.vapid();
    const aud = new URL(endpoint).origin;
    let c = this.webJwt.get(aud);
    if (!c || Date.now() - c.at > 3600e3) {
      c = { jwt: await signES256({ typ: "JWT", alg: "ES256" }, { aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "https://donsan.kr" }, key), at: Date.now() };
      this.webJwt.set(aud, c);
    }
    const r = await fetch(endpoint, { method: "POST", headers: { TTL: "21600", Urgency: "high", Authorization: `vapid t=${c.jwt}, k=${pub}`, "Content-Length": "0" } });
    if (r.status >= 200 && r.status < 300) return "ok";
    if (r.status === 404 || r.status === 410) return "gone";
    return "fail";
  }
}
