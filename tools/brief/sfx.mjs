// 1분 영상 효과음: 파일 없이 직접 합성(저작권 걱정 없음).
// 12-07 처음 버전: 노이즈 슥슥·톡·휙 → 12-08 사용자 "슥슥 소리 너무 자주 나고 부자연스러움, 다양하게, 강의 듣는 느낌"
// 그래서 이렇게 바꿈:
// - 화면 강조마다 다른 소리: 형광펜 긋기(사각 펠트펜) · 밑줄(펜 쓱) · 동그라미(펜이 한 바퀴 도는 소리) · 취소선(짧은 펜) · 칩(작은 톡) · 장면 넘김(종이 넘기는 소리)
// - 자주 안 나게: 소리끼리 0.65초 이상 띄우고, 장면 하나에 최대 4번, 톡은 장면당 1번
// - 매번 조금씩 다르게: 길이·높낮이·세기를 살짝 흔듦
// - 작게: 가장 큰 소리 약 -10dB, 거친 쉬익(고음) 대신 종이·펜 대역(1~4kHz)만
// events = [{ t: 초, kind }] → 44.1kHz 16bit 모노 WAV
const SR = 44100;

// RBJ 바이쿼드(대역 통과·저역 통과·고역 통과). tune(f)로 소리 상태는 그대로 두고 주파수만 바꿈(뚝 소리 방지)
function biquad(type, f, Q) {
  let b0, b1, b2, a1, a2, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const tune = (f) => { const w = 2 * Math.PI * f / SR, c = Math.cos(w), al = Math.sin(w) / (2 * Q), a0 = 1 + al;
    if (type === "bp") { b0 = al; b1 = 0; b2 = -al; } else if (type === "lp") { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; } else { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; }
    b0 /= a0; b1 /= a0; b2 /= a0; a1 = -2 * c / a0; a2 = (1 - al) / a0; };
  tune(f);
  const run = (x) => { const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
  run.tune = tune; return run;
}

export function sfxWav(events, total, file, fs) {
  const N = Math.ceil((total + 0.5) * SR), out = new Float32Array(N);
  let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1, ur = () => (rnd() + 1) / 2;
  const add = (t0, n, fn) => { const s0 = Math.floor(t0 * SR); for (let i = 0; i < n && s0 + i < N; i++) out[s0 + i] += fn(i, i / n); };
  // 결(종이 섬유): 천천히 바뀌는 무작위 세기
  const grainer = (rate) => { let g = 1, tg = 1, a = Math.exp(-2 * Math.PI * rate / SR); return () => { if (ur() < rate / SR * 3) tg = 0.45 + 0.55 * ur(); g = a * g + (1 - a) * tg; return g; }; };
  // 펜·펠트펜 긋기 공통: 대역 통과 노이즈 + 결 + 모양(env)
  const stroke = (t0, dur, gain, f0, f1, Q, rough, envFn, mod) => {
    const n = Math.floor(dur * SR); const bp = biquad("bp", f0, Q), lp = biquad("lp", 5200, .7); const gr = grainer(rough);
    add(t0, n, (i, p) => { if (i % 64 === 0) bp.tune(f0 + (f1 - f0) * p); return lp(bp(rnd())) * gr() * envFn(p) * (mod ? mod(p) : 1) * gain; });
  };
  const env = (a, r, pw = 1.4) => (p) => Math.min(1, p / a) * (p > 1 - r ? Math.pow((1 - p) / r, pw) : 1);
  for (const e of events) {
    if (e.t < 0 || e.t > total) continue;
    const j = 0.88 + 0.24 * ur(), v = 0.85 + 0.15 * ur(), fj = 0.9 + 0.2 * ur();
    if (e.kind === "marker") stroke(e.t + .03, .5 * j, 2.6 * v, 2100 * fj, 2900 * fj, 1.1, 30, env(.12, .3)); // 형광펜: 사각— 한 번 길게
    else if (e.kind === "uline") stroke(e.t + .02, .34 * j, 2.4 * v, 3000 * fj, 3600 * fj, 1.4, 55, env(.08, .35)); // 밑줄: 쓱
    else if (e.kind === "circle") stroke(e.t + .02, .6 * j, 2.3 * v, 2600 * fj, 3000 * fj, 1.3, 45, env(.08, .22), (p) => 0.55 + 0.45 * Math.abs(Math.sin(Math.PI * 1.8 * p + .4))); // 동그라미: 방향 바뀔 때 세기 출렁
    else if (e.kind === "strike") stroke(e.t + .02, .2 * j, 2.2 * v, 3300 * fj, 3500 * fj, 1.5, 60, env(.1, .4));
    else if (e.kind === "tap") { const f = 1500 * fj, hp = biquad("hp", 2500, .7); add(e.t, Math.floor(.06 * SR), (i) => { const s = i / SR; return (Math.sin(2 * Math.PI * f * s) * Math.exp(-s / .012) * .5 + hp(rnd()) * Math.exp(-s / .003) * .6) * .5 * v; }); }
    else if (e.kind === "page") { // 종이 넘김: 낮은 쉬— + 사각거림 몇 번
      stroke(e.t, .34 * j, 1.6 * v, 900 * fj, 1500 * fj, .8, 20, env(.45, .5, 2));
      for (let k = 0; k < 3; k++) stroke(e.t + .08 + .07 * k + .03 * ur(), .035, 1.1 * v, 2400 + 600 * ur(), 2400, 2, 80, env(.2, .6));
    }
  }
  // 소리 크기: 가장 큰 소리를 약 -10dB(0.32)로. 시작·끝 클릭 방지는 env가 0에서 시작해 필요 없음
  let pk = 0; for (const x of out) pk = Math.max(pk, Math.abs(x)); const k = pk ? 0.32 / pk : 1;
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
