// 테마 일지 + 테마 정정 이력 (12-13, 해자 설계 '기록부터 화면은 나중')
//  1) 테마 일지 ledger-data themes/YYYY-MM-DD.json — 그날 쓰던 분류로 고정한 테마별 돈(대금·비중·종목 수)과 수급.
//     화면(radar)은 열 때마다 지금 분류로 다시 계산하므로, 분류를 고치면 지난날 숫자도 바뀜 → 여기서 그날 것으로 잠가 둠.
//     · 시점: 09:30·10:00·11:00·12:00·13:00·14:00·15:30 (한투 1분 스냅샷, 없으면 키움) + 그날 종목별 테마와 정한 근거(map)
//     · 수급: intraday/inv-날짜.json(마감 잠정) 종목 합계 [개인, 외인, 기관](억)
//     · 사람 기록: 그날 data/leaders.js 항목(있으면) 그대로, 없으면 data/leaders-auto.js 자동 채움(auto:true 표시 그대로)
//     · 한 번 쓰면 다시 안 씀(이미 있으면 건너뜀)
//  2) 테마 정정 이력 ledger-data themefix.jsonl — 사람 정정(SECTOR_FIX·themes-auto fix)이 바뀐 것을 덧붙이기만
//     한 줄: { at(발견 시각), name, before, after, kind(sectormap|auto) }. 장부가 없으면 첫 실행 때 sectormap.js 커밋 기록에서 지난 이력부터 채움(--backfill-fix 로 따로도)
//
//  node tools/themelog.mjs [날짜]        → 일지 + 정정 이력 (GH_TOKEN 필요, kis.yml 19:30 뒤 한 번)
//  node tools/themelog.mjs dry [날짜]    → 올리지 않고 일지 요약만 출력
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { makeThemeOf } from "./themeof.mjs";
import { mdJson } from "./md.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO = process.env.GITHUB_REPOSITORY || "donsan-4/stock-calendar";
const GH = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || "";
const args = process.argv.slice(2);
const DRY = args[0] === "dry";
const BACKFILL = args[0] === "--backfill-fix";
const kst = new Date(Date.now() + 9 * 3600e3);
const DAY = (DRY ? args[1] : args[0]) || kst.toISOString().slice(0, 10);
const BRANCH = "ledger-data";
const CHECK = ["09:30", "10:00", "11:00", "12:00", "13:00", "14:00", "15:30"];

const ghH = () => ({ ...(GH ? { authorization: `Bearer ${GH}` } : {}), "x-github-api-version": "2022-11-28", "user-agent": "donsan-themelog" });
async function ghGet(p, ref) {
  if (GH) {
    const r = await fetch(`https://api.github.com/repos/${REPO}/contents/${p}?ref=${ref}`, { headers: ghH() }).catch(() => null);
    if (r?.status === 404) return null;
    if (r?.ok) { const j = await r.json(); const text = j.content ? Buffer.from(j.content, "base64").toString("utf8") : await (await fetch(j.download_url)).text(); return { text, sha: j.sha }; }
  }
  const r = await fetch(`https://raw.githubusercontent.com/${REPO}/${ref}/${p}?t=${Date.now()}`).catch(() => null);
  return r?.ok ? { text: await r.text(), sha: null } : null;
}
async function ghPut(p, text, msg, sha) {
  const r = await fetch(`https://api.github.com/repos/${REPO}/contents/${p}`, {
    method: "PUT", headers: { ...ghH(), "content-type": "application/json" },
    body: JSON.stringify({ message: msg, branch: BRANCH, content: Buffer.from(text).toString("base64"), ...(sha ? { sha } : {}) }),
  });
  if (!r.ok) throw new Error(`올리기 실패 ${p} HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
}
const json = async (p, ref = "movers-data") => { if (ref === "movers-data") return mdJson(p, "donsan-themelog"); const g = await ghGet(p, ref); try { return g ? JSON.parse(g.text) : null; } catch { return null; } };
function runJs(src) { const window = {}; vm.runInNewContext(src || "", { window }); return window; }
async function mainJs(p) { const g = await ghGet(p, "main"); return runJs(g?.text ?? (fs.existsSync(path.join(ROOT, p)) ? fs.readFileSync(path.join(ROOT, p), "utf8") : "")); }
const r1 = (v) => Math.round(v * 10) / 10;

// ── 1) 테마 일지
export function buildDay(day, intra, inv, themeWhy, news, leaders) {
  const snaps = intra?.snaps || [];
  const map = {}; // code → [이름, 테마, 근거]
  const rowsOf = (sn) => {
    const m = new Map();
    for (const k of ["s", "up", "up2", "view"]) for (const r of sn[k] || []) {
      const [code, name, rate, amt] = r;
      if (!code || amt == null) continue;
      const o = m.get(code);
      if (!o || amt > o.amt) m.set(code, { code, name, rate, amt, high: k === "s" ? r[4] : o?.high });
    }
    return [...m.values()];
  };
  const themeOfCode = (code, name) => {
    if (!map[code]) { const w = themeWhy(name, news); map[code] = [name, w?.th || null, w?.src || null]; }
    return map[code][1];
  };
  const at = {};
  for (const t of CHECK) {
    const sn = [...snaps].reverse().find((x) => x.t <= t && x.t >= (t === "09:30" ? "09:00" : "09:00"));
    if (!sn) continue;
    const rows = rowsOf(sn);
    const total = rows.reduce((s, x) => s + x.amt, 0) || 1;
    const g = new Map();
    for (const x of rows) {
      const th = themeOfCode(x.code, x.name) || "미분류";
      const o = g.get(th) || { name: th, amt: 0, amtUp: 0, n: 0, up: 0, top: [] };
      o.amt += x.amt; o.n++;
      if (x.rate > 0) { o.amtUp += x.amt; o.up++; }
      o.top.push([x.code, x.name, x.rate, r1(x.amt)]);
      g.set(th, o);
    }
    at[t] = { snap: sn.t, total: r1(total), themes: [...g.values()].sort((a, b) => b.amt - a.amt).map((o) => ({ name: o.name, amt: r1(o.amt), share: r1((o.amt / total) * 100), amtUp: r1(o.amtUp), n: o.n, up: o.up, top: o.top.sort((a, b) => b[3] - a[3]).slice(0, 5) })) };
  }
  let flow = null;
  if (inv?.by && inv.date === day) {
    const g = {};
    for (const [code, v] of Object.entries(inv.by)) {
      const th = map[code]?.[1] || "미분류";
      const o = (g[th] ||= [0, 0, 0]);
      v.forEach((x, i) => { if (x != null) o[i] = r1(o[i] + x); });
    }
    flow = { t: inv.t, kind: inv.kind, note: inv.note || null, cols: ["개인", "외인", "기관"], unit: "억", themes: g };
  }
  return { date: day, made: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 19), src: intra?.source || null, unit: "억(그 시각까지 누적 대금)",
    universe: "대금 상위 60 + 상승률 상위 + 조회순위 종목(레이더와 같은 범위)", at, flow, leaders: leaders || null, map };
}

// ── 2) 테마 정정 이력
const fixOf = (W, AUTO) => {
  const o = {};
  for (const [k, v] of Object.entries(W.SECTOR_FIX || {})) o[`sectormap|${k}`] = String(v);
  for (const [k, v] of Object.entries(AUTO || {})) if (v?.fix && v.th) o[`auto|${k}`] = v.th;
  return o;
};
export function diffFix(prev, cur, at) {
  const out = [];
  for (const k of new Set([...Object.keys(prev), ...Object.keys(cur)])) {
    if (prev[k] === cur[k]) continue;
    const [kind, name] = k.split("|");
    out.push({ at, name, before: prev[k] ?? null, after: cur[k] ?? null, kind });
  }
  return out;
}
const lastState = (lines) => { const s = {}; for (const l of lines) { const k = `${l.kind}|${l.name}`; if (l.after == null) delete s[k]; else s[k] = l.after; } return s; };

// 지난 정정: main 의 data/sectormap.js 커밋마다 SECTOR_FIX 를 직전과 비교(GitHub API, 저장소 기록이 얕아도 됨)
async function pastFix() {
  const revs = [];
  for (let page = 1; page <= 10; page++) {
    const r = await fetch(`https://api.github.com/repos/${REPO}/commits?sha=main&path=data/sectormap.js&per_page=100&page=${page}`, { headers: ghH() });
    if (!r.ok) throw new Error(`커밋 목록 실패 HTTP ${r.status}`);
    const list = await r.json();
    revs.push(...list.map((c) => [c.sha, c.commit.committer.date]));
    if (list.length < 100) break;
  }
  revs.reverse();
  let prev = {};
  const rows = [];
  for (const [h, iso] of revs) {
    const g = await ghGet("data/sectormap.js", h);
    const cur = fixOf(runJs(g?.text || ""), {});
    const at = new Date(Date.parse(iso) + 9 * 3600e3).toISOString().slice(0, 19);
    rows.push(...diffFix(prev, cur, at).map((r) => ({ ...r, commit: h.slice(0, 7) })));
    prev = cur;
  }
  return rows;
}

async function appendFix(rows) {
  if (!rows.length) return 0;
  for (let i = 0; i < 4; i++) {
    const g = await ghGet("themefix.jsonl", BRANCH);
    const have = new Set((g?.text || "").split("\n").filter(Boolean));
    const add = rows.map((r) => JSON.stringify(r)).filter((l) => !have.has(l));
    if (!add.length) return 0;
    try { await ghPut("themefix.jsonl", (g?.text || "") + add.join("\n") + "\n", `테마 정정 ${add.length}건`, g?.sha); return add.length; }
    catch (e) { if (!/HTTP (409|422)/.test(e.message) || i === 3) throw e; await new Promise((s) => setTimeout(s, 1500 * (i + 1))); }
  }
  return 0;
}

async function main() {
  if (BACKFILL) {
    const rows = await pastFix();
    console.log(`지난 정정 ${rows.length}건`);
    if (args[1] === "dry") { rows.slice(0, 20).forEach((r) => console.log(JSON.stringify(r))); return; }
    console.log(`올림 ${await appendFix(rows)}건`);
    return;
  }
  const W = { ...(await mainJs("data/leaders.js")), ...(await mainJs("data/sectormap.js")), ...(await mainJs("data/themes-hist.js")) };
  const AUTO = (await json("themes-auto.json")) || {};
  const { themeWhy } = makeThemeOf(W, AUTO, DAY);
  let intra = await json(`intraday/kis-${DAY}.json`);
  if (intra?.date !== DAY) intra = await json(`intraday/${DAY}.json`);
  const inv = await json(`intraday/inv-${DAY}.json`);
  const news = (await json(`intraday/radar-news-${DAY}.json`)) || {};

  // 정정 이력: 장 여부 상관없이 매번 비교
  if (!DRY && GH) {
    let g = await ghGet("themefix.jsonl", BRANCH);
    // 장부가 아직 없으면 지난 정정부터 채움(sectormap.js 커밋 기록, 한 번만)
    if (!g) { console.log(`지난 정정 ${await appendFix(await pastFix())}건 채움`); g = await ghGet("themefix.jsonl", BRANCH); }
    const prev = lastState((g?.text || "").split("\n").filter(Boolean).map((l) => JSON.parse(l)));
    const n = await appendFix(diffFix(prev, fixOf(W, AUTO), kst.toISOString().slice(0, 19)));
    console.log(`테마 정정 이력: 새로 ${n}건`);
  }

  if (intra?.date !== DAY) { console.log(`테마 일지: ${DAY} 장중 자료 없음 — 건너뜀`); return; }
  // 주도주 칸: 사람 기록 우선, 없으면 자동 채움(테마 정하기 W 에는 안 섞음 — 분류가 바뀌지 않게)
  const autoLead = ((await mainJs("data/leaders-auto.js")).LEADERS || {})[DAY];
  const out = buildDay(DAY, intra, inv, themeWhy, news, (W.LEADERS || {})[DAY] || autoLead);
  const top = (t) => (out.at[t]?.themes || []).filter((x) => x.name !== "미분류").slice(0, 3).map((x) => `${x.name} ${Math.round(x.amt)}억(${x.share}%)`).join(", ");
  console.log(`테마 일지 ${DAY}: 시점 ${Object.keys(out.at).join(",")} · 종목 ${Object.keys(out.map).length}개 · 미분류 ${Object.values(out.map).filter((x) => !x[1]).length}개`);
  for (const t of Object.keys(out.at)) console.log(`  ${t} ${top(t)}`);
  if (DRY) return;
  if (!GH) { console.log("GH_TOKEN 없음 — 안 올림"); return; }
  const p = `themes/${DAY}.json`;
  if (await ghGet(p, BRANCH)) { console.log(`${p} 이미 있음 — 안 고침`); return; }
  await ghPut(p, JSON.stringify(out), `테마 일지 ${DAY}`);
  console.log(`올림 ${p}`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
