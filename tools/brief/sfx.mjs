// 1분 영상 효과음 — 쇼츠에서 가장 많이 쓰는 소리를 '적절하게'(12-08 사용자)
// 실제 녹음 효과음(SFX Kit by Wyzowl, CC0, sounds/README.md). 직접 합성 소리는 안 씀(12-08 사용자 "부자연스러움").
// 규칙(12-08 사용자 "너무 시끄러워, 철컥철컥" → 결정 '장면 넘어갈 때만 작게' 다음 단계):
//  - 장면 넘김 = 휙(작게). 첫 장면 = 붐 한 번 + 제목 타자 소리.
//  - 장면마다 핵심 강조 1번 = 띵(돈의 양 장면은 '차칭' 금전등록기). 숫자·칩 팝은 장면당 1번.
//  - 소리끼리 0.8초 이상, 장면당 최대 2번(휙 빼고). 정리 장면 = 붐, 마지막 장면 = 차임.
import { execFileSync } from "node:child_process"; import path from "node:path";
const SR = 44100, DIR = path.join(path.dirname(new URL(import.meta.url).pathname), "sounds");
const cache = {};
const load = (name) => cache[name] ??= (() => {
  const b = execFileSync("ffmpeg", ["-loglevel", "error", "-i", path.join(DIR, name + ".flac"), "-ac", "1", "-ar", String(SR), "-f", "f32le", "-"], { maxBuffer: 1 << 26 });
  const a = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); let pk = 0; for (const x of a) pk = Math.max(pk, Math.abs(x));
  if (pk) for (let i = 0; i < a.length; i++) a[i] /= pk; return a; })(); // 파일마다 녹음 크기가 달라 먼저 맞춤
// kind → [파일, 세기(0~1), 앞당김(초), 최대 길이(초)]
const BANK = {
  whoosh: ["whoosh-medium-soft", .35, .12, .6],
  ding: ["tone-ding-mid", .42, 0, .9],
  cash: ["money-register", .5, .05, .9],
  pop: ["pop-small-in", .38, 0, .1],
  boom: ["boom-hit-soft", .6, 0, 1],
  type: ["keyboard-typing-quick-short", .25, 0, .7],
  chime: ["notification-success-chime", .4, 0, 1],
};
export function sfxWav(events, total, file, fs) {
  const N = Math.ceil((total + 0.5) * SR), out = new Float32Array(N);
  for (const e of events) {
    const bk = BANK[e.kind]; if (!bk || e.t < 0 || e.t > total) continue;
    const [name, g, lead, max] = bk, src = load(name), n = Math.min(src.length, Math.floor(max * SR)), f = Math.floor(.03 * SR), s0 = Math.floor((e.t - lead) * SR);
    for (let i = 0; i < n; i++) { const o = s0 + i; if (o < 0 || o >= N) continue; out[o] += src[i] * g * Math.min(1, (n - i) / f); }
  }
  // 전체 크기: 가장 큰 소리 약 -12dB(0.25). 섞이면서 커진 곳만 눌러 줌
  let pk = 0; for (const x of out) pk = Math.max(pk, Math.abs(x)); const k = pk > 0.25 ? 0.25 / pk : 1;
  const buf = Buffer.alloc(44 + N * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + N * 2, 4); buf.write("WAVEfmt ", 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(N * 2, 40);
  for (let i = 0; i < N; i++) buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(out[i] * k * 32767))), 44 + i * 2);
  fs.writeFileSync(file, buf);
}
// 장면 HTML(data-b/data-t)에서 시점을 골라 장면마다 소리 계획
export function sfxEvents(scenes) {
  const ev = [], last = scenes.length - 1;
  scenes.forEach((s, i) => {
    if (i > 0) ev.push({ t: s.start, kind: "whoosh" });
    const at = (re) => [...s.h.matchAll(re)].map((m) => +m[1]).filter((t) => t >= 0.3 && t < s.len - 0.6).sort((a, b) => a - b);
    const marks = at(/data-b="(?:mark|focus|glow)"[^>]*?data-t="([\d.-]+)"/g), pops = at(/data-b="(?:pop|pulse)"[^>]*?data-t="([\d.-]+)"/g);
    const got = [];
    const add = (t, kind) => { if (t == null || got.length >= 2 || got.some((g) => Math.abs(g.t - t) < 0.8)) return; got.push({ t, kind }); };
    if (i === 0) { ev.push({ t: 0.15, kind: "boom" }, { t: 0.5, kind: "type" }); }
    else if (i === last) add(marks[0] ?? 0.5, "chime");
    else if (i === last - 1) add(marks[0], "boom");
    else { add(marks[0], /돈의 양/.test(s.h) ? "cash" : "ding"); add(pops[0], "pop"); }
    got.forEach((g) => ev.push({ t: s.start + g.t, kind: g.kind }));
  });
  return ev;
}
