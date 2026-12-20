var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/push.js
import { DurableObject } from "cloudflare:workers";
var TOPICS = ["brief", "alert", "event"];
var BUNDLE = "kr.donsan.app";
var REPO = "donsan-4/stock-calendar";
var OIDC_ISS = "https://token.actions.githubusercontent.com";
var AUDIENCE = "donsan-relay";
var BATCH = 40;
var WEB_HOSTS = /^(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
var enc = new TextEncoder();
var b64u = /* @__PURE__ */ __name((buf) => {
  const a = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}, "b64u");
var fromB64u = /* @__PURE__ */ __name((s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0)), "fromB64u");
var jpart = /* @__PURE__ */ __name((o) => b64u(enc.encode(JSON.stringify(o))), "jpart");
async function signES256(header, payload, key) {
  const data = jpart(header) + "." + jpart(payload);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(data));
  return data + "." + b64u(sig);
}
__name(signES256, "signES256");
var quietNow = /* @__PURE__ */ __name(() => {
  const h = ((/* @__PURE__ */ new Date()).getUTCHours() + 9) % 24;
  return h >= 22 || h < 7;
}, "quietNow");
var jwks = null;
var jwksAt = 0;
async function verifyGithub(token) {
  try {
    const [h, p, s] = String(token).split(".");
    const header = JSON.parse(new TextDecoder().decode(fromB64u(h)));
    const c = JSON.parse(new TextDecoder().decode(fromB64u(p)));
    if (header.alg !== "RS256") return null;
    if (!jwks || Date.now() - jwksAt > 36e5 || !jwks.keys.some((k) => k.kid === header.kid)) {
      const r = await fetch(OIDC_ISS + "/.well-known/jwks");
      if (!r.ok) return null;
      jwks = await r.json();
      jwksAt = Date.now();
    }
    const jwk = jwks.keys.find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, fromB64u(s), enc.encode(h + "." + p));
    const now = Date.now() / 1e3;
    if (!ok || c.iss !== OIDC_ISS || c.aud !== AUDIENCE || c.repository !== REPO || c.ref !== "refs/heads/main" || !(c.exp > now) || c.nbf > now + 60) return null;
    return c;
  } catch {
    return null;
  }
}
__name(verifyGithub, "verifyGithub");
var out = /* @__PURE__ */ __name((obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } }), "out");
var PushHub = class extends DurableObject {
  static {
    __name(this, "PushHub");
  }
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env;
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS subs(id TEXT PRIMARY KEY, kind TEXT NOT NULL, target TEXT NOT NULL, topics TEXT NOT NULL, at INTEGER NOT NULL, fails INTEGER NOT NULL DEFAULT 0)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS msgs(id INTEGER PRIMARY KEY AUTOINCREMENT, topic TEXT, title TEXT, body TEXT, url TEXT, at INTEGER, sent INTEGER DEFAULT 0, failed INTEGER DEFAULT 0, cursor TEXT DEFAULT '', done INTEGER DEFAULT 0)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT)`);
    this.webJwt = /* @__PURE__ */ new Map();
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
        const last2 = this.sql.exec(`SELECT id, topic, title, at, sent, failed, done FROM msgs ORDER BY id DESC LIMIT 5`).toArray();
        return out({ subs: s, last: last2, apns: !!this.env.APNS_KEY_P8 });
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
      if (route === "send") {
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
    if (b.kind === "web" && b.sub && typeof b.sub.endpoint === "string" && b.sub.endpoint.length < 1e3) {
      try {
        const u = new URL(b.sub.endpoint);
        if (u.protocol === "https:" && WEB_HOSTS.test(u.hostname)) return { kind: "web", target: u.href, id: "web:" + u.href };
      } catch {
      }
    }
    return null;
  }
  // 보낼 알림이 남아 있으면 40개씩 보내고 다시 알람
  async alarm() {
    const m = this.sql.exec(`SELECT * FROM msgs WHERE done = 0 ORDER BY id LIMIT 1`).toArray()[0];
    if (!m) return;
    if (Date.now() - m.at > 6 * 36e5) {
      this.sql.exec(`UPDATE msgs SET done = 1 WHERE id = ?`, m.id);
      return this.next();
    }
    const subs = this.sql.exec(`SELECT id, kind, target FROM subs WHERE topics LIKE ? AND id > ? ORDER BY id LIMIT ?`, `%,${m.topic},%`, m.cursor, BATCH).toArray();
    const quiet = quietNow();
    const res = await Promise.allSettled(subs.map((s) => s.kind === "apns" ? this.sendApns(s.target, m, quiet) : this.sendWeb(s.target)));
    let ok = 0, bad = 0;
    res.forEach((r, i) => {
      const v = r.status === "fulfilled" ? r.value : "fail";
      const id = subs[i].id;
      if (v === "ok") {
        ok++;
        this.sql.exec(`UPDATE subs SET fails = 0 WHERE id = ?`, id);
      } else if (v === "skip") {
      } else if (v === "gone") {
        bad++;
        this.sql.exec(`DELETE FROM subs WHERE id = ?`, id);
      } else {
        bad++;
        this.sql.exec(`UPDATE subs SET fails = fails + 1 WHERE id = ?`, id);
      }
    });
    this.sql.exec(`DELETE FROM subs WHERE fails >= 10`);
    const last2 = subs.length ? subs[subs.length - 1].id : m.cursor;
    this.sql.exec(`UPDATE msgs SET sent = sent + ?, failed = failed + ?, cursor = ?, done = ? WHERE id = ?`, ok, bad, last2, subs.length < BATCH ? 1 : 0, m.id);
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
    if (this.apns && Date.now() - this.apns.at < 40 * 6e4) return this.apns.jwt;
    const der = fromB64u(e.APNS_KEY_P8.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "").replace(/\+/g, "-").replace(/\//g, "_"));
    const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    const jwt = await signES256({ alg: "ES256", kid: e.APNS_KEY_ID.trim() }, { iss: e.APPLE_TEAM_ID.trim(), iat: Math.floor(Date.now() / 1e3) }, key);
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
        "apns-expiration": String(Math.floor(Date.now() / 1e3) + 6 * 3600),
        "content-type": "application/json"
      },
      body: JSON.stringify({ aps, url: m.url, topic: m.topic })
    });
    if (r.ok) return "ok";
    const j = await r.json().catch(() => ({}));
    if (r.status === 410 || r.status === 400 && /BadDeviceToken|DeviceTokenNotForTopic/.test(j.reason || "")) return "gone";
    if (r.status === 403) this.apns = null;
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
    if (!c || Date.now() - c.at > 36e5) {
      c = { jwt: await signES256({ typ: "JWT", alg: "ES256" }, { aud, exp: Math.floor(Date.now() / 1e3) + 12 * 3600, sub: "https://donsan.kr" }, key), at: Date.now() };
      this.webJwt.set(aud, c);
    }
    const r = await fetch(endpoint, { method: "POST", headers: { TTL: "21600", Urgency: "high", Authorization: `vapid t=${c.jwt}, k=${pub}`, "Content-Length": "0" } });
    if (r.status >= 200 && r.status < 300) return "ok";
    if (r.status === 404 || r.status === 410) return "gone";
    return "fail";
  }
};

// src/md.js
var ORIGINS = /^https:\/\/(www\.)?donsan\.kr$|^https:\/\/donsan-4\.github\.io$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
var ALLOW = /^(intraday\/[A-Za-z0-9._-]+\.json|movers\/[A-Za-z0-9._-]+\.json|themes-auto\.json|themes-hist\.json)$/;
var LS_ALLOW = /* @__PURE__ */ new Set(["intraday", "movers"]);
var sha40 = /* @__PURE__ */ __name((s) => /^[0-9a-f]{40}$/.test(s || ""), "sha40");
var mdOn = /* @__PURE__ */ __name((env) => env.MD_SERVE === "1" && !!env.DATA_TOKEN && !!env.DATA_REPO, "mdOn");
var gh = /* @__PURE__ */ __name((env) => ({ "User-Agent": "donsan-relay", Authorization: `Bearer ${env.DATA_TOKEN}`, "X-GitHub-Api-Version": "2022-11-28" }), "gh");
async function privHead(env) {
  const r = await fetch(`https://github.com/${env.DATA_REPO}.git/info/refs?service=git-upload-pack`, {
    headers: { "User-Agent": "donsan-relay", "Git-Protocol": "version=1", Authorization: "Basic " + btoa(`x-access-token:${env.DATA_TOKEN}`) }
  });
  if (!r.ok) throw new Error(`priv git ${r.status}`);
  const m = /([0-9a-f]{40}) refs\/heads\/movers-data(?=[\s\0])/.exec(await r.text());
  if (!m) throw new Error("priv: movers-data \uC5C6\uC74C");
  return m[1];
}
__name(privHead, "privHead");
var trees = /* @__PURE__ */ new Map();
async function tree(env, sha) {
  if (trees.has(sha)) return trees.get(sha);
  const key = new Request(`https://md.cache/tree/${sha}`);
  const c = await caches.default.match(key);
  let map;
  if (c) map = await c.json();
  else {
    const r = await fetch(`https://api.github.com/repos/${env.DATA_REPO}/git/trees/${sha}?recursive=1`, { headers: { ...gh(env), Accept: "application/vnd.github+json" } });
    if (!r.ok) throw new Error(`tree ${r.status}`);
    const j = await r.json();
    map = {};
    for (const t of j.tree || []) if (t.type === "blob" && (ALLOW.test(t.path) || LS_ALLOW.has(t.path.split("/")[0]))) map[t.path] = t.sha;
    await caches.default.put(key, new Response(JSON.stringify(map), { headers: { "Cache-Control": "public, max-age=86400" } }));
  }
  trees.set(sha, map);
  if (trees.size > 50) trees.delete(trees.keys().next().value);
  return map;
}
__name(tree, "tree");
async function blob(env, bsha) {
  const key = new Request(`https://md.cache/blob/${bsha}`);
  const c = await caches.default.match(key);
  if (c) return c.arrayBuffer();
  const r = await fetch(`https://api.github.com/repos/${env.DATA_REPO}/git/blobs/${bsha}`, { headers: { ...gh(env), Accept: "application/vnd.github.raw" } });
  if (!r.ok) throw new Error(`blob ${r.status}`);
  const buf = await r.arrayBuffer();
  await caches.default.put(key, new Response(buf, { headers: { "Cache-Control": "public, max-age=604800" } }));
  return buf;
}
__name(blob, "blob");
async function mdServe(req, env, pathname, cors2) {
  const origin = req.headers.get("Origin") || "";
  const h = { ...cors2, "Access-Control-Allow-Origin": ORIGINS.test(origin) ? origin : "https://donsan.kr", Vary: "Origin" };
  const err = /* @__PURE__ */ __name((status, msg) => new Response(JSON.stringify({ error: msg }), { status, headers: { ...h, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } }), "err");
  if (!mdOn(env)) return err(404, "md off");
  if (!ORIGINS.test(origin)) return err(403, "origin");
  const m = /^\/v1\/(md|ls)\/([0-9a-f]{40})\/(.+)$/.exec(pathname);
  if (!m || !sha40(m[2])) return err(400, "path");
  const [, kind, sha, rest] = m;
  const p = decodeURIComponent(rest);
  try {
    const t = await tree(env, sha);
    if (kind === "ls") {
      if (!LS_ALLOW.has(p)) return err(403, "dir");
      const names = Object.keys(t).filter((k) => k.startsWith(p + "/") && !k.slice(p.length + 1).includes("/")).map((k) => k.slice(p.length + 1)).sort();
      return new Response(JSON.stringify(names), { headers: { ...h, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=300" } });
    }
    if (!ALLOW.test(p)) return err(403, "path");
    if (!t[p]) return err(404, "not found");
    const buf = await blob(env, t[p]);
    return new Response(buf, { headers: { ...h, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=3600, immutable" } });
  } catch (e) {
    return err(502, String(e && e.message || e));
  }
}
__name(mdServe, "mdServe");

// src/watch.js
import { DurableObject as DurableObject2 } from "cloudflare:workers";
var REPO2 = "donsan-4/stock-calendar";
var RAW = `https://raw.githubusercontent.com/${REPO2}`;
var ACT = `https://github.com/${REPO2}/actions/workflows`;
var SITE = "https://donsan.kr";
var ADMIN_URL = `${SITE}/admin.html`;
var STREAK = 2;
var RESEND = 6 * 36e5;
function kst(ms = Date.now()) {
  const d = new Date(ms + 9 * 36e5);
  return { day: d.toISOString().slice(0, 10), dow: d.getUTCDay(), m: d.getUTCHours() * 60 + d.getUTCMinutes() };
}
__name(kst, "kst");
var hm = /* @__PURE__ */ __name((s) => {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + m;
}, "hm");
var inWin = /* @__PURE__ */ __name((k, a, b) => k.m >= hm(a) && k.m <= hm(b), "inWin");
var dayOf = /* @__PURE__ */ __name((ms) => kst(ms).day, "dayOf");
function ago(ms, now = Date.now()) {
  if (!ms) return "\uAE30\uB85D \uC5C6\uC74C";
  const s = Math.max(0, now - ms) / 1e3;
  if (s < 90) return "\uBC29\uAE08";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}\uBD84 \uC804`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}\uC2DC\uAC04${m % 60 ? ` ${m % 60}\uBD84` : ""} \uC804`;
  return `${Math.floor(h / 24)}\uC77C \uC804`;
}
__name(ago, "ago");
var ymd = /* @__PURE__ */ __name((s) => s.slice(5).replace("-", "."), "ymd");
function ctxOf(env, now = Date.now()) {
  const tok = env.GH_TOKEN || env.DATA_TOKEN;
  const memo = /* @__PURE__ */ new Map();
  const once = /* @__PURE__ */ __name((key, fn) => {
    if (!memo.has(key)) memo.set(key, fn());
    return memo.get(key);
  }, "once");
  const gh2 = /* @__PURE__ */ __name((path) => once("gh:" + path, async () => {
    const h = { "User-Agent": "donsan-watch", Accept: "application/vnd.github+json" };
    if (tok) h.Authorization = `Bearer ${tok}`;
    const r = await fetch(`https://api.github.com/repos/${REPO2}/${path}`, { headers: h });
    if (!r.ok) throw new Error(`GitHub ${r.status}`);
    return r.json();
  }), "gh");
  const raw = /* @__PURE__ */ __name((branch, path) => once(`raw:${branch}:${path}`, async () => {
    const r = await fetch(`${RAW}/${branch}/${path}?t=${Math.floor(now / 6e4)}`, { headers: { "User-Agent": "donsan-watch" } });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`raw ${r.status}`);
    return r.text();
  }), "raw");
  const changed = /* @__PURE__ */ __name(async (branch, path = "") => {
    const j = await gh2(`commits?sha=${branch}&per_page=1${path ? `&path=${encodeURIComponent(path)}` : ""}`);
    return j[0] ? Date.parse(j[0].commit.committer.date) : 0;
  }, "changed");
  const runs = /* @__PURE__ */ __name((wf) => gh2(`actions/workflows/${wf}/runs?per_page=3`).then((j) => j.workflow_runs || []), "runs");
  const k = kst(now);
  const holiday = /* @__PURE__ */ __name(() => once("holiday", async () => {
    try {
      const t = await raw("movers-data", "intraday/kis-pre.json");
      const j = t && JSON.parse(t);
      return !!(j && j.date === k.day && j.open === false);
    } catch {
      return false;
    }
  }), "holiday");
  return { env, now, k, gh: gh2, raw, changed, runs, holiday, tok };
}
__name(ctxOf, "ctxOf");
var weekday = /* @__PURE__ */ __name((k) => k.dow >= 1 && k.dow <= 5, "weekday");
async function krOpen(c) {
  return weekday(c.k) && !await c.holiday();
}
__name(krOpen, "krOpen");
function fresh({ branch, path, ok, warn, win, fix, u }) {
  return async (c) => {
    const t = await c.changed(branch, path);
    const on = win ? await win(c) : true;
    const v = `\uB9C8\uC9C0\uB9C9 \uAC31\uC2E0 ${ago(t, c.now)}`;
    if (!on) return { lv: "off", v: `\uC26C\uB294 \uC2DC\uAC04 \xB7 ${v}` };
    const age = (c.now - t) / 6e4;
    if (age <= ok) return { lv: "ok", v };
    return { lv: age <= warn ? "warn" : "bad", v: `${v} (\uAE30\uC900 ${ok}\uBD84)`, fix, u };
  };
}
__name(fresh, "fresh");
function daily({ branch, path, after, late, days, fix, u, fileOfDay }) {
  return async (c) => {
    const p = fileOfDay ? fileOfDay(c.k.day) : path;
    let t = await c.changed(branch, p);
    const today = t && dayOf(t) === c.k.day;
    const act = await days(c);
    if (today) return { lv: "ok", v: `\uC624\uB298 ${ago(t, c.now)} \uC0DD\uAE40` };
    if (fileOfDay) t = await c.changed(branch, fileOfDay("").replace(/\/[^/]*$/, ""));
    if (!act) return { lv: "off", v: `\uC624\uB298\uC740 \uC5C6\uB294 \uB0A0 \xB7 \uB9C8\uC9C0\uB9C9 ${t ? ago(t, c.now) : "\uC5C6\uC74C"}` };
    if (c.k.m < hm(after)) return { lv: "off", v: `${after} \uB4A4 \uC0DD\uAE40 \xB7 \uB9C8\uC9C0\uB9C9 ${t ? ago(t, c.now) : "\uC5C6\uC74C"}` };
    return { lv: c.k.m < hm(late) ? "warn" : "bad", v: `\uC624\uB298 \uAC83 \uC544\uC9C1 \uC5C6\uC74C (\uBCF4\uD1B5 ${after}\uAE4C\uC9C0)`, fix, u };
  };
}
__name(daily, "daily");
function chain(wf, gapMin = 15) {
  return async (c) => {
    const rs = await c.runs(wf);
    const u = `${ACT}/${wf}`;
    if (!rs.length) return { lv: "bad", v: "\uC2E4\uD589 \uAE30\uB85D \uC5C6\uC74C", fix: "Actions\uC5D0\uC11C Run workflow", u };
    const r = rs[0];
    if (["in_progress", "queued", "pending", "waiting", "requested"].includes(r.status)) {
      const run = (c.now - Date.parse(r.run_started_at || r.created_at)) / 6e4;
      if (run > 6 * 60 + 15) return { lv: "bad", v: `${Math.round(run / 60)}\uC2DC\uAC04\uC9F8 \uC548 \uB05D\uB0A8(\uBA48\uCD98 \uB4EF)`, fix: "Actions\uC5D0\uC11C \uC774 \uC2E4\uD589 Cancel \uB4A4 Run workflow", u };
      return { lv: "ok", v: `\uB3C4\uB294 \uC911 (${ago(Date.parse(r.created_at), c.now).replace(" \uC804", "")}\uC9F8)` };
    }
    const end = Date.parse(r.updated_at);
    const gap = (c.now - end) / 6e4;
    if (gap <= gapMin) return { lv: "ok", v: `\uB2E4\uC74C \uC2E4\uD589 \uB118\uAE30\uB294 \uC911 (${ago(end, c.now)} \uB05D\uB0A8)` };
    return { lv: "bad", v: `\uC774\uC5B4\uB2EC\uB9AC\uAE30 \uB04A\uAE40 \xB7 ${ago(end, c.now)} ${r.conclusion === "failure" ? "\uC2E4\uD328" : "\uB05D\uB0A8"}`, fix: "Actions\uC5D0\uC11C \uC774 \uC6CC\uD06C\uD50C\uB85C Run workflow \uB204\uB974\uBA74 \uB2E4\uC2DC \uC774\uC5B4\uC9D0", u };
  };
}
__name(chain, "chain");
function testRun(wf) {
  return async (c) => {
    const j = await c.gh("actions/runs?branch=main&event=push&per_page=40");
    const u = `${ACT}/${wf}`;
    const r = (j.workflow_runs || []).find((x) => (x.path || "").endsWith("/" + wf));
    if (!r) return { lv: "off", v: "\uC544\uC9C1 \uAE30\uB85D \uC5C6\uC74C (\uB2E4\uC74C \uBA38\uC9C0\uBD80\uD130)", u };
    const t = Date.parse(r.created_at);
    if (r.status !== "completed") return { lv: "ok", v: `\uB3C4\uB294 \uC911 (${ago(t, c.now)} \uBA38\uC9C0\uBD84)` };
    if (r.conclusion === "success") return { lv: "ok", v: `\uD1B5\uACFC \xB7 ${ago(t, c.now)} \uBA38\uC9C0\uBD84` };
    return { lv: "bad", v: `\uC2E4\uD328 \xB7 ${ago(t, c.now)} \uBA38\uC9C0\uBD84`, fix: "\uBE68\uAC04 \uC2E4\uD589\uC744 \uC5F4\uC5B4 \uAE68\uC9C4 \uC2DC\uD5D8 \uC774\uB984 \uD655\uC778 \u2192 Claude\uC5D0\uAC8C \uACE0\uCCD0 \uB2EC\uB77C\uACE0", u: r.html_url || u };
  };
}
__name(testRun, "testRun");
function page(path, { body = false } = {}) {
  return async (c) => {
    const t0 = Date.now();
    let r;
    try {
      r = await fetch(`${SITE}${path}${path.includes("?") ? "&" : "?"}w=${Math.floor(c.now / 6e4)}`, { headers: { "User-Agent": "donsan-watch" }, redirect: "follow" });
    } catch (e) {
      return { lv: "bad", v: `\uC811\uC18D \uC548 \uB428 (${String(e && e.message || e).slice(0, 40)})`, fix: "GitHub Pages \uC0C1\uD0DC \uD655\uC778", u: "https://www.githubstatus.com" };
    }
    let size = 0;
    if (body) size = (await r.arrayBuffer()).byteLength;
    else r.body && r.body.cancel();
    const ms = Date.now() - t0;
    if (!r.ok) return { lv: "bad", v: `\uC624\uB958 ${r.status}`, fix: "\uCD5C\uADFC \uBA38\uC9C0\uD55C PR \uD655\uC778", u: `https://github.com/${REPO2}/commits/main` };
    const v = `${(ms / 1e3).toFixed(2)}\uCD08${size ? ` \xB7 ${Math.round(size / 1024)}KB` : ""}`;
    return { lv: ms < 1500 ? "ok" : ms < 4e3 ? "warn" : "bad", v, fix: ms >= 1500 ? "\uB290\uB9BC \u2014 \uC7A0\uAE50 \uB4A4\uC5D0\uB3C4 \uB290\uB9AC\uBA74 GitHub Pages\xB7\uC6A9\uB7C9 \uD655\uC778" : void 0 };
  };
}
__name(page, "page");
function expiry(dateStr, what, u) {
  return async (c) => {
    const d = Math.ceil((Date.parse(dateStr + "T00:00:00+09:00") - c.now) / 864e5);
    const v = `${dateStr.replace(/-/g, ".")} \uB9CC\uB8CC \xB7 D-${d}`;
    return d > 60 ? { lv: "ok", v } : { lv: d > 14 ? "warn" : "bad", v, fix: `${what} \uAC31\uC2E0`, u };
  };
}
__name(expiry, "expiry");
var usWorking = /* @__PURE__ */ __name((c) => {
  const { dow, m } = c.k;
  return dow === 6 ? m < 600 : dow === 0 ? false : dow === 1 ? m >= 480 : true;
}, "usWorking");
var kw = /* @__PURE__ */ __name((a, b) => async (c) => await krOpen(c) && inWin(c.k, a, b), "kw");
var SERVER_FIX = "\uD0A4\uC6C0 \uC11C\uBC84(AWS) \uD655\uC778 \u2014 \uB178\uD2B8\uBD81\uC5D0\uC11C ssh \uC811\uC18D \uB4A4 /opt/donsan/kiwoom \uB85C\uADF8 \uBCF4\uAE30";
var LIGHTSAIL = "https://lightsail.aws.amazon.com/ls/webapp/ap-northeast-2/instances";
var TREE = [
  { id: "web", name: "\uD654\uBA74\xB7\uC18D\uB3C4", desc: "\uC0AC\uB78C\uB4E4\uC774 \uBCF4\uB294 \uD654\uBA74\uC774 \uB728\uB294\uC9C0, \uC5BC\uB9C8\uB098 \uBE68\uB9AC \uB728\uB294\uC9C0", mids: [
    { id: "site", name: "\uC0AC\uC774\uD2B8(donsan.kr)", items: [
      { id: "home", name: "\uAD6D\uC7A5\uB178\uD2B8 \uCCAB \uD654\uBA74", run: page("/", { body: true }) },
      { id: "appjs", name: "\uD654\uBA74 \uD575\uC2EC \uCF54\uB4DC(app.js)", run: page("/app.js", { body: true }) },
      { id: "radar", name: "\uC2E4\uC2DC\uAC04 \uB808\uC774\uB354", run: page("/radar.html") },
      { id: "disc", name: "\uC8FC\uC694 \uACF5\uC2DC", run: page("/disclosure.html") },
      { id: "trend", name: "\uB274\uC2A4 \uAD00\uC2EC\uB3C4", run: page("/trend.html") }
    ] },
    { id: "users", name: "\uC811\uC18D", items: [
      { id: "live", name: "\uC9C0\uAE08 \uC811\uC18D(\uCD5C\uADFC 2\uBD84 \uC548 \uAE30\uAE30)", run: /* @__PURE__ */ __name(async (c) => {
        const l = await hub(c.env).live(c.now);
        const at = l.peakAt ? new Date(l.peakAt + 9 * 36e5).toISOString().slice(11, 16) : "";
        return { lv: "ok", v: `${l.now}\uBA85 \xB7 \uC624\uB298 \uCD5C\uACE0 ${l.peak || 0}\uBA85${at ? ` (${at})` : ""}${l.warm ? "" : " \xB7 \uBC29\uAE08 \uC138\uAE30 \uC2DC\uC791"}` };
      }, "run") }
    ] },
    { id: "quota", name: "\uBB34\uB8CC \uD55C\uB3C4", items: [
      { id: "reqs", name: "\uC624\uB298 \uC911\uACC4 \uC694\uCCAD(\uBB34\uB8CC \uD558\uB8E8 10\uB9CC, 09\uC2DC \uCD08\uAE30\uD654)", run: /* @__PURE__ */ __name(async (c) => {
        const l = await hub(c.env).live(c.now);
        const p = Math.round(l.reqs / 1e5 * 100);
        const v = `\uC57D ${l.reqs.toLocaleString()}\uBC88 \xB7 ${p}%`;
        return p < 60 ? { lv: "ok", v } : { lv: p < 85 ? "warn" : "bad", v, fix: "\uB118\uC73C\uBA74 \uD654\uBA74\uC774 GitHub \uC9C1\uC811 \uBC1B\uAE30\uB85C \uBC14\uB00C\uC5B4 \uB290\uB824\uC9D0 \u2192 Cloudflare Workers \uC720\uB8CC($5/\uC6D4, \uD558\uB8E8 \uD55C\uB3C4 \uC5C6\uC74C) \uAC80\uD1A0", u: "https://dash.cloudflare.com" };
      }, "run") }
    ] },
    { id: "relay", name: "\uC911\uACC4 \uC11C\uBC84(Cloudflare)", items: [
      { id: "head", name: "\uCD5C\uC2E0 \uC790\uB8CC \uBC88\uD638 \uB098\uB220 \uC8FC\uAE30", run: /* @__PURE__ */ __name(async (c) => {
        const t0 = Date.now();
        const h = await c.head();
        const ms = Date.now() - t0;
        if (!h || !h.b || !h.b["movers-data"]) return { lv: "bad", v: "\uB2F5 \uC5C6\uC74C", fix: "Actions \u2192 \uC911\uACC4 \uC11C\uBC84 \uBC30\uD3EC \uB2E4\uC2DC \uC2E4\uD589", u: `${ACT}/relay.yml` };
        if (h.stale) return { lv: "warn", v: "GitHub \uB2F5\uC774 \uB2A6\uC5B4 \uC61B \uBC88\uD638\uB97C \uC8FC\uB294 \uC911", fix: "\uBCF4\uD1B5 \uBA87 \uBD84 \uC548\uC5D0 \uD480\uB9BC" };
        return { lv: "ok", v: `\uC815\uC0C1${ms > 30 ? ` \xB7 ${(ms / 1e3).toFixed(2)}\uCD08` : ""}` };
      }, "run") },
      { id: "push", name: "\uD478\uC2DC \uC54C\uB9BC \uC11C\uBC84", run: /* @__PURE__ */ __name(async (c) => {
        if (!c.env.PUSH) return { lv: "off", v: "\uAEBC\uC838 \uC788\uC74C" };
        const r = await c.env.PUSH.get(c.env.PUSH.idFromName("hub")).fetch(new Request("https://relay/v1/push/stats"));
        if (!r.ok) return { lv: "bad", v: `\uC624\uB958 ${r.status}`, fix: "Actions \u2192 \uC911\uACC4 \uC11C\uBC84 \uBC30\uD3EC \uB2E4\uC2DC \uC2E4\uD589", u: `${ACT}/relay.yml` };
        const j = await r.json().catch(() => ({}));
        const n = Object.values(j.subs || {}).reduce((a, b) => a + (b && typeof b === "object" && +b.total || 0), 0);
        return { lv: "ok", v: `\uC815\uC0C1 \xB7 \uAD6C\uB3C5 ${n}\uAC1C \uAE30\uAE30` };
      }, "run") }
    ] }
  ] },
  { id: "collect", name: "\uC218\uC9D1 \uC11C\uBC84", desc: "\uC2DC\uC138\xB7\uC21C\uC704\xB7\uC218\uAE09\uC744 1\uBD84\uB9C8\uB2E4 \uBC1B\uC544 \uC624\uB294 \uC11C\uBC84", mids: [
    { id: "kiwoom", name: "\uD0A4\uC6C0 \uC11C\uBC84(AWS \uC11C\uC6B8)", items: [
      { id: "kw-amt", name: "\uC7A5\uC911 \uAC70\uB798\uB300\uAE08 1\uBD84 \uC218\uC9D1", run: fresh({ branch: "movers-data", path: "intraday/latest.json", ok: 4, warn: 10, win: kw("07:35", "19:58"), fix: SERVER_FIX, u: LIGHTSAIL }) },
      { id: "kw-view", name: "\uD0A4\uC6C0 \uC870\uD68C\uC21C\uC704", run: fresh({ branch: "movers-data", path: "intraday/kw-view.json", ok: 4, warn: 10, win: kw("07:35", "23:55"), fix: SERVER_FIX, u: LIGHTSAIL }) },
      { id: "kw-flow", name: "\uD22C\uC790\uC790 \uC218\uAE09(\uAC1C\uC778\xB7\uC678\uC778\xB7\uAE30\uAD00)", run: fresh({ branch: "movers-data", path: "intraday/kw-flow.json", ok: 4, warn: 10, win: kw("08:05", "19:58"), fix: SERVER_FIX, u: LIGHTSAIL }) },
      { id: "kw-movers", name: "\uC7A5\uB9C8\uAC10 \uC0C1\uC704 \uC885\uBAA9(15:50)", run: daily({ branch: "movers-data", path: "movers/latest.json", after: "16:20", late: "18:05", days: krOpen, fix: SERVER_FIX + " (17:50\xB721:50\uC5D0 \uC790\uB3D9 \uC7AC\uC2DC\uB3C4)", u: LIGHTSAIL }) },
      { id: "us-view", name: "\uBBF8\uC7A5 \uC2E4\uC2DC\uAC04 \uC870\uD68C\uC21C\uC704", run: fresh({ branch: "movers-data", path: "intraday/us-view.json", ok: 5, warn: 15, win: usWorking, fix: SERVER_FIX + " (\uBBF8\uAD6D \uD734\uC7A5\uC77C\uC774\uBA74 \uC815\uC0C1)", u: LIGHTSAIL }) },
      { id: "tgread", name: "\uC2DC\uD669 \uD154\uBC29 \uC0C8 \uAE00 \uC77D\uAE30", run: fresh({ branch: "movers-data", path: "tgread", ok: 26 * 60, warn: 50 * 60, fix: SERVER_FIX + " (\uC0C8 \uAE00\uC774 \uC5C6\uC73C\uBA74 \uC548 \uC62C\uB9BC)", u: LIGHTSAIL }) }
    ] },
    { id: "kis", name: "\uD55C\uD22C \uC218\uC9D1(GitHub \uC11C\uBC84)", items: [
      { id: "kis-amt", name: "\uD55C\uD22C \uC7A5\uC911 \uAC70\uB798\uB300\uAE08", run: fresh({ branch: "movers-data", path: "intraday/kis-latest.json", ok: 5, warn: 12, win: kw("09:03", "15:30"), fix: "Actions \u2192 \uD55C\uD22C \uC7A5\uC911 \uC218\uC9D1 \uD655\uC778", u: `${ACT}/kis.yml` }) },
      { id: "kis-view", name: "\uD55C\uD22C \uC870\uD68C\uC21C\uC704", run: fresh({ branch: "movers-data", path: "intraday/kis-view.json", ok: 5, warn: 12, win: kw("08:05", "19:58"), fix: "Actions \u2192 \uD55C\uD22C \uC7A5\uC911 \uC218\uC9D1 \uD655\uC778", u: `${ACT}/kis.yml` }) },
      { id: "kis-inv", name: "\uD14C\uB9C8\uBCC4 \uC218\uAE09(\uD558\uB8E8 6\uBC88)", run: fresh({ branch: "movers-data", path: "intraday/inv-latest.json", ok: 120, warn: 180, win: kw("10:15", "15:30"), fix: "Actions \u2192 \uD55C\uD22C \uC7A5\uC911 \uC218\uC9D1 \uD655\uC778", u: `${ACT}/kis.yml` }) }
    ] }
  ] },
  { id: "test", name: "\uD14C\uC2A4\uD2B8(\uB9E4\uC77C)", desc: "\uB290\uB9B0 \uD3F0 \uAE30\uC900 \uC18D\uB3C4\xB7\uBC84\uBC85\uC784, \uD654\uBA74\uC774 \uB2E4 \uB728\uB294\uC9C0, \uC0AC\uB78C \uBAB0\uB9B4 \uB54C \uBC84\uD2F0\uB294\uC9C0", mids: [
    { id: "integ", name: "\uD1B5\uD569 \uD14C\uC2A4\uD2B8", items: [
      { id: "t-run", name: "\uC624\uB298 \uD14C\uC2A4\uD2B8 \uC2E4\uD589", run: /* @__PURE__ */ __name(async (c) => {
        const j = await perfData(c);
        if (!j) return { lv: "warn", v: "\uACB0\uACFC \uC5C6\uC74C", fix: "Actions \u2192 \uD1B5\uD569\xB7\uC131\uB2A5 \uD14C\uC2A4\uD2B8 Run workflow", u: `${ACT}/perf.yml` };
        const h = (c.now - j.at) / 36e5;
        return h < 30 ? { lv: "ok", v: `${ago(j.at, c.now)} \uC2E4\uD589` } : { lv: "warn", v: `${ago(j.at, c.now)} \uC2E4\uD589(\uD558\uB8E8 \uB118\uC74C)`, fix: "Actions \u2192 \uD1B5\uD569\xB7\uC131\uB2A5 \uD14C\uC2A4\uD2B8 Run workflow", u: `${ACT}/perf.yml` };
      }, "run") },
      { id: "t-integ", name: "\uD654\uBA74 \uC2DC\uB098\uB9AC\uC624 \uB2E4 \uD1B5\uACFC\uD558\uB294\uC9C0", run: /* @__PURE__ */ __name(async (c) => {
        const p = (await perfData(c))?.perf;
        if (!p) return { lv: "off", v: "\uACB0\uACFC \uC5C6\uC74C" };
        const bad = (p.results || []).filter((r) => !r.ok);
        const u = (await perfData(c)).run ? `https://github.com/${REPO2}/actions/runs/${(await perfData(c)).run}` : `${ACT}/perf.yml`;
        return !bad.length ? { lv: "ok", v: `${(p.results || []).length}\uAC1C \uC2DC\uB098\uB9AC\uC624 \uD1B5\uACFC` } : { lv: "bad", v: `\uC2E4\uD328: ${bad.map((r) => r.name + (r.checks || []).filter((x) => !x.ok).map((x) => `(${x.name})`).join("")).join(", ").slice(0, 160)}`, fix: "\uC2E4\uD589 \uAE30\uB85D\uC5D0\uC11C \uC2E4\uD328\uD55C \uC2DC\uB098\uB9AC\uC624 \uD655\uC778", u };
      }, "run") }
    ] },
    { id: "speed", name: "\uC18D\uB3C4\xB7\uBC84\uBC85\uC784(\uB290\uB9B0 \uD3F0 \uAE30\uC900)", items: [
      perfItem("kr-load", "\uAD6D\uC7A5\uB178\uD2B8 \uCCAB \uD654\uBA74", "load", "tbt"),
      perfItem("kr-tab-leaders", "\uC8FC\uB3C4\uD14C\uB9C8 \uD0ED \uC804\uD658", "tab", "tbt"),
      perfItem("kr-tab-news", "\uB2F9\uC77C\uB274\uC2A4 \uD0ED \uC804\uD658", "tab", "tbt"),
      perfItem("kr-tab-brief", "1\uBD84\uC2DC\uD669 \uD0ED \uC804\uD658", "tab", "tbt"),
      perfItem("us-switch", "\uBBF8\uC7A5\uB178\uD2B8\uB85C \uBC14\uAFB8\uAE30", "tab", "tbt"),
      perfItem("page-radar", "\uC2E4\uC2DC\uAC04 \uB808\uC774\uB354 \uCCAB \uD654\uBA74", "load", "tbt"),
      { id: "t-slow", name: "\uAC00\uC7A5 \uB290\uB9B0 \uC694\uCCAD(\uD30C\uC77C\xB7API)", run: /* @__PURE__ */ __name(async (c) => {
        const p = (await perfData(c))?.perf;
        const x = p?.slow?.[0];
        if (!x) return { lv: "off", v: "\uACB0\uACFC \uC5C6\uC74C" };
        const v = `${(x.ms / 1e3).toFixed(2)}\uCD08 \xB7 ${x.u.replace(/^https?:\/\//, "").slice(0, 70)}`;
        return x.ms < 1500 ? { lv: "ok", v } : { lv: x.ms < 3e3 ? "warn" : "bad", v, fix: "\uC774 \uC8FC\uC18C\uAC00 \uB298 \uB290\uB9B0\uC9C0 \uB2E4\uC74C \uB0A0 \uACB0\uACFC\uC640 \uBE44\uAD50" };
      }, "run") }
    ] },
    { id: "load", name: "\uBD80\uD558(\uC0AC\uB78C \uBAB0\uB9B4 \uB54C)", items: [
      { id: "t-load", name: "\uB3D9\uC2DC 1,000\uBA85\uC77C \uB54C \uC911\uACC4 \uC11C\uBC84 \uC751\uB2F5", run: /* @__PURE__ */ __name(async (c) => {
        const L = (await perfData(c))?.load;
        const s = (L?.stages || []).find((x) => x.users === 1e3) || L?.stages?.at(-1);
        if (!s) return { lv: "off", v: "\uACB0\uACFC \uC5C6\uC74C" };
        const v = `95%\uAC00 ${(s.p95 / 1e3).toFixed(2)}\uCD08 \uC548 \xB7 \uC624\uB958 ${s.err}\uBC88 (\uB3D9\uC2DC ${s.users}\uBA85 \uAE30\uC900)`;
        return s.err === 0 && s.p95 < 1500 ? { lv: "ok", v } : { lv: s.errRate < 0.02 && s.p95 < 3e3 ? "warn" : "bad", v, fix: "\uC2E4\uD589 \uAE30\uB85D\uC5D0\uC11C \uC5B4\uB290 \uC8FC\uC18C\uAC00 \uB290\uB9B0\uC9C0(byPath) \uD655\uC778" };
      }, "run") },
      { id: "t-stress", name: "\uC2A4\uD2B8\uB808\uC2A4(\uBCF5\uC81C\uBCF8, \uC190\uC73C\uB85C \uC2E4\uD589)", run: /* @__PURE__ */ __name(async (c) => {
        const S = (await perfData(c))?.stress;
        if (!S) return { lv: "off", v: "\uC544\uC9C1 \uC548 \uB3CC\uB9BC \xB7 Actions\uC5D0\uC11C stress \uCF1C\uACE0 \uC2E4\uD589", u: `${ACT}/perf.yml` };
        return { lv: "ok", v: S.breakAt ? `\uCD08\uB2F9 ${S.holds}\uBC88\uAE4C\uC9C0 \uBC84\uD300(${S.breakAt}\uBC88\uC5D0\uC11C \uB290\uB824\uC9D0)` : `\uCD08\uB2F9 ${S.holds}\uBC88\uAE4C\uC9C0 \uBC84\uD300` };
      }, "run") }
    ] }
  ] },
  { id: "jobs", name: "\uC790\uB3D9 \uC791\uC5C5", desc: "GitHub\uC5D0\uC11C \uC2A4\uC2A4\uB85C \uC774\uC5B4 \uB3C4\uB294 \uC791\uC5C5\uB4E4(\uB04A\uAE30\uBA74 \uD654\uBA74 \uC790\uB8CC\uAC00 \uBA48\uCDA4)", mids: [
    { id: "chain", name: "\uB298 \uB3C4\uB294 \uC774\uC5B4\uB2EC\uB9AC\uAE30", items: [
      { id: "wf-market", name: "\uC2DC\uC7A5 \uC9C0\uD45C \uAC31\uC2E0", run: chain("market.yml") },
      { id: "wf-disc", name: "\uACF5\uC2DC\xB7\uC2E4\uC2DC\uAC04 \uB274\uC2A4 \uD154\uBC29", run: chain("disclosure.yml") },
      { id: "wf-kis", name: "\uD55C\uD22C \uC7A5\uC911 \uC218\uC9D1", run: chain("kis.yml") },
      { id: "wf-trend", name: "\uB274\uC2A4 \uAD00\uC2EC\uB3C4", run: chain("trend.yml") },
      { id: "wf-brief", name: "1\uBD84 \uC2DC\uD669 \uC790\uB3D9", run: chain("brief.yml") },
      { id: "wf-news", name: "\uB2F9\uC77C\uB274\uC2A4 \uC790\uB3D9 \uCD08\uC548", run: chain("autonews.yml") },
      { id: "wf-react", name: "\uC7AC\uB8CC \uBC18\uC751 \uAE30\uB85D", run: chain("reaction.yml") }
    ] },
    { id: "daily", name: "\uD558\uB8E8 \uD55C \uBC88", items: [
      { id: "wf-stats", name: "\uBC29\uBB38 \uD1B5\uACC4(01:10)", run: /* @__PURE__ */ __name(async (c) => {
        const rs = await c.runs("stats.yml");
        const ok = rs.find((r) => r.conclusion === "success");
        const t = ok ? Date.parse(ok.created_at) : 0;
        if (t && dayOf(t) === c.k.day) return { lv: "ok", v: `\uC624\uB298 ${ago(t, c.now)} \uC218\uC9D1` };
        if (c.k.m < hm("03:00")) return { lv: "off", v: `01:10 \uB4A4 \xB7 \uB9C8\uC9C0\uB9C9 ${ago(t, c.now)}` };
        return { lv: "warn", v: "\uC624\uB298 \uC218\uC9D1 \uC544\uC9C1 \uC548 \uB428(\uC790\uB3D9 \uC7AC\uC2DC\uB3C4 3\uBC88)", fix: "Actions \u2192 \uBC29\uBB38 \uD1B5\uACC4 \uB9E4\uC77C Run workflow", u: `${ACT}/stats.yml` };
      }, "run") }
    ] },
    // 시험(12-20): main 에 머지될 때마다 단위 시험·화면 시험(E2E)·사이트 검사가 돌고, 그 마지막 결과를 봄. 바깥 요청 1번
    { id: "tests", name: "\uC790\uB3D9 \uC2DC\uD5D8(\uBA38\uC9C0 \uB54C\uB9C8\uB2E4)", items: [
      { id: "t-unit", name: "\uD575\uC2EC \uB85C\uC9C1 \uB2E8\uC704 \uC2DC\uD5D8", run: testRun("unit.yml") },
      { id: "t-e2e", name: "\uD654\uBA74 \uB05D\uAE4C\uC9C0 \uC2DC\uD5D8(\uBAA8\uBC14\uC77C\xB7PC\xB7\uB2E4\uD06C)", run: testRun("e2e.yml") },
      { id: "t-smoke", name: "\uC0AC\uC774\uD2B8 \uB728\uB294\uC9C0 \uAC80\uC0AC", run: testRun("smoke.yml") }
    ] },
    { id: "fail", name: "\uC2E4\uD328 \uAE30\uB85D", items: [
      { id: "fails", name: "\uCD5C\uADFC 24\uC2DC\uAC04 \uC2E4\uD328\uD55C \uC2E4\uD589", run: /* @__PURE__ */ __name(async (c) => {
        const since = new Date(c.now - 864e5).toISOString().slice(0, 19) + "Z";
        const j = await c.gh(`actions/runs?status=failure&per_page=30&created=%3E${since}`);
        const by = {};
        for (const r of j.workflow_runs || []) by[r.name] = (by[r.name] || 0) + 1;
        const names = Object.entries(by).sort((a, b) => b[1] - a[1]);
        if (!names.length) return { lv: "ok", v: "\uC5C6\uC74C" };
        const v = names.map(([n, k]) => `${n} ${k}\uBC88`).join(", ");
        return { lv: names[0][1] >= 3 ? "bad" : "warn", v, fix: "\uAC19\uC740 \uC791\uC5C5\uC774 3\uBC88 \uB118\uAC8C \uC2E4\uD328\uD558\uBA74 \uB85C\uADF8 \uD655\uC778", u: `https://github.com/${REPO2}/actions?query=is%3Afailure` };
      }, "run") }
    ] }
  ] },
  { id: "data", name: "\uC790\uB8CC \uAC31\uC2E0", desc: "\uD654\uBA74\uC5D0 \uB098\uAC00\uB294 \uC790\uB8CC\uC640 \uC313\uC774\uB294 \uAE30\uB85D(\uD574\uC790)\uC774 \uC81C\uB54C \uBC14\uB00C\uB294\uC9C0", mids: [
    { id: "screen", name: "\uD654\uBA74 \uC790\uB8CC", items: [
      { id: "d-market", name: "\uC2DC\uC7A5 \uC9C0\uD45C(\uC9C0\uC218\xB7\uD658\uC728\xB7\uBBF8\uC7A5)", run: fresh({ branch: "market-data", ok: 15, warn: 40, fix: "\uC790\uB3D9 \uC791\uC5C5 \u203A \uC2DC\uC7A5 \uC9C0\uD45C \uAC31\uC2E0 \uD655\uC778", u: `${ACT}/market.yml` }) },
      { id: "d-disc", name: "\uC8FC\uC694 \uACF5\uC2DC", run: fresh({ branch: "disclosure-data", ok: 15, warn: 40, fix: "\uC790\uB3D9 \uC791\uC5C5 \u203A \uACF5\uC2DC \uD655\uC778", u: `${ACT}/disclosure.yml` }) },
      { id: "d-trend", name: "\uB274\uC2A4 \uAD00\uC2EC\uB3C4", run: fresh({ branch: "trend-data", ok: 75, warn: 150, fix: "\uC790\uB3D9 \uC791\uC5C5 \u203A \uB274\uC2A4 \uAD00\uC2EC\uB3C4 \uD655\uC778", u: `${ACT}/trend.yml` }) },
      { id: "d-news", name: "\uC624\uB298 \uB2F9\uC77C\uB274\uC2A4(07:00\xB707:40)", run: daily({ branch: "news-log", after: "07:50", late: "08:15", days: /* @__PURE__ */ __name(async (c) => c.k.dow !== 6, "days"), fix: "\uC790\uB3D9 \uC791\uC5C5 \u203A \uB2F9\uC77C\uB274\uC2A4 \uC790\uB3D9 \uCD08\uC548 \uD655\uC778", u: `${ACT}/autonews.yml` }) },
      { id: "d-brief", name: "\uC624\uB298 1\uBD84\uC2DC\uD669 \uAC8C\uC2DC", run: /* @__PURE__ */ __name(async (c) => {
        const t = await c.raw("brief-data", "content.json");
        const top = t ? JSON.parse(t)[0] || {} : {};
        const v = top.date ? `\uB9C8\uC9C0\uB9C9 ${ymd(top.date)} ${top.label || ""}`.trim() : "\uAE30\uB85D \uC5C6\uC74C";
        if (top.date === c.k.day) return { lv: "ok", v };
        if (c.k.dow === 0 || c.k.m < hm("09:00")) return { lv: "off", v };
        return { lv: "warn", v: `${v} \xB7 \uC624\uB298 \uAC83 \uC544\uC9C1(\u3147\u314B \uB300\uAE30\uC77C \uC218 \uC788\uC74C)`, fix: "\uD154\uB808 DM\uC758 \uC2DC\uD669 \uCD08\uC548 \uD655\uC778" };
      }, "run") }
    ] },
    { id: "moat", name: "\uC313\uC774\uB294 \uAE30\uB85D(\uD574\uC790)", items: [
      { id: "d-ledger", name: "\uC7AC\uB8CC \uD310\uC815 \uC7A5\uBD80", run: fresh({ branch: "ledger-data", ok: 90, warn: 240, fix: "\uC790\uB3D9 \uC791\uC5C5 \u203A \uACF5\uC2DC \uD655\uC778(\uC7A5\uBD80\uB294 \uACF5\uC2DC \uC791\uC5C5\uC774 \uC500)", u: `${ACT}/disclosure.yml` }) },
      { id: "d-react", name: "\uC7AC\uB8CC \uBC18\uC751 \uAE30\uB85D(16:10)", run: daily({ branch: "reaction-log", after: "16:40", late: "18:00", days: krOpen, fix: "\uC790\uB3D9 \uC791\uC5C5 \u203A \uC7AC\uB8CC \uBC18\uC751 \uAE30\uB85D \uD655\uC778", u: `${ACT}/reaction.yml` }) },
      { id: "d-themes", name: "\uD14C\uB9C8 \uC77C\uC9C0(19:30)", run: daily({ branch: "ledger-data", fileOfDay: /* @__PURE__ */ __name((d) => `themes/${d}.json`, "fileOfDay"), after: "19:50", late: "20:40", days: krOpen, fix: "\uC790\uB3D9 \uC791\uC5C5 \u203A \uD55C\uD22C \uC7A5\uC911 \uC218\uC9D1 \uD655\uC778(19:30 \uB4A4 \uC500)", u: `${ACT}/kis.yml` }) }
    ] }
  ] },
  { id: "safe", name: "\uBE44\uC6A9\xB7\uBCF4\uC548", desc: "\uB3C8\uC774 \uC0C8\uB294\uC9C0, \uC5F4\uC1E0\uAC00 \uB9CC\uB8CC\uB418\uB294\uC9C0, \uBCF4\uC548 \uD560 \uC77C\uC774 \uB0A8\uC558\uB294\uC9C0", mids: [
    { id: "cost", name: "\uBE44\uC6A9\xB7\uD55C\uB3C4", items: [
      { id: "ai", name: "AI \uD558\uB8E8 \uBE44\uC6A9", run: /* @__PURE__ */ __name(async (c) => {
        const t = await c.raw("market-data", "ai-cost.json");
        const j = t ? JSON.parse(t) : {};
        if (j.day !== c.k.day) return { lv: "ok", v: "\uC624\uB298 \uC544\uC9C1 0%" };
        const p = Math.round(j.usd / (j.limit || 2) * 100);
        const v = `\uD558\uB8E8 \uC0C1\uD55C\uC758 ${p}% \xB7 ${j.calls || 0}\uBC88 \uD638\uCD9C`;
        return { lv: p < 60 ? "ok" : p < 90 ? "warn" : "bad", v, fix: p >= 60 ? "\uC0C1\uD55C \uB118\uC73C\uBA74 AI \uD638\uCD9C\uC774 \uC790\uB3D9\uC73C\uB85C \uBA48\uCDA4(\uD154\uB808 \uC54C\uB9BC \uB530\uB85C \uC634)" : void 0 };
      }, "run") },
      { id: "ghrate", name: "GitHub \uC870\uD68C \uD55C\uB3C4(\uC810\uAC80\uC6A9)", run: /* @__PURE__ */ __name(async (c) => {
        if (!c.tok) return { lv: "warn", v: "\uD1A0\uD070 \uC5C6\uC74C \u2192 \uC2DC\uAC04\uB2F9 60\uBC88", fix: "relay.yml \uC774 DATA_TOKEN \uC744 \uB123\uB294\uC9C0 \uD655\uC778" };
        const h = { "User-Agent": "donsan-watch", Authorization: `Bearer ${c.tok}` };
        const j = await (await fetch("https://api.github.com/rate_limit", { headers: h })).json();
        const r = j.resources && j.resources.core;
        if (!r) return { lv: "unk", v: "\uD655\uC778 \uBABB \uD568" };
        const p = Math.round(r.remaining / r.limit * 100);
        return { lv: p > 20 ? "ok" : p > 5 ? "warn" : "bad", v: `\uB0A8\uC740 ${p}% (${r.remaining}/${r.limit})` };
      }, "run") }
    ] },
    { id: "expire", name: "\uC5F4\uC1E0 \uB9CC\uB8CC", items: [
      { id: "x-kiwoom", name: "\uD0A4\uC6C0 \uC571\uD0A4", run: expiry("2027-10-27", "\uD0A4\uC6C0 openapi \uC0AC\uC774\uD2B8\uC5D0\uC11C \uC571\uD0A4", "https://openapi.kiwoom.com") },
      { id: "x-ghtoken", name: "\uC11C\uBC84 GitHub \uD1A0\uD070", run: expiry("2027-12-03", "GitHub Settings \u2192 Developer settings \uD1A0\uD070", "https://github.com/settings/personal-access-tokens") }
    ] },
    { id: "sec", name: "\uBCF4\uC548 \uD560 \uC77C", items: [
      { id: "s-check", name: "\uC6D4 1\uD68C \uBCF4\uC548 \uC810\uAC80", run: /* @__PURE__ */ __name(async (c) => {
        const last2 = "2026-12-16";
        const d = Math.floor((c.now - Date.parse(last2 + "T00:00:00+09:00")) / 864e5);
        return d <= 35 ? { lv: "ok", v: `\uB9C8\uC9C0\uB9C9 ${ymd(last2)} (${d}\uC77C \uC804)` } : { lv: "warn", v: `\uB9C8\uC9C0\uB9C9 ${ymd(last2)} (${d}\uC77C \uC804)`, fix: "Claude\uC5D0\uAC8C '\uBCF4\uC548 \uC810\uAC80' \uC694\uCCAD" };
      }, "run") },
      { id: "s-key", name: "\uC571 \uC11C\uBA85 \uD0A4 \uBC31\uC5C5 \uB4A4 \uD3F4\uB354 \uC815\uB9AC", run: /* @__PURE__ */ __name(async () => ({ lv: "ok", v: "\uB05D (12.20) \xB7 \uBC31\uC5C5\uC740 PC \uD0A4\uC6C0\uB370\uC774\uD130\\\uC11C\uBA85\uD0A4\uBC31\uC5C5, \uD504\uB85C\uC81D\uD2B8 \uD3F4\uB354\uC5D0\uC120 \uC9C0\uC6C0" }), "run") },
      { id: "s-2fa", name: "\uACC4\uC815 2\uB2E8\uACC4 \uC778\uC99D(GitHub\xB7\uAD6C\uAE00\xB7Cloudflare\xB7AWS\xB7\uD154\uB808)", run: /* @__PURE__ */ __name(async () => ({ lv: "ok", v: "\uBAA8\uB450 \uCF2C (12.16)" }), "run") }
    ] }
  ] }
];
var LIVE_MS = 2 * 6e4;
var pend = /* @__PURE__ */ new Set();
var pendN = 0;
var flushAt = 0;
async function devId(req, day) {
  const ip = req.headers.get("CF-Connecting-IP") || "";
  const ua = req.headers.get("User-Agent") || "";
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${day}|${ip}|${ua}`));
  return [...new Uint8Array(h).slice(0, 6)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
__name(devId, "devId");
async function noteVisit(req, env, ctx, isHead) {
  if (!env.WATCH || !ctx) return;
  try {
    const now = Date.now();
    pendN++;
    if (isHead) pend.add(await devId(req, kst(now).day));
    if (now - flushAt < 2e4) return;
    flushAt = now;
    const ids = [...pend], n = pendN;
    pend = /* @__PURE__ */ new Set();
    pendN = 0;
    ctx.waitUntil(hub(env).hit(ids, now, n).catch(() => {
    }));
  } catch {
  }
}
__name(noteVisit, "noteVisit");
var perfData = /* @__PURE__ */ __name((c) => c._perf ||= c.raw("perf-data", "latest.json").then((t) => t ? JSON.parse(t) : null).catch(() => null), "perfData");
var PLIM = { load: 3e3, tab: 300, tbt: 600 };
function perfItem(id, name, kind, tk) {
  return { id: `t-${id}`, name, run: /* @__PURE__ */ __name(async (c) => {
    const r = ((await perfData(c))?.perf?.results || []).find((x) => x.id === id);
    if (!r) return { lv: "off", v: "\uACB0\uACFC \uC5C6\uC74C" };
    const lim = PLIM[kind], ms = r.ms ?? 0, tbt = r[tk] ?? 0;
    const v = `${(ms / 1e3).toFixed(2)}\uCD08 \xB7 \uBC84\uBC85\uC784 ${tbt}ms (\uAE30\uC900 ${lim / 1e3}\uCD08 \xB7 ${PLIM.tbt}ms)`;
    const lv = ms <= lim && tbt <= PLIM.tbt ? "ok" : ms <= lim * 2 && tbt <= PLIM.tbt * 2 ? "warn" : "bad";
    return { lv, v, fix: lv !== "ok" ? "\uB290\uB824\uC9C4 \uB0A0\uC758 'CPU \uB9CE\uC774 \uC4F0\uB294 \uCF54\uB4DC' \uD655\uC778 \u2192 Claude\uC5D0\uAC8C \uAC1C\uC120 \uC694\uCCAD" : void 0, u: `${ACT}/perf.yml` };
  }, "run") };
}
__name(perfItem, "perfItem");
var RANK = { bad: 4, unk: 3, warn: 2, ok: 1, off: 0 };
var worst = /* @__PURE__ */ __name((arr) => arr.reduce((w, x) => RANK[x] > RANK[w] ? x : w, "off"), "worst");
async function collect(env, head2, now = Date.now()) {
  const c = ctxOf(env, now);
  c.head = head2;
  const t0 = Date.now();
  const tree2 = await Promise.all(TREE.map(async (b) => {
    const mids = await Promise.all(b.mids.map(async (m) => {
      const items = await Promise.all(m.items.map(async (it) => {
        let r;
        try {
          r = await it.run(c);
        } catch (e) {
          r = { lv: "unk", v: `\uC810\uAC80 \uC2E4\uD328: ${String(e && e.message || e).slice(0, 60)}` };
        }
        return { id: it.id, name: it.name, ...r };
      }));
      return { id: m.id, name: m.name, lv: worst(items.map((x) => x.lv)), n: count(items), items };
    }));
    const all2 = mids.flatMap((m) => m.items);
    return { id: b.id, name: b.name, desc: b.desc, lv: worst(mids.map((x) => x.lv)), n: count(all2), mids };
  }));
  const all = tree2.flatMap((b) => b.mids.flatMap((m) => m.items));
  return { at: now, ms: Date.now() - t0, lv: worst(tree2.map((x) => x.lv)), n: count(all), tree: tree2 };
}
__name(collect, "collect");
function count(items) {
  const n = { ok: 0, warn: 0, bad: 0, off: 0, unk: 0 };
  for (const x of items) n[x.lv] = (n[x.lv] || 0) + 1;
  return n;
}
__name(count, "count");
var flat = /* @__PURE__ */ __name((st) => st.tree.flatMap((b) => b.mids.flatMap((m) => m.items.map((it) => ({ ...it, path: `${b.name} \u203A ${m.name} \u203A ${it.name}` })))), "flat");
var Watch = class extends DurableObject2 {
  static {
    __name(this, "Watch");
  }
  // 지금 접속: 기기 번호 → 마지막 시각(메모리만). 오늘 최고치는 저장소에 숫자로
  async hit(ids, now, n0 = 0) {
    if (!this.seen) this.seen = /* @__PURE__ */ new Map();
    if (n0) {
      const ud = new Date(now).toISOString().slice(0, 10);
      const rq = await this.ctx.storage.get("reqs") || {};
      await this.ctx.storage.put("reqs", rq.day === ud ? { day: ud, n: rq.n + n0 } : { day: ud, n: n0 });
    }
    for (const id of ids) this.seen.set(id, now);
    const n = this.liveCount(now);
    const day = kst(now).day;
    const pk = await this.ctx.storage.get("peak") || {};
    if (pk.day !== day || n > pk.n) await this.ctx.storage.put("peak", { day, n: pk.day === day ? Math.max(n, pk.n) : n, at: now });
  }
  liveCount(now) {
    if (!this.seen) return 0;
    let n = 0;
    for (const [id, t] of this.seen) {
      if (now - t > LIVE_MS) this.seen.delete(id);
      else n++;
    }
    return n;
  }
  async live(now = Date.now()) {
    const pk = await this.ctx.storage.get("peak") || {};
    const today = pk.day === kst(now).day;
    const rq = await this.ctx.storage.get("reqs") || {};
    return { now: this.liveCount(now), peak: today ? pk.n : 0, peakAt: today ? pk.at : 0, warm: !!this.seen, reqs: rq.day === new Date(now).toISOString().slice(0, 10) ? rq.n : 0 };
  }
  async last() {
    return await this.ctx.storage.get("last") || null;
  }
  async events() {
    return await this.ctx.storage.get("events") || [];
  }
  // 지금 다시 점검 허락(전체에서 60초에 한 번)
  async allowFresh(now) {
    const t = await this.ctx.storage.get("freshAt") || 0;
    if (now - t < 6e4) return false;
    await this.ctx.storage.put("freshAt", now);
    return true;
  }
  async save(st) {
    await this.ctx.storage.put("last", st);
  }
  // 예약 점검 결과 → 보낼 알림 {bad:[], fixed:[]}
  async record(st) {
    const now = st.at;
    const S = await this.ctx.storage.get("alerts") || {};
    let ev = await this.ctx.storage.get("events") || [];
    const out2 = { bad: [], fixed: [] };
    for (const it of flat(st)) {
      const s = S[it.id] || (S[it.id] = { streak: 0 });
      if (it.lv === "bad") {
        s.streak++;
        if (!s.since) s.since = now;
        if (s.streak >= STREAK && (!s.sentAt || now - s.sentAt > RESEND)) {
          out2.bad.push({ ...it, since: s.since });
          if (!s.sentAt) ev.unshift({ at: now, id: it.id, path: it.path, kind: "bad", v: it.v });
          s.sentAt = now;
        }
      } else if (it.lv !== "unk") {
        if (s.sentAt) {
          out2.fixed.push({ ...it, since: s.since });
          ev.unshift({ at: now, id: it.id, path: it.path, kind: "fixed", v: it.v });
        }
        S[it.id] = { streak: 0 };
      }
    }
    ev = ev.filter((e) => now - e.at < 7 * 864e5).slice(0, 60);
    await this.ctx.storage.put({ alerts: S, events: ev, last: st });
    return out2;
  }
};
function hub(env) {
  return env.WATCH.get(env.WATCH.idFromName("watch"));
}
__name(hub, "hub");
async function telegram(env, text, now) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.ADMIN_CHAT) return false;
  const h = (new Date(now).getUTCHours() + 9) % 24;
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: env.ADMIN_CHAT, text, disable_web_page_preview: true, disable_notification: h >= 23 || h < 7 })
  });
  return r.ok;
}
__name(telegram, "telegram");
function alertText(out2, now) {
  const lines = [];
  if (out2.bad.length) {
    lines.push(`\u{1F534} \uB3C8\uC0B0 \uBE68\uAC04\uBD88 ${out2.bad.length}\uAC74`);
    if (out2.bad.length <= 5) out2.bad.forEach((x, i) => lines.push(`${i + 1}. ${x.path}
   ${x.v}${x.fix ? `
   \uD560 \uC77C: ${x.fix}` : ""}`));
    else {
      const g = /* @__PURE__ */ new Map();
      for (const x of out2.bad) {
        const k = x.path.split(" \u203A ").slice(0, 2).join(" \u203A ");
        (g.get(k) || g.set(k, []).get(k)).push(x);
      }
      [...g].forEach(([k, xs], i) => lines.push(`${i + 1}. ${k} ${xs.length}\uAC74
   ${xs.map((x) => x.name).join(", ")}
   \uC608: ${xs[0].v}${xs[0].fix ? `
   \uD560 \uC77C: ${xs[0].fix}` : ""}`));
    }
  }
  if (out2.fixed.length) {
    if (lines.length) lines.push("");
    lines.push(`\u{1F7E2} \uBCF5\uAD6C ${out2.fixed.length}\uAC74`);
    out2.fixed.forEach((x, i) => lines.push(`${i + 1}. ${x.path} (${ago(x.since, now).replace(" \uC804", "")} \uB9CC\uC5D0)`));
  }
  lines.push("", `\uCEE8\uD2B8\uB864\uD0C0\uC6CC: ${ADMIN_URL}`);
  return lines.join("\n");
}
__name(alertText, "alertText");
async function scheduledWatch(env, head2) {
  if (!env.WATCH) return;
  const st = await collect(env, head2);
  const out2 = await hub(env).record(st);
  if (out2.bad.length || out2.fixed.length) await telegram(env, alertText(out2, st.at), st.at).catch(() => {
  });
}
__name(scheduledWatch, "scheduledWatch");
async function statusRoute(req, env, head2, json2) {
  if (!env.WATCH) return json2({ error: "watch off" }, 503, 0);
  const url = new URL(req.url);
  const h = hub(env);
  let st = await h.last();
  let fresh2 = false;
  if (url.searchParams.get("fresh") === "1" && await h.allowFresh(Date.now())) {
    st = await collect(env, head2);
    await h.save(st);
    fresh2 = true;
  }
  const [events, live] = await Promise.all([h.events(), h.live()]);
  return json2({ ...st || { at: 0, tree: [] }, events, live, fresh: fresh2, now: Date.now() }, 200, 0);
}
__name(statusRoute, "statusRoute");

// src/index.js
var REPO3 = "donsan-4/stock-calendar";
var FRESH_MS = 5e3;
var STALE_MAX = 10 * 6e4;
var API_BRANCHES = ["movers-data", "disclosure-data", "market-data", "trend-data"];
var last = null;
var inflight = null;
var cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400"
};
var json = /* @__PURE__ */ __name((obj, status = 200, maxAge = 3) => new Response(JSON.stringify(obj), {
  status,
  headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": `public, max-age=${maxAge}` }
}), "json");
function parseRefs(text) {
  const b = {};
  const re = /([0-9a-f]{40}) refs\/heads\/([A-Za-z0-9._\/-]+-data)(?=[\s\0])/g;
  let m;
  while (m = re.exec(text)) b[m[2]] = m[1];
  return b;
}
__name(parseRefs, "parseRefs");
async function fromGit() {
  const r = await fetch(`https://github.com/${REPO3}.git/info/refs?service=git-upload-pack`, {
    headers: { "User-Agent": "donsan-relay", "Git-Protocol": "version=1" }
  });
  if (!r.ok) throw new Error(`git ${r.status}`);
  const b = parseRefs(await r.text());
  if (!b["movers-data"]) throw new Error("git: movers-data \uC5C6\uC74C");
  return b;
}
__name(fromGit, "fromGit");
async function fromApi(env) {
  const h = { "User-Agent": "donsan-relay", Accept: "application/vnd.github.sha" };
  const tok = env.GH_TOKEN || env.DATA_TOKEN;
  if (tok) h.Authorization = `Bearer ${tok}`;
  const out2 = {};
  await Promise.all(API_BRANCHES.map(async (br) => {
    const r = await fetch(`https://api.github.com/repos/${REPO3}/commits/${br}`, { headers: h });
    const t = r.ok ? (await r.text()).trim() : "";
    if (/^[0-9a-f]{40}$/.test(t)) out2[br] = t;
  }));
  if (!out2["movers-data"]) throw new Error("api: movers-data \uC5C6\uC74C");
  return out2;
}
__name(fromApi, "fromApi");
var HEAD_KEY = new Request("https://relay.cache/v1/head");
var PRIV_FRESH = 15e3;
var lastP = null;
async function head(env) {
  const now = Date.now();
  if (last && now - last.at < FRESH_MS) return { ...last, cached: true };
  try {
    const c = await caches.default.match(HEAD_KEY);
    if (c) {
      const j = await c.json();
      if (j && j.b && now - j.at < FRESH_MS) {
        last = j;
        if (j.p) lastP = { s: j.p["movers-data"], at: j.pat || j.at };
        return { ...j, cached: true };
      }
      if (j && j.b && (!last || j.at > last.at)) last = j;
    }
  } catch {
  }
  if (!inflight) {
    const needP = mdOn(env) && !(lastP && now - lastP.at < PRIV_FRESH);
    const priv = needP ? privHead(env).then((s) => lastP = { s, at: Date.now() }).catch(() => null) : Promise.resolve(null);
    inflight = Promise.all([fromGit().catch(() => fromApi(env)), priv]).then(([b]) => {
      const pOk = mdOn(env) && lastP && Date.now() - lastP.at < STALE_MAX;
      last = { b, ...pOk ? { p: { "movers-data": lastP.s }, pat: lastP.at } : {}, at: Date.now() };
      caches.default.put(HEAD_KEY, new Response(JSON.stringify(last), { headers: { "Cache-Control": "public, max-age=600" } })).catch(() => {
      });
      return last;
    }).finally(() => {
      inflight = null;
    });
  }
  try {
    return await inflight;
  } catch (e) {
    if (last && now - last.at < STALE_MAX) return { ...last, stale: true };
    throw e;
  }
}
__name(head, "head");
async function push(req, env, pathname) {
  if (!env.PUSH) return json({ error: "push off" }, 503, 0);
  if (pathname === "/v1/push/send") {
    const tok = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const admin = env.PUSH_ADMIN_KEY && tok.length > 20 && tok === env.PUSH_ADMIN_KEY;
    if (!admin && !await verifyGithub(tok)) return json({ error: "auth" }, 401, 0);
  }
  const r = await env.PUSH.get(env.PUSH.idFromName("hub")).fetch(req);
  return new Response(r.body, { status: r.status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": pathname.endsWith("/latest") ? "public, max-age=5" : "no-store" } });
}
__name(push, "push");
var src_default = {
  async fetch(req, env, ctx) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const { pathname } = new URL(req.url);
    noteVisit(req, env, ctx, pathname === "/v1/head");
    if (pathname.startsWith("/v1/push/")) return push(req, env, pathname);
    if (req.method !== "GET" && req.method !== "HEAD") return json({ error: "method" }, 405);
    if (pathname.startsWith("/v1/md/") || pathname.startsWith("/v1/ls/")) return mdServe(req, env, pathname, cors);
    if (pathname === "/v1/health" || pathname === "/") return new Response("ok", { headers: { ...cors, "Cache-Control": "no-store" } });
    if (pathname === "/v1/status") return statusRoute(req, env, () => head(env), json);
    if (pathname === "/v1/head") {
      try {
        const h = await head(env);
        return json({ b: h.b, ...h.p && mdOn(env) ? { p: h.p } : {}, at: h.at, age: Date.now() - h.at, ...h.stale ? { stale: true } : {} });
      } catch (e) {
        return json({ error: String(e && e.message || e) }, 502, 0);
      }
    }
    return json({ error: "not found" }, 404, 60);
  },
  // 컨트롤타워: wrangler.toml [triggers] crons(5분마다)
  async scheduled(event, env, ctx) {
    ctx.waitUntil(scheduledWatch(env, () => head(env)));
  }
};

// ../../../../root/.npm/_npx/c943b712072b77c4/node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// ../../../../root/.npm/_npx/c943b712072b77c4/node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-UdsQN0/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = src_default;

// ../../../../root/.npm/_npx/c943b712072b77c4/node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head2, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head2(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-UdsQN0/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  PushHub,
  Watch,
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default,
  parseRefs
};
//# sourceMappingURL=index.js.map
