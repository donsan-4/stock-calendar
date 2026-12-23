// 공개 movers-data 와 비공개 movers-data 를 파일 전부 비교(읽기만, 12-23) — mdsync.yml check 가 부름
//  옛 공개 기록을 지워도 되는지 보려는 것: 공개에 있던 내용이 비공개에 하나라도 없으면 빨간불
//  · 같음 / 비공개에서 더 새로 씀(공개에 있던 내용도 비공개 저장소에 그대로 있음) / 내용 못 찾음 / 파일 없음
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const BRANCH = "movers-data";
export function compareTrees(pub, priv) {
  const m = (t) => new Map(t.filter((x) => x.type === "blob").map((x) => [x.path, x]));
  const a = m(pub), b = m(priv);
  const out = { pub: a.size, priv: b.size, same: [], miss: [], diff: [], onlyPriv: [...b.keys()].filter((k) => !a.has(k)).length };
  for (const [p, x] of a) {
    const y = b.get(p);
    if (!y) out.miss.push({ path: p, sha: x.sha, size: x.size });
    else if (y.sha === x.sha) out.same.push(p);
    else out.diff.push({ path: p, sha: x.sha, size: x.size, now: y.size });
  }
  return out;
}
// 폴더별 개수(어느 폴더까지 봤는지 보이게)
export function byTop(paths) {
  const n = {};
  for (const p of paths) { const k = p.includes("/") ? p.split("/")[0] : "(맨 위)"; n[k] = (n[k] || 0) + 1; }
  return Object.entries(n).sort().map(([k, v]) => `${k} ${v}`).join(", ");
}

async function api(repo, token, p) {
  const r = await fetch(`https://api.github.com/repos/${repo}/${p}`, { headers: { authorization: `Bearer ${token}`, "user-agent": "donsan-mdcompare", accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(60000) });
  return r;
}
async function tree(repo, token) {
  const r = await api(repo, token, `git/trees/${BRANCH}?recursive=1`);
  if (!r.ok) throw new Error(`${repo} 파일 목록 실패 HTTP ${r.status}`);
  const j = await r.json();
  if (j.truncated) throw new Error(`${repo} 파일 목록이 잘려서 옴 — 비교 못 함`);
  return j.tree;
}
async function main() {
  const { PUB, PRIV, GH_TOKEN, DATA_TOKEN } = process.env;
  const c = compareTrees(await tree(PUB, GH_TOKEN), await tree(PRIV, DATA_TOKEN));
  console.log(`공개 ${c.pub}개(${byTop([...c.same, ...c.miss.map((x) => x.path), ...c.diff.map((x) => x.path)])}) · 비공개 ${c.priv}개`);
  // 다른 파일: 공개에 있던 바로 그 내용(blob)이 비공개 저장소에도 있으면 그 뒤에 새로 쓴 것
  const newer = [], lost = [];
  for (const x of [...c.diff, ...c.miss]) {
    const r = await api(PRIV, DATA_TOKEN, `git/blobs/${x.sha}`);
    if (!r.ok && r.status !== 404) throw new Error(`내용 확인 실패 ${x.path} HTTP ${r.status}`);
    (r.ok ? newer : lost).push(x);
  }
  const missSet = new Set(c.miss.map((x) => x.path));
  console.log(`같음 ${c.same.length} · 비공개에서 더 새로 씀 ${newer.filter((x) => !missSet.has(x.path)).length} · 공개 내용을 비공개에서 못 찾음 ${lost.filter((x) => !missSet.has(x.path)).length} · 비공개에 파일 없음 ${c.miss.length} · 비공개에만 있음 ${c.onlyPriv}`);
  const show = (t, l) => l.length && console.log(`${t}\n${l.map((x) => `  ${x.path} (공개 ${x.size}바이트${x.now != null ? `, 비공개 ${x.now}바이트` : ""})`).join("\n")}`);
  show("더 새로 씀(문제없음):", newer.filter((x) => !missSet.has(x.path)));
  show("파일은 없지만 내용은 비공개 저장소에 있음:", newer.filter((x) => missSet.has(x.path)));
  show("공개 내용을 못 찾음(파일은 있음):", lost.filter((x) => !missSet.has(x.path)));
  show("파일도 내용도 없음:", lost.filter((x) => missSet.has(x.path)));
  if (c.miss.length || lost.length) { console.log("::error::공개에만 있는 내용이 있음 — 옛 공개 기록을 지우지 말 것"); process.exit(1); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
