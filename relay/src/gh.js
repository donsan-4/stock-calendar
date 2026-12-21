// 공개 저장소 *-data 브랜치 최신 번호를 GitHub 에서 받기(index.js 와 미국 조각 Watch.ghHead 가 같이 씀, 12-22 index.js 에서 옮김)
import { GH_MS } from "./md.js";
const REPO = "donsan-4/stock-calendar";
const API_BRANCHES = ["movers-data", "disclosure-data", "market-data", "trend-data"];

// git smart-HTTP 광고: "<pkt-len><sha> refs/heads/<이름>\0…" 줄들 → *-data 브랜치만
export function parseRefs(text) {
  const b = {};
  const re = /([0-9a-f]{40}) refs\/heads\/([A-Za-z0-9._\/-]+-data)(?=[\s\0])/g;
  let m;
  while ((m = re.exec(text))) b[m[2]] = m[1];
  return b;
}

export async function fromGit() {
  const r = await fetch(`https://github.com/${REPO}.git/info/refs?service=git-upload-pack`, {
    headers: { "User-Agent": "donsan-relay", "Git-Protocol": "version=1" }, signal: AbortSignal.timeout(GH_MS),
  });
  if (!r.ok) throw new Error(`git ${r.status}`);
  const b = parseRefs(await r.text());
  if (!b["movers-data"]) throw new Error("git: movers-data 없음");
  return b;
}

export async function fromApi(env) {
  const h = { "User-Agent": "donsan-relay", Accept: "application/vnd.github.sha" };
  // 12-20: 토큰 없으면 Worker 공용 IP 한도(시간 60번)에 걸림 → 비공개 저장소 토큰(DATA_TOKEN, 공개 저장소 읽기는 늘 가능)으로 시간 5천 번
  const tok = env.GH_TOKEN || env.DATA_TOKEN;
  if (tok) h.Authorization = `Bearer ${tok}`;
  const out = {};
  await Promise.all(API_BRANCHES.map(async (br) => {
    const r = await fetch(`https://api.github.com/repos/${REPO}/commits/${br}`, { headers: h, signal: AbortSignal.timeout(GH_MS) });
    const t = r.ok ? (await r.text()).trim() : "";
    if (/^[0-9a-f]{40}$/.test(t)) out[br] = t;
  }));
  if (!out["movers-data"]) throw new Error("api: movers-data 없음");
  return out;
}
