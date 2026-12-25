// 시세 원자료(movers-data) 읽기·쓰기 공용(12-20, 시세 재배포 위험 줄이기)
//  보관처 두 곳: 공개 저장소(donsan-4/stock-calendar, GH_TOKEN) · 비공개 저장소(md-config.json repo, DATA_TOKEN)
//  · 쓰기: 기준(primary) 쪽 먼저(실패하면 오류 = 예전과 같음) → 다른 쪽은 되는 만큼(실패해도 로그만)
//  · 읽기: 기준 쪽 → 없으면 다른 쪽
//  · DATA_TOKEN 이 없는 곳(예약 작업 Claude 세션)의 읽기: 공개 쪽을 끈 뒤(public=false)로는 중계 서버(/v1/md)로 받음(12-25, 공개 기록을 비운 뒤 1분 시황 자료에서 거래대금이 빠지던 것)
//  DATA_TOKEN 이 없고 public=true 면 예전과 똑같이 공개 저장소만 씀. 단계 바꾸기는 md-config.json 만 고치면 됨
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CFG = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "md-config.json"), "utf8"));
export const BRANCH = CFG.branch || "movers-data";
const PUB = { name: "공개", repo: process.env.REPO || process.env.GITHUB_REPOSITORY || "donsan-4/stock-calendar", token: process.env.GH_TOKEN || "" };
const PRIV = { name: "비공개", repo: process.env.DATA_REPO || CFG.repo, token: process.env.DATA_TOKEN || "" };
const privOn = !!(CFG.private && PRIV.repo && PRIV.token);
const pubOn = CFG.public !== false || !privOn; // 둘 다 꺼지는 일은 없게
// 순서 = [기준, 다른 쪽]
export const TARGETS = (CFG.primary === "private" && privOn ? [PRIV, pubOn && PUB] : [pubOn && PUB, privOn && PRIV]).filter(Boolean);

// 토큰 없이 읽는 길(12-25): 공개 브랜치는 비어 있으니 묻지 않고 중계 서버만. 중계가 내주는 경로만 됨(relay/src/md.js ALLOW) — tools/mdget.sh 와 같은 길
const viaRelay = CFG.public === false && !privOn;
const RELAY = process.env.DS_RELAY || "https://donsan-relay.donsan.workers.dev", RH = { origin: "https://donsan.kr" };
async function relayGet(make, p) {
  let why = "";
  for (let i = 0; i < 3; i++) {
    if (i) await sleep(1000 * i);
    try {
      const h = await fetch(`${RELAY}/v1/head`, { headers: RH, signal: AbortSignal.timeout(15000) });
      const sha = h.ok ? (await h.json())?.p?.["movers-data"] : null;
      if (!sha) { why = `번호 없음(HTTP ${h.status})`; continue; }
      const r = await fetch(`${RELAY}/v1/${make(sha)}`, { headers: RH, signal: AbortSignal.timeout(30000) });
      if (r.ok) return r;
      if (r.status === 404) return null;
      why = `HTTP ${r.status}`;
      if (r.status < 500) break; // 안 내주는 경로 등은 다시 물어도 같음
    } catch (e) { why = e.message; }
  }
  console.warn(`(중계 서버 읽기 실패 ${p}: ${why})`);
  return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const H = (t, ua) => ({ ...(t.token ? { authorization: `Bearer ${t.token}` } : {}), "x-github-api-version": "2022-11-28", "user-agent": ua || "donsan-md" });

// 12-21: 비공개 토큰(DATA_TOKEN) REST 한도(시간당 5,000) 소진 사고 → 비공개 읽기는 REST 안 씀
//  최신 번호 = git info/refs(REST 한도 무관), 파일 = raw.githubusercontent.com/<저장소>/<번호>/<경로>(번호 고정이라 묵은 캐시 없음)
async function privSha(t, ua) {
  const r = await fetch(`https://github.com/${t.repo}.git/info/refs?service=git-upload-pack`, {
    headers: { "user-agent": ua || "donsan-md", "git-protocol": "version=1", authorization: "Basic " + Buffer.from(`x-access-token:${t.token}`).toString("base64") }, signal: AbortSignal.timeout(20000),
  }).catch(() => null);
  if (!r?.ok) return null;
  const m = new RegExp(`([0-9a-f]{40}) refs/heads/${BRANCH}(?=[\\s\\0])`).exec(await r.text());
  return m ? m[1] : null;
}
async function readPriv(t, p, ua, buf) {
  const sha = await privSha(t, ua);
  if (!sha) return undefined;
  const r = await fetch(`https://raw.githubusercontent.com/${t.repo}/${sha}/${p}`, { headers: { "user-agent": ua || "donsan-md", authorization: `token ${t.token}` }, signal: AbortSignal.timeout(30000) }).catch(() => null);
  if (r?.status === 404) return null;
  if (!r?.ok) return undefined;
  return buf ? Buffer.from(await r.arrayBuffer()) : r.text();
}
async function readOne(t, p, ua, buf = false) {
  if (t === PRIV) { const v = await readPriv(t, p, ua, buf); if (v !== undefined) return v; } // 실패(undefined)면 아래 REST로 한 번 더
  const r = await fetch(`https://api.github.com/repos/${t.repo}/contents/${p}?ref=${BRANCH}`, { headers: { ...H(t, ua), accept: "application/vnd.github.raw" }, signal: AbortSignal.timeout(30000) }).catch(() => null);
  if (r?.ok) return buf ? Buffer.from(await r.arrayBuffer()) : r.text();
  if (r?.status !== 404) console.warn(`(${t.name} 저장소 읽기 실패 ${p}: ${r ? `HTTP ${r.status}` : "연결 안 됨"})`);
  // 토큰 없는 공개 쪽은 API 한도(시간당 60번)에 걸리기 쉬움 → raw 주소로 한 번 더
  if (t === PUB && !t.token) { const q = await fetch(`https://raw.githubusercontent.com/${t.repo}/${BRANCH}/${p}`, { signal: AbortSignal.timeout(30000) }).catch(() => null); if (q?.ok) return buf ? Buffer.from(await q.arrayBuffer()) : q.text(); }
  return null;
}
// 바이너리(암호화 파일 등, 없으면 null)
export async function mdBuf(p, ua) {
  if (viaRelay) { const r = await relayGet((s) => `md/${s}/${p}`, p); return r ? Buffer.from(await r.arrayBuffer()) : null; }
  for (const t of TARGETS) { const b = await readOne(t, p, ua, true); if (b != null) return b; }
  return null;
}
// 파일 글(없으면 null)
export async function mdText(p, ua) {
  if (viaRelay) { const r = await relayGet((s) => `md/${s}/${p}`, p); return r ? r.text() : null; }
  for (const t of TARGETS) { const s = await readOne(t, p, ua); if (s != null) return s; }
  return null;
}
export async function mdJson(p, ua) {
  const s = await mdText(p, ua);
  try { return s ? JSON.parse(s) : null; } catch { return null; }
}
// 폴더 목록(contents API 모양 그대로, 없으면 [])
export async function mdList(dir, ua) {
  for (const t of TARGETS) {
    const r = await fetch(`https://api.github.com/repos/${t.repo}/contents/${dir}?ref=${BRANCH}`, { headers: H(t, ua) }).catch(() => null);
    if (r?.ok) return r.json();
  }
  return [];
}

// 12-21: 한 번 올린 파일의 내용 번호(sha)를 기억 → 같은 실행에서 다시 올릴 땐 조회(GET) 생략(REST 호출 절반). 충돌(409·422)이면 다시 조회
const lastSha = new Map();
async function writeOne(t, p, body, message, ua) {
  const k = `${t.repo}:${p}`;
  for (let i = 0; i < 4; i++) {
    let sha = i === 0 ? lastSha.get(k) : undefined;
    if (!sha) {
      const g = await fetch(`https://api.github.com/repos/${t.repo}/contents/${p}?ref=${BRANCH}`, { headers: H(t, ua) });
      sha = g.ok ? (await g.json()).sha : undefined;
    }
    const r = await fetch(`https://api.github.com/repos/${t.repo}/contents/${p}`, {
      method: "PUT", headers: { ...H(t, ua), "content-type": "application/json" },
      body: JSON.stringify({ message, branch: BRANCH, content: body, ...(sha ? { sha } : {}) }),
    });
    if (r.ok) { try { const s2 = (await r.json())?.content?.sha; if (s2) lastSha.set(k, s2); } catch { /* 없음 */ } return; }
    lastSha.delete(k);
    if (r.status !== 409 && r.status !== 422) throw new Error(`업로드 실패 ${p} HTTP ${r.status}`);
    await sleep(1500 * (i + 1)); // 다른 수집기 업로드와 겹치면 잠깐 쉬고 다시
  }
  throw new Error(`업로드 충돌 반복 ${p}`);
}
// 쓰기(text 는 글 또는 Buffer)
export async function mdWrite(p, text, message, ua) {
  const body = Buffer.from(text).toString("base64");
  const [first, ...rest] = TARGETS;
  if (!first.token) { console.log(`(GH_TOKEN 없음 — ${p} 업로드 생략)`); return; }
  // 12-21: 기준 쪽이 실패해도(토큰 한도 등) 다른 쪽엔 올림. 둘 다 실패해야 오류
  let firstErr = null, okRest = false;
  await writeOne(first, p, body, message, ua).catch((e) => { firstErr = e; console.log(`(${first.name} 저장소 업로드 실패: ${e.message})`); });
  for (const t of rest) await writeOne(t, p, body, message, ua).then(() => { okRest = true; }, (e) => console.log(`(${t.name} 저장소 업로드 실패, 계속: ${e.message})`));
  if (firstErr && !okRest) throw firstErr;
}
