// 내부 기록 두 가지의 보관처(12-23): 재료 판정 장부·테마 일지(ledger-data), 뉴스 반응 기록(reaction-log)
//  종목별 등락률·대금이 들어 있어 시세 원자료처럼 비공개 저장소(md-config.json repo)로 옮김. 화면은 이 기록을 안 읽음.
//  어디에 쓰나: 비공개 저장소에 그 브랜치가 있으면 비공개, 아직 없으면 공개(예전 그대로).
//   → 스위치 = Actions "시세 원자료 비공개 동기화"의 logs-move(기록째 복사하면 브랜치가 생기고, 다음 차례부터 비공개로 쌓임)
//  비공개 쪽을 확인하지 못하면(연결·토큰 문제) 공개로 넘어가지 않고 오류를 냄 — 기록이 두 갈래로 갈리거나 다시 공개되지 않게
//  셸용: git clone "$(node tools/logrepo.mjs url reaction-log)" (주소에 토큰이 들어 있으니 출력하지 말 것)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CFG = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "md-config.json"), "utf8"));
export const LOG_BRANCHES = ["ledger-data", "reaction-log"];
const pub = (env) => ({ name: "공개", repo: env.REPO || env.GITHUB_REPOSITORY || "donsan-4/stock-calendar", token: env.GH_TOKEN || env.GITHUB_TOKEN || "" });
const priv = (env) => ({ name: "비공개", repo: env.DATA_REPO || CFG.repo, token: env.DATA_TOKEN || "" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// git 광고 글에 그 브랜치가 있나
export const hasBranch = (refs, branch) => new RegExp(`[0-9a-f]{40} refs/heads/${branch}(?=[\\s\\0]|$)`).test(refs);

// 이 기록이 지금 쌓이는 곳. info/refs 라 REST 한도(시간 5,000)를 안 씀
export async function logTarget(branch, { env = process.env, tries = 3, wait = 1500 } = {}) {
  const v = priv(env);
  if (!v.token) return pub(env); // 토큰 없는 곳(내 컴퓨터 시험)은 공개 읽기만. 쓰는 쪽은 logWritable 로 막음
  let why = "";
  for (let i = 0; i < tries; i++) {
    if (i) await sleep(wait * i);
    const r = await fetch(`https://github.com/${v.repo}.git/info/refs?service=git-upload-pack`, {
      headers: { "user-agent": "donsan-log", "git-protocol": "version=1", authorization: "Basic " + Buffer.from(`x-access-token:${v.token}`).toString("base64") }, signal: AbortSignal.timeout(20000),
    }).catch(() => null);
    if (r?.ok) return hasBranch(await r.text(), branch) ? v : pub(env);
    why = r ? `HTTP ${r.status}` : "연결 안 됨";
  }
  throw new Error(`비공개 저장소 확인 실패(${why}) — ${branch} 이번 차례 건너뜀`);
}
// 쓰는 쪽: DATA_TOKEN 이 빠지면 옮긴 뒤에도 공개로 쓰게 되므로 멈춤
export async function logWritable(branch, o = {}) {
  if (!(o.env || process.env).DATA_TOKEN) throw new Error(`DATA_TOKEN 없음 — ${branch} 기록 안 함`);
  return logTarget(branch, o);
}
export const gitUrl = (t) => `https://${t.token ? `x-access-token:${t.token}@` : ""}github.com/${t.repo}.git`;

const H = (t, accept) => ({ ...(t.token ? { authorization: `Bearer ${t.token}` } : {}), "x-github-api-version": "2022-11-28", "user-agent": "donsan-log", accept });
async function get(t, branch, p, accept) {
  const r = await fetch(`https://api.github.com/repos/${t.repo}/contents/${p}?ref=${branch}`, { headers: H(t, accept), signal: AbortSignal.timeout(30000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${t.name} ${branch} 읽기 실패 ${p} HTTP ${r.status}`);
  return r;
}
// 파일 글(파일이 없으면 null, 못 읽으면 오류)
export async function logText(branch, p, o) {
  const r = await get(await logTarget(branch, o), branch, p, "application/vnd.github.raw");
  return r ? r.text() : null;
}
// 고쳐 쓸 때: 글 + 내용 번호(sha)
export async function logGet(branch, p, o) {
  const t = await logTarget(branch, o);
  const r = await get(t, branch, p, "application/vnd.github+json");
  if (!r) return null;
  const j = await r.json();
  if (j.content) return { text: Buffer.from(j.content, "base64").toString("utf8"), sha: j.sha };
  return { text: await (await get(t, branch, p, "application/vnd.github.raw")).text(), sha: j.sha }; // 1MB 넘으면 content 가 빔
}
// 폴더 목록(없으면 [])
export async function logList(branch, dir, o) {
  const r = await get(await logTarget(branch, o), branch, dir, "application/vnd.github+json");
  return r ? r.json() : [];
}
export async function logPut(branch, p, text, message, sha, o) {
  const t = await logWritable(branch, o);
  const r = await fetch(`https://api.github.com/repos/${t.repo}/contents/${p}`, {
    method: "PUT", headers: { ...H(t, "application/vnd.github+json"), "content-type": "application/json" },
    body: JSON.stringify({ message, branch, content: Buffer.from(text).toString("base64"), ...(sha ? { sha } : {}) }),
  });
  if (!r.ok) throw new Error(`올리기 실패 ${p} HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
  return t.name;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, branch] = process.argv.slice(2);
  if (cmd !== "url" || !LOG_BRANCHES.includes(branch)) { console.error(`사용법: node tools/logrepo.mjs url ${LOG_BRANCHES.join("|")}`); process.exit(2); }
  try { process.stdout.write(gitUrl(await logWritable(branch))); } catch (e) { console.error(e.message); process.exit(1); }
}
