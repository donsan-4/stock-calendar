// Claude x 제미나이 브레인스토밍(12-20 사용자 "니네둘이 브레인스토밍 할 수 있냐")
//  수동 실행(.github/workflows/brainstorm.yml): 주제와 주고받을 횟수를 넣으면 Claude가 먼저 의견, 제미나이가 반박·보탬, 번갈아 N번
//  마지막에 Claude가 한국어 정리본(합의점, 갈린 점, 추천)을 씀
//  결과는 비공개: 저장소에 커밋하지 않고 Actions 로그에도 본문을 찍지 않음. 사장님 텔레 DM(글 + .md 파일)으로만 보냄
//  비용: Claude는 한 번 실행 상한 BS_MAX_USD(기본 $0.5)를 넘으면 거기서 멈추고 정리. 오늘 운영 장부(ai-cost.json)가 이미 하루 상한이면 시작 안 함
//  제미나이 모델: 키로 모델 목록을 받아 최신 neon(사용자 지정 12-20), 없으면 pro, flash 순으로 자동. GEMINI_MODEL로 덮어쓰기
import { readFileSync, writeFileSync } from "node:fs";
import { costOf } from "./claude.mjs";

const env = process.env;
const usd = (v) => `$${v.toFixed(3)}`;
// 시간 상한(12-20 첫 비판 토론이 제미나이 붐빔으로 30분 넘김): 넘으면 새 바퀴를 시작하지 않고 거기까지 정리해서 보냄(작업 시간 초과로 통째로 날아가는 것 방지)
const T0 = Date.now(), MAX_MIN = +(env.BS_MAX_MIN || 25) || 25;
const overTime = () => (Date.now() - T0) / 6e4 >= MAX_MIN;

// 가운뎃점은 "AI 티남"(사용자 12-09) → 프롬프트로 막고, 그래도 나오면 쉼표로
export const clean = (s) => String(s || "").replace(/\s*·\s*/g, ", ").trim();

// 텔레그램 한 메시지 4096자 제한 → 문단 경계에서 자름
export function chunks(text, max = 3800) {
  const out = []; let cur = "";
  for (const para of String(text).split(/\n(?=\n)/)) {
    if ((cur + para).length > max && cur) { out.push(cur.trim()); cur = ""; }
    if (para.length > max) { for (let i = 0; i < para.length; i += max) out.push(para.slice(i, i + max).trim()); continue; }
    cur += para;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.filter(Boolean);
}

// 모델 목록에서 generateContent 되는 gemini-X.Y-pro / flash 중 최신(미리보기·실험·tts·image 등 특수 모델 제외)
export function pickGemini(names) {
  const all = names.map((n) => n.replace(/^models\//, ""));
  const neon = all.filter((n) => /^gemini-\d+(\.\d+)?-neon(-latest)?$/.test(n)); // 12-20 사용자 "neon 쓰라고해라" → 최신 neon 먼저
  let ok = all.filter((n) => /^gemini-\d+(\.\d+)?-(pro|flash)(-latest)?$/.test(n));
  const pre = all.filter((n) => /^gemini-\d+(\.\d+)?-(pro|flash)/.test(n) && !ok.includes(n) && !/tts|image|audio|live|lite|embed/.test(n)); // 미리보기는 정식 뒤 예비
  const ver = (n) => parseFloat(n.match(/^gemini-(\d+(?:\.\d+)?)/)[1]);
  const sort = (arr) => arr.sort((a, b) => ver(b) - ver(a) || (a.endsWith("-latest") ? 1 : 0) - (b.endsWith("-latest") ? 1 : 0));
  return [...sort(neon), ...sort(ok.filter((n) => n.includes("-pro"))), ...sort(ok.filter((n) => n.includes("-flash"))), ...sort(pre.filter((n) => n.includes("-pro"))), ...sort(pre.filter((n) => n.includes("-flash")))];
}

const STYLE = [
  "한국어로만 답한다. 가운뎃점(·) 문자는 절대 쓰지 않는다. 번호는 1. 2. 형식으로 쓴다(①② 금지).",
  "자연스러운 대화체로, 짧은 문단과 줄바꿈. 한 번에 700자 안쪽.",
  "상대 의견에 무조건 맞장구치지 말고, 동의할 건 동의하되 약한 고리는 근거와 함께 반박하고 더 나은 대안을 낸다.",
  "구체적으로: 실제로 해 볼 수 있는 행동, 숫자, 예시를 든다. 모르는 최신 사실은 단정하지 말고 '확인 필요'라고 쓴다.",
].join("\n");

export const PERSONAS = [
  "20년 차 시니어 개발자(코드 구조, 유지보수, 성능, 장애, 보안, 테스트 관점)",
  "20년 차 웹, 앱 디자이너(정보 구조, 시각 위계, 가독성, 첫인상, 모바일 사용성 관점)",
  "국장 단타 트레이더 유저(장중에 빨리 돈 되는 정보를 찾는 사람, 키움 HTS와 텔레방을 같이 보는 사람)",
  "미장 장기 투자 유저(ETF와 빅테크에 적립식으로 넣는 직장인, 단타 앱에 거부감 있는 사람)",
];
const DONSAN = "배경: '돈산 국장노트'(donsan.kr)는 한국 주식 단타 트레이더용 앱이다. 핵심은 등락률이 아니라 돈(거래대금)의 흐름을 테마별로 추적하는 것. 1분시황(카드뉴스, 1분 영상), 당일뉴스(신선, 연속, 확장 재료 라벨), 실시간 주도테마, 일정이슈 탭이 있고 미장노트로 확장 중. 운영자는 1인 개발자이며 텔레그램 방, 스레드(SNS)로 홍보한다. 투자 권유로 보이면 안 된다(유사투자자문 규제).";

function transcript(topic, ctx, turns, who) {
  const log = turns.map((t) => `[${t.who}]\n${t.text}`).join("\n\n");
  return `${ctx ? ctx + "\n\n" : ""}브레인스토밍 주제: ${topic}\n\n${log ? "지금까지 대화:\n\n" + log + "\n\n" : ""}이제 ${who} 차례다. ${log ? "바로 앞 의견에 답하면서 생각을 한 단계 더 밀어붙여라." : "첫 의견을 내라. 핵심 아이디어 3개 안팎과 각각의 이유."}`;
}

// ---- Claude
let claude = null, claudeUsd = 0;
const CLAUDE_MODEL = env.BS_CLAUDE_MODEL || "claude-sonnet-5-5";
async function askClaude(system, user, maxTokens = 4000) {
  if (!claude) {
    const m = await import(env.ANTHROPIC_SDK || "@anthropic-ai/sdk");
    const A = m.default?.default || m.default || m.Anthropic;
    claude = new A();
  }
  const res = await claude.messages.create({ model: CLAUDE_MODEL, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] });
  const c = costOf(CLAUDE_MODEL, res.usage); claudeUsd += c;
  console.log(`Claude(${CLAUDE_MODEL}) 입력 ${res.usage?.input_tokens} 출력 ${res.usage?.output_tokens}, ${usd(c)} / 이번 실행 ${usd(claudeUsd)}`);
  return clean(res.content.filter((b) => b.type === "text").map((b) => b.text).join(""));
}

// ---- 제미나이(REST, 패키지 없이)
const GBASE = "https://generativelanguage.googleapis.com/v1beta";
let gModels = null;
async function geminiCandidates() {
  if (env.GEMINI_MODEL) return [env.GEMINI_MODEL];
  const r = await fetch(`${GBASE}/models?pageSize=200`, { headers: { "x-goog-api-key": env.GEMINI_API_KEY }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`제미나이 모델 목록 실패 ${r.status}`);
  const j = await r.json();
  const names = (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes("generateContent")).map((m) => m.name);
  const list = pickGemini(names);
  if (!list.length) throw new Error("쓸 수 있는 제미나이 모델 없음");
  return list;
}
let gemUsed = "";
async function askGemini(system, user) {
  gModels = gModels || await geminiCandidates();
  let lastErr = "";
  for (const model of gModels) {
    let r;
    for (let a = 0; a < 4; a++) { // 503(붐빔), 500은 잠깐 기다렸다 다시(12-20 첫 실행이 503으로 끊김)
      r = await fetch(`${GBASE}/models/${model}:generateContent`, {
        method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: user }] }], generationConfig: { maxOutputTokens: 8192 } }),
        signal: AbortSignal.timeout(180000),
      }).catch((e) => ({ ok: false, status: 599, text: async () => e.message }));
      if (r.ok || ![500, 502, 503, 504, 599].includes(r.status) || overTime()) break;
      console.warn(`제미나이 ${model} ${r.status}, ${15 * (a + 1)}초 뒤 다시`);
      await new Promise((ok) => setTimeout(ok, 15000 * (a + 1)));
    }
    if (!r.ok) {
      lastErr = `${model} ${r.status} ${(await r.text()).slice(0, 160).replace(/\s+/g, " ")}`;
      console.warn(`제미나이 실패: ${lastErr}`);
      if ([400, 403, 404, 429, 500, 502, 503, 504, 599].includes(r.status)) { gModels = gModels.filter((m) => m !== model); continue; } // 무료 등급에 없는 모델 등 → 다음 후보
      throw new Error(lastErr);
    }
    const j = await r.json();
    const text = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
    if (!text.trim()) { lastErr = `${model} 빈 응답(${j.candidates?.[0]?.finishReason || "?"})`; console.warn(lastErr); continue; }
    if (gemUsed !== model) { gemUsed = model; }
    console.log(`제미나이(${model}) 출력 ${j.usageMetadata?.candidatesTokenCount ?? "?"} 토큰`);
    return clean(text);
  }
  throw new Error(`제미나이 응답 없음: ${lastErr}`);
}

// ---- 텔레그램 DM
async function tg(method, body, isForm) {
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, isForm ? { method: "POST", body } : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`텔레그램 ${method} ${r.status}`);
}

async function main() {
  const topic = (env.BS_TOPIC || "").trim();
  const rounds = Math.max(1, Math.min(6, parseInt(env.BS_ROUNDS || "3", 10) || 3));
  const maxUsd = +(env.BS_MAX_USD || 0.5) || 0.5;
  let ctx = env.BS_CONTEXT === "없음" ? "" : DONSAN;
  if (ctx && env.BS_CONTEXT_FILE) try { ctx = "배경 자료(앱 현황):\n" + readFileSync(env.BS_CONTEXT_FILE, "utf8"); } catch {}
  const critic = env.BS_MODE === "비판";
  if (!topic) throw new Error("주제가 비었어요");
  for (const k of ["ANTHROPIC_API_KEY", "GEMINI_API_KEY", "TELEGRAM_BOT_TOKEN", "BS_OWNER"]) if (!env[k]) throw new Error(`${k} 없음`);

  // 오늘 운영 장부가 이미 하루 상한이면 시작 안 함(장부는 읽기만, market-data 브랜치에 쓰지 않음)
  try {
    const s = JSON.parse(readFileSync(env.AI_COST_FILE || "/tmp/ai-cost.json", "utf8"));
    const day = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
    if (s.day === day && s.usd >= (s.limit || 2)) throw new Error(`오늘 AI 하루 상한 도달($${s.usd.toFixed(2)})이라 쉬어요`);
  } catch (e) { if (/상한/.test(e.message)) throw e; }

  if (critic) return runCritic(topic, ctx, Math.max(1, Math.min(PERSONAS.length * 2, parseInt(env.BS_ROUNDS || "4", 10) || 4)), maxUsd);
  const sysC = `너는 Claude다. 제미나이(Google AI)와 브레인스토밍 중이다.\n${STYLE}`;
  const sysG = `너는 제미나이다. Claude(Anthropic AI)와 브레인스토밍 중이다.\n${STYLE}`;
  const turns = [];
  let stopped = "";
  for (let i = 0; i < rounds; i++) {
    if (claudeUsd >= maxUsd) { stopped = `Claude 비용 상한 ${usd(maxUsd)} 도달로 ${i}번째에서 멈춤`; break; }
    if (overTime()) { stopped = `시간 상한 ${MAX_MIN}분 넘어 ${i}번째에서 멈추고 정리`; break; }
    try {
      turns.push({ who: "Claude", text: await askClaude(sysC, transcript(topic, ctx, turns, "Claude")) });
      turns.push({ who: "제미나이", text: await askGemini(sysG, transcript(topic, ctx, turns, "제미나이")) });
    } catch (e) { stopped = `${i + 1}번째에서 끊김(${e.message.slice(0, 80)}), 거기까지 정리`; console.warn(stopped); if (!turns.length) throw e; break; }
    console.log(`${i + 1}/${rounds}번 주고받음`);
  }
  const sumUser = `${ctx ? ctx + "\n\n" : ""}브레인스토밍 주제: ${topic}\n\n대화 전체:\n\n${turns.map((t) => `[${t.who}]\n${t.text}`).join("\n\n")}\n\n위 대화를 운영자가 1분 안에 읽게 정리하라. 형식:\n한 줄 결론\n\n합의점\n1. ...\n\n갈린 점(누가 무엇을 왜)\n1. ...\n\n추천(지금 바로 할 것 순서대로, 각 한 줄)\n1. ...\n\n자기편 들지 말고 공정하게. 900자 안쪽.`;
  const summary = await askClaude(`너는 브레인스토밍 진행자다. 한쪽 편을 들지 않는다.\n${STYLE.replace("한 번에 700자 안쪽.", "")}`, sumUser, 2500);

  await deliver(topic, turns, summary, stopped);
}

// 비판 모드(12-20 사용자): 제미나이 = 부정적, 비판적, 반대 의견(역할을 돌아가며), Claude = 반박하거나 받아들이고 개선 목록
async function runCritic(topic, ctx, rounds, maxUsd) {
  const sysG = `너는 제미나이다. 이 토론에서 너의 역할은 철저한 비판자다. 칭찬은 하지 않는다. 약점, 위험, 놓친 것, 반대 의견만 낸다. 막연한 불평 말고 구체적 근거와 '이렇게 바꿔야 한다'는 요구를 함께 낸다. Claude가 반박하면 설득됐는지 아닌지 분명히 말하고, 안 됐으면 다시 밀어붙인다.\n${STYLE.replace("한 번에 700자 안쪽.", "한 번에 900자 안쪽, 지적은 4~6개.")}`;
  const sysC = `너는 Claude다. 이 앱을 만든 팀 편에서 제미나이의 비판에 답한다. 맞는 지적은 솔직하게 받아들이고(수렴), 틀렸거나 앱 철학(돈의 흐름, 1인 운영, 규제)과 충돌하는 지적은 근거를 들어 반박한다. 지적마다 '수렴 필수', '수렴 가능', '반박' 중 하나로 판정하고, 수렴하는 것은 구체적 개선 방법(어느 화면, 무엇을 어떻게)을 쓴다.\n${STYLE.replace("한 번에 700자 안쪽.", "한 번에 1,000자 안쪽.")}`;
  const turns = []; let stopped = "";
  for (let i = 0; i < rounds; i++) {
    if (claudeUsd >= maxUsd) { stopped = `Claude 비용 상한 ${usd(maxUsd)} 도달로 ${i}번째에서 멈춤`; break; }
    if (overTime()) { stopped = `시간 상한 ${MAX_MIN}분 넘어 ${i}번째에서 멈추고 정리`; break; }
    try { await criticRound(i); } catch (e) { stopped = `${i + 1}번째에서 끊김(${e.message.slice(0, 80)}), 거기까지 정리`; console.warn(stopped); if (!turns.length) throw e; break; }
  }
  async function criticRound(i) {
    const p = PERSONAS[i % PERSONAS.length];
    const log = turns.map((t) => `[${t.who}]\n${t.text}`).join("\n\n");
    const base = `${ctx}\n\n주제: ${topic}\n\n${log ? "지금까지 대화:\n\n" + log + "\n\n" : ""}`;
    const g = await askGemini(sysG, `${base}이번 차례 너의 관점: ${p}.\n이 사람의 눈으로 돈산의 약점, 보완할 점, 개선할 점을 비판하라.${i >= PERSONAS.length ? " 앞에서 Claude가 반박한 것 중 납득 안 되는 것을 다시 짚어라." : ""}`);
    turns.push({ who: `제미나이(${p.split("(")[0]})`, text: g });
    const c = await askClaude(sysC, `${base}[제미나이(${p.split("(")[0]})]\n${g}\n\n이제 너(Claude) 차례다. 지적마다 판정(수렴 필수/수렴 가능/반박)과 이유, 수렴할 것은 개선 방법을 써라.`);
    turns.push({ who: "Claude", text: c });
    console.log(`${i + 1}/${rounds}번 주고받음`);
  }
  const sumUser = `${ctx}\n\n주제: ${topic}\n\n대화 전체:\n\n${turns.map((t) => `[${t.who}]\n${t.text}`).join("\n\n")}\n\n위 토론을 운영자가 바로 일을 시킬 수 있게 개선 목록으로 정리하라. 형식:\n한 줄 결론\n\n수렴 필수(꼭 고칠 것, 효과 큰 순)\n1. [분야: 코드/디자인/국장 유저/미장 유저] 무엇을 어떻게, 난이도(작음/중간/큼)\n\n수렴 가능(하면 좋은 것)\n1. ...\n\n반박(안 고칠 것과 이유)\n1. ...\n\n이번 주에 바로 할 3가지\n1. ...\n\n공정하게, 1,600자 안쪽.`;
  const summary = await askClaude(`너는 토론 정리자다. 한쪽 편을 들지 않는다.\n${STYLE.replace("한 번에 700자 안쪽.", "")}`, sumUser, 4000);
  await deliver(topic, turns, summary, stopped);
}

async function deliver(topic, turns, summary, stopped) {
  const kst = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 16).replace("T", " ");
  const head = `🧠 Claude x 제미나이 브레인스토밍\n주제: ${topic}\n${kst} KST, ${Math.ceil(turns.length / 2)}번 주고받음 (Claude ${CLAUDE_MODEL}, 제미나이 ${gemUsed}, Claude 비용 ${usd(claudeUsd)})${stopped ? "\n" + stopped : ""}`;
  const md = `# 브레인스토밍: ${topic}\n\n${head.split("\n").slice(2).join("\n")}\n\n## 정리\n\n${summary}\n\n## 대화 전체\n\n${turns.map((t, i) => `### ${i + 1}. ${t.who}\n\n${t.text}`).join("\n\n")}\n`;
  writeFileSync("/tmp/brainstorm.md", md);

  for (const part of chunks(`${head}\n\n📌 정리\n\n${summary}`)) await tg("sendMessage", { chat_id: env.BS_OWNER, text: part, disable_web_page_preview: true });
  const fd = new FormData();
  fd.append("chat_id", env.BS_OWNER);
  fd.append("caption", "대화 전체(파일)");
  fd.append("document", new Blob([md], { type: "text/markdown" }), `브레인스토밍-${kst.slice(0, 10)}.md`);
  await tg("sendDocument", fd, true);
  console.log(`텔레 DM 보냄(정리 ${summary.length}자, 전체 ${md.length}자). 본문은 비공개라 로그에 안 찍음`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(async (e) => {
    console.error(`실패: ${e.message}`);
    if (env.TELEGRAM_BOT_TOKEN && env.BS_OWNER) { try { await tg("sendMessage", { chat_id: env.BS_OWNER, text: `🧠 브레인스토밍 실패: ${e.message}` }); } catch {} }
    process.exit(1);
  });
}
