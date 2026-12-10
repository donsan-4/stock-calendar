// Claude 호출 공통(12-10): 미장 회사 소개(usdesc.mjs)·해외뉴스 판정(usnewsen.mjs)
//  ANTHROPIC_API_KEY 없으면 null. SDK는 워크플로가 키 있을 때만 /tmp/sdk 에 설치(ANTHROPIC_SDK = 그 파일 주소)
//  옵션이 안 맞아 거절되면(400) 기본 옵션으로 한 번 더. 실패 이유는 로그에 남김
let client = null;
async function getClient(tag) {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  if (client) return client;
  try {
    const m = await import(process.env.ANTHROPIC_SDK || "@anthropic-ai/sdk");
    const Anthropic = m.default?.default || m.default || m.Anthropic;
    client = new Anthropic();
    return client;
  } catch (e) { console.warn(`[${tag}] SDK 없음: ${e.message}`); return null; }
}
// system, user → 응답 글(JSON 객체 부분만 파싱해서 돌려줌). 실패하면 null
export async function askJson(tag, system, user, maxTokens = 8000) {
  const c = await getClient(tag);
  if (!c) return null;
  const base = { model: "claude-opus-5-5", max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] };
  const tries = [
    () => c.beta.messages.create({ ...base, output_config: { effort: "low" }, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }),
    () => c.messages.create({ ...base, output_config: { effort: "low" } }),
    () => c.messages.create(base),
  ];
  for (const [i, run] of tries.entries()) {
    try {
      const res = await run();
      if (res.stop_reason === "refusal") { console.warn(`[${tag}] 거절`); return null; }
      const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
      const m = text.match(/\{[\s\S]*\}/);
      if (!m) { console.warn(`[${tag}] JSON 없음: ${text.slice(0, 120)}`); return null; }
      console.log(`[${tag}] Claude 응답 받음(시도 ${i + 1}, 입력 ${res.usage?.input_tokens ?? "?"} 출력 ${res.usage?.output_tokens ?? "?"})`);
      return JSON.parse(m[0]);
    } catch (e) {
      console.warn(`[${tag}] Claude 실패(시도 ${i + 1}): ${e.status || ""} ${String(e.message).slice(0, 200)}`);
      if (e.status && e.status !== 400 && e.status !== 404) return null; // 키·크레딧·한도 문제는 옵션 바꿔도 같음
    }
  }
  return null;
}
