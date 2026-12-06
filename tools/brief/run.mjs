// 1분 시황 자동 운영 — brief.yml 이 1분마다 부름. 한 번 부를 때 할 일만 하고 끝.
//  ① 사장님 텔레그램 답장 확인: "ㅇㅋ" = 공개, "빼" = 오늘은 안 올림, 그 밖의 글 = 고칠 점(state 에 적어 두면 예약 작업 Claude가 고쳐 씀)
//  ② 새 대본 그리기: 예약 작업 Claude(장전 06:52 월~토, 장후 15:55 월~금)가 brief-data/incoming/<날짜>-pre|post.json 에 대본을 올리면
//     카드·영상으로 그려 사장님께 보냄. 고친 대본은 같은 파일에 rev 를 올려 다시 올림. (12-06 사용자: API 비용 안 쓰기)
//  ③ 답이 없으면 공개 안 함: 장전 09:00, 장후 21:00 지나면 그 회차는 넘김
// 상태·초안·공개본은 brief-data 브랜치(작업 폴더 BD)에 둠. 사이트는 brief-data/content.json 을 읽고,
// 이미지·영상은 jsDelivr(커밋 고정 주소)로 받음 — main PR 없이 매일 올라가게.
// 환경: BD(brief-data 작업 폴더), GH_TOKEN·REPO(올리기), TELEGRAM_BOT_TOKEN, BRIEF_OWNER(사장님 텔레 chat id),
//       TELEGRAM_CHAT(공개 알림 채널, 기본 @donsan4), ANTHROPIC_API_KEY, NOW(시험용 KST 시각 "2026-12-07T07:06")
import fs from "node:fs"; import path from "node:path"; import { execFileSync } from "node:child_process"; import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, "../..");
const BD = path.resolve(process.env.BD || "bd"), TOKEN = process.env.TELEGRAM_BOT_TOKEN, OWNER = process.env.BRIEF_OWNER || "";
const CHANNEL = process.env.TELEGRAM_CHAT || "@donsan4", REPO = process.env.REPO || "donsan-4/stock-calendar";
const kst = process.env.NOW ? new Date(process.env.NOW + ":00Z") : new Date(Date.now() + 9 * 3600e3);
const today = kst.toISOString().slice(0, 10), hm = kst.getUTCHours() * 100 + kst.getUTCMinutes(), dow = kst.getUTCDay();
const WD = "일월화수목금토", dl = (d) => { const x = new Date(d + "T00:00:00Z"); return `${x.getUTCMonth() + 1}.${x.getUTCDate()}(${WD[x.getUTCDay()]})`; };
const log = (...a) => console.log(`[${today} ${String(hm).padStart(4, "0")}]`, ...a);

const SF = path.join(BD, "state.json");
const state = fs.existsSync(SF) ? JSON.parse(fs.readFileSync(SF, "utf8")) : { offset: 0, slots: {}, candidates: [] };
// 상태 형식 v1 이전(만들 때 시험으로 올라간 것)은 비우고 새로 시작
if (state.v !== 1) {
  for (const d of ["drafts", "content"]) fs.rmSync(path.join(BD, d), { recursive: true, force: true });
  fs.writeFileSync(path.join(BD, "content.json"), "[]");
  Object.assign(state, { v: 1, offset: state.offset || 0, slots: {}, candidates: [] });
}
const save = () => fs.writeFileSync(SF, JSON.stringify(state, null, 1));
const git = (...a) => execFileSync("git", ["-C", BD, ...a], { encoding: "utf8" }).trim();
function push(msg) {
  save(); git("add", "-A");
  if (!git("status", "--porcelain")) return;
  git("commit", "-q", "-m", msg);
  if (process.env.GH_TOKEN && process.env.GITHUB_ACTIONS === "true") git("push", "-q", `https://x-access-token:${process.env.GH_TOKEN}@github.com/${REPO}.git`, "HEAD:brief-data");
}
const node = (script, args) => execFileSync(process.execPath, [path.join(HERE, script), ...args], { stdio: "inherit", cwd: ROOT, timeout: 15 * 60e3 });

// ── 텔레그램
async function tg(method, body, isForm = false) {
  if (!TOKEN) { log("(텔레 토큰 없음)", method); return null; }
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, isForm ? { method: "POST", body } : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
  const j = await r.json(); if (!j.ok) throw new Error(`텔레 ${method} 실패 ${j.error_code} ${j.description}`); return j.result;
}
const h = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
async function sendDraft(slot) {
  const s = state.slots[slot], dir = path.join(BD, "drafts", slot), sc = JSON.parse(fs.readFileSync(path.join(dir, "script.json"), "utf8"));
  if (!OWNER) { log("BRIEF_OWNER 없음 — 초안은 brief-data/drafts 에만 저장"); return; }
  const cards = fs.readdirSync(dir).filter((f) => /^\d\d\.webp$/.test(f)).sort();
  // 카드: 텔레그램 사진은 webp를 못 받아서 png로 바꿔 보냄 (10장씩 묶음)
  for (let i = 0; i < cards.length; i += 10) {
    const fd = new FormData(), media = [];
    cards.slice(i, i + 10).forEach((f, j) => {
      const png = path.join("/tmp", `${slot}-${f}.png`); execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(dir, f), png]);
      fd.append(`c${j}`, new Blob([fs.readFileSync(png)], { type: "image/png" }), `${f}.png`); media.push({ type: "photo", media: `attach://c${j}` });
    });
    fd.append("chat_id", OWNER); fd.append("media", JSON.stringify(media)); await tg("sendMediaGroup", fd, true);
  }
  const fd = new FormData(); fd.append("chat_id", OWNER); fd.append("supports_streaming", "true");
  fd.append("video", new Blob([fs.readFileSync(path.join(dir, "video.mp4"))], { type: "video/mp4" }), "video.mp4"); await tg("sendVideo", fd, true);
  const test = slot.endsWith("test"), kind = test ? "시험" : slot.endsWith("pre") ? (dow === 6 ? "주말" : "장전") : "장후", until = slot.endsWith("post") ? "21:00" : "09:00";
  const txt = `📝 <b>${kind} 1분 시황 초안</b> · ${dl(s.date)}${s.rev > 1 ? ` (고친 ${s.rev - 1}번째)` : ""}\n<b>${h(sc.title)}</b>\n\n${h(sc.text || "").slice(0, 3000)}\n\n` +
    `👉 <b>ㅇㅋ</b> = 바로 공개\n👉 고칠 점을 그대로 답장 = 고쳐서 다시 보냄 (예: "야간선물 +0.8%", "3번 장면 빼줘")\n👉 <b>빼</b> = 이번엔 안 올림\n${test ? "(시험본이라 실제로 공개되진 않아요)" : `${until}까지 답이 없으면 올리지 않아요.`}`;
  await tg("sendMessage", { chat_id: OWNER, text: txt, parse_mode: "HTML", disable_web_page_preview: true });
}
const tellOwner = async (text) => OWNER ? tg("sendMessage", { chat_id: OWNER, text, parse_mode: "HTML", disable_web_page_preview: true }) : null;

// ── 대본(incoming) → 초안 그리기
async function makeDraft(slot, sc) {
  const dir = path.join(BD, "drafts", slot), sp = path.join(dir, "script.json"); fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f));
  fs.writeFileSync(sp, JSON.stringify(sc, null, 1));
  const mk = path.join("/tmp", "brief-market.json");
  fs.writeFileSync(mk, await (await fetch(`https://raw.githubusercontent.com/${REPO}/market-data/market.json`, { cache: "no-store" })).text());
  node("render.mjs", [sp, mk, dir]);
  const s = state.slots[slot] || (state.slots[slot] = { date: slot.slice(0, 10), mode: slot.endsWith("post") ? "post" : slot.endsWith("test") ? "test" : "pre", rev: 0 });
  s.status = "draft"; s.rev = sc.rev || 1; s.made = new Date().toISOString();
  push(`1분 시황 초안 ${slot} (${s.rev})`);
  await sendDraft(slot);
}

// ── 공개: drafts → content/<slot>/ 올리고, 그 커밋 주소로 content.json 에 회차 추가, 채널 알림
async function publish(slot) {
  const s = state.slots[slot], src = path.join(BD, "drafts", slot), dst = path.join(BD, "content", slot);
  fs.mkdirSync(dst, { recursive: true });
  for (const f of fs.readdirSync(src)) if (/\.(webp|mp4)$/.test(f)) fs.copyFileSync(path.join(src, f), path.join(dst, f));
  s.status = "publishing"; push(`1분 시황 공개 파일 ${slot}`);
  const sha = git("rev-parse", "HEAD"), sc = JSON.parse(fs.readFileSync(path.join(src, "script.json"), "utf8")), meta = JSON.parse(fs.readFileSync(path.join(src, "meta.json"), "utf8"));
  const CF = path.join(BD, "content.json"), list = fs.existsSync(CF) ? JSON.parse(fs.readFileSync(CF, "utf8")) : [];
  const kind = s.mode === "pre" ? (new Date(s.date + "T00:00:00Z").getUTCDay() === 6 ? "주말 시황" : "장전") : "장후";
  const entry = { date: s.date, slot, ord: s.mode === "pre" ? 1 : 2, label: `${dl(s.date)} ${kind}`, title: sc.title,
    dir: `https://cdn.jsdelivr.net/gh/${REPO}@${sha}/content/${slot}/`, cards: meta.cards, video: "video.mp4", poster: "poster.webp", videoLen: meta.videoLen, alts: meta.alts };
  fs.writeFileSync(CF, JSON.stringify([entry, ...list.filter((c) => c.slot !== slot)], null, 1));
  s.status = "published"; s.published = new Date().toISOString(); push(`1분 시황 공개 ${slot}`);
  // jsDelivr가 새 커밋을 받아 둘 시간을 조금 줌
  await fetch(entry.dir + "01.webp").catch(() => {}); await fetch(entry.dir + "video.mp4", { method: "HEAD" }).catch(() => {});
  const quiet = hm >= 2200 || hm < 700;
  if (TOKEN) await tg("sendMessage", { chat_id: CHANNEL, text: `📮 <b>1분 시황 올라왔어요</b> · ${h(entry.label)}\n${h(entry.title || "")}\n\n카드뉴스·1분 영상 👉 https://donsan.kr/?ref=tg`, parse_mode: "HTML", disable_notification: quiet || undefined });
  await tellOwner(`✅ 공개했어요 · ${h(entry.label)}\nhttps://donsan.kr/`);
}

// 손으로: node run.mjs --publish 2026-12-07-pre (텔레 답장 대신)
const pi = process.argv.indexOf("--publish");
if (pi > 0) { await publish(process.argv[pi + 1]); process.exit(0); }

// ── ① 답장 확인
const ACTIVE = () => Object.entries(state.slots).filter(([, s]) => ["draft", "fixing"].includes(s.status)).sort((a, b) => b[1].made.localeCompare(a[1].made))[0]?.[0];
if (TOKEN) {
  const ups = await tg("getUpdates", { offset: state.offset, timeout: 0, allowed_updates: ["message"] }) || [];
  for (const u of ups) {
    state.offset = u.update_id + 1;
    const m = u.message; if (!m || m.chat?.type !== "private" || !m.text) continue;
    if (String(m.chat.id) !== OWNER) {
      // 주인 등록 전: 누가 봇에 말 걸었는지만 남김(이름은 첫 글자만). 사장님 확인 후 BRIEF_OWNER 로 넣음
      if (!state.candidates.some((c) => c.id === m.chat.id)) state.candidates.push({ id: m.chat.id, name: (m.chat.first_name || "?").slice(0, 1) + "*", at: new Date(m.date * 1000).toISOString() });
      continue;
    }
    const t = m.text.trim(), slot = ACTIVE();
    if (!slot) { await tellOwner("지금 확인할 초안이 없어요. 다음 초안은 장전 07:05, 장후 15:55쯤 보내드려요."); continue; }
    // 시험본(<날짜>-test): 미리보기만, 공개·고치기 안 함
    if (state.slots[slot].mode === "test") { state.slots[slot].status = "skipped"; await tellOwner(/^(ㅇㅋ|ok|오케이|공개|좋아|ㄱㄱ|굿|👍)/i.test(t) ? "✅ 확인 완료! 시험본이라 공개는 안 했어요. 실제 초안은 장전 07시쯤, 장후 16시쯤 와요." : `시험본이라 고쳐 보내진 않아요. 실제 초안에 이렇게 답장하면 15분 안에 고쳐서 다시 와요.`); continue; }
    if (/^(ㅇㅋ|ok|오케이|okay|공개|올려|좋아|ㄱㄱ|굿|👍)/i.test(t)) await publish(slot);
    else if (/^(빼|스킵|skip|취소|안 ?올려)/i.test(t)) { state.slots[slot].status = "skipped"; await tellOwner("알겠어요. 이번 회차는 올리지 않아요."); }
    else { const s = state.slots[slot]; s.status = "fixing"; (s.feedback ||= []).push({ rev: s.rev, text: t, at: new Date().toISOString() }); save(); await tellOwner("받았어요. 15분 안에 고쳐서 다시 보낼게요. (그 사이 'ㅇㅋ' 하면 지금 초안으로 올려요)"); }
  }
  save();
}

// ── ③ 기한 지난 초안은 넘김
for (const [slot, s] of Object.entries(state.slots)) {
  if (!["draft", "fixing"].includes(s.status)) continue;
  if (s.mode === "test") { if (s.date < today) s.status = "expired"; continue; }
  const late = s.date < today || (s.mode === "pre" ? hm >= 900 : hm >= 2100);
  if (late) { s.status = "expired"; log("기한 지나 넘김", slot); await tellOwner(`⏰ ${dl(s.date)} ${s.mode === "pre" ? "장전" : "장후"} 초안은 답이 없어 올리지 않았어요.`).catch(() => {}); }
}

// ── ② 새 대본·고친 대본 그리기 (오늘 것만)
const IN = path.join(BD, "incoming");
for (const f of fs.existsSync(IN) ? fs.readdirSync(IN).sort() : []) {
  const slot = f.replace(/\.json$/, ""); if (!/^\d{4}-\d\d-\d\d-(pre|post|test)$/.test(slot) || slot.slice(0, 10) !== today) continue;
  let sc; try { sc = JSON.parse(fs.readFileSync(path.join(IN, f), "utf8")); } catch (e) { log("대본 읽기 실패", f, e.message); continue; }
  const s = state.slots[slot], rev = sc.rev || 1;
  if (!s || (["draft", "fixing"].includes(s.status) && rev > s.rev)) {
    try { await makeDraft(slot, sc); } catch (e) { log("초안 그리기 실패", slot, e.message); }
  }
}
push(`1분 시황 상태 ${today} ${hm}`);
