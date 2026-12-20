/* 실시간 자료 받기 공용(12-09, 중계 서버) — app.js·radar-live.js·radar-page.js·disclosure.js 가 같이 씀. app.js 보다 먼저 불러야 함.
 *
 * 자료(movers-data·disclosure-data 등 *-data 브랜치)는 Actions 가 매분 올림. 받는 순서:
 *   ① 중계 서버(Cloudflare Workers, 저장소 relay/)에 "브랜치별 최신 번호(sha)"를 물음 — 방문자가 아무리 많아도 GitHub 한도와 무관
 *   ② 안 되면(주소 비어 있음·3초 넘김·오류) 2분 동안 중계 서버 건너뛰고 GitHub API 로 직접(IP당 시간 60번, 12-09 PR 414 방식)
 *   ③ 그것도 한도면 브랜치 raw 주소(GitHub 가 최대 5분 묵힘)
 *   번호를 알면 파일은 raw/<sha>/경로 고정 주소 = 올라오자마자 최신, 한도 없음.
 * 12-20 시세 원자료 비공개: 중계 서버가 p["movers-data"](비공개 저장소 번호)를 주면 movers-data 파일은 중계 서버(/v1/md/<sha>/경로)에서 받음.
 *   중계가 안 되면(꺼짐·오류) 예전처럼 공개 브랜치로 — 공개 브랜치에 더는 안 올리게 되면(tools/md-config.json public=false) 이 폴백도 뺌.
 */
(() => {
  // 중계 서버 주소. 비워 두면 ②부터(예전 방식). api.donsan.kr 로 옮기면 여기만 바꾸면 됨.
  const RELAY = window.DS_RELAY || "";
  const REPO = "donsan-4/stock-calendar";
  const RAW = `https://raw.githubusercontent.com/${REPO}/`;
  const KEEP = 20000; // 번호 재사용 시간(화면이 :32·:33초에 연달아 물어도 한 번만)
  const sha = {}; // 브랜치 → { s, at, p(비공개 번호면 true) }
  let relayP = null, relayOff = 0, apiOff = 0;
  const apiP = {};
  const ok40 = (t) => /^[0-9a-f]{40}$/.test(t || "");
  const timeout = (ms) => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; };
  const put = (b, s, p) => { if (ok40(s)) sha[b] = { s, at: Date.now(), ...(p ? { p: 1 } : {}) }; };

  const askRelay = () => {
    if (!RELAY || Date.now() < relayOff) return Promise.resolve(false);
    return relayP || (relayP = fetch(`${RELAY}/v1/head`, { cache: "no-store", signal: timeout(3000) })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j) => { if (!j || !j.b || !ok40(j.b["movers-data"])) throw 0; Object.keys(j.b).forEach((b) => put(b, j.b[b])); Object.keys(j.p || {}).forEach((b) => put(b, j.p[b], 1)); window.dsRelayOk = Date.now(); return true; })
      .catch(() => { relayOff = Date.now() + 120000; return false; })
      .finally(() => { relayP = null; }));
  };
  const askApi = (b) => {
    if (Date.now() < apiOff) return Promise.resolve(null);
    return apiP[b] || (apiP[b] = fetch(`https://api.github.com/repos/${REPO}/commits/${b}`, { headers: { Accept: "application/vnd.github.sha" }, cache: "no-cache" })
      .then((r) => { if (r.status === 403 || r.status === 429) apiOff = (+r.headers.get("x-ratelimit-reset") || 0) * 1000 || Date.now() + 600000; return r.ok ? r.text() : null; })
      .then((t) => { t = (t || "").trim(); put(b, t); return ok40(t) ? t : null; })
      .catch(() => null).finally(() => { apiP[b] = null; }));
  };
  const fresh = (b) => (sha[b] && Date.now() - sha[b].at < KEEP ? sha[b].s : null);

  // 브랜치 최신 번호(없으면 null)
  window.dsHead = (b = "movers-data") => {
    const f = fresh(b);
    if (f) return Promise.resolve(f);
    return askRelay().then(() => fresh(b) || askApi(b));
  };
  // 파일 받기: 비공개 번호면 중계 서버 → 공개 번호면 raw 고정 주소 → 안 되면 공개 브랜치 raw
  const pub = (b, path) => fetch(`${RAW}${b}/${path}?t=${Math.floor(Date.now() / 60000)}`, { cache: "no-cache" }).then((r) => (r.ok ? r : Promise.reject(r.status)));
  window.dsFile = (b, path, asText) => window.dsHead(b)
    .then((s) => (!s ? Promise.reject(0) : sha[b]?.p && sha[b].s === s ? fetch(`${RELAY}/v1/md/${s}/${path}`, { signal: timeout(8000) }) : fetch(`${RAW}${s}/${path}`)))
    .then((r) => (r.ok ? r : Promise.reject(r.status)))
    // 12-20 성능 테스트: 파일이 없다는 답(404, 휴장일·장 전 '오늘' 파일 등)이면 공개 브랜치로 또 묻지 않음(헛요청 2번 → 1번)
    .catch((e) => (e === 404 ? Promise.reject(404) : pub(b, path)))
    .then((r) => (asText ? r.text() : r.json()));
  // 폴더 안 파일 이름 목록(movers-data 만, 예: "intraday") → [이름, …]. 비공개 번호면 중계 서버, 아니면 GitHub API(공개)
  window.dsList = (dir, b = "movers-data") => window.dsHead(b)
    .then((s) => (s && sha[b]?.p && sha[b].s === s ? fetch(`${RELAY}/v1/ls/${s}/${dir}`, { signal: timeout(8000) }).then((r) => (r.ok ? r.json() : Promise.reject(r.status))) : Promise.reject(0)))
    .catch(() => fetch(`https://api.github.com/repos/${REPO}/contents/${dir}?ref=${b}`).then((r) => (r.ok ? r.json() : [])).then((a) => (Array.isArray(a) ? a.map((x) => x.name) : [])))
    .catch(() => []);
  // 예전 이름(app.js·radar-live.js 호출 모양 그대로)
  window.dsMoversSha = () => window.dsHead("movers-data");
  window.dsMovers = (path, asText) => window.dsFile("movers-data", path, asText);
})();
