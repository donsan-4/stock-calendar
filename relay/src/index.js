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
 *   /v1/tick/…  → 순간체결 급증(사장님 혼자 보는 tick.html, 열쇠 필요) — relay/src/tick.js
 *   /v1/push/…  → 푸시 알림(아이폰 앱 APNs + 웹·안드로이드 Web Push) — relay/src/push.js 맨 위 설명
 * 앞으로 같은 자리에 붙일 것(예약): /v1/me(회원), /v1/sub(유료 확인). 경로 앞 /v1 은 앱과의 약속이라 바꾸지 말 것.
 *
 * 최신 번호 얻는 법: git 기본 주소(info/refs) — GitHub API 가 아니라 한도 60번과 무관, 인증 불필요.
 *   실패하면 GitHub API(시크릿 GH_TOKEN 이 있으면 시간당 5천 번)로, 그것도 안 되면 마지막으로 알던 값(stale:true)을 줌.
 */
import { PushHub, verifyGithub } from "./push.js";
import { mdOn, mdServe, privHead, usHub } from "./md.js";
import { fromGit, fromApi } from "./gh.js";
import { Watch, scheduledWatch, statusRoute, noteVisit } from "./watch.js";
import { TickHub, tickRoute } from "./tick.js";
export { PushHub, Watch, TickHub };

const FRESH_MS = 5000; // 이 시간 안엔 GitHub 에 다시 안 물음(이 지역 서버 안에서 공유)
const STALE_MAX = 10 * 60e3; // GitHub 가 안 될 때 옛 값을 줄 수 있는 최대 나이

let last = null; // { b, p, at }
// 12-22 09:05 전체 멈춤: 여러 요청이 약속(promise) 하나를 같이 기다리게 했더니, 처음 물은 방문자가 끊기면(앱 닫음·3초 넘김)
//  Cloudflare 가 그 약속을 영영 안 끝내 줘 이 조각에 붙은 모두가 502·옛 번호 → 약속은 절대 나눠 갖지 않고 값(last·lastP)만 나눔
let busyAt = 0; // 지금 누가 새로 묻는 중인 시각(그동안 다른 요청은 직전 답을 받음)
const BUSY_MS = 3000, REUSE_MS = 30000;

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

async function ask(env, now) {
  // 12-22: 도쿄 쪽에서 GitHub 가 안 되면 → 미국에 있는 조각(Watch "gh-us")에 부탁
  let us = null; // 이 요청 안에서만 나눠 씀
  const viaUs = () => (us ||= usHub(env).ghHead());
  // 비공개 번호는 실패해도 전체를 망치지 않음(있던 번호를 10분까지 씀)
  const needP = mdOn(env) && !(lastP && now - lastP.at < PRIV_FRESH);
  const priv = needP ? privHead(env).catch(async (e) => (await viaUs()).p || Promise.reject(e)).then((s) => { lastP = { s, at: Date.now() }; }).catch((e) => console.error("privHead", String(e && e.message || e))) : null;
  const [b] = await Promise.all([fromGit().catch(() => fromApi(env)).catch(async (e) => (await viaUs()).b || Promise.reject(e)), priv]);
  last = mdOn(env) ? withP({ b, at: Date.now() }) : { b, at: Date.now() };
  await caches.default.put(HEAD_KEY, new Response(JSON.stringify(last), { headers: { "Cache-Control": "public, max-age=600" } })).catch(() => {});
  return last;
}

async function head(env, ctx) {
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
  if (last && now - busyAt < BUSY_MS && now - last.at < REUSE_MS) return { ...(mdOn(env) ? withP(last) : last), cached: true };
  busyAt = now;
  const work = ask(env, now).finally(() => { if (busyAt === now) busyAt = 0; });
  ctx?.waitUntil?.(work.catch(() => {})); // 물은 방문자가 끊겨도 끝까지 받아 다음 사람이 씀
  try {
    return await work;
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
    const { pathname } = new URL(req.url);
    if (pathname.startsWith("/v1/tick/")) return tickRoute(req, env, pathname); // 잠긴 칸: 허용 머리글이 달라 OPTIONS 도 거기서 답함
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    noteVisit(req, env, ctx, pathname === "/v1/head"); // 컨트롤타워 '지금 접속'·'오늘 중계 요청'(기다리지 않음)
    if (pathname.startsWith("/v1/push/")) return push(req, env, pathname);
    if (req.method !== "GET" && req.method !== "HEAD") return json({ error: "method" }, 405);
    if (pathname.startsWith("/v1/md/") || pathname.startsWith("/v1/ls/")) return mdServe(req, env, pathname, cors);
    if (pathname === "/v1/health" || pathname === "/") return new Response("ok", { headers: { ...cors, "Cache-Control": "no-store" } });
    if (pathname === "/v1/status") return statusRoute(req, env, () => head(env, ctx), json);
    if (pathname === "/v1/head") {
      try {
        const h = await head(env, ctx);
        return json({ b: h.b, ...(h.p && mdOn(env) ? { p: h.p } : {}), at: h.at, age: Date.now() - h.at, ...(h.stale ? { stale: true } : {}) });
      } catch (e) {
        return json({ error: String(e && e.message || e) }, 502, 0);
      }
    }
    return json({ error: "not found" }, 404, 60);
  },
  // 컨트롤타워: wrangler.toml [triggers] crons(5분마다)
  async scheduled(event, env, ctx) {
    ctx.waitUntil(scheduledWatch(env, () => head(env, ctx)));
  },
};
