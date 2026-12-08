// 1분 영상 효과음(12-07 사용자 "슥슥 하는 효과음도 넣어주라"): 파일 없이 노이즈로 직접 만든다(저작권 걱정 없음).
// - 슥슥: 형광펜·취소선·밑줄 강조(mark·focus·glow·slide)가 그어질 때, 펜이 종이를 두 번 긋는 소리
// - 톡: 숫자·칩이 튀어나올 때(pop·pulse) 아주 작은 펜 톡
// - 휙: 장면이 넘어갈 때 작은 바람 소리
// events = [{ t: 초, kind: "scratch" | "tap" | "whoosh" }] → 44.1kHz 16bit 모노 WAV
export function sfxWav(events, total, file, fs) {
  const SR = 44100, N = Math.ceil((total + 0.5) * SR), out = new Float32Array(N);
  let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1;
  // 한 번 긋기: 고역 통과 + 저역 통과 노이즈, 앞은 빠르게 커지고 뒤는 사그라듦, 펜 결(거칠기)로 진폭 떨림
  const stroke = (t0, dur, gain, hp, lp) => {
    const s0 = Math.floor(t0 * SR), n = Math.floor(dur * SR); let h1 = 0, hx = 0, l1 = 0, l2 = 0, grain = 1;
    const rc = 1 / (2 * Math.PI * hp), ah = rc / (rc + 1 / SR), al = 1 - Math.exp(-2 * Math.PI * lp / SR);
    for (let i = 0; i < n && s0 + i < N; i++) {
      const x = rnd(); h1 = ah * (h1 + x - hx); hx = x; l1 += al * (h1 - l1); l2 += al * (l1 - l2);
      if (i % 220 === 0) grain = 0.55 + 0.45 * Math.abs(rnd());
      const p = i / n, env = Math.min(1, p / 0.18) * Math.pow(1 - p, 1.6);
      out[s0 + i] += l2 * env * grain * gain;
    }
  };
  for (const e of events) {
    if (e.t < 0 || e.t > total) continue;
    if (e.kind === "scratch") { const j = 0.9 + 0.2 * Math.abs(rnd()); stroke(e.t, 0.13 * j, 0.9, 1800, 6000); stroke(e.t + 0.17 * j, 0.15 * j, 0.75, 1600, 5200); }
    else if (e.kind === "tap") stroke(e.t, 0.035, 0.5, 1200, 3200);
    else if (e.kind === "whoosh") stroke(e.t, 0.32, 0.35, 300, 1500);
  }
  // 소리 크기 맞추기: 가장 큰 소리를 -16dB 정도로(12-08 사용자 "너무 시끄러워" → 작게)
  let pk = 0; for (const v of out) pk = Math.max(pk, Math.abs(v)); const k = pk ? 0.16 / pk : 1;
  const buf = Buffer.alloc(44 + N * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + N * 2, 4); buf.write("WAVEfmt ", 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(N * 2, 40);
  for (let i = 0; i < N; i++) buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(out[i] * k * 32767))), 44 + i * 2);
  fs.writeFileSync(file, buf);
}

// 장면 HTML 속 data-b/data-t 를 읽어 효과음 시점 목록을 만든다(같은 시점 겹치면 하나만)
// 12-08 사용자 "철컥철컥 너무 시끄러워" → 강조 소리(슥슥·톡)는 빼고 장면 넘어갈 때만 작게(결정 카드 '장면 넘어갈 때만 작게')
export function sfxEvents(scenes) {
  return scenes.slice(1).map((s) => ({ t: s.start, kind: "whoosh" }));
}
export function sfxEventsAll(scenes) {
  const ev = [];
  scenes.forEach((s, i) => {
    if (i > 0) ev.push({ t: s.start, kind: "whoosh" });
    const seen = new Set();
    for (const m of s.h.matchAll(/data-b="(\w+)"[^>]*?data-t="([\d.-]+)"/g)) {
      const [, b, t] = m, kind = ["mark", "focus", "glow", "slide"].includes(b) ? "scratch" : ["pop", "pulse"].includes(b) ? "tap" : null;
      if (!kind) continue; const key = `${kind}${(+t).toFixed(1)}`; if (seen.has(key)) continue; seen.add(key);
      if (+t < s.len - 0.6) ev.push({ t: s.start + +t, kind });
    }
  });
  return ev;
}
