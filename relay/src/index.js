/* 돈산 중계 서버 v1 (Cloudflare Workers)
 *
 * 왜: 앱이 1분마다 GitHub API(IP당 시간 60번)로 "최신 자료 번호(커밋 sha)"를 물으면, 같은 통신사·와이파이 사람이 많을 때 한도에 걸려 최대 5분 늦음.
 *     → 이 서버가 대신 물어 보고(지역 서버마다 몇 초에 한 번), 모든 방문자에게 같은 답을 나눠 줌. 방문자 수와 GitHub 호출 수가 무관해짐.
 *     파일 자체는 앱이 GitHub raw "고정 주소(raw/<sha>/경로)"에서 받음 = GitHub CDN, 한도 없음, 받자마자 최신.
 *
 * 주소(전부 GET, 누구나 읽기만):
 *   /v1/head    → {"b":{"movers-data":"<sha>", "disclosure-data":"<sha>", ...}, "at":<ms>, "age":<ms>}  자료 브랜치(*-data) 최신 번호 한 번에
 *   /v1/health  → "ok"
 *               + "p":{"movers-data":"<sha>"} = 비공개 저장소 번호(시세 원자료, MD_SERVE=1 일 때만) → 파일은 /v1/md/<sha>/<경로> (relay/src/md.js)
 *   /v1/md/…, /v1/ls/… → 시세 원자료 비공개 중계(donsan.kr 화면에서 온 요청만) — relay/src/md.js 맨 위 설명
 *   /v1/status  → 컨트롤타워 점검 결과(대·중·소 초록·노랑·빨강) — relay/src/watch.js, 화면 donsan.kr/admin.html. 5분마다 예약 실행(scheduled)이 점검·텔레 알림
 *   /v1/push/…  → 푸시 알림(아이폰 앱 APNs + 웹·안드로이드 Web Push) — relay/src/push.js 맨 위 설명
 * 앞으로 같은 자리에 붙일 것(예약): /v1/me(회원), /v1/sub(유료 확인). 경로 앞 /v1 은 앱과의 약속이라 바꾸지 말 것.
 *
 * 최신 번호 얻는 법: git 기본 주소(info/refs) — GitHub API 가 아니라 한도 60번과 무관, 인증 불필요.
 *   실패하면 GitHub API(시크릿 GH_TOKEN 이 있으면 시간당 5천 번)로, 그것도 안 되면 마지막으로 알던 값(stale:true)을 줌.
 */
import { PushHub, verifyGithub } from "./push.js";
import { mdOn, mdServe, privHead } from "./md.js";
import { Watch, scheduledWatch, statusRoute, noteVisit } from "./watch.js";
export { PushHub, Watch };

const REPO = "donsan-4/stock-calendar";
const FRESH_MS = 5000; // 이 시간 안엔 GitHub 에 다시 안 물음(이 지역 서버 안에서 공유)
const STALE_MAX = 10 * 60e3; // GitHub 가 안 될 때 옛 값을 줄 수 있는 최대 나이
const API_BRANCHES = ["movers-data", "disclosure-data", "market-data", "trend-data"];

let last = null; // { b, p, at }
let inflight = null;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};
const json = (obj, status = 200, maxAge = 3) => new Response(JSON.stringify(obj), {
  status,
  headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": `public, max-age=${maxAge}` },
});

// git smart-HTTP 광고: "<pkt-len><sha> refs/heads/<이름>\0…" 줄들 → *-data 브랜치만
export function parseRefs(text) {
  const b = {};
  const re = /([0-9a-f]{40}) refs\/heads\/([A-Za-z0-9._\/-]+-data)(?=[\s\0])/g;
  let m;
  while ((m = re.exec(text))) b[m[2]] = m[1];
  return b;
}

async function fromGit() {
  const r = await fetch(`https://github.com/${REPO}.git/info/refs?service=git-upload-pack`, {
    headers: { "User-Agent": "donsan-relay", "Git-Protocol": "version=1" },
  });
  if (!r.ok) throw new Error(`git ${r.status}`);
  const b = parseRefs(await r.text());
  if (!b["movers-data"]) throw new Error("git: movers-data 없음");
  return b;
}

async function fromApi(env) {
  const h = { "User-Agent": "donsan-relay", Accept: "application/vnd.github.sha" };
  // 12-20: 토큰 없으면 Worker 공용 IP 한도(시간 60번)에 걸림 → 비공개 저장소 토큰(DATA_TOKEN, 공개 저장소 읽기는 늘 가능)으로 시간 5천 번
  const tok = env.GH_TOKEN || env.DATA_TOKEN;
  if (tok) h.Authorization = `Bearer ${tok}`;
  const out = {};
  await Promise.all(API_BRANCHES.map(async (br) => {
    const r = await fetch(`https://api.github.com/repos/${REPO}/commits/${br}`, { headers: h });
    const t = r.ok ? (await r.text()).trim() : "";
    if (/^[0-9a-f]{40}$/.test(t)) out[br] = t;
  }));
  if (!out["movers-data"]) throw new Error("api: movers-data 없음");
  return out;
}

// 12-20: 같은 지역(colo) 안 여러 서버 조각(isolate)이 각자 GitHub 에 묻지 않게 Cache API 로 한 번 받은 답을 나눠 씀
//  (조각마다 5초에 한 번씩 물으면 GitHub 가 가끔 거절 → 502·stale. 비공개 번호를 더 물으면서 늘어남)
const HEAD_KEY = new Request("https://relay.cache/v1/head");
const PRIV_FRESH = 15000; // 비공개 번호는 15초에 한 번만
// 12-22 아침 08:00~08:05 화면이 통째로 빈 일: 공개 브랜치를 멈춘 뒤(PR 758·788)로는 번호를 빼면 갈 데가 없어 빈 화면 → 다시 10분(몇 분 전 시세라도 보이게)
const PRIV_STALE = 10 * 60e3;
// 12-21 "1분마다 안 움직임": 조각(isolate)끼리 공용 캐시로 번호를 주고받다 옛 번호로 되돌아가던 것 → 받은 시각(pat)이 더 최근일 때만 바꿈
const newerP = (j) => j && j.p && j.p["movers-data"] && (!lastP || (j.pat || 0) > lastP.at);
const withP = (o) => {
  const ok = lastP && Date.now() - lastP.at < PRIV_STALE;
  const { p, pat, ...rest } = o;
  return ok ? { ...rest, p: { "movers-data": lastP.s }, pat: lastP.at } : rest;
};
let lastP = null; // { s, at } 비공개 번호 — 한 번 실패해도 10분 안엔 옛 번호 유지(화면이 오갔다 하지 않게)

async function head(env) {
  const now = Date.now();
  if (last && now - last.at < FRESH_MS) return { ...withP(last), cached: true };
  try {
    const c = await caches.default.match(HEAD_KEY);
    if (c) {
      const j = await c.json();
      if (j && j.b && now - j.at < FRESH_MS) { last = j; if (newerP(j)) lastP = { s: j.p["movers-data"], at: j.pat }; return { ...withP(j), cached: true }; }
      if (newerP(j)) lastP = { s: j.p["movers-data"], at: j.pat }; // 새 조각도 같은 지역의 직전 번호를 이어받음(12-22)
      if (j && j.b && (!last || j.at > last.at)) last = j; // 옛 값이라도 실패 대비로 들고 있음
    }
  } catch {}
  if (!inflight) {
    // 비공개 번호는 실패해도 전체를 망치지 않음(없으면 화면이 공개 브랜치로 받음)
    const needP = mdOn(env) && !(lastP && now - lastP.at < PRIV_FRESH);
    const priv = needP ? privHead(env).then((s) => (lastP = { s, at: Date.now() })).catch((e) => { console.error("privHead", String(e && e.message || e)); return null; }) : Promise.resolve(null);
    inflight = Promise.all([fromGit().catch(() => fromApi(env)), priv])
      .then(([b]) => {
        last = mdOn(env) ? withP({ b, at: Date.now() }) : { b, at: Date.now() };
        caches.default.put(HEAD_KEY, new Response(JSON.stringify(last), { headers: { "Cache-Control": "public, max-age=600" } })).catch(() => {});
        return last;
      })
      .finally(() => { inflight = null; });
  }
  try {
    return await inflight;
  } catch (e) {
    if (last && now - last.at < STALE_MAX) return { ...(mdOn(env) ? withP(last) : last), stale: true };
    throw e;
  }
}

// 푸시: 보내기(/send)만 인증(GitHub Actions OIDC 또는 Worker 시크릿 PUSH_ADMIN_KEY), 나머지는 한 곳(PushHub)에 그대로 넘김
async function push(req, env, pathname) {
  if (!env.PUSH) return json({ error: "push off" }, 503, 0);
  if (pathname === "/v1/push/send") {
    const tok = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const admin = env.PUSH_ADMIN_KEY && tok.length > 20 && tok === env.PUSH_ADMIN_KEY;
    if (!admin && !(await verifyGithub(tok))) return json({ error: "auth" }, 401, 0);
  }
  const r = await env.PUSH.get(env.PUSH.idFromName("hub")).fetch(req);
  return new Response(r.body, { status: r.status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": pathname.endsWith("/latest") ? "public, max-age=5" : "no-store" } });
}

export default {
  async fetch(req, env, ctx) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const { pathname } = new URL(req.url);
    noteVisit(req, env, ctx, pathname === "/v1/head"); // 컨트롤타워 '지금 접속'·'오늘 중계 요청'(기다리지 않음)
    if (pathname.startsWith("/v1/push/")) return push(req, env, pathname);
    if (req.method !== "GET" && req.method !== "HEAD") return json({ error: "method" }, 405);
    if (pathname.startsWith("/v1/md/") || pathname.startsWith("/v1/ls/")) return mdServe(req, env, pathname, cors);
    if (pathname === "/v1/health" || pathname === "/") return new Response("ok", { headers: { ...cors, "Cache-Control": "no-store" } });
    if (pathname === "/v1/status") return statusRoute(req, env, () => head(env), json);
    if (pathname === "/v1/head") {
      try {
        const h = await head(env);
        return json({ b: h.b, ...(h.p && mdOn(env) ? { p: h.p } : {}), at: h.at, age: Date.now() - h.at, ...(h.stale ? { stale: true } : {}) });
      } catch (e) {
        return json({ error: String(e && e.message || e) }, 502, 0);
      }
    }
    return json({ error: "not found" }, 404, 60);
  },
  // 컨트롤타워: wrangler.toml [triggers] crons(5분마다)
  async scheduled(event, env, ctx) {
    ctx.waitUntil(scheduledWatch(env, () => head(env)));
  },
};
