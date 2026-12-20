// 돈산 중계 서버 부하·스트레스 테스트 (12-20)
//
// 부하(load): 진짜 화면처럼 /v1/head + /v1/md(시세 파일) 를 섞어서, 동시 사용자 N명이 1분에 한 번씩 부르는 속도로 몇십 초씩 보냄
//   → 단계마다 응답 시간(중간·95%·99%)과 오류율. 무료 요금제 하루 10만 요청을 생각해 기본은 최대 동시 3,000명 수준·총 약 3천 번
// 스트레스(stress): --stress 이면 실서버 말고 이 저장소 relay/ 를 내 컴퓨터(wrangler dev)에 띄운 복제본에 초당 요청을 계속 올려
//   어디서부터 느려지거나 오류가 나는지(무너지는 점) 찾음. 실서버 한도는 안 씀
// 실행: node tools/perf/load.mjs [--base https://donsan-relay.donsan.workers.dev] [--users 300,1000,3000] [--sec 20] [--out load.json]
//       node tools/perf/load.mjs --stress --base http://127.0.0.1:8787 [--max 400]
import { writeFileSync } from "node:fs";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg("--base", "https://donsan-relay.donsan.workers.dev").replace(/\/$/, "");
const STRESS = process.argv.includes("--stress");
const SEC = +arg("--sec", STRESS ? 10 : 20);
const OUT = arg("--out", "");
const ORIGIN = "https://donsan.kr"; // 화면에서 온 요청처럼(시세 파일은 donsan.kr 화면에만 답함)

const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]); };

async function paths() {
  // 실제 화면이 받는 파일들(그 순간 최신 번호로)
  try {
    const j = await (await fetch(`${BASE}/v1/head`)).json();
    const p = j.p?.["movers-data"];
    const md = p ? ["intraday/kw-view.json", "intraday/kis-view.json", "intraday/latest.json", "themes-auto.json", "intraday/kw-pre.json"].map((f) => `/v1/md/${p}/${f}`) : [];
    return { head: "/v1/head", md };
  } catch { return { head: "/v1/head", md: [] }; }
}

async function hit(path) {
  const t = performance.now();
  try {
    const r = await fetch(BASE + path, { headers: { Origin: ORIGIN, "User-Agent": "donsan-loadtest" } });
    await r.arrayBuffer();
    return { ms: performance.now() - t, ok: r.ok || r.status === 404, st: r.status };
  } catch (e) { return { ms: performance.now() - t, ok: false, st: "net" }; }
}

// rps 로 sec 초 동안 (head 1 : md 1 비율 — 화면 1명이 1분에 head 1번 + 바뀐 파일 몇 개)
async function stage(rps, sec, P) {
  const res = [];
  const all = [];
  const gap = 1000 / rps;
  const end = Date.now() + sec * 1000;
  let i = 0;
  while (Date.now() < end) {
    const path = P.md.length && i % 2 ? P.md[(i >> 1) % P.md.length] : P.head;
    all.push(hit(path).then((x) => res.push({ ...x, path })));
    i++;
    await new Promise((r) => setTimeout(r, gap));
  }
  await Promise.all(all);
  const ms = res.map((x) => x.ms), err = res.filter((x) => !x.ok);
  const byPath = {};
  for (const x of res) { const k = x.path.startsWith("/v1/md/") ? "md:" + x.path.split("/").slice(4).join("/") : x.path; (byPath[k] ||= []).push(x.ms); }
  return { rps, n: res.length, p50: pct(ms, 50), p95: pct(ms, 95), p99: pct(ms, 99), err: err.length, errRate: +(err.length / Math.max(1, res.length)).toFixed(3),
    codes: [...new Set(err.map((x) => x.st))].join(","), byPath: Object.fromEntries(Object.entries(byPath).map(([k, a]) => [k, { n: a.length, p50: pct(a, 50), p95: pct(a, 95) }])) };
}

const P = await paths();
const out = { at: Date.now(), base: BASE, mode: STRESS ? "stress" : "load", stages: [] };
if (!STRESS) {
  // 동시 사용자 → 초당 요청: 1명이 1분에 head 1 + 파일 1 정도(자료가 바뀔 때) = 1명 ≈ 초당 1/30
  const users = arg("--users", "300,1000,3000").split(",").map(Number);
  for (const u of users) {
    const rps = Math.max(1, Math.round(u / 30));
    const s = await stage(rps, SEC, P);
    s.users = u;
    out.stages.push(s);
    console.log(`동시 ${u}명(초당 ${rps}번) · ${s.n}번 · 중간 ${s.p50}ms · 95% ${s.p95}ms · 99% ${s.p99}ms · 오류 ${s.err}${s.codes ? ` (${s.codes})` : ""}`);
  }
} else {
  // 초당 요청을 두 배씩 올리며 95%가 1초를 넘거나 오류율 2%를 넘으면 그 앞 단계가 버티는 한계
  const max = +arg("--max", 400);
  for (let rps = 10; rps <= max; rps *= 2) {
    const s = await stage(rps, SEC, P);
    out.stages.push(s);
    console.log(`초당 ${rps}번 · ${s.n}번 · 중간 ${s.p50}ms · 95% ${s.p95}ms · 오류 ${s.err}${s.codes ? ` (${s.codes})` : ""}`);
    if (s.p95 > 1000 || s.errRate > 0.02) { out.breakAt = rps; break; }
  }
  out.holds = out.breakAt ? out.breakAt / 2 : out.stages.at(-1)?.rps;
  console.log(out.breakAt ? `→ 초당 ${out.breakAt}번에서 무너짐, ${out.holds}번까지는 버팀` : `→ 초당 ${out.holds}번까지 버팀(더 올리지 않음)`);
}
out.total = out.stages.reduce((a, s) => a + s.n, 0);
if (OUT) writeFileSync(OUT, JSON.stringify(out, null, 1));
