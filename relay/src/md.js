/* 시세 원자료 비공개 중계(12-20, 시세 재배포 위험 줄이기)
 *
 * 왜: 1분 시세 원자료(현재가·등락률·KRX+NXT 대금)가 공개 저장소 movers-data 브랜치에 있어 누구나 통째로 받을 수 있었음.
 *     → 수집기가 비공개 저장소(DATA_REPO, 브랜치 movers-data)에도 같이 올리고, 화면은 이 중계 서버를 거쳐서만 받음.
 *
 * 주소(GET):
 *   /v1/md/<sha>/<경로>   → 비공개 저장소 그 번호(sha) 시점의 파일 하나(화면에 필요한 경로만, 아래 ALLOW)
 *   /v1/ls/<sha>/<폴더>   → 그 시점 폴더 안 파일 이름 목록 [이름, …] (radar·race 날짜 목록용)
 *   최신 번호는 /v1/head 의 p["movers-data"] (MD_SERVE=1 이고 DATA_TOKEN 이 있을 때만 들어감)
 *
 * 지키는 것:
 *   · donsan.kr 화면·앱(Origin)에서 온 요청만 답함. 다른 사이트·주소창·스크립트(Origin 없음)는 403
 *     (Origin 은 마음먹으면 꾸밀 수 있어 "완전 차단"은 아님. 진짜 보호는 원자료가 공개 저장소에 없다는 것)
 *   · 화면이 쓰는 경로만(장중·장마감 최신본, 테마 표). backtest·genius·warn·tgflow 같은 개인 분석·기록은 안 내줌
 *   · 파일은 raw 주소(번호 고정, REST 한도 안 씀), 폴더 목록만 contents API 5분에 1번(12-21 한도 소진 사고 뒤)
 *
 * 설정: wrangler.toml [vars] DATA_REPO, MD_SERVE(1=켬, 0=끔·스위치) / Worker 시크릿 DATA_TOKEN(비공개 저장소 Contents 읽기)
 *   MD_SERVE 는 .github/workflows/mdsync.yml 이 동기화 뒤 켬(on)·끔(off) — 끄면 화면은 예전 공개 브랜치로 자동 복귀
 */

const ORIGINS = /^https:\/\/(www\.)?donsan\.kr$|^https:\/\/donsan-4\.github\.io$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
// 화면이 받는 경로만(app.js·radar*·race*·invest.js·usnote.js 기준). 새 화면 파일이 생기면 여기에 추가
// tgread/ = 서버가 암호화해 올린 남의 텔방 글(개인키 없으면 못 읽음) + 인포스탁 수집 상태 — 예약 작업(tools/mdget.sh·tgread/pull.py)용(12-20)
const ALLOW = /^(intraday\/[A-Za-z0-9._-]+\.json|movers\/[A-Za-z0-9._-]+\.json|themes-auto\.json|themes-hist\.json|tgread\/[A-Za-z0-9._-]+\.(enc|json))$/;
const LS_ALLOW = new Set(["intraday", "movers"]);
const sha40 = (s) => /^[0-9a-f]{40}$/.test(s || "");

export const mdOn = (env) => env.MD_SERVE === "1" && !!env.DATA_TOKEN && !!env.DATA_REPO;
export const okOrigin = (req) => ORIGINS.test(req.headers.get("Origin") || "");

// GitHub 가 답을 안 주고 매달려 있으면 끊고 다음 길로(화면은 3초 기다림)
export const GH_MS = 2000;
// 12-22: 우리 방문자가 붙는 도쿄에서 GitHub 가 막힐 때 대신 물어볼 미국 동부 조각(Durable Object, 위치는 처음 만들 때 정해짐)
export const usHub = (env) => env.WATCH.get(env.WATCH.idFromName("gh-us"), { locationHint: "enam" });

const gh = (env) => ({ "User-Agent": "donsan-relay", Authorization: `Bearer ${env.DATA_TOKEN}`, "X-GitHub-Api-Version": "2022-11-28" });

// 비공개 저장소 movers-data 최신 번호
//  12-21: github.com info/refs 가 Cloudflare 에서 가끔 429(같은 IP 를 여러 사이트가 같이 씀) → /v1/head 3번 중 1번 번호 빠짐
//  · 지역 서버(colo) 안 조각들이 12초 동안 한 번 받은 번호를 같이 씀(Cache API) → GitHub 에 묻는 횟수 줄임
//  · info/refs 가 안 되면 REST(git/ref, 1번 = 한도 1) 로 한 번 더
const P_KEY = new Request("https://md.cache/privhead");
const P_TTL = 12000;
async function fromRefs(env) {
  const r = await fetch(`https://github.com/${env.DATA_REPO}.git/info/refs?service=git-upload-pack`, {
    headers: { "User-Agent": "donsan-relay", "Git-Protocol": "version=1", Authorization: "Basic " + btoa(`x-access-token:${env.DATA_TOKEN}`) }, signal: AbortSignal.timeout(GH_MS),
  });
  if (!r.ok) throw new Error(`priv git ${r.status}`);
  const m = /([0-9a-f]{40}) refs\/heads\/movers-data(?=[\s\0])/.exec(await r.text());
  if (!m) throw new Error("priv: movers-data 없음");
  return m[1];
}
async function fromRest(env) {
  const r = await fetch(`https://api.github.com/repos/${env.DATA_REPO}/git/ref/heads/movers-data`, { headers: { ...gh(env), Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(GH_MS) });
  if (!r.ok) throw new Error(`priv api ${r.status}`);
  const s = (await r.json())?.object?.sha;
  if (!sha40(s)) throw new Error("priv api: 번호 없음");
  return s;
}
export async function privHead(env) {
  try {
    const c = await caches.default.match(P_KEY);
    if (c) { const j = await c.json(); if (j && sha40(j.s) && Date.now() - j.at < P_TTL) return j.s; }
  } catch {}
  const s = await fromRefs(env).catch(() => fromRest(env));
  caches.default.put(P_KEY, new Response(JSON.stringify({ s, at: Date.now() }), { headers: { "Cache-Control": "public, max-age=60" } })).catch(() => {});
  return s;
}

// 12-21: GitHub REST 한도(토큰 시간당 5,000) 소진 사고 → 번호(sha)마다 tree·blob API 부르던 것을 없앰
//  · 파일 = raw.githubusercontent.com/<저장소>/<sha>/<경로> (토큰, REST 한도와 무관, 번호 고정이라 내용 안 바뀜 → 영구 캐시)
//  · 폴더 목록 = contents API 1번을 5분 캐시(날짜 목록용이라 번호와 상관없이 5분이면 충분)
export async function rawDirect(env, sha, p) {
  const r = await fetch(`https://raw.githubusercontent.com/${env.DATA_REPO}/${sha}/${p}`, { headers: { "User-Agent": "donsan-relay", Authorization: `token ${env.DATA_TOKEN}` }, signal: AbortSignal.timeout(4000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`raw ${r.status}`);
  return r.arrayBuffer();
}
async function rawFile(env, sha, p) {
  const key = new Request(`https://md.cache/raw/${sha}/${p}`);
  const c = await caches.default.match(key);
  if (c) return c.arrayBuffer();
  const buf = await rawDirect(env, sha, p).catch((e) => { console.error("raw", String(e && e.message || e)); return usHub(env).ghRaw(sha, p); });
  if (buf == null) return null;
  await caches.default.put(key, new Response(buf, { headers: { "Cache-Control": "public, max-age=86400" } }));
  return buf;
}

const lsMem = new Map();
async function listDir(env, dir) {
  const slot = Math.floor(Date.now() / 300000);
  const mem = lsMem.get(dir);
  if (mem && mem.slot === slot) return mem.names;
  const key = new Request(`https://md.cache/ls/${dir}/${slot}`);
  const c = await caches.default.match(key);
  let names;
  if (c) names = await c.json();
  else {
    const r = await fetch(`https://api.github.com/repos/${env.DATA_REPO}/contents/${dir}?ref=movers-data`, { headers: { ...gh(env), Accept: "application/vnd.github+json" } });
    if (!r.ok) { if (mem) return mem.names; throw new Error(`ls ${r.status}`); }
    names = (await r.json()).filter((x) => x.type === "file").map((x) => x.name).sort();
    await caches.default.put(key, new Response(JSON.stringify(names), { headers: { "Cache-Control": "public, max-age=300" } }));
  }
  lsMem.set(dir, { slot, names });
  return names;
}

// 컨트롤타워용: 화면이 시세 받는 길(최신 번호 → 파일 하나)을 그대로 한 번 걸어 봄(12-21 비공개 403 을 못 잡았던 것)
export async function mdProbe(env, path = "intraday/kw-flow.json") {
  const sha = await privHead(env);
  const buf = await rawFile(env, sha, path);
  return { sha, ok: buf != null, bytes: buf ? buf.byteLength : 0 };
}

// /v1/md/<sha>/<경로>, /v1/ls/<sha>/<폴더>
export async function mdServe(req, env, pathname, cors) {
  const origin = req.headers.get("Origin") || "";
  const h = { ...cors, "Access-Control-Allow-Origin": ORIGINS.test(origin) ? origin : "https://donsan.kr", Vary: "Origin" };
  const err = (status, msg) => new Response(JSON.stringify({ error: msg }), { status, headers: { ...h, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
  if (!mdOn(env)) return err(404, "md off");
  if (!ORIGINS.test(origin)) return err(403, "origin");
  const m = /^\/v1\/(md|ls)\/([0-9a-f]{40})\/(.+)$/.exec(pathname);
  if (!m || !sha40(m[2])) return err(400, "path");
  const [, kind, sha, rest] = m;
  const p = decodeURIComponent(rest);
  try {
    if (kind === "ls") {
      if (!LS_ALLOW.has(p)) return err(403, "dir");
      const names = await listDir(env, p);
      return new Response(JSON.stringify(names), { headers: { ...h, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=300" } });
    }
    if (!ALLOW.test(p)) return err(403, "path");
    const buf = await rawFile(env, sha, p);
    if (buf == null) return err(404, "not found");
    // 주소에 번호(sha)가 들어 있어 내용이 안 바뀜 → 브라우저가 오래 들고 있어도 됨
    return new Response(buf, { headers: { ...h, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=3600, immutable" } });
  } catch (e) {
    return err(502, String(e && e.message || e));
  }
}
