// 녹화 원본(.raw) → 저장소에 올릴 시험 자료(fixtures)
//  시세 원자료(movers-data: 중계 /v1/md·/v1/ls)는 공개 저장소에 그대로 올리면 안 됨(재배포 위험, 12-20 비공개 이전)
//   → 종목 이름·코드·미국 티커를 '종목001'·'900001'·'TKA' 같은 가짜로 바꾸고, 분 단위 스냅샷은 30분 간격(+12시·15시20분 앞뒤·마지막)만 남김
//  공개 브랜치에 이미 있는 자료(market·disclosure·brief·trend)는 그대로
import { readFileSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { RAW, FIX, loadIndex } from "./server.mjs";

const ix = loadIndex(RAW);
if (!ix) { console.log("녹화 원본이 없음: node tests/e2e/record.mjs 먼저"); process.exit(1); }
const isMd = (k) => /donsan-relay[^/]*\/v1\/(md|ls)\//.test(k);
const CODE = /^[0-9][0-9A-Z]{4,5}$/; // 6자리(+키움 서버가 영문 섞인 새 코드를 5자리로 잘라 보내는 것까지)
const files = Object.entries(ix.files).map(([k, v]) => ({ k, v, j: (() => { try { return JSON.parse(readFileSync(join(RAW, v.file), "utf8")); } catch { return null; } })() }));

// 1) 종목 이름·코드 모으기
const names = new Map(), codes = new Map(), tick = new Map();
const addName = (n) => { if (typeof n === "string" && n.length >= 2 && !names.has(n)) names.set(n, `종목${String(names.size + 1).padStart(3, "0")}`); };
const addCode = (c) => { if (typeof c === "string" && CODE.test(c) && !codes.has(c)) codes.set(c, String(900001 + codes.size)); };
const AZ = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const addTick = (t) => { if (typeof t === "string" && /^[A-Z.]{1,6}$/.test(t) && !tick.has(t)) { const i = tick.size; tick.set(t, "T" + AZ[Math.floor(i / 26) % 26] + AZ[i % 26]); } };
function collect(o, fields) {
  if (Array.isArray(o)) {
    if (o.length >= 2 && typeof o[0] === "string" && CODE.test(o[0]) && typeof o[1] === "string") { addCode(o[0]); addName(o[1]); }
    if (fields?.[1] === "tk") { addTick(o[1]); addName(o[2]); }
    o.forEach((x) => collect(x, fields));
  } else if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) { if (CODE.test(k)) addCode(k); collect(v, o.fields || fields); }
}
for (const f of files) if (isMd(f.k) && f.j) {
  collect(f.j);
  if (/themes-auto|radar-news/.test(f.k) && !Array.isArray(f.j)) Object.keys(f.j).forEach(addName);
  if (/radar-group/.test(f.k)) { (f.j.groups || []).forEach((g) => (g.stocks || []).forEach(addName)); Object.keys(f.j.audit || {}).forEach(addName); Object.keys(f.j.out || {}).forEach(addName); }
}
const byLen = [...names.keys()].sort((a, b) => b.length - a.length);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NAME_RE = byLen.length ? new RegExp(byLen.map(esc).join("|"), "g") : null;
const swapStr = (s) => (codes.has(s) ? codes.get(s) : tick.has(s) ? tick.get(s) : NAME_RE ? s.replace(NAME_RE, (m) => names.get(m)) : s);
const swap = (o) => Array.isArray(o) ? o.map(swap) : o && typeof o === "object" ? Object.fromEntries(Object.entries(o).map(([k, v]) => [swapStr(k), swap(v)])) : typeof o === "string" ? swapStr(o) : o;

// 2) 스냅샷 줄이기
const toM = (t) => { const m = String(t || "").match(/(\d{2}):?(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
const keepSnap = (s, i, a) => { const m = toM(s.t); return i === a.length - 1 || m == null || m % 30 === 0 || (m >= 710 && m <= 725) || (m >= 915 && m <= 935); };
const thin = (j) => (j && Array.isArray(j.snaps) ? { ...j, snaps: j.snaps.filter(keepSnap) } : j);

rmSync(FIX, { recursive: true, force: true });
mkdirSync(FIX, { recursive: true });
const out = { at: ix.at, kst: ix.kst, note: "시세 원자료는 가짜 이름·코드로 바꾼 시험 자료(tests/e2e/make-fixtures.mjs)", files: {} };
let before = 0, after = 0;
// 녹화 중 자료 번호(sha)가 바뀌어 두 번 받은 파일은, 다시 틀 때 쓰는 /v1/head 번호의 것만 남김
const head = files.find((f) => /\/v1\/head$/.test(f.k))?.j || {};
const live = new Set([...Object.values(head.b || {}), ...Object.values(head.p || {})]);
for (const f of files) {
  const sh = f.k.match(/[0-9a-f]{40}/)?.[0];
  if (sh && !live.has(sh)) continue;
  const raw = readFileSync(join(RAW, f.v.file));
  before += raw.length;
  const body = f.j == null ? raw : Buffer.from(JSON.stringify(isMd(f.k) ? swap(thin(f.j)) : f.j));
  writeFileSync(join(FIX, f.v.file), body);
  after += body.length;
  out.files[f.k] = f.v;
}
writeFileSync(join(FIX, "index.json"), JSON.stringify(out, null, 1));
// 원본 이름이 남았는지 마지막 확인(시세 원자료 파일만)
let leak = 0;
for (const f of files) if (isMd(f.k) && !/\/ls\//.test(f.k)) { const t = readFileSync(join(FIX, f.v.file), "utf8"); for (const c of codes.keys()) if (t.includes(`"${c}"`)) leak++; }
console.log(`시험 자료 ${files.length}개 · 종목 ${names.size}·코드 ${codes.size}·티커 ${tick.size} 가짜로 · ${(before / 1e6).toFixed(1)}MB → ${(after / 1e6).toFixed(1)}MB · 남은 진짜 코드 ${leak}`);
if (leak) process.exit(1);
