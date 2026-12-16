// 1분 시황 자동 운영 — brief.yml 이 1분마다 부름. 한 번 부를 때 할 일만 하고 끝.
//  ① 사장님 텔레그램 답장 확인: "ㅇㅋ" = 공개, "빼" = 오늘은 안 올림, 그 밖의 글 = 고칠 점(state 에 적어 두면 예약 작업 Claude가 고쳐 씀)
//  ② 새 대본 그리기: 예약 작업 Claude(장전 06:52 월~토, 장후 15:55 월~금)가 brief-data/incoming/<날짜>-pre|post.json 에 대본을 올리면
//     카드·영상으로 그려 사장님께 보냄. 고친 대본은 같은 파일에 rev 를 올려 다시 올림. (12-06 사용자: API 비용 안 쓰기)
//  ③ 답이 없으면 공개 안 함: 장전 09:00, 장후 21:00 지나면 그 회차는 넘김
// 상태·초안·공개본은 brief-data 브랜치(작업 폴더 BD)에 둠. 사이트는 brief-data/content.json 을 읽고,
// 이미지·영상은 jsDelivr(커밋 고정 주소)로 받음 — main PR 없이 매일 올라가게.
// 환경: BD(brief-data 작업 폴더), GH_TOKEN·REPO(올리기), TELEGRAM_BOT_TOKEN, BRIEF_OWNER(사장님 텔레 chat id),
//       TELEGRAM_CHAT(공개 알림 채널, 기본 @donsan4), ANTHROPIC_API_KEY, NOW(시험용 KST 시각 "2026-12-07T07:06")
import fs from "node:fs"; import path from "node:path"; import { execFileSync } from "node:child_process"; import { fileURLToPath } from "node:url"; import { shootAm } from "./am.mjs";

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
  const ai = audioInfo(dir);
  if (ai) { const fa = new FormData(); fa.append("chat_id", OWNER); fa.append("title", `${dl(s.date)} 브리핑 듣기`); fa.append("performer", "돈산 국장노트"); fa.append("duration", String(Math.round(ai.sec)));
    fa.append("caption", `🎧 브리핑 듣기 ${ai.len} (사이트 1분시황 맨 위에 같이 올라가요)`);
    fa.append("audio", new Blob([fs.readFileSync(path.join(dir, "audio.mp3"))], { type: "audio/mpeg" }), `donsan-${slot}.mp3`); await tg("sendAudio", fa, true).catch((e) => log("음성 보내기 실패", e.message)); }
  const test = slot.endsWith("test"), kind = test ? "시험" : slot.endsWith("pre") ? (dow === 6 ? "주말" : "장전") : "장후", until = slot.endsWith("post") ? "21:00" : "09:00";
  const txt = `📝 <b>${kind} 1분 시황 초안</b> · ${dl(s.date)}${s.rev > 1 ? ` (고친 ${s.rev - 1}번째)` : ""}\n<b>${h(sc.title)}</b>\n\n${h(sc.text || "").slice(0, 3000)}\n\n` +
    `👉 <b>ㅇㅋ</b> = 바로 공개\n👉 고칠 점을 그대로 답장 = 고쳐서 다시 보냄 (예: "야간선물 +0.8%", "3번 장면 빼줘")\n👉 <b>빼</b> = 이번엔 안 올림\n${test ? "(시험본이라 실제로 공개되진 않아요)" : `${until}까지 답이 없으면 올리지 않아요.`}`;
  await tg("sendMessage", { chat_id: OWNER, text: txt, parse_mode: "HTML", disable_web_page_preview: true });
}
const tellOwner = async (text) => OWNER ? tg("sendMessage", { chat_id: OWNER, text, parse_mode: "HTML", disable_web_page_preview: true }) : null;

// ── 브리핑 듣기 음성(12-17 사용자 "매일 자동으로 가즈아"): 대본에 audio(귀로 듣는 3분 안팎 대본)가 있으면 tts.py 로 audio.mp3·audio.srt
//    실패해도 카드·영상 초안은 그대로 보냄(음성만 빠짐)
function makeAudio(sc, dir) {
  if (!String(sc.audio || "").trim()) return;
  const tf = path.join("/tmp", `brief-audio-${process.pid}.txt`); fs.writeFileSync(tf, sc.audio);
  try {
    const sec = +execFileSync("python3", [path.join(HERE, "tts.py"), tf, dir], { encoding: "utf8", timeout: 10 * 60e3 }).trim().split("\n").pop();
    if (sec > 0) fs.writeFileSync(path.join(dir, "audio.json"), JSON.stringify({ sec, len: `${Math.floor(sec / 60)}분 ${Math.round(sec % 60)}초` }));
  } catch (e) { log("음성 만들기 실패", e.message); for (const f of ["audio.mp3", "audio.srt", "audio.json"]) fs.rmSync(path.join(dir, f), { force: true }); }
}
const audioInfo = (dir) => { try { return fs.existsSync(path.join(dir, "audio.mp3")) ? JSON.parse(fs.readFileSync(path.join(dir, "audio.json"), "utf8")) : null; } catch { return null; } };

// ── 대본(incoming) → 초안 그리기
async function makeDraft(slot, sc) {
  const dir = path.join(BD, "drafts", slot), sp = path.join(dir, "script.json"); fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f));
  fs.writeFileSync(sp, JSON.stringify(sc, null, 1));
  const mk = path.join("/tmp", "brief-market.json");
  fs.writeFileSync(mk, await (await fetch(`https://raw.githubusercontent.com/${REPO}/market-data/market.json`, { cache: "no-store" })).text());
  node("render.mjs", [sp, mk, dir]);
  makeAudio(sc, dir);
  // 세로판(릴스·틱톡)은 brief-data 에 안 올림(용량). 공개할 때 사장님께 텔레로 보냄 → /tmp 에 잠깐 둠
  const rd = path.join(REELS_TMP, slot); fs.rmSync(rd, { recursive: true, force: true }); fs.mkdirSync(rd, { recursive: true });
  for (const f of ["reels.mp4", "reels-cover.jpg"]) if (fs.existsSync(path.join(dir, f))) fs.renameSync(path.join(dir, f), path.join(rd, f));
  const s = state.slots[slot] || (state.slots[slot] = { date: slot.slice(0, 10), mode: slot.endsWith("post") ? "post" : slot.endsWith("test") ? "test" : "pre", rev: 0 });
  if (s.status === "published" && s.announced) s.reAnnounce = true; // 공개 뒤 고친 대본: 다시 공개해도 텔방 알림·세로판은 또 안 보냄
  s.status = "draft"; s.rev = sc.rev || 1; s.made = new Date().toISOString();
  push(`1분 시황 초안 ${slot} (${s.rev})`);
  await sendDraft(slot);
}

// ── 오전장 시황글(12-16 사용자 "오전장 시황글을 또 하나", "우리 앱화면 붙여서"): 예약 작업 Claude가 incoming/<날짜>-am.json {rev, text} 을 올리면
//    donsan.kr 화면(종목압축·실시간 주도테마)을 찍어 글과 함께 사장님 DM으로. 사이트·텔방엔 안 올림(사장님이 스레드에 직접 올림).
//    답장: ㅇㅋ = 확인 끝, 고칠 점 = 고쳐서 다시(예약 작업이 state 의 feedback 보고 rev 올림), 빼 = 끝. 13:30 지나면 끝.
async function makeAm(slot, sc) {
  const dir = path.join(BD, "drafts", slot); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "script.json"), JSON.stringify(sc, null, 1));
  let shots = []; try { shots = await shootAm(dir); } catch (e) { log("오전장 화면 찍기 실패", e.message); }
  const s = state.slots[slot] || (state.slots[slot] = { date: slot.slice(0, 10), mode: "am", rev: 0 });
  s.status = "draft"; s.rev = sc.rev || 1; s.made = new Date().toISOString(); s.shots = shots.map((f) => path.basename(f));
  push(`오전장 시황글 초안 ${slot} (${s.rev})`);
  if (!OWNER) return;
  if (shots.length === 1) {
    const fd = new FormData(); fd.append("chat_id", OWNER); fd.append("photo", new Blob([fs.readFileSync(shots[0])], { type: "image/jpeg" }), path.basename(shots[0])); await tg("sendPhoto", fd, true);
  } else if (shots.length) {
    const fd = new FormData(), media = [];
    shots.forEach((f, j) => { fd.append(`s${j}`, new Blob([fs.readFileSync(f)], { type: "image/jpeg" }), path.basename(f)); media.push({ type: "photo", media: `attach://s${j}` }); });
    fd.append("chat_id", OWNER); fd.append("media", JSON.stringify(media)); await tg("sendMediaGroup", fd, true);
  }
  const txt = `☀️ <b>오전장 시황글 초안</b> · ${dl(s.date)}${s.rev > 1 ? ` (고친 ${s.rev - 1}번째)` : ""}${shots.length ? ` · 앱 화면 ${shots.length}장 위에` : " · 앱 화면은 못 찍었어요"}

<code>${h(sc.text || "").slice(0, 3600)}</code>

` +
    `👉 글 눌러 복사 → 스레드에 화면이랑 같이 올리면 끝
👉 고칠 점 답장 = 10분 안에 고쳐서 다시 보냄
👉 <b>ㅇㅋ</b> 또는 <b>빼</b> = 이번 회차 끝`;
  await tg("sendMessage", { chat_id: OWNER, text: txt, parse_mode: "HTML", disable_web_page_preview: true });
}

// ── 세로판(인스타 릴스·틱톡): 사장님이 직접 올림(12-07 사용자). 공개 때 파일(원본 화질 그대로 = 문서로)·표지·캡션을 개인 DM으로
const REELS_TMP = path.join("/tmp", "brief-reels");
const TAGS = "#주식 #국내주식 #주식시황 #테마주 #주도주"; // 12-17 사용자 고정 양식(태그 5개)
// 캡션 양식(12-17 사용자 "이거 픽스해서 담부터 이런식으로"): 제목 | 날짜 장전/장후 1분 시황 → 지수 문단 → 첫 이유 문단 → 링크 → 면책 → 태그 5개
function reelsCaption(sc, label) {
  const paras = String(sc.text || "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const body = paras.slice(1, 3).join("\n\n"); // 첫 문단은 제목과 같아서 뺌, 두세 번째 문단만(짧게)
  return `${sc.title || ""} | ${label} 1분 시황\n\n${body}\n\n국장 실시간 주도테마, 카드뉴스, 일정은 프로필 링크 donsan.kr\n※ 개인 기록·참고용, 투자 권유 아님\n\n${TAGS}`;
}
async function sendReels(slot, label) {
  if (!OWNER) return;
  const rd = path.join(REELS_TMP, slot), src = path.join(BD, "drafts", slot);
  if (!fs.existsSync(path.join(rd, "reels.mp4"))) { // 다른 실행에서 그린 초안이면 다시 그림
    const mk = path.join("/tmp", "brief-market.json");
    if (!fs.existsSync(mk)) fs.writeFileSync(mk, await (await fetch(`https://raw.githubusercontent.com/${REPO}/market-data/market.json`, { cache: "no-store" })).text());
    node("render.mjs", [path.join(src, "script.json"), mk, rd]);
  }
  const sc = JSON.parse(fs.readFileSync(path.join(src, "script.json"), "utf8"));
  const fd = new FormData(); fd.append("chat_id", OWNER); fd.append("caption", "📱 인스타 릴스·틱톡용 세로 영상(1080×1920). 파일로 보내서 화질 그대로예요");
  fd.append("document", new Blob([fs.readFileSync(path.join(rd, "reels.mp4"))], { type: "video/mp4" }), `donsan-${slot}.mp4`); await tg("sendDocument", fd, true);
  if (fs.existsSync(path.join(rd, "reels-cover.jpg"))) { const f2 = new FormData(); f2.append("chat_id", OWNER); f2.append("caption", "표지(커버)로 쓰세요");
    f2.append("document", new Blob([fs.readFileSync(path.join(rd, "reels-cover.jpg"))], { type: "image/jpeg" }), `donsan-${slot}-cover.jpg`); await tg("sendDocument", f2, true); }
  await tg("sendMessage", { chat_id: OWNER, text: `📝 캡션(길게 눌러 복사)\n\n<code>${h(reelsCaption(sc, label))}</code>`, parse_mode: "HTML" });
}

// ── 공개: drafts → content/<slot>/ 올리고, 그 커밋 주소로 content.json 에 회차 추가, 채널 알림
async function publish(slot) {
  const s = state.slots[slot], src = path.join(BD, "drafts", slot), dst = path.join(BD, "content", slot);
  fs.mkdirSync(dst, { recursive: true });
  for (const f of fs.readdirSync(src)) if (/\.(webp|mp4|mp3|srt)$/.test(f) && !/^reels/.test(f)) fs.copyFileSync(path.join(src, f), path.join(dst, f));
  s.status = "publishing"; push(`1분 시황 공개 파일 ${slot}`);
  const sha = git("rev-parse", "HEAD"), sc = JSON.parse(fs.readFileSync(path.join(src, "script.json"), "utf8")), meta = JSON.parse(fs.readFileSync(path.join(src, "meta.json"), "utf8"));
  const CF = path.join(BD, "content.json"), list = fs.existsSync(CF) ? JSON.parse(fs.readFileSync(CF, "utf8")) : [];
  const kind = s.mode === "pre" ? (new Date(s.date + "T00:00:00Z").getUTCDay() === 6 ? "주말 시황" : "장전") : "장후";
  const entry = { date: s.date, slot, ord: s.mode === "pre" ? 1 : 2, label: `${dl(s.date)} ${kind}`, title: sc.title,
    dir: `https://cdn.jsdelivr.net/gh/${REPO}@${sha}/content/${slot}/`, cards: meta.cards, video: "video.mp4", poster: "poster.webp", videoLen: meta.videoLen, alts: meta.alts };
  const ai = audioInfo(src); if (ai) Object.assign(entry, { audio: "audio.mp3", audioSrt: "audio.srt", audioLen: ai.len });
  fs.writeFileSync(CF, JSON.stringify([entry, ...list.filter((c) => c.slot !== slot)], null, 1));
  s.status = "published"; s.published = new Date().toISOString(); push(`1분 시황 공개 ${slot}`);
  // 12-09 사용자: 카드뉴스·영상이 사이트에 실제로 보인 뒤에 텔방 알림 → 여기선 표시만 하고, announce() 가 확인되면 보냄(1분마다 다시 확인)
  s.announce = "wait"; s.dir = entry.dir; s.cards = entry.cards; save(); push(`1분 시황 알림 대기 ${slot}`);
  await announce(slot);
}

// ── 공개 확인 뒤 텔방 알림: ① 카드 전부·표지·영상이 jsDelivr에서 받아지고 ② 사이트가 읽는 content.json(중계 서버 최신 번호 → 고정 주소)에 이 회차가 있을 때만
async function siteReady(slot, s) {
  const files = [...Array.from({ length: s.cards || 0 }, (_, i) => `${String(i + 1).padStart(2, "0")}.webp`), "poster.webp", "video.mp4"];
  for (const f of files) {
    const r = await fetch(s.dir + f, { signal: AbortSignal.timeout(30000) }).catch(() => null);
    if (!r || !r.ok) { log("아직 안 보임", slot, f, r?.status); return false; }
    await r.arrayBuffer().catch(() => {}); // 끝까지 받아서 CDN에 데워 둠
  }
  let sha = "";
  try { const j = await (await fetch("https://donsan-relay.donsan.workers.dev/v1/head", { cache: "no-store", signal: AbortSignal.timeout(5000) })).json(); sha = j?.b?.["brief-data"] || ""; } catch (e) {}
  const url = /^[0-9a-f]{40}$/.test(sha) ? `https://raw.githubusercontent.com/${REPO}/${sha}/content.json` : `https://raw.githubusercontent.com/${REPO}/brief-data/content.json`;
  try { const list = await (await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10000) })).json(); if (!list.some((c) => c.slot === slot)) { log("content.json 에 아직 없음", slot); return false; } }
  catch (e) { log("content.json 확인 실패", e.message); return false; }
  return true;
}
async function announce(slot) {
  const s = state.slots[slot];
  if (s?.announce !== "wait") return;
  const waited = (Date.now() - new Date(s.published).getTime()) / 60e3;
  if (!(await siteReady(slot, s))) {
    if (waited >= 20 && !s.announceWarned) { s.announceWarned = true; save(); await tellOwner(`⚠️ 공개 20분이 지나도 사이트에 카드·영상이 안 보여서 텔방 알림을 아직 안 보냈어요 · ${h(s.label || slot)}\n보이는 대로 바로 보낼게요.`).catch(() => {}); }
    if (waited >= 120) { s.announce = "gaveup"; save(); log("텔방 알림 포기", slot); }
    return;
  }
  s.announce = "sent"; s.announced = new Date().toISOString(); save();
  const label = `${dl(s.date)} ${s.mode === "pre" ? (new Date(s.date + "T00:00:00Z").getUTCDay() === 6 ? "주말 시황" : "장전") : "장후"}`;
  const title = JSON.parse(fs.readFileSync(path.join(BD, "drafts", slot, "script.json"), "utf8")).title || "";
  const quiet = hm >= 2200 || hm < 700;
  if (s.reAnnounce) { await tellOwner(`✅ 고친 본으로 다시 공개했어요 · ${h(label)} (텔방 알림은 안 보냄)\nhttps://donsan.kr/`); push(`1분 시황 다시 공개 ${slot}`);
    try { await sendReels(slot, label); } catch (e) { log("세로판 보내기 실패", e.message); } return; } // 고친 세로판·캡션은 사장님께 다시 보냄(업로드용)
  if (TOKEN) await tg("sendMessage", { chat_id: CHANNEL, text: `📮 <b>1분 시황 올라왔어요</b> · ${h(label)}\n${h(title)}\n\n카드뉴스·1분 영상 👉 https://donsan.kr/?ref=tg&d=${String(s.date).replace(/-/g, "").slice(2)}${s.mode === "pre" ? "a" : "p"}`, parse_mode: "HTML", disable_notification: quiet || undefined });
  await tellOwner(`✅ 공개했어요 · 사이트에 카드·영상 확인 후 텔방 알림 보냄 · ${h(label)}\nhttps://donsan.kr/`);
  push(`1분 시황 텔방 알림 ${slot}`);
  try { await sendReels(slot, label); } catch (e) { log("세로판 보내기 실패", e.message); await tellOwner("세로판(릴스·틱톡) 파일 보내기에 실패했어요. 다음 회차에 다시 시도해요."); }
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
    if (!slot) { await tellOwner("지금 확인할 초안이 없어요. 다음 초안은 장전 07:05, 오전장 11:50, 장후 15:55쯤 보내드려요."); continue; }
    if (state.slots[slot].mode === "am") {
      const s = state.slots[slot];
      if (/^(ㅇㅋ|ok|오케이|okay|공개|올려|좋아|ㄱㄱ|굿|👍)/i.test(t)) { s.status = "done"; await tellOwner("✅ 확인! 오전장 글은 사장님이 스레드에 올리시면 돼요."); }
      else if (/^(빼|스킵|skip|취소|안 ?올려)/i.test(t)) { s.status = "skipped"; await tellOwner("알겠어요. 오늘 오전장 글은 여기서 끝."); }
      else { s.status = "fixing"; (s.feedback ||= []).push({ rev: s.rev, text: t, at: new Date().toISOString() }); save(); await tellOwner("받았어요. 10분 안에 고쳐서 다시 보낼게요."); }
      continue;
    }
    // 시험본(<날짜>-test): 미리보기만, 공개·고치기 안 함
    if (state.slots[slot].mode === "test") { state.slots[slot].status = "skipped"; await tellOwner(/^(ㅇㅋ|ok|오케이|공개|좋아|ㄱㄱ|굿|👍)/i.test(t) ? "✅ 확인 완료! 시험본이라 공개는 안 했어요. 실제 초안은 장전 07시쯤, 장후 16시쯤 와요." : `시험본이라 고쳐 보내진 않아요. 실제 초안에 이렇게 답장하면 15분 안에 고쳐서 다시 와요.`); continue; }
    if (/^(ㅇㅋ|ok|오케이|okay|공개|올려|좋아|ㄱㄱ|굿|👍)/i.test(t)) await publish(slot);
    else if (/^(빼|스킵|skip|취소|안 ?올려)/i.test(t)) { state.slots[slot].status = "skipped"; await tellOwner("알겠어요. 이번 회차는 올리지 않아요."); }
    else { const s = state.slots[slot]; s.status = "fixing"; (s.feedback ||= []).push({ rev: s.rev, text: t, at: new Date().toISOString() }); save(); await tellOwner("받았어요. 15분 안에 고쳐서 다시 보낼게요. (그 사이 'ㅇㅋ' 하면 지금 초안으로 올려요)"); }
  }
  save();
}

// ── 공개됐는데 텔방 알림 못 보낸 회차: 사이트에 보이는지 다시 확인
for (const [slot, s] of Object.entries(state.slots)) if (s.announce === "wait") { try { await announce(slot); } catch (e) { log("알림 확인 실패", slot, e.message); } }

// ── ③ 기한 지난 초안은 넘김
for (const [slot, s] of Object.entries(state.slots)) {
  if (!["draft", "fixing"].includes(s.status)) continue;
  if (s.mode === "test") { if (s.date < today) s.status = "expired"; continue; }
  if (s.mode === "am") { if (s.date < today || hm >= 1330) s.status = "expired"; continue; } // 오전장 글은 공개가 없어 조용히 끝냄
  const late = s.date < today || (s.mode === "pre" ? hm >= 900 : hm >= 2100);
  if (late) { s.status = "expired"; log("기한 지나 넘김", slot); await tellOwner(`⏰ ${dl(s.date)} ${s.mode === "pre" ? "장전" : "장후"} 초안은 답이 없어 올리지 않았어요.`).catch(() => {}); }
}

// ── ② 새 대본·고친 대본 그리기 (오늘 것만)
const IN = path.join(BD, "incoming");
for (const f of fs.existsSync(IN) ? fs.readdirSync(IN).sort() : []) {
  const slot = f.replace(/\.json$/, ""); if (!/^\d{4}-\d\d-\d\d-(pre|post|test|am)$/.test(slot) || slot.slice(0, 10) !== today) continue;
  let sc; try { sc = JSON.parse(fs.readFileSync(path.join(IN, f), "utf8")); } catch (e) { log("대본 읽기 실패", f, e.message); continue; }
  const s = state.slots[slot], rev = sc.rev || 1;
  if (!s || (["draft", "fixing", "published"].includes(s.status) && rev > s.rev)) { // published: 공개 뒤 고친 대본(예약 작업이 rev 올림) → 다시 초안, "ㅇㅋ" 받으면 덮어씀
    try { await (slot.endsWith("-am") ? makeAm(slot, sc) : makeDraft(slot, sc)); } catch (e) { log("초안 그리기 실패", slot, e.message); }
  }
}
push(`1분 시황 상태 ${today} ${hm}`);
