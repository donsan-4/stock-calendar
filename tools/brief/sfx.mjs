// 1분 영상 효과음
// 12-07 처음: 노이즈로 직접 합성한 슥슥·톡·휙 → 12-08 사용자 "부자연스러움, 유튜버들이 쓰는 자연스러운 효과음으로"
// → 실제 녹음 효과음(SFX Kit by Wyzowl, CC0 — 출처 표시 의무 없음, sounds/README.md)을 섞어 씀:
//   형광펜 = 형광펜 긋는 소리, 밑줄 = 펜 한 획, 동그라미 = 마커 한 획, 취소선 = 펜 틱, 칩 = 작은 팝, 장면 넘김 = 부드러운 휙
// - 자주 안 나게: 소리끼리 0.65초 이상, 장면당 최대 4번, 팝은 장면당 1번(sfxEvents)
// - 매번 조금씩 다르게: 획이 여러 개 든 파일은 다른 획을 고르고, 세기를 살짝 흔듦
// events = [{ t: 초, kind }] → 44.1kHz 16bit 모노 WAV. ffmpeg 필요(렌더에서 이미 씀)
import { execFileSync } from "node:child_process"; import path from "node:path";
const SR = 44100, DIR = path.join(path.dirname(new URL(import.meta.url).pathname), "sounds");
const cache = {};
const load = (name) => cache[name] ??= (() => { const b = execFileSync("ffmpeg", ["-loglevel", "error", "-i", path.join(DIR, name + ".flac"), "-ac", "1", "-ar", String(SR), "-f", "f32le", "-"], { maxBuffer: 1 << 26 });
  return new Float32Array(b.buffer, b.byteOffset, b.length / 4); })();
// kind → [파일, [시작초, 끝초] 후보(획 단위), 세기, 소리를 화면보다 얼마나 앞당길지(초)]
const BANK = {
  marker: ["writing-highlighter", [[0, .4]], 1, 0],
  uline: ["writing-pen-draw", [[0, .36], [.4, .86], [.95, 1.3]], 1, 0],
  circle: ["writing-marker-draw", [[0, .46], [.5, 1.06]], 1, 0],
  strike: ["writing-pen-tick", [[0, .25]], .9, 0],
  tap: ["pop-small-in", [[0, .05]], .3, 0],
  page: ["whoosh-medium-soft", [[0, .55]], .75, .12], // 바람 소리 가장 큰 곳이 장면이 바뀌는 순간에 오게
};

export function sfxWav(events, total, file, fs) {
  const N = Math.ceil((total + 0.5) * SR), out = new Float32Array(N);
  let seed = 12345; const ur = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296;
  const pick = {};
  for (const e of events) {
    const bk = BANK[e.kind]; if (!bk || e.t < 0 || e.t > total) continue;
    const [name, segs, g, lead] = bk, src = load(name);
    const k = (pick[e.kind] = ((pick[e.kind] ?? -1) + 1 + (segs.length > 2 && ur() < .3 ? 1 : 0)) % segs.length); // 돌아가며 다른 획
    const a = Math.floor(segs[k][0] * SR), b = Math.min(src.length, Math.floor(segs[k][1] * SR)), n = b - a, f = Math.floor(.012 * SR), gain = g * (0.85 + 0.15 * ur());
    const s0 = Math.floor((e.t - lead) * SR);
    for (let i = 0; i < n; i++) { const o = s0 + i; if (o < 0 || o >= N) continue; const fade = Math.min(1, i / f, (n - i) / f); out[o] += src[a + i] * fade * gain; }
  }
  // 세기: 원본은 아주 조용하게 녹음돼 있음(-20dB 안팎) → 가장 큰 소리를 약 -9dB(0.35)로 맞춤
  let pk = 0; for (const x of out) pk = Math.max(pk, Math.abs(x)); const k = pk ? 0.35 / pk : 1;
  const buf = Buffer.alloc(44 + N * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + N * 2, 4); buf.write("WAVEfmt ", 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(N * 2, 40);
  for (let i = 0; i < N; i++) buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(out[i] * k * 32767))), 44 + i * 2);
  fs.writeFileSync(file, buf);
}

// 장면 HTML 속 data-b/data-t 를 읽어 효과음 시점 목록을 만든다.
// 화면 강조 종류마다 다른 소리, 소리끼리 0.65초 이상 띄움, 장면당 최대 4번(톡은 1번). 중요한 강조(동그라미·형광펜)가 먼저 자리를 잡음
const KIND = { mark: "marker", uline: "uline", circle: "circle", strike: "strike", pop: "tap" };
const RANK = { circle: 0, marker: 1, uline: 2, strike: 3, tap: 4 };
export function sfxEvents(scenes, { gap = 0.65, perScene = 4 } = {}) {
  const ev = [];
  scenes.forEach((s, i) => {
    if (i > 0) ev.push({ t: s.start, kind: "page" });
    const cand = [];
    for (const m of s.h.matchAll(/data-b="(\w+)"[^>]*?data-t="([\d.-]+)"/g)) {
      const kind = KIND[m[1]], t = +m[2]; if (!kind || t >= s.len - 0.6 || t < 0.4) continue;
      cand.push({ t, kind });
    }
    cand.sort((a, b) => RANK[a.kind] - RANK[b.kind] || a.t - b.t);
    const got = []; let taps = 0;
    for (const c of cand) {
      if (got.length >= perScene) break; if (c.kind === "tap" && taps >= 1) continue;
      if (got.some((g) => Math.abs(g.t - c.t) < gap)) continue;
      got.push(c); if (c.kind === "tap") taps++;
    }
    got.sort((a, b) => a.t - b.t).forEach((g) => ev.push({ t: s.start + g.t, kind: g.kind }));
  });
  return ev;
}
