import { test } from "node:test";
import assert from "node:assert/strict";
import { chunks, clean, pickGemini } from "../tools/brainstorm.mjs";

test("브레인스토밍: 가운뎃점은 쉼표로", () => {
  assert.equal(clean("시황·재료 · 차트"), "시황, 재료, 차트");
});
test("브레인스토밍: 텔레 4096자 안으로 자르기", () => {
  const t = Array.from({ length: 30 }, (_, i) => `문단 ${i} ` + "가".repeat(300)).join("\n\n");
  const c = chunks(t, 1000);
  assert.ok(c.length > 1 && c.every((x) => x.length <= 1000));
  assert.ok(chunks("가".repeat(2500), 1000).every((x) => x.length <= 1000));
});
test("브레인스토밍: 제미나이 최신 pro 먼저, 특수 모델 제외", () => {
  const l = pickGemini(["models/gemini-2.5-flash", "models/gemini-2.5-pro", "models/gemini-3.0-pro", "models/gemini-2.5-flash-image", "models/gemini-3.0-pro-preview-tts", "models/embedding-001"]);
  assert.deepEqual(l, ["gemini-3.0-pro", "gemini-2.5-pro", "gemini-2.5-flash"]);
  assert.deepEqual(pickGemini(["gemini-3.8-flash", "gemini-4-neon", "gemini-2.5-pro"]).slice(0, 2), ["gemini-4-neon", "gemini-2.5-pro"]);
  assert.deepEqual(pickGemini(["gemini-2.5-flash", "gemini-3.1-pro-preview", "gemini-3.1-flash-lite"]), ["gemini-2.5-flash", "gemini-3.1-pro-preview"]);
});
test("브레인스토밍: 비판 모드 관점 4개(개발자, 디자이너, 국장 유저, 미장 유저)", async () => {
  const { PERSONAS } = await import("../tools/brainstorm.mjs");
  assert.equal(PERSONAS.length, 4);
  assert.ok(/개발자/.test(PERSONAS[0]) && /디자이너/.test(PERSONAS[1]) && /국장/.test(PERSONAS[2]) && /미장/.test(PERSONAS[3]));
});
