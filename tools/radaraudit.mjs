// 레이더 자체 점검(12-15 사용자 "니가 자체적으로 한번씩 점검하게 못하니"):
//  루닛이 바이오로, 매드업이 AI 카드에서 빠지는 오분류를 사용자가 장중에 직접 찾아 지적해야 했음 → 화면에 뜬 레이더를 그대로 다시 만들어
//  30분마다 한 번, 묶음·카드 검사(Haiku)와 다른 눈(Sonnet)으로 '독자가 보면 지적할 것'을 찾음
//   1. 종목이 오늘 재료와 다른 카드에 있음 → 맞는 카드로 옮김(자동, 아래 안전장치 안에서만)
//   2. 카드에 있어야 할 종목이 개별·다른 카드에 있음 → 옮김(자동)
//   3. 카드 재료 줄이 그 카드를 설명 못 함(개별 계약·아침 재료 등), 같은 재료 카드가 둘로 쪼개짐 → 고치지 않고 알림만
//  자동 고침은 radar-group 파일 out(카드 검사 결과와 같은 자리, radar.js가 맨 먼저 씀)에 바로 넣고, 이 파일 fix에도 남겨
//  10분마다 다시 묶는 groupJudge(tools/radarnews.mjs)가 덮어써도 다시 붙임
//  안전장치(12-15 매드업 교훈: 기사 없이 테마 돈 타는 대장을 검사가 빼버림):
//   - 개별로 빼기(to=null)는 그 종목 자기 오늘 기사(재료 약함 아님)가 있을 때만
//   - 사람이 정한 테마(SECTOR_FIX)와 같은 카드에서 빼지 않음(알림만)
//   - 한 번에 최대 5종목
//  알림: 사장님 개인 텔레(AI_ALERT_CHAT)로 하루 최대 3번(11시·14시·15:30 무렵), 새로 생긴 것만 짧게. 고친 게 없고 볼 것도 없으면 안 보냄
//  기록: movers-data intraday/radar-audit-날짜.json { t, runs:[{t,fix,warn}], fix:{종목:테마|null}, sent:[시각] }
//  사용법: node tools/radaraudit.mjs [dry] [force] [YYYY-MM-DD]
import { askJson } from "./claude.mjs";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO = process.env.REPO || "donsan-4/stock-calendar", BRANCH = "movers-data", GH = process.env.GH_TOKEN;
const args = process.argv.slice(2);
const DRY = args.includes("dry") || !GH, FORCE = args.includes("force");
const kNow = () => new Date(Date.now() + 9 * 3600e3);
const DAY = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) || kNow().toISOString().slice(0, 10);
const NOW = kNow().toISOString().slice(11, 16);
const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EVERY = 30, MAX_FIX = 5;
const DM_AT = ["11:00", "14:00", "15:30"]; // 이 시각 지나서 첫 점검 때 모아서 알림
const TG_TOKEN = process.env.TELEGRAM_BOT_TOKEN || "", TG_CHAT = process.env.AI_ALERT_CHAT || "";

const ghH = () => ({ ...(GH ? { authorization: `Bearer ${GH}` } : {}), "x-github-api-version": "2022-11-28", "user-agent": "donsan-radaraudit" });
async function ghRead(p) {
  const r = await fetch(`https://api.github.com/repos/${REPO}/contents/${p}?ref=${BRANCH}`, { headers: { ...ghH(), accept: "application/vnd.github.raw" } });
  if (!r.ok) return null;
  try { return JSON.parse(await r.text()); } catch { return null; }
}
async function ghWrite(p, text, message) {
  for (let i = 0; i < 4; i++) {
    const g = await fetch(`https://api.github.com/repos/${REPO}/contents/${p}?ref=${BRANCH}`, { headers: ghH() });
    const sha = g.ok ? (await g.json()).sha : undefined;
    const r = await fetch(`https://api.github.com/repos/${REPO}/contents/${p}`, {
      method: "PUT", headers: { ...ghH(), "content-type": "application/json" },
      body: JSON.stringify({ message, branch: BRANCH, content: Buffer.from(text).toString("base64"), ...(sha ? { sha } : {}) }),
    });
    if (r.ok) return;
    if (r.status !== 409 && r.status !== 422) throw new Error(`업로드 실패 HTTP ${r.status}`);
    await sleep(1500 * (i + 1));
  }
  throw new Error("업로드 충돌 반복");
}
function engine() {
  const ctx = { window: {}, console };
  ctx.self = ctx.window;
  for (const f of ["data/sectormap.js", "data/leaders.js", "data/leaders-auto.js", "data/themes-hist.js", "data/themes-recent.js", "data/themes-long.js", "radar.js"]) {
    const fp = path.join(ROOT, f);
    if (fs.existsSync(fp)) try { vm.runInNewContext(fs.readFileSync(fp, "utf8"), ctx); } catch (e) { console.log(`${f} 읽기 실패: ${e.message}`); }
  }
  return ctx.window;
}
const weak = (x) => !!x && x.ai && +x.fit > 0 && +x.fit < 2;
const whyOf = (x) => (x && !weak(x) && x.via !== "s" && (x.w || x.title)) || null; // 그 종목 자기 오늘 재료(빌린 기사·약한 기사 X)
const base = (n) => n.replace(/\d?우[B-C]?$/, "");

async function main() {
  const AUD = `intraday/radar-audit-${DAY}.json`;
  const aud = (await ghRead(AUD)) || { runs: [], fix: {}, sent: [] };
  if (!FORCE && aud.t && mins(NOW) - mins(aud.t) < EVERY) return; // 30분에 한 번
  const src = await ghRead(`intraday/kis-${DAY}.json`).then((f) => f || ghRead("intraday/kis-latest.json"));
  if (src?.date !== DAY) { console.log(`${DAY} 장중 자료 없음 — 점검 건너뜀`); return; }
  const W = engine();
  if (!W.Radar?.build) return;
  const [cache, grp, theme, auto] = await Promise.all([ghRead(`intraday/radar-news-${DAY}.json`), ghRead(`intraday/radar-group-${DAY}.json`), ghRead(`intraday/radar-theme-${DAY}.json`), ghRead("themes-auto.json")]);
  W.AUTO_TH = auto || {}; W.RADAR_THEME = theme || {}; W.RADAR_GROUP = grp || null;
  const nw = cache || {};
  const R = W.Radar.build(src, W, nw); // 화면(radar-live.js)과 같은 재료로 같은 엔진
  if (!R?.themes?.length) { console.log("카드 없음 — 점검 건너뜀"); return; }
  const D = W.Radar.dict(W, DAY);
  const mk = (n) => [...(W.Radar.cands(n, D, nw).mk || [])].slice(0, 4);
  const row = (x) => ({ n: x.name, rate: +(+x.rate).toFixed(1), amt: Math.round(x.amt), why: whyOf(nw[x.name]), mkt: mk(x.name), ...(W.SECTOR_FIX?.[x.name] || W.SECTOR_FIX?.[base(x.name)] ? { fix: W.SECTOR_FIX[x.name] || W.SECTOR_FIX[base(x.name)] } : {}) });
  const cards = R.themes.slice(0, 10).map((g) => ({ th: g.name, sum: Math.round(g.sum), w: g.why?.title || "", stocks: g.stocks.filter((x) => !x.big).slice(0, 8).map(row) }));
  const minor = (R.minor || []).slice(0, 6).map((g) => ({ th: g.name, stocks: g.stocks.slice(0, 5).map(row) }));
  const solo = (R.solo || []).filter((x) => !x.ipo).slice(0, 15).map(row);
  const sw = Object.entries(nw).filter(([, v]) => v?.title && /특징주|상한가|급등|강세/.test(v.title)).sort((a, b) => (b[1].pub || "").localeCompare(a[1].pub || "")).slice(0, 40).map(([, v]) => `${(v.pub || "").slice(11, 16)} ${v.title}`);
  const prev = Object.entries(aud.fix || {}).map(([n, to]) => ({ n, to }));
  const sys = `너는 한국 주식 단타 트레이더 앱 '돈산'의 실시간 주도테마 화면을 독자보다 먼저 검수하는 사람이다. 지금 화면에 뜬 테마 카드를 보고, 독자가 보면 "이 종목이 왜 이 테마냐", "이 재료 줄은 뭐냐"고 지적할 실수를 찾는다.
판단 기준은 업종·본업이 아니라 '오늘 시장이 그 종목을 무슨 재료로 사고 있나'다. 같은 재료로 같이 움직이면 한 테마(하승훈 특징테마처럼 뭉뚱그려 묶음).
자료: cards(테마 카드, sum=대금 합 억, w=카드 재료 줄), minor(5%↑ 없이 같이 오른 묶음), solo(개별 이슈 종목), news(오늘 특징주 제목), prev(이 점검이 앞서 옮긴 종목).
종목 근거: why=그 종목 자기 오늘 재료(없으면 null), mkt=시장이 최근 그 종목을 산 테마 기록, fix=사람이 정해 둔 테마.
찾을 것:
1. move: 종목이 지금 카드와 다른 재료로 오르는 게 why나 news로 분명함 → 맞는 카드로(to=cards의 th 그대로). 맞는 카드가 없고 자기 재료가 따로 있으면 to=null(개별).
2. move: solo나 다른 카드에 있지만 오늘 news·why가 분명히 어느 카드의 재료로 묶어 부르는 종목 → 그 카드로.
3. warn: 카드 재료 줄(w)이 그 카드 대장들이 오르는 이유가 아님(종목 하나의 개별 계약, 이미 지난 아침 재료, 카드와 다른 테마 이야기 등). text에 왜 틀렸는지와 맞는 재료 한 줄.
4. warn: 같은 재료로 움직이는 카드가 이름만 달라 둘로 쪼개짐. text에 합칠 카드 이름.
5. bad: 종목 why가 그 종목 이야기가 아님(다른 회사 공시·특징주, ETF 시황 모음 등) → 그 종목 이름. 떼어 냄.
지키기:
- why가 null이어도 mkt에 그 카드 테마가 있으면 옮기지 마(기사 없이 테마 돈을 타는 대장이 많음, 12-15 매드업 사례).
- fix(사람이 정한 테마)와 지금 카드가 같으면 move 말고 warn으로.
- prev에 있는 종목은 그 판단이 지금 틀렸을 때만 undo에 넣어.
- 확실한 것만. 애매하면 적지 마. 대부분은 고칠 게 없는 게 정상이다.
- text·r은 20~40자, 네 말로, 가운뎃점 쓰지 말 것.
JSON만: {"move":[{"n":"종목","from":"지금 카드 또는 개별","to":"카드 이름"|null,"r":"이유"}],"warn":[{"card":"카드 이름","text":"설명"}],"bad":[{"n":"종목","r":"이유"}],"undo":["종목"]}`;
  const payload = { day: DAY, now: R.t || NOW, cards, minor, solo, news: sw, prev };
  if (DRY && !process.env.RADAR_AUDIT_FAKE) console.log(JSON.stringify(payload, null, 1));
  const res = process.env.RADAR_AUDIT_FAKE ? JSON.parse(process.env.RADAR_AUDIT_FAKE) : await askJson("레이더 자체 점검", sys, JSON.stringify(payload), 3000);
  if (DRY) console.log(`응답: ${JSON.stringify(res)}`);
  if (!res) { console.log("점검 응답 없음(키 없음·상한·실패)"); if (DRY) return; aud.t = NOW; await ghWrite(AUD, JSON.stringify(aud), `레이더 점검 ${DAY} ${NOW} (응답 없음)`); return; }

  // 안전장치 거쳐 자동으로 고칠 것만 고름
  const cardOf = new Map(R.themes.flatMap((g) => g.stocks.map((x) => [x.name, g.name])));
  const onScreen = new Set([...cardOf.keys(), ...(R.minor || []).flatMap((g) => g.stocks.map((x) => x.name)), ...(R.solo || []).map((x) => x.name)]);
  const ths = new Set(R.themes.map((g) => g.name));
  const fixed = [], warns = [], skipped = [];
  for (const u of res.undo || []) if (u in (aud.fix || {})) { delete aud.fix[u]; fixed.push({ n: u, undo: 1 }); }
  for (const m of res.move || []) {
    if (fixed.length >= MAX_FIX) break;
    const n = m?.n; if (!n || !onScreen.has(n)) continue;
    const to = typeof m.to === "string" && m.to.trim() ? W.Radar.canon(m.to.trim()) || m.to.trim() : null;
    const cur = cardOf.get(n) || null;
    if (to && to === cur) continue;
    const mkt = mk(n);
    // 카드 없는 테마로 옮기기는 지금 카드에 잘못 들어가 있고 시장 기록에 그 테마가 있을 때만(12-15 루닛: 바이오 카드 → 의료AI)
    if (to && !ths.has(to) && !(cur && mkt.includes(to))) { skipped.push({ n, to, r: m.r, why: "없는 카드" }); continue; }
    // 근거 없이 옮기지 않음: 자기 오늘 기사가 있거나 시장 기록에 옮길 테마가 있어야
    if (to && !whyOf(nw[n]) && !mkt.includes(to)) { skipped.push({ n, to, r: m.r, why: "근거 없음" }); continue; }
    // 시장 기록에 지금 카드 테마가 있는 종목은 개별로 빼지 않음(12-15 매드업) → 알림만
    if (!to && cur && mkt.includes(cur)) { warns.push({ card: cur, text: `${n}: ${m.r || "다른 재료"} (시장 기록상 이 테마라 안 뺌)` }); continue; }
    const fx = W.SECTOR_FIX?.[n] || W.SECTOR_FIX?.[base(n)];
    if (fx && cur && W.Radar.canon(fx) === cur) { warns.push({ card: cur, text: `${n}: ${m.r || "다른 재료"} (사람이 정한 테마라 안 옮김)` }); continue; }
    if (!to && !whyOf(nw[n])) { skipped.push({ n, to, r: m.r, why: "자기 기사 없음" }); continue; }
    aud.fix[n] = to;
    fixed.push({ n, from: cur || "개별", to: to || "개별", r: String(m.r || "").replace(/·/g, ", ").slice(0, 60) });
  }
  // 다른 회사 기사가 재료로 붙은 것(12-15 레인보우로보틱스에 '에스피지 현금배당' 기사): 제목에 그 종목 이름이 없을 때만 떼어 냄
  //  radarnews.mjs가 다음 회차부터 이 링크를 다시 안 붙이게 aud.bad에 남김
  aud.bad = aud.bad || {};
  for (const b of res.bad || []) {
    const x = nw[b?.n];
    if (!x?.link || !x.title || x.title.includes(base(b.n)) || x.fix) continue;
    aud.bad[b.n] = [...new Set([...(aud.bad[b.n] || []), x.link])];
    fixed.push({ n: b.n, from: "재료 줄", to: "뗌", r: `다른 회사 기사: ${x.title.slice(0, 30)}` });
  }
  for (const w of res.warn || []) if (w?.card && w?.text) warns.push({ card: String(w.card).slice(0, 20), text: String(w.text).replace(/·/g, ", ").slice(0, 80) });
  console.log(`레이더 점검 ${NOW}: 고침 ${fixed.length} ${fixed.map((f) => `${f.n}→${f.to || "되돌림"}`).join(", ")} / 알림 ${warns.length} / 안전장치로 안 함 ${skipped.length} ${skipped.map((s) => `${s.n}(${s.why})`).join(", ")}`);
  if (DRY) return;

  // 고친 것 바로 반영: radar-group out(다음 묶음 때도 groupJudge가 aud.fix를 다시 붙임)
  if (fixed.length) {
    const g = (await ghRead(`intraday/radar-group-${DAY}.json`)) || { t: NOW, groups: [] };
    g.out = { ...(g.out || {}) };
    for (const f of fixed) { if (f.undo) delete g.out[f.n]; else g.out[f.n] = aud.fix[f.n]; }
    for (const gr of g.groups || []) gr.stocks = (gr.stocks || []).filter((n) => !(n in aud.fix) || aud.fix[n] === W.Radar.canon(gr.name));
    await ghWrite(`intraday/radar-group-${DAY}.json`, JSON.stringify(g), `레이더 점검 고침 ${DAY} ${NOW}`);
  }
  if (fixed.some((f) => f.to === "뗌")) {
    const c = (await ghRead(`intraday/radar-news-${DAY}.json`)) || {};
    let n = 0;
    for (const [k, links] of Object.entries(aud.bad)) if (c[k]?.link && links.includes(c[k].link) && !c[k].fix) { c[k] = { t: c[k].t, ai: 1 }; n++; }
    if (n) await ghWrite(`intraday/radar-news-${DAY}.json`, JSON.stringify(c), `레이더 점검 재료 뗌 ${DAY} ${NOW}`);
  }
  aud.t = NOW;
  aud.runs = [...(aud.runs || []), { t: NOW, fix: fixed, warn: warns, skip: skipped }].slice(-30);
  // 모아서 알림: DM_AT 시각을 지난 첫 점검에서, 지난 알림 뒤로 새로 생긴 것만
  const due = DM_AT.filter((x) => NOW >= x && !(aud.sent || []).includes(x)).pop();
  if (due) {
    const since = aud.lastSent || "00:00";
    const runs = aud.runs.filter((r) => r.t > since);
    const fx = new Map(), wn = new Map();
    for (const r of runs) { for (const f of r.fix || []) fx.set(f.n, f); for (const w of r.warn || []) wn.set(`${w.card}|${w.text.slice(0, 12)}`, w); }
    aud.sent = [...(aud.sent || []), ...DM_AT.filter((x) => x <= due && !(aud.sent || []).includes(x))];
    aud.lastSent = NOW;
    if (fx.size || wn.size) {
      const lines = [`레이더 자체 점검 ${NOW}`];
      if (fx.size) { lines.push("", `자동으로 고침 ${fx.size}건`); [...fx.values()].slice(0, 6).forEach((f, i) => lines.push(f.undo ? `${i + 1}. ${f.n} 앞서 옮긴 것 되돌림` : f.to === "뗌" ? `${i + 1}. ${f.n} 재료 줄 뗌 (${f.r})` : `${i + 1}. ${f.n} ${f.from} → ${f.to}${f.r ? ` (${f.r})` : ""}`)); }
      if (wn.size) { lines.push("", `봐 주면 좋은 것 ${wn.size}건`); [...wn.values()].slice(0, 5).forEach((w, i) => lines.push(`${i + 1}. ${w.card}: ${w.text}`)); }
      await dm(lines.join("\n"));
    } else console.log("알림 시각이지만 새로 고친 것·볼 것 없음 — 안 보냄");
  }
  await ghWrite(AUD, JSON.stringify(aud), `레이더 점검 ${DAY} ${NOW}`);
}
async function dm(text) {
  console.log(text);
  if (!TG_TOKEN || !TG_CHAT) return;
  try {
    const r = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: TG_CHAT, text, disable_web_page_preview: true }), signal: AbortSignal.timeout(8000) });
    if (!r.ok) console.log(`점검 알림 실패 HTTP ${r.status}`);
  } catch (e) { console.log(`점검 알림 실패: ${e.message}`); }
}
main().catch((e) => console.log(`레이더 점검 실패: ${e.message}`));
