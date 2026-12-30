/* 돈산 컨트롤타워(관리자 점검) — 12-20 사용자 "하나하나 다 눌러보는 게 맞나? 관리자센터가 있어야", "대분류·중분류·소분류로 크게도 작게도"
 *
 * 무엇: 5분마다(Cloudflare 예약 실행, wrangler.toml [triggers]) 사이트·서버·자동 작업·자료 갱신·비용·만료를 점검해
 *       항목마다 초록(ok)·노랑(warn)·빨강(bad)·회색(off=쉬는 시간/할 일 아님)을 매기고 결과를 Watch(Durable Object)에 보관.
 *       빨강이 2번 연속(약 10분) 이어지면 사장님 텔레그램 DM 으로 알림, 초록으로 돌아오면 '복구' 알림. 같은 빨강은 6시간에 한 번만 다시 알림.
 * 왜 여기(Cloudflare)서: 감시받는 쪽(GitHub Actions 이어달리기·AWS 키움 서버)과 다른 곳에서 봐야 그쪽이 통째로 멈춰도 알 수 있음.
 *
 * 주소: GET /v1/status          → 마지막 점검 결과(대·중·소 나무) + 최근 사건
 *       GET /v1/status?fresh=1  → 지금 다시 점검(전체에서 60초에 한 번만, 아니면 마지막 결과)
 * 화면: donsan.kr/admin.html (admin.js)
 * 시크릿: TELEGRAM_BOT_TOKEN(relay.yml 이 GitHub 시크릿에서 옮겨 넣음), 받는 사람 [vars] ADMIN_CHAT. GitHub 읽기는 GH_TOKEN 또는 DATA_TOKEN(시간 5천 번)
 * 요금제: 12-21 Cloudflare Workers Paid(월 $5)로 바꿈 → 한 번 실행 바깥 요청 한도 50 → 10,000(무료 때 12-21 이 한도에 걸려 아무 칸이나 빨강 났음).
 *   하루 10만 요청 한도도 없어지고 월 1,000만 요청 포함(넘으면 100만 번당 $0.30). 돈 금액은 화면에 안 내고 %만.
 *
 * 항목 고치는 법: 아래 TREE 에 소분류 하나 = { id, name, run(c) } 추가. run 은 { lv, v, fix?, u? } 를 돌려줌(v = 지금 상태 한 줄, fix = 빨강·노랑일 때 할 일, u = 바로 가기 링크)
 */
import { DurableObject } from "cloudflare:workers";
import { mdOn, mdProbe, privHead, rawDirect } from "./md.js";
import { fromGit, fromApi } from "./gh.js";

const REPO = "donsan-4/stock-calendar";
const RAW = `https://raw.githubusercontent.com/${REPO}`;
const ACT = `https://github.com/${REPO}/actions/workflows`;
const SITE = "https://donsan.kr";
const ADMIN_URL = `${SITE}/admin.html`;
const STREAK = 2; // 빨강이 몇 번 연속이면 알림(5분 간격 → 약 10분)
const RESEND = 6 * 3600e3; // 같은 빨강 다시 알림 간격

// ── 한국 시각 ──
export function kst(ms = Date.now()) {
  const d = new Date(ms + 9 * 3600e3);
  return { day: d.toISOString().slice(0, 10), dow: d.getUTCDay(), m: d.getUTCHours() * 60 + d.getUTCMinutes() };
}
const hm = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
const inWin = (k, a, b) => k.m >= hm(a) && k.m <= hm(b);
const dayOf = (ms) => kst(ms).day;
export function ago(ms, now = Date.now()) {
  if (!ms) return "기록 없음";
  const s = Math.max(0, now - ms) / 1000;
  if (s < 90) return "방금";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}시간${m % 60 ? ` ${m % 60}분` : ""} 전`;
  return `${Math.floor(h / 24)}일 전`;
}
const ymd = (s) => s.slice(5).replace("-", ".");

// ── 바깥 요청(한 번 점검 안에서 같은 주소는 한 번만) ──
function ctxOf(env, now = Date.now()) {
  const tok = env.GH_TOKEN || env.DATA_TOKEN;
  const memo = new Map();
  const once = (key, fn) => { if (!memo.has(key)) memo.set(key, fn()); return memo.get(key); };
  // 12-20: 시세 원자료(movers-data)는 비공개 중계가 켜져 있으면 비공개 저장소를 봄(화면이 보는 곳과 같게)
  const priv = mdOn(env);
  const gh = (path, p = false) => once(`gh:${p}:` + path, async () => {
    const h = { "User-Agent": "donsan-watch", Accept: "application/vnd.github+json" };
    const t = p ? env.DATA_TOKEN : tok;
    if (t) h.Authorization = `Bearer ${t}`;
    const r = await fetch(`https://api.github.com/repos/${p ? env.DATA_REPO : REPO}/${path}`, { headers: h });
    if (!r.ok) { let m = ""; try { m = ((await r.json()).message || "").slice(0, 60); } catch {} throw new Error(`GitHub ${r.status}${m ? `: ${m}` : ""}`); }
    return r.json();
  });
  const raw = (branch, path) => once(`raw:${branch}:${path}`, async () => {
    const r = priv && branch === "movers-data"
      ? await fetch(`https://api.github.com/repos/${env.DATA_REPO}/contents/${path}?ref=${branch}`, { headers: { "User-Agent": "donsan-watch", Accept: "application/vnd.github.raw", Authorization: `Bearer ${env.DATA_TOKEN}` } })
      : await fetch(`${RAW}/${branch}/${path}?t=${Math.floor(now / 60e3)}`, { headers: { "User-Agent": "donsan-watch" } });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`raw ${r.status}`);
    return r.text();
  });
  // 브랜치 안 파일(또는 브랜치 전체)이 마지막으로 바뀐 시각(ms). 없으면 0
  const changed = async (branch, path = "") => {
    const q = `commits?sha=${branch}&per_page=1${path ? `&path=${encodeURIComponent(path)}` : ""}`;
    // 12-23: 재료 장부·반응 기록은 비공개로 옮기면(그 브랜치가 생기면) 비공개를 봄. 옮기기 전엔 404 → 공개
    const log = priv && (branch === "ledger-data" || branch === "reaction-log");
    const j = log ? await gh(q, true).catch((e) => { if (/^GitHub 404/.test(e.message)) return gh(q); throw e; }) : await gh(q, priv && branch === "movers-data");
    return j[0] ? Date.parse(j[0].commit.committer.date) : 0;
  };
  const runs = (wf) => gh(`actions/workflows/${wf}/runs?per_page=10`).then((j) => j.workflow_runs || []);
  const k = kst(now);
  // 휴장: 한투 수집기가 장 안 여는 날 kis-pre.json 에 {date:오늘, open:false} 를 적음
  const holiday = () => once("holiday", async () => {
    try { const t = await raw("movers-data", "intraday/kis-pre.json"); const j = t && JSON.parse(t); return !!(j && j.date === k.day && j.open === false); } catch { return false; }
  });
  return { env, now, k, gh, raw, changed, runs, holiday, tok };
}
const weekday = (k) => k.dow >= 1 && k.dow <= 5;
async function krOpen(c) { return weekday(c.k) && !(await c.holiday()); }

// 조회순위는 시간대마다 수집기가 쓰는 파일이 다름 → 그 시각 파일을 봄(12-21 평일 아침 거짓 빨간불)
//  키움(donsan_intraday.py): 장전 kw-pre · 장중 latest(조회순위 포함) · 20시 뒤 kw-view
//  한투(kis.yml): 장전 kis-view · 장중 kis-latest(조회순위 포함, vsnap 안 돎) · 15:50 뒤 kis-view
const KW_VIEW = [["07:35", "08:58", "intraday/kw-pre.json", "장전"], ["09:03", "19:58", "intraday/latest.json", "장중"], ["20:05", "23:55", "intraday/kw-view.json", "20시 뒤"]];
const KIS_VIEW = [["07:35", "08:53", "intraday/kis-view.json", "장전"], ["09:03", "15:30", "intraday/kis-latest.json", "장중"], ["15:55", "19:58", "intraday/kis-view.json", "장후"]];
const bySlot = (segs, ok, warn, fix, u) => async (c) => {
  const seg = segs.find(([a, b]) => inWin(c.k, a, b));
  const [a, b, path, label] = seg || segs[segs.length - 1];
  const r = await fresh({ branch: "movers-data", path, ok, warn, win: seg ? kw(a, b) : null, fix, u })(c);
  if (!seg) return { lv: "off", v: `쉬는 시간 · ${r.v}` };
  return { ...r, v: r.lv === "off" ? r.v : `${label} · ${r.v}` };
};
const kwView = (c) => bySlot(KW_VIEW, 4, 10, SERVER_FIX, LIGHTSAIL)(c);
const kisView = (c) => bySlot(KIS_VIEW, 5, 12, "Actions → 한투 장중 수집 확인", `${ACT}/kis.yml`)(c);

// ── 항목 만드는 틀 ──
// 자료 신선도: 활동 시간(win) 안에서 ok분·warn분 넘으면 노랑·빨강. 활동 시간 밖이면 회색 + 마지막 시각
function fresh({ branch, path, ok, warn, win, fix, u }) {
  return async (c) => {
    const t = await c.changed(branch, path);
    const on = win ? await win(c) : true;
    const v = `마지막 갱신 ${ago(t, c.now)}`;
    if (!on) return { lv: "off", v: `쉬는 시간 · ${v}` };
    const age = (c.now - t) / 60e3;
    if (age <= ok) return { lv: "ok", v };
    return { lv: age <= warn ? "warn" : "bad", v: `${v} (기준 ${ok}분)`, fix, u };
  };
}
// 하루 한 번 생기는 것: after 지나면 노랑, late 지나면 빨강, 그 전엔 회색
function daily({ branch, path, after, late, days, fix, u, fileOfDay }) {
  return async (c) => {
    const p = fileOfDay ? fileOfDay(c.k.day) : path;
    let t = await c.changed(branch, p);
    const today = t && dayOf(t) === c.k.day;
    const act = await days(c);
    if (today) return { lv: "ok", v: `오늘 ${ago(t, c.now)} 생김` };
    if (fileOfDay) t = await c.changed(branch, fileOfDay("").replace(/\/[^/]*$/, "")); // 오늘 파일이 없으면 폴더 마지막 시각
    if (!act) return { lv: "off", v: `오늘은 없는 날 · 마지막 ${t ? ago(t, c.now) : "없음"}` };
    if (c.k.m < hm(after)) return { lv: "off", v: `${after} 뒤 생김 · 마지막 ${t ? ago(t, c.now) : "없음"}` };
    return { lv: c.k.m < hm(late) ? "warn" : "bad", v: `오늘 것 아직 없음 (보통 ${after}까지)`, fix, u };
  };
}
const ACTIVE = ["in_progress", "queued", "pending", "waiting", "requested"];
// 이어달리기 워크플로: 맨 위 실행이 돌고 있거나 막 끝났으면 살아 있음
function chain(wf, gapMin = 15) {
  return async (c) => {
    const all = await c.runs(wf);
    // 한 번짜리 수동 실행(kis.yml run-name '(한 번: …)')은 빼고 이어달리기만 봄. 안 빼면 거짓 '끊김'이 뜨거나, 진짜 끊겼는데 한 번짜리가 돌아 초록으로 가려짐
    const relay = all.filter((x) => !/\(한 번: /.test(x.display_title || ""));
    const rs = relay.length ? relay : all;
    const u = `${ACT}/${wf}`;
    if (!rs.length) return { lv: "bad", v: "실행 기록 없음", fix: "Actions에서 Run workflow", u };
    // 한 번짜리 수동 실행(kis.yml radarnews 등)이 이어달리기보다 나중에 끝나 있으면 rs[0]만 봐선 '끊김'으로 잘못 뜸(12-23) → 도는 실행이 있으면 그걸 봄
    const r = rs.find((x) => ACTIVE.includes(x.status)) || rs[0];
    if (ACTIVE.includes(r.status)) {
      const run = (c.now - Date.parse(r.run_started_at || r.created_at)) / 60e3;
      if (run > 6 * 60 + 15) return { lv: "bad", v: `${Math.round(run / 60)}시간째 안 끝남(멈춘 듯)`, fix: "Actions에서 이 실행 Cancel 뒤 Run workflow", u };
      return { lv: "ok", v: `도는 중 (${ago(Date.parse(r.created_at), c.now).replace(" 전", "")}째)` };
    }
    const end = Date.parse(r.updated_at);
    const gap = (c.now - end) / 60e3;
    if (gap <= gapMin) return { lv: "ok", v: `다음 실행 넘기는 중 (${ago(end, c.now)} 끝남)` };
    return { lv: "bad", v: `이어달리기 끊김 · ${ago(end, c.now)} ${r.conclusion === "failure" ? "실패" : "끝남"}`, fix: "Actions에서 이 워크플로 Run workflow 누르면 다시 이어짐", u };
  };
}
// 시험 워크플로: main 에 머지된 뒤 돈 마지막 실행 결과(한 번의 조회로 셋 다 봄)
function testRun(wf) {
  return async (c) => {
    const j = await c.gh("actions/runs?branch=main&event=push&per_page=40");
    const u = `${ACT}/${wf}`;
    const r = (j.workflow_runs || []).find((x) => (x.path || "").endsWith("/" + wf));
    if (!r) return { lv: "off", v: "아직 기록 없음 (다음 머지부터)", u };
    const t = Date.parse(r.created_at);
    if (r.status !== "completed") return { lv: "ok", v: `도는 중 (${ago(t, c.now)} 머지분)` };
    if (r.conclusion === "success") return { lv: "ok", v: `통과 · ${ago(t, c.now)} 머지분` };
    return { lv: "bad", v: `실패 · ${ago(t, c.now)} 머지분`, fix: "빨간 실행을 열어 깨진 시험 이름 확인 → Claude에게 고쳐 달라고", u: r.html_url || u };
  };
}
// 사이트 응답 속도
function page(path, { body = false } = {}) {
  return async (c) => {
    const t0 = Date.now();
    let r;
    try { r = await fetch(`${SITE}${path}${path.includes("?") ? "&" : "?"}w=${Math.floor(c.now / 60e3)}`, { headers: { "User-Agent": "donsan-watch" }, redirect: "follow" }); }
    catch (e) { return { lv: "bad", v: `접속 안 됨 (${String(e && e.message || e).slice(0, 40)})`, fix: "GitHub Pages 상태 확인", u: "https://www.githubstatus.com" }; }
    let size = 0;
    if (body) size = (await r.arrayBuffer()).byteLength; else r.body && r.body.cancel();
    const ms = Date.now() - t0;
    if (!r.ok) return { lv: "bad", v: `오류 ${r.status}`, fix: "최근 머지한 PR 확인", u: `https://github.com/${REPO}/commits/main` };
    const v = `${(ms / 1000).toFixed(2)}초${size ? ` · ${Math.round(size / 1024)}KB` : ""}`;
    return { lv: ms < 1500 ? "ok" : ms < 4000 ? "warn" : "bad", v, fix: ms >= 1500 ? "느림 — 잠깐 뒤에도 느리면 GitHub Pages·용량 확인" : undefined };
  };
}
// 만료일
function expiry(dateStr, what, u) {
  return async (c) => {
    const d = Math.ceil((Date.parse(dateStr + "T00:00:00+09:00") - c.now) / 86400e3);
    const v = `${dateStr.replace(/-/g, ".")} 만료 · D-${d}`;
    return d > 60 ? { lv: "ok", v } : { lv: d > 14 ? "warn" : "bad", v, fix: `${what} 갱신`, u };
  };
}

// ── 대·중·소 나무 ──
const usWorking = (c) => { const { dow, m } = c.k; return dow === 6 ? m < 600 : dow === 0 ? false : dow === 1 ? m >= 480 : true; };
const kw = (a, b) => async (c) => (await krOpen(c)) && inWin(c.k, a, b);
const SERVER_FIX = "키움 서버(AWS) 확인 — 노트북에서 ssh 접속 뒤 /opt/donsan/kiwoom 로그 보기";
const LIGHTSAIL = "https://lightsail.aws.amazon.com/ls/webapp/ap-northeast-2/instances";

export const TREE = [
  { id: "web", name: "화면·속도", desc: "사람들이 보는 화면이 뜨는지, 얼마나 빨리 뜨는지", mids: [
    { id: "site", name: "사이트(donsan.kr)", items: [
      { id: "home", name: "국장노트 첫 화면", run: page("/", { body: true }) },
      { id: "appjs", name: "화면 핵심 코드(app.js)", run: page("/app.js", { body: true }) },
      { id: "radar", name: "실시간 레이더", run: page("/radar.html") },
      { id: "disc", name: "주요 공시", run: page("/disclosure.html") },
      { id: "trend", name: "뉴스 관심도", run: page("/trend.html") },
      { id: "themes", name: "테마사전", run: page("/themes.html") },
      { id: "issues", name: "지금 이슈", run: page("/issues.html") },
    ] },
    { id: "users", name: "접속", items: [
      { id: "live", name: "지금 접속(최근 2분 안 기기)", run: async (c) => {
        const l = await hub(c.env).live(c.now);
        const at = l.peakAt ? new Date(l.peakAt + 9 * 3600e3).toISOString().slice(11, 16) : "";
        const best = (l.hist || []).reduce((b, x) => (!b || x.n > b.n ? x : b), null);
        const rec = best ? ` · 지난 최고 ${best.n}명(${best.day.slice(5).replace("-", ".")})` : "";
        return { lv: "ok", v: `${l.now}명 · 오늘 최고 ${l.peak || 0}명${at ? ` (${at})` : ""}${rec}${l.warm ? "" : " · 방금 세기 시작"}` };
      } },
    ] },
    { id: "quota", name: "요청량(유료 요금제)", items: [
      // 12-21 Workers Paid: 하루 한도 없음, 월 1,000만 포함 → 하루 33만 번이 넘는 속도면 포함량을 넘어 추가 요금(100만 번당 $0.30)
      { id: "reqs", name: "오늘 중계 요청(월 1,000만 포함, 하루 약 33만 꼴)", run: async (c) => {
        const l = await hub(c.env).live(c.now);
        const p = Math.round((l.reqs / 333000) * 100);
        const v = `약 ${l.reqs.toLocaleString()}번 · 하루 몫의 ${p}%`;
        return p < 100 ? { lv: "ok", v } : { lv: "warn", v, fix: "이 속도면 월 포함량(1,000만)을 넘어 100만 번당 $0.30 추가. 화면이 부르는 주기 확인", u: "https://dash.cloudflare.com" };
      } },
    ] },
    { id: "relay", name: "중계 서버(Cloudflare)", items: [
      { id: "head", name: "최신 자료 번호 나눠 주기", run: async (c) => {
        const t0 = Date.now(); const h = await c.head(); const ms = Date.now() - t0;
        if (!h || !h.b || !h.b["movers-data"]) return { lv: "bad", v: "답 없음", fix: "Actions → 중계 서버 배포 다시 실행", u: `${ACT}/relay.yml` };
        if (h.stale) return { lv: "warn", v: "GitHub 답이 늦어 옛 번호를 주는 중", fix: "보통 몇 분 안에 풀림" };
        return { lv: "ok", v: `정상${ms > 30 ? ` · ${(ms / 1000).toFixed(2)}초` : ""}` };
      } },
      // 12-21: 비공개 저장소를 GitHub 이 403 으로 막아 화면이 공개 쪽으로 몰래 넘어간 걸 못 잡았음 → 화면이 받는 길을 그대로 걸어 봄
      { id: "md", name: "비공개 시세 중계(화면 시세)", run: async (c) => {
        if (!mdOn(c.env)) return { lv: "off", v: "꺼짐 · 화면은 공개 저장소에서 받음" };
        const t0 = Date.now();
        try {
          const r = await mdProbe(c.env);
          if (!r.ok) return { lv: "warn", v: "수급 파일 없음", fix: "키움 서버가 비공개 저장소에 쓰는지 확인", u: LIGHTSAIL };
          const ms = Date.now() - t0;
          return { lv: "ok", v: `정상${ms > 500 ? ` · ${(ms / 1000).toFixed(1)}초` : ""}` };
        } catch (e) {
          // 12-21: GitHub git 주소가 가끔 429(잠깐 늦춰 달라)를 줌 → 한 번 걸리면 노랑(다음 1분에 보통 풀림, 화면은 직전 번호·공개 쪽으로 버팀)
          if (/ 429\b/.test(String(e.message || e))) return { lv: "warn", v: "GitHub가 잠깐 늦춤(429) · 보통 1분 안에 풀림", fix: "계속 노랑이면 비공개 최신 번호 묻는 횟수(/v1/head)를 줄일 것" };
          return { lv: "bad", v: `막힘 (${String(e.message || e).slice(0, 90)}) · 화면은 공개 쪽으로 넘어가 보임`, fix: "공개 업로드 끄기(public=false) 전에 꼭 풀 것. DATA_TOKEN 권한·만료 확인", u: "https://github.com/settings/personal-access-tokens" };
        }
      } },
      { id: "push", name: "푸시 알림 서버", run: async (c) => {
        if (!c.env.PUSH) return { lv: "off", v: "꺼져 있음" };
        const r = await c.env.PUSH.get(c.env.PUSH.idFromName("hub")).fetch(new Request("https://relay/v1/push/stats"));
        if (!r.ok) return { lv: "bad", v: `오류 ${r.status}`, fix: "Actions → 중계 서버 배포 다시 실행", u: `${ACT}/relay.yml` };
        const j = await r.json().catch(() => ({}));
        const n = Object.values(j.subs || {}).reduce((a, b) => a + (b && typeof b === "object" && +b.total || 0), 0);
        return { lv: "ok", v: `정상 · 구독 ${n}개 기기` };
      } },
    ] },
  ] },
  { id: "collect", name: "수집 서버", desc: "시세·순위·수급을 1분마다 받아 오는 서버", mids: [
    { id: "kiwoom", name: "키움 서버(AWS 서울)", items: [
      // 12-21: 서버(donsan_intraday.py)는 07:30~08:59 kw-pre.json, 08:59~20:00 latest.json(조회순위 포함), 20시 뒤 kw-view.json 에 씀.
      //  예전엔 latest·kw-view 를 07:35부터 봐서 평일 아침마다 "2일 전" 빨간불이 거짓으로 떴음 → 시간대마다 그때 쓰는 파일을 봄
      { id: "kw-amt", name: "장중 거래대금 1분 수집", run: fresh({ branch: "movers-data", path: "intraday/latest.json", ok: 4, warn: 10, win: kw("09:03", "19:58"), fix: SERVER_FIX, u: LIGHTSAIL }) },
      { id: "kw-view", name: "키움 조회순위", run: kwView },
      { id: "kw-flow", name: "투자자 수급(개인·외인·기관)", run: fresh({ branch: "movers-data", path: "intraday/kw-flow.json", ok: 4, warn: 10, win: kw("08:05", "19:58"), fix: SERVER_FIX, u: LIGHTSAIL }) },
      { id: "kw-movers", name: "장마감 상위 종목(15:50)", run: daily({ branch: "movers-data", path: "movers/latest.json", after: "16:20", late: "18:05", days: krOpen, fix: SERVER_FIX + " (17:50·21:50에 자동 재시도)", u: LIGHTSAIL }) },
      { id: "us-view", name: "미장 실시간 조회순위", run: fresh({ branch: "movers-data", path: "intraday/us-view.json", ok: 5, warn: 15, win: usWorking, fix: SERVER_FIX + " (미국 휴장일이면 정상)", u: LIGHTSAIL }) },
      { id: "tgread", name: "시황 텔방 새 글 읽기", run: fresh({ branch: "movers-data", path: "tgread", ok: 26 * 60, warn: 50 * 60, fix: SERVER_FIX + " (새 글이 없으면 안 올림)", u: LIGHTSAIL }) },
    ] },
    { id: "kis", name: "한투 수집(GitHub 서버)", items: [
      { id: "kis-amt", name: "한투 장중 거래대금", run: fresh({ branch: "movers-data", path: "intraday/kis-latest.json", ok: 5, warn: 12, win: kw("09:03", "15:30"), fix: "Actions → 한투 장중 수집 확인", u: `${ACT}/kis.yml` }) },
      { id: "kis-view", name: "한투 조회순위", run: kisView },
      { id: "kis-inv", name: "테마별 수급(하루 6번)", run: fresh({ branch: "movers-data", path: "intraday/inv-latest.json", ok: 120, warn: 180, win: kw("10:15", "15:30"), fix: "Actions → 한투 장중 수집 확인", u: `${ACT}/kis.yml` }) },
    ] },
  ] },
  { id: "test", name: "테스트(매일)", desc: "느린 폰 기준 속도·버벅임, 화면이 다 뜨는지, 사람 몰릴 때 버티는지", mids: [
    { id: "integ", name: "통합 테스트", items: [
      { id: "t-run", name: "오늘 테스트 실행", run: async (c) => {
        const j = await perfData(c);
        if (!j) return { lv: "warn", v: "결과 없음", fix: "Actions → 통합·성능 테스트 Run workflow", u: `${ACT}/perf.yml` };
        const h = (c.now - j.at) / 3600e3;
        return h < 30 ? { lv: "ok", v: `${ago(j.at, c.now)} 실행` } : { lv: "warn", v: `${ago(j.at, c.now)} 실행(하루 넘음)`, fix: "Actions → 통합·성능 테스트 Run workflow", u: `${ACT}/perf.yml` };
      } },
      { id: "t-integ", name: "화면 시나리오 다 통과하는지", run: async (c) => {
        const d = await perfData(c), p = d?.perf;
        // 시험이 중간에 멈추면 perf 가 비어 올라옴. 전엔 '꺼짐'으로만 떠서 사흘(12-28~30) 모름
        if (!p) return d ? { lv: "bad", v: "시험이 중간에 멈춤(화면이 안 눌리거나 안 뜸)", fix: "실행 기록에서 멈춘 곳 확인", u: d.run ? `https://github.com/${REPO}/actions/runs/${d.run}` : `${ACT}/perf.yml` } : { lv: "off", v: "결과 없음" };
        const bad = (p.results || []).filter((r) => !r.ok);
        const u = (await perfData(c)).run ? `https://github.com/${REPO}/actions/runs/${(await perfData(c)).run}` : `${ACT}/perf.yml`;
        return !bad.length ? { lv: "ok", v: `${(p.results || []).length}개 시나리오 통과` } : { lv: "bad", v: `실패: ${bad.map((r) => r.name + (r.checks || []).filter((x) => !x.ok).map((x) => `(${x.name})`).join("")).join(", ").slice(0, 160)}`, fix: "실행 기록에서 실패한 시나리오 확인", u };
      } },
      { id: "t-theme", name: "주도테마 묶음·기사 점검", run: async (c) => themeCheck((await perfData(c))?.perf) },
    ] },
    { id: "speed", name: "속도·버벅임(느린 폰 기준)", items: [
      perfItem("kr-load", "국장노트 첫 화면", "load", "tbt"),
      perfItem("kr-tab-leaders", "주도테마 탭 전환", "tab", "tbt"),
      perfItem("kr-tab-news", "당일뉴스 탭 전환", "tab", "tbt"),
      perfItem("kr-tab-brief", "1분시황 탭 전환", "tab", "tbt"),
      perfItem("us-switch", "미장노트로 바꾸기", "tab", "tbt"),
      perfItem("page-radar", "실시간 레이더 첫 화면", "load", "tbt"),
      { id: "t-slow", name: "가장 느린 요청(파일·API)", run: async (c) => {
        const p = (await perfData(c))?.perf;
        const x = p?.slow?.[0];
        if (!x) return { lv: "off", v: "결과 없음" };
        const v = `${(x.ms / 1000).toFixed(2)}초 · ${x.u.replace(/^https?:\/\//, "").slice(0, 70)}`;
        return x.ms < 1500 ? { lv: "ok", v } : { lv: x.ms < 3000 ? "warn" : "bad", v, fix: "이 주소가 늘 느린지 다음 날 결과와 비교" };
      } },
    ] },
    { id: "load", name: "부하(사람 몰릴 때)", items: [
      { id: "t-load", name: "동시 1,000명일 때 중계 서버 응답", run: async (c) => {
        const L = (await perfData(c))?.load;
        const s = (L?.stages || []).find((x) => x.users === 1000) || L?.stages?.at(-1);
        if (!s) return { lv: "off", v: "결과 없음" };
        const v = `95%가 ${(s.p95 / 1000).toFixed(2)}초 안 · 오류 ${s.err}번 (동시 ${s.users}명 기준)`;
        return s.err === 0 && s.p95 < 1500 ? { lv: "ok", v } : { lv: s.errRate < 0.02 && s.p95 < 3000 ? "warn" : "bad", v, fix: "실행 기록에서 어느 주소가 느린지(byPath) 확인" };
      } },
      { id: "t-stress", name: "스트레스(복제본, 손으로 실행)", run: async (c) => {
        const S = (await perfData(c))?.stress;
        if (!S) return { lv: "off", v: "아직 안 돌림 · Actions에서 stress 켜고 실행", u: `${ACT}/perf.yml` };
        return { lv: "ok", v: S.breakAt ? `초당 ${S.holds}번까지 버팀(${S.breakAt}번에서 느려짐)` : `초당 ${S.holds}번까지 버팀` };
      } },
    ] },
  ] },
  { id: "jobs", name: "자동 작업", desc: "GitHub에서 스스로 이어 도는 작업들(끊기면 화면 자료가 멈춤)", mids: [
    { id: "chain", name: "늘 도는 이어달리기", items: [
      { id: "wf-market", name: "시장 지표 갱신", run: chain("market.yml") },
      { id: "wf-disc", name: "공시·실시간 뉴스 텔방", run: chain("disclosure.yml") },
      { id: "wf-kis", name: "한투 장중 수집", run: chain("kis.yml") },
      { id: "wf-trend", name: "뉴스 관심도", run: chain("trend.yml") },
      { id: "wf-brief", name: "1분 시황 자동", run: chain("brief.yml") },
      { id: "wf-news", name: "당일뉴스 자동 초안", run: chain("autonews.yml") },
      { id: "wf-react", name: "재료 반응 기록", run: chain("reaction.yml") },
    ] },
    { id: "daily", name: "하루 한 번", items: [
      { id: "wf-stats", name: "방문 통계(01:10)", run: async (c) => {
        const rs = await c.runs("stats.yml");
        const ok = rs.find((r) => r.conclusion === "success");
        const t = ok ? Date.parse(ok.created_at) : 0;
        if (t && dayOf(t) === c.k.day) return { lv: "ok", v: `오늘 ${ago(t, c.now)} 수집` };
        if (c.k.m < hm("03:00")) return { lv: "off", v: `01:10 뒤 · 마지막 ${ago(t, c.now)}` };
        return { lv: "warn", v: "오늘 수집 아직 안 됨(자동 재시도 3번)", fix: "Actions → 방문 통계 매일 Run workflow", u: `${ACT}/stats.yml` };
      } },
    ] },
    // 시험(12-20): main 에 머지될 때마다 단위 시험·화면 시험(E2E)·사이트 검사가 돌고, 그 마지막 결과를 봄. 바깥 요청 1번
    { id: "tests", name: "자동 시험(머지 때마다)", items: [
      { id: "t-unit", name: "핵심 로직 단위 시험", run: testRun("unit.yml") },
      { id: "t-e2e", name: "화면 끝까지 시험(모바일·PC·다크)", run: testRun("e2e.yml") },
      { id: "t-smoke", name: "사이트 뜨는지 검사", run: testRun("smoke.yml") },
    ] },
    { id: "fail", name: "실패 기록", items: [
      // 12-21: 예전엔 PR 작업 중 실패(고치는 중인 것)와 이미 다시 성공한 것까지 세서 늘 빨강 → main 실행 중 '마지막 실행이 아직 실패'인 것만 셈
      { id: "fails", name: "최근 24시간 실패한 실행", run: async (c) => {
        const since = new Date(c.now - 86400e3).toISOString().slice(0, 19) + "Z";
        const j = await c.gh(`actions/runs?status=failure&branch=main&per_page=50&created=%3E${since}`);
        const by = new Map(); // 워크플로 파일 → { name, n }
        for (const r of j.workflow_runs || []) {
          if (r.event === "pull_request") continue;
          const wf = (r.path || "").split("/").pop();
          if (!wf) continue;
          const x = by.get(wf) || { name: r.name, n: 0 };
          x.n++; by.set(wf, x);
        }
        const still = [];
        let healed = 0;
        // 위 항목들이 부른 c.runs(wf)(같은 주소는 한 번만)는 다시 안 부름. 새로 부르는 건 10개까지(GitHub 한도 아끼기).
        //  12-21 무료 요금제 때는 바깥 요청 한도(50)에 걸려 다시 성공한 것도 빨강으로 셌음 → 유료(10,000)로 바꿈
        const CACHED = new Set(["market.yml", "disclosure.yml", "kis.yml", "trend.yml", "brief.yml", "autonews.yml", "reaction.yml", "stats.yml"]);
        const order = [...by].sort((a, b) => CACHED.has(b[0]) - CACHED.has(a[0]));
        let extra = 0, unk = 0, why = "";
        for (const [wf, x] of order) {
          if (!CACHED.has(wf) && ++extra > 10) { unk += x.n; continue; }
          let rs;
          try { rs = await c.runs(wf); } catch (e) { unk += x.n; why = String(e.message || e).slice(0, 40); continue; }
          const last = rs.find((r) => r.status === "completed");
          if (last && last.conclusion === "success") healed += x.n; else still.push(x);
        }
        const tail = (healed ? ` · 다시 성공 ${healed}번 뺌` : "") + (unk ? ` · 확인 못 함 ${unk}번${why ? `(${why})` : ""}` : "");
        if (!still.length) return { lv: unk ? "warn" : "ok", v: `없음${tail}` };
        still.sort((a, b) => b.n - a.n);
        const v = still.map((x) => `${x.name} ${x.n}번`).join(", ") + tail;
        return { lv: still[0].n >= 3 ? "bad" : "warn", v, fix: "마지막 실행이 아직 실패인 작업 — 로그 확인", u: `https://github.com/${REPO}/actions?query=is%3Afailure+branch%3Amain` };
      } },
    ] },
  ] },
  { id: "data", name: "자료 갱신", desc: "화면에 나가는 자료와 쌓이는 기록(해자)이 제때 바뀌는지", mids: [
    { id: "screen", name: "화면 자료", items: [
      { id: "d-market", name: "시장 지표(지수·환율·미장)", run: fresh({ branch: "market-data", ok: 15, warn: 40, fix: "자동 작업 › 시장 지표 갱신 확인", u: `${ACT}/market.yml` }) },
      { id: "d-disc", name: "주요 공시", run: fresh({ branch: "disclosure-data", ok: 15, warn: 40, fix: "자동 작업 › 공시 확인", u: `${ACT}/disclosure.yml` }) },
      { id: "d-trend", name: "뉴스 관심도", run: fresh({ branch: "trend-data", ok: 75, warn: 150, fix: "자동 작업 › 뉴스 관심도 확인", u: `${ACT}/trend.yml` }) },
      { id: "d-issue", name: "지금 이슈 순위", run: async (c) => { // 파일은 자주 바뀌어도 묶기가 멈출 수 있어(12-29) 마지막으로 묶은 시각(at)을 봄. 90분 넘으면 화면에서 숨음
        const t = await c.raw("issue-data", "issues.json"), at = t ? JSON.parse(t).at || 0 : 0, age = (c.now - at) / 60e3, v = at ? `마지막으로 묶은 때 ${ago(at, c.now)}` : "기록 없음";
        return age <= 70 ? { lv: "ok", v } : { lv: age <= 90 ? "warn" : "bad", v: `${v} (기준 70분)`, fix: "자동 작업 › 공시 확인(이슈 묶기는 공시 작업이 씀), AI 하루 상한 확인", u: `${ACT}/disclosure.yml` };
      } },
      { id: "d-news", name: "오늘 당일뉴스(07:00·07:40)", run: daily({ branch: "news-log", after: "07:50", late: "08:15", days: async (c) => c.k.dow !== 6, fix: "자동 작업 › 당일뉴스 자동 초안 확인", u: `${ACT}/autonews.yml` }) },
      { id: "d-brief", name: "오늘 1분시황 게시", run: async (c) => {
        const t = await c.raw("brief-data", "content.json");
        const top = t ? (JSON.parse(t)[0] || {}) : {};
        const v = top.date ? `마지막 ${ymd(top.date)} ${top.label || ""}`.trim() : "기록 없음";
        if (top.date === c.k.day) return { lv: "ok", v };
        if (c.k.dow === 0 || c.k.m < hm("09:00")) return { lv: "off", v };
        return { lv: "warn", v: `${v} · 오늘 것 아직(ㅇㅋ 대기일 수 있음)`, fix: "텔레 DM의 시황 초안 확인" };
      } },
    ] },
    { id: "moat", name: "쌓이는 기록(해자)", items: [
      { id: "d-ledger", name: "재료 판정 장부", run: fresh({ branch: "ledger-data", ok: 90, warn: 240, fix: "자동 작업 › 공시 확인(장부는 공시 작업이 씀)", u: `${ACT}/disclosure.yml` }) },
      { id: "d-react", name: "재료 반응 기록(16:10)", run: daily({ branch: "reaction-log", after: "16:40", late: "18:00", days: krOpen, fix: "자동 작업 › 재료 반응 기록 확인", u: `${ACT}/reaction.yml` }) },
      { id: "d-themes", name: "테마 일지(19:30)", run: daily({ branch: "ledger-data", fileOfDay: (d) => `themes/${d}.json`, after: "19:50", late: "20:40", days: krOpen, fix: "자동 작업 › 한투 장중 수집 확인(19:30 뒤 씀)", u: `${ACT}/kis.yml` }) },
    ] },
  ] },
  { id: "safe", name: "비용·보안", desc: "돈이 새는지, 열쇠가 만료되는지, 보안 할 일이 남았는지", mids: [
    { id: "cost", name: "비용·한도", items: [
      { id: "ai", name: "AI 하루 비용", run: async (c) => {
        const t = await c.raw("market-data", "ai-cost.json");
        const j = t ? JSON.parse(t) : {};
        if (j.day !== c.k.day) return { lv: "ok", v: "오늘 아직 0%" };
        const p = Math.round((j.usd / (j.limit || 2)) * 100);
        const v = `하루 상한의 ${p}% · ${j.calls || 0}번 호출`;
        return { lv: p < 60 ? "ok" : p < 90 ? "warn" : "bad", v, fix: p >= 60 ? "상한 넘으면 AI 호출이 자동으로 멈춤(텔레 알림 따로 옴)" : undefined };
      } },
      { id: "ghrate", name: "GitHub 조회 한도(점검용)", run: async (c) => {
        if (!c.tok) return { lv: "warn", v: "토큰 없음 → 시간당 60번", fix: "relay.yml 이 DATA_TOKEN 을 넣는지 확인" };
        const h = { "User-Agent": "donsan-watch", Authorization: `Bearer ${c.tok}` };
        const j = await (await fetch("https://api.github.com/rate_limit", { headers: h })).json();
        const r = j.resources && j.resources.core;
        if (!r) return { lv: "unk", v: "확인 못 함" };
        const p = Math.round((r.remaining / r.limit) * 100);
        return { lv: p > 20 ? "ok" : p > 5 ? "warn" : "bad", v: `남은 ${p}% (${r.remaining}/${r.limit})` };
      } },
      // 12-21: 비공개(조직) 저장소 요청은 /rate_limit 과 다른 칸에서 셈 → 실제 요청의 응답 머리로 봄. 08:4x 에 이 칸이 0이 돼 화면 시세 중계가 403 이었음
      { id: "ghrate-md", name: "GitHub 한도(비공개 시세 저장소)", run: async (c) => {
        if (!mdOn(c.env)) return { lv: "off", v: "비공개 중계 꺼짐" };
        const r = await fetch(`https://api.github.com/repos/${c.env.DATA_REPO}`, { headers: { "User-Agent": "donsan-watch", Accept: "application/vnd.github+json", Authorization: `Bearer ${c.env.DATA_TOKEN}` } });
        const rem = +r.headers.get("x-ratelimit-remaining"), lim = +r.headers.get("x-ratelimit-limit"), reset = +r.headers.get("x-ratelimit-reset");
        if (!lim) return { lv: "unk", v: `확인 못 함 (HTTP ${r.status})` };
        const p = Math.round((rem / lim) * 100);
        const at = reset ? new Date(reset * 1e3 + 9 * 3600e3).toISOString().slice(11, 16) : "";
        const v = `남은 ${p}% (${rem}/${lim})${p <= 20 && at ? ` · ${at}에 다시 참` : ""}`;
        return p > 20 ? { lv: "ok", v } : { lv: p > 5 ? "warn" : "bad", v, fix: "다 쓰면 화면 시세 중계·도구 읽기가 막힘. 매분 읽는 곳(kis.mjs 등)을 raw·캐시로 줄일 것" };
      } },
    ] },
    { id: "expire", name: "열쇠 만료", items: [
      { id: "x-kiwoom", name: "키움 앱키", run: expiry("2027-10-27", "키움 openapi 사이트에서 앱키", "https://openapi.kiwoom.com") },
      { id: "x-ghtoken", name: "서버 GitHub 토큰", run: expiry("2027-12-03", "GitHub Settings → Developer settings 토큰", "https://github.com/settings/personal-access-tokens") },
    ] },
    { id: "sec", name: "보안 할 일", items: [
      { id: "s-check", name: "월 1회 보안 점검", run: async (c) => {
        const last = "2026-12-16";
        const d = Math.floor((c.now - Date.parse(last + "T00:00:00+09:00")) / 86400e3);
        return d <= 35 ? { lv: "ok", v: `마지막 ${ymd(last)} (${d}일 전)` } : { lv: "warn", v: `마지막 ${ymd(last)} (${d}일 전)`, fix: "Claude에게 '보안 점검' 요청" };
      } },
      { id: "s-key", name: "앱 서명 키 백업 뒤 폴더 정리", run: async () => ({ lv: "ok", v: "끝 (12.20) · 백업은 PC 키움데이터\\서명키백업, 프로젝트 폴더에선 지움" }) },
      { id: "s-2fa", name: "계정 2단계 인증(GitHub·구글·Cloudflare·AWS·텔레)", run: async () => ({ lv: "ok", v: "모두 켬 (12.16)" }) },
    ] },
  ] },
];

// ── 지금 접속(12-20 사용자 "동시접속자수"): 화면이 1분마다 부르는 /v1/head 요청으로 기기 수를 셈 ──
// 기기 = (한국 날짜 + IP + 브라우저 정보)의 SHA-256 앞 12자리. 원래 IP·정보는 어디에도 안 남기고, 짧은 번호도 Watch 메모리에만 2분 둠(저장소엔 숫자만)
// 요청마다 Watch 를 부르면 무료 한도(하루 10만)를 먹으니 서버 조각(isolate)마다 모아서 20초에 한 번만 넘김
const LIVE_MS = 2 * 60e3;
const PEAK_KEEP = 730; // 날짜별 최고 동시접속은 2년치까지
let pend = new Set(), pendN = 0, flushAt = 0;
async function devId(req, day) {
  const ip = req.headers.get("CF-Connecting-IP") || "";
  const ua = req.headers.get("User-Agent") || "";
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${day}|${ip}|${ua}`));
  return [...new Uint8Array(h).slice(0, 6)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
// 12-20 성능 점검: 무료 요금제 하루 10만 요청(영국 자정 = 한국 09:00 초기화)이 진짜 병목 → 모든 요청 수도 같이 셈(서버 조각이 꺼지면 몇 개 덜 셀 수 있음)
export async function noteVisit(req, env, ctx, isHead) {
  if (!env.WATCH || !ctx) return;
  try {
    const now = Date.now();
    pendN++;
    if (isHead) pend.add(await devId(req, kst(now).day));
    if (now - flushAt < 20e3) return;
    flushAt = now;
    const ids = [...pend], n = pendN;
    pend = new Set(); pendN = 0;
    ctx.waitUntil(hub(env).hit(ids, now, n).catch(() => {}));
  } catch {}
}

// 테스트 결과(perf-data 브랜치 latest.json, .github/workflows/perf.yml 이 하루 한 번 올림)
const perfData = (c) => (c._perf ||= c.raw("perf-data", "latest.json").then((t) => (t ? JSON.parse(t) : null)).catch(() => null));
// 1분시황 주도테마 카드(12-23): 남의 테마 종목·안 맞는 기사·겹친 기사가 마지막 점검에 걸렸는지. 걸린 것은 화면에서 이미 빠져 있어 노랑
function themeCheck(perf) {
  const r = (perf?.results || []).find((x) => x.id === "kr-theme");
  if (!r) return { lv: "off", v: "결과 없음" };
  if (!r.ok) return { lv: "bad", v: `실패: ${(r.checks || []).filter((x) => !x.ok).map((x) => x.name).join(", ")}`, fix: "app.js rxCheck·themeReacts 확인" };
  const s = r.skip || [];
  return s.length ? { lv: "warn", v: `${r.day} ${s.length}건 걸러 냄: ${s.join(" / ").slice(0, 160)}`, fix: "화면에선 이미 빠짐. 그날 표(leaders.js)나 종목 테마(SECTOR_FIX)가 맞는지 확인" }
    : { lv: "ok", v: `${r.day} 걸린 것 없음` };
}
const PLIM = { load: 3000, tab: 300, tbt: 600 };
function perfItem(id, name, kind, tk) {
  return { id: `t-${id}`, name, run: async (c) => {
    const r = ((await perfData(c))?.perf?.results || []).find((x) => x.id === id);
    if (!r) return { lv: "off", v: "결과 없음" };
    const lim = PLIM[kind], ms = r.ms ?? 0, tbt = r[tk] ?? 0;
    const v = `${(ms / 1000).toFixed(2)}초 · 버벅임 ${tbt}ms (기준 ${lim / 1000}초 · ${PLIM.tbt}ms)`;
    const lv = ms <= lim && tbt <= PLIM.tbt ? "ok" : ms <= lim * 2 && tbt <= PLIM.tbt * 2 ? "warn" : "bad";
    return { lv, v, fix: lv !== "ok" ? "느려진 날의 'CPU 많이 쓰는 코드' 확인 → Claude에게 개선 요청" : undefined, u: `${ACT}/perf.yml` };
  } };
}

const RANK = { bad: 4, unk: 3, warn: 2, ok: 1, off: 0 };
const worst = (arr) => arr.reduce((w, x) => (RANK[x] > RANK[w] ? x : w), "off");

// 한 번 점검 → { at, ms, lv, n:{ok,warn,bad,off,unk}, tree:[{id,name,desc,lv,n,mids:[{id,name,lv,n,items:[{id,name,lv,v,fix,u}]}]}] }
export async function collect(env, head, now = Date.now()) {
  const c = ctxOf(env, now);
  c.head = head;
  const t0 = Date.now();
  const tree = await Promise.all(TREE.map(async (b) => {
    const mids = await Promise.all(b.mids.map(async (m) => {
      const items = await Promise.all(m.items.map(async (it) => {
        let r;
        try { r = await it.run(c); } catch (e) { r = { lv: "unk", v: `점검 실패: ${String(e && e.message || e).slice(0, 60)}` }; }
        return { id: it.id, name: it.name, ...r };
      }));
      return { id: m.id, name: m.name, lv: worst(items.map((x) => x.lv)), n: count(items), items };
    }));
    const all = mids.flatMap((m) => m.items);
    return { id: b.id, name: b.name, desc: b.desc, lv: worst(mids.map((x) => x.lv)), n: count(all), mids };
  }));
  const all = tree.flatMap((b) => b.mids.flatMap((m) => m.items));
  return { at: now, ms: Date.now() - t0, lv: worst(tree.map((x) => x.lv)), n: count(all), tree };
}
function count(items) {
  const n = { ok: 0, warn: 0, bad: 0, off: 0, unk: 0 };
  for (const x of items) n[x.lv] = (n[x.lv] || 0) + 1;
  return n;
}
export const flat = (st) => st.tree.flatMap((b) => b.mids.flatMap((m) => m.items.map((it) => ({ ...it, path: `${b.name} › ${m.name} › ${it.name}` }))));

// ── 보관·알림 판단(Durable Object 하나, 한 줄로 차례 처리) ──
export class Watch extends DurableObject {
  // 12-22: 도쿄에서 GitHub 가 막힐 때 미국 조각("gh-us")이 대신 받아 줌(index.js head · md.js rawFile). 여러 곳이 한꺼번에 물어도 5초에 한 번
  ghHead() {
    if (this.gh && Date.now() - this.gh.at < 5000) return this.gh.v;
    const none = () => null;
    const v = Promise.all([fromGit().catch(() => fromApi(this.env)).catch(none), mdOn(this.env) ? privHead(this.env).catch(none) : null]).then(([b, p]) => ({ b, p }));
    this.gh = { at: Date.now(), v };
    return v;
  }
  ghRaw(sha, p) { return rawDirect(this.env, sha, p); }
  // 지금 접속: 기기 번호 → 마지막 시각(메모리만). 오늘 최고치는 저장소에 숫자로
  async hit(ids, now, n0 = 0) {
    if (!this.seen) this.seen = new Map();
    if (n0) {
      const ud = new Date(now).toISOString().slice(0, 10); // Cloudflare 무료 한도는 UTC 날짜 기준
      const rq = (await this.ctx.storage.get("reqs")) || {};
      await this.ctx.storage.put("reqs", rq.day === ud ? { day: ud, n: rq.n + n0 } : { day: ud, n: n0 });
    }
    for (const id of ids) this.seen.set(id, now);
    const n = this.liveCount(now);
    const day = kst(now).day;
    const pk = (await this.ctx.storage.get("peak")) || {};
    // 12-21 사용자 "쌓아줘": 날이 바뀌면 전날 최고치를 날짜별 기록(peaks)에 한 줄 남김(스트레스 테스트·광고 자료용)
    if (pk.day && pk.day !== day) {
      const hist = (await this.ctx.storage.get("peaks")) || [];
      if (!hist.some((x) => x.day === pk.day)) {
        hist.push({ day: pk.day, n: pk.n, at: pk.at });
        await this.ctx.storage.put("peaks", hist.slice(-PEAK_KEEP));
      }
    }
    if (pk.day !== day || n > pk.n) await this.ctx.storage.put("peak", { day, n: pk.day === day ? Math.max(n, pk.n) : n, at: now });
  }
  liveCount(now) {
    if (!this.seen) return 0;
    let n = 0;
    for (const [id, t] of this.seen) { if (now - t > LIVE_MS) this.seen.delete(id); else n++; }
    return n;
  }
  async live(now = Date.now()) {
    const pk = (await this.ctx.storage.get("peak")) || {};
    const today = pk.day === kst(now).day;
    const rq = (await this.ctx.storage.get("reqs")) || {};
    const hist = (await this.ctx.storage.get("peaks")) || [];
    // 아직 하루가 안 넘어가 기록에 못 들어간 지난 최고치도 같이 보여 줌
    if (pk.day && !today && !hist.some((x) => x.day === pk.day)) hist.push({ day: pk.day, n: pk.n, at: pk.at });
    return { now: this.liveCount(now), peak: today ? pk.n : 0, peakAt: today ? pk.at : 0, warm: !!this.seen, reqs: rq.day === new Date(now).toISOString().slice(0, 10) ? rq.n : 0, hist };
  }
  async last() { return (await this.ctx.storage.get("last")) || null; }
  async events() { return (await this.ctx.storage.get("events")) || []; }
  // 지금 다시 점검 허락(전체에서 60초에 한 번)
  async allowFresh(now) {
    const t = (await this.ctx.storage.get("freshAt")) || 0;
    if (now - t < 60e3) return false;
    await this.ctx.storage.put("freshAt", now);
    return true;
  }
  async save(st) { await this.ctx.storage.put("last", st); }
  // 예약 점검 결과 → 보낼 알림 {bad:[], fixed:[]}
  async record(st) {
    const now = st.at;
    const S = (await this.ctx.storage.get("alerts")) || {};
    let ev = (await this.ctx.storage.get("events")) || [];
    const out = { bad: [], fixed: [] };
    for (const it of flat(st)) {
      const s = S[it.id] || (S[it.id] = { streak: 0 });
      if (it.lv === "bad") {
        s.streak++;
        if (!s.since) s.since = now;
        if (s.streak >= STREAK && (!s.sentAt || now - s.sentAt > RESEND)) {
          out.bad.push({ ...it, since: s.since });
          if (!s.sentAt) ev.unshift({ at: now, id: it.id, path: it.path, kind: "bad", v: it.v });
          s.sentAt = now;
        }
      } else if (it.lv !== "unk") {
        if (s.sentAt) { out.fixed.push({ ...it, since: s.since }); ev.unshift({ at: now, id: it.id, path: it.path, kind: "fixed", v: it.v }); }
        S[it.id] = { streak: 0 };
      }
    }
    ev = ev.filter((e) => now - e.at < 7 * 86400e3).slice(0, 60);
    await this.ctx.storage.put({ alerts: S, events: ev, last: st });
    return out;
  }
}

function hub(env) { return env.WATCH.get(env.WATCH.idFromName("watch")); }

async function telegram(env, text, now) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.ADMIN_CHAT) return false;
  const h = (new Date(now).getUTCHours() + 9) % 24;
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: env.ADMIN_CHAT, text, disable_web_page_preview: true, disable_notification: h >= 23 || h < 7 }),
  });
  return r.ok;
}

export function alertText(out, now) {
  const lines = [];
  if (out.bad.length) {
    lines.push(`🔴 돈산 빨간불 ${out.bad.length}건`);
    if (out.bad.length <= 5) out.bad.forEach((x, i) => lines.push(`${i + 1}. ${x.path}\n   ${x.v}${x.fix ? `\n   할 일: ${x.fix}` : ""}`));
    else {
      // 한꺼번에 많이 꺼지면(서버 통째 멈춤 등) 중분류로 묶어 짧게
      const g = new Map();
      for (const x of out.bad) { const k = x.path.split(" › ").slice(0, 2).join(" › "); (g.get(k) || g.set(k, []).get(k)).push(x); }
      [...g].forEach(([k, xs], i) => lines.push(`${i + 1}. ${k} ${xs.length}건\n   ${xs.map((x) => x.name).join(", ")}\n   예: ${xs[0].v}${xs[0].fix ? `\n   할 일: ${xs[0].fix}` : ""}`));
    }
  }
  if (out.fixed.length) {
    if (lines.length) lines.push("");
    lines.push(`🟢 복구 ${out.fixed.length}건`);
    out.fixed.forEach((x, i) => lines.push(`${i + 1}. ${x.path} (${ago(x.since, now).replace(" 전", "")} 만에)`));
  }
  lines.push("", `컨트롤타워: ${ADMIN_URL}`);
  return lines.join("\n");
}

// 5분마다(예약 실행)
export async function scheduledWatch(env, head) {
  if (!env.WATCH) return;
  const st = await collect(env, head);
  const out = await hub(env).record(st);
  if (out.bad.length || out.fixed.length) await telegram(env, alertText(out, st.at), st.at).catch(() => {});
}

// GET /v1/status
export async function statusRoute(req, env, head, json) {
  if (!env.WATCH) return json({ error: "watch off" }, 503, 0);
  const url = new URL(req.url);
  const h = hub(env);
  let st = await h.last();
  let fresh = false;
  if (url.searchParams.get("fresh") === "1" && (await h.allowFresh(Date.now()))) {
    st = await collect(env, head);
    await h.save(st);
    fresh = true;
  }
  const [events, live] = await Promise.all([h.events(), h.live()]);
  return json({ ...(st || { at: 0, tree: [] }), events, live, fresh, now: Date.now() }, 200, 0);
}
