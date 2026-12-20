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
 *   · GitHub 호출은 번호(sha)마다 목록 1번 + 바뀐 파일만(파일 내용 번호 blob sha 로 영구 캐시) → GitHub 한도 걱정 적음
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

const gh = (env) => ({ "User-Agent": "donsan-relay", Authorization: `Bearer ${env.DATA_TOKEN}`, "X-GitHub-Api-Version": "2022-11-28" });

// GitHub 이 거절할 때 이유(message)까지 붙임 — 12-21 "tree 403" 만으론 한도인지 권한인지 몰랐음
async function ghErr(label, r) {
  let m = "";
  try { m = ((await r.json()).message || "").slice(0, 80); } catch {}
  return new Error(`${label} ${r.status}${m ? `: ${m}` : ""}`);
}

// 비공개 저장소 movers-data 최신 번호 — git 기본 주소(info/refs, REST 한도와 무관)
export async function privHead(env) {
  const r = await fetch(`https://github.com/${env.DATA_REPO}.git/info/refs?service=git-upload-pack`, {
    headers: { "User-Agent": "donsan-relay", "Git-Protocol": "version=1", Authorization: "Basic " + btoa(`x-access-token:${env.DATA_TOKEN}`) },
  });
  if (!r.ok) throw new Error(`priv git ${r.status}`);
  const m = /([0-9a-f]{40}) refs\/heads\/movers-data(?=[\s\0])/.exec(await r.text());
  if (!m) throw new Error("priv: movers-data 없음");
  return m[1];
}

// 번호(sha) → { 경로: blob sha } (재귀 목록 1번, 같은 번호는 영구 캐시)
const trees = new Map();
async function tree(env, sha) {
  if (trees.has(sha)) return trees.get(sha);
  const key = new Request(`https://md.cache/tree/${sha}`);
  const c = await caches.default.match(key);
  let map;
  if (c) map = await c.json();
  else {
    const r = await fetch(`https://api.github.com/repos/${env.DATA_REPO}/git/trees/${sha}?recursive=1`, { headers: { ...gh(env), Accept: "application/vnd.github+json" } });
    if (!r.ok) throw await ghErr("tree", r);
    const j = await r.json();
    map = {};
    for (const t of j.tree || []) if (t.type === "blob" && (ALLOW.test(t.path) || LS_ALLOW.has(t.path.split("/")[0]))) map[t.path] = t.sha;
    await caches.default.put(key, new Response(JSON.stringify(map), { headers: { "Cache-Control": "public, max-age=86400" } }));
  }
  trees.set(sha, map);
  if (trees.size > 50) trees.delete(trees.keys().next().value);
  return map;
}

async function blob(env, bsha) {
  const key = new Request(`https://md.cache/blob/${bsha}`);
  const c = await caches.default.match(key);
  if (c) return c.arrayBuffer();
  const r = await fetch(`https://api.github.com/repos/${env.DATA_REPO}/git/blobs/${bsha}`, { headers: { ...gh(env), Accept: "application/vnd.github.raw" } });
  if (!r.ok) throw await ghErr("blob", r);
  const buf = await r.arrayBuffer();
  await caches.default.put(key, new Response(buf, { headers: { "Cache-Control": "public, max-age=604800" } }));
  return buf;
}

// 컨트롤타워용: 화면이 시세 받는 길(최신 번호 → 파일 목록 → 파일 하나)을 그대로 한 번 걸어 봄
export async function mdProbe(env, path = "intraday/kw-flow.json") {
  const sha = await privHead(env);
  const map = await tree(env, sha);
  if (!map[path]) return { sha, n: Object.keys(map).length, ok: false };
  await blob(env, map[path]);
  return { sha, n: Object.keys(map).length, ok: true };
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
    const t = await tree(env, sha);
    if (kind === "ls") {
      if (!LS_ALLOW.has(p)) return err(403, "dir");
      const names = Object.keys(t).filter((k) => k.startsWith(p + "/") && !k.slice(p.length + 1).includes("/")).map((k) => k.slice(p.length + 1)).sort();
      return new Response(JSON.stringify(names), { headers: { ...h, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=300" } });
    }
    if (!ALLOW.test(p)) return err(403, "path");
    if (!t[p]) return err(404, "not found");
    const buf = await blob(env, t[p]);
    // 주소에 번호(sha)가 들어 있어 내용이 안 바뀜 → 브라우저가 오래 들고 있어도 됨
    return new Response(buf, { headers: { ...h, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=3600, immutable" } });
  } catch (e) {
    return err(502, String(e && e.message || e));
  }
}
