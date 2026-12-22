// 당일뉴스 선별 되짚기 (12-18 사용자 "16%면 못 쓰는 수준"): 그날 후보 기록(news-log live)으로 새 선별을 다시 돌려
// ① 사람 목록(data/premarket.js 그날) 같은 소식 겹침 ② 그날 실제 돈 든 종목(movers 고가 +10%·대금 300억↑) 이름 맞힘을 옛 선별(기록 shown)과 비교
//   node tools/newspick-eval.mjs 2026-12-14 2026-12-15 …   (ANTHROPIC_API_KEY 필요, 아무것도 안 올림)
import fs from "node:fs";
import { mdJson } from "./md.mjs";
import { aiPick } from "./newspick.mjs";
import { movedNames } from "./autonews.mjs";
import { leadWords, listed, movedIn, sameEvent } from "./tgnews.mjs";
import { similar } from "./autonews.mjs";
import { sameStory } from "./newsrecall.mjs";
import { flowOf } from "./usflow.mjs";
import { scoreDay, fmtScore } from "./newsscore.mjs";

const RAW = "https://raw.githubusercontent.com/donsan-4/stock-calendar";
const mdGet = async (p) => { const j = await mdJson(p, "donsan-newsscore"); if (j == null) throw new Error(`없음 ${p}`); return j; };
const get = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`${r.status} ${u}`); return r.json(); };
const P = (() => { const w = {}; new Function("window", fs.readFileSync("data/premarket.js", "utf8"))(w); return w.PREMARKET; })();
const MOVED_REACT = /특징주|조회공시|투자경고|투자주의|상한가|급등|강세|장 ?초반|장중|주가|↑|\d%\s?(상승|올라|뛰|껑충)/;

async function targets(date) {
  const names = new Set();
  try {
    const j = await mdGet(`movers/kis-${date}.json`);
    for (const x of [...(j.top_rate || []), ...(j.top_amount || [])]) if (x.high_ret >= 10 && x.amt_eok >= 300 && !/스팩|\d호$/.test(x.name)) names.add(x.name);
  } catch {
    const j = await mdGet(`intraday/kis-latest.json`);
    if (j.date === date) for (const r of j.snaps.at(-1).s) if ((r[4] ?? r[2]) >= 10 && r[3] >= 300) names.add(r[1]);
  }
  return [...names];
}
const hitNames = (items, names) => names.filter((n) => items.some((x) => x.title.includes(n)));
// 고른 기사 중 그날 실제 돈 든 종목(고가 +10%·대금 300억↑)이 제목에 있는 기사 수
const hitItems = (items, names) => items.filter((x) => names.some((n) => x.title.includes(n))).length;

const st = await get(`${RAW}/disclosure-data/tgnews.json`).catch(() => null);
if (st?.listed) listed(st.listed);
const rows = [];
for (const date of process.argv.slice(2)) {
  const log = await get(`${RAW}/news-log/log/${date}.json`);
  const moved = await movedNames(date), lead = leadWords(date);
  const ranked = log.live.map((x) => { const mv = MOVED_REACT.test(x.title) ? null : movedIn(x.title, moved); return mv ? { ...x, mv } : x; });
  // US=0: 미장 흐름 없이(같은 날 비교용). 미장 값은 지금 market.json 이라 오늘 날짜만 붙고 지난 날짜는 저절로 빠짐, 기록(log.ai.us)이 있으면 그걸 씀
  const ai = await aiPick(ranked, { date, moved, hot: lead?.hot || [], ...(process.env.US === "0" ? { us: null } : log.ai?.us ? { us: log.ai.us } : {}) });
  if (!ai) { console.log(date, "선별 실패"); continue; }
  const human = (P[date]?.news || []);
  const ov = (items) => human.filter((h) => items.some((x) => sameStory(h, x))).length;
  // 같은 사건(느슨): 같은 회사·사건 낱말 겹침 — '우리은행 해킹'과 '4대 은행 해킹'처럼 기사만 다른 것
  const ovE = (items) => human.filter((h) => items.some((x) => sameStory(h, x) || sameEvent(h.title, x.title) || similar(h.title, x.title) >= 0.33)).length;
  const inPool = human.filter((h) => log.live.some((x) => sameStory(h, x))).length;
  const T = await targets(date);
  const row = { date, human: human.length, inPool, old: { n: log.shown.length, sync: ov(log.shown), ev: ovE(log.shown), money: hitNames(log.shown, T).length, hitArt: hitItems(log.shown, T) }, nw: { n: ai.news.length, sync: ov(ai.news), ev: ovE(ai.news), money: hitNames(ai.news, T).length, hitArt: hitItems(ai.news, T) }, targets: T.length };
  // 채점 세 숫자(놓침·선점·잡음, tools/newsscore.mjs)
  const react = await mdGet(`backtest/newsreact/${date}.json`).catch(() => null);
  const sc = (items) => scoreDay({ items, pool: log.live, lists: human, money: T, react });
  row.so = sc(log.shown); row.sn = sc(ai.news);
  rows.push(row);
  console.log(`\n=== ${date} 사람 ${row.human}건(후보에 ${inPool}) | 옛 ${row.old.n}건 싱크 ${row.old.sync}(사건 ${row.old.ev}) 돈종목 ${row.old.money}/${T.length} | 새 ${row.nw.n}건 싱크 ${row.nw.sync}(사건 ${row.nw.ev}) 돈종목 ${row.nw.money}/${T.length}`);
  console.log(`채점 옛: ${fmtScore(row.so)}\n채점 새: ${fmtScore(row.sn)}`);
  for (const h of row.sn.missed) console.log("  새 놓침:", h.title.slice(0, 60));
  console.log("  새 선점:", row.sn.caught.join(", ") || "-", "| 옛 선점:", row.so.caught.join(", ") || "-");
  console.log("돈 든 종목:", T.join(", "));
  console.log("새로 맞힌 돈 종목:", hitNames(ai.news, T).join(", "), "| 옛:", hitNames(log.shown, T).join(", "));
  for (const h of human) { const a = ai.news.some((x) => sameStory(h, x)), o = log.shown.some((x) => sameStory(h, x)), s = ai.short.some((x) => sameStory(h, x)); console.log(`${a ? "✅" : s ? "▫️최종후보" : "✗"}${o ? "(옛✅)" : ""} ${h.title.slice(0, 60)}`); }
  console.log("--- 새 선별 목록");
  for (const x of ai.news) console.log(`${x.kept ? "🛟" : "  "} ${x.lane} | ${x.theme} | ${x.title.slice(0, 70)}${flowOf(x.title, ai.us) >= 0 ? ` ← 미장 ${ai.us.flows[flowOf(x.title, ai.us)].name}` : ""}`);
  if (ai.us) console.log(`미장 흐름 기사: 최종 후보 ${ai.short.filter((x) => x.us).length}건 → 화면 ${ai.news.filter((x) => flowOf(x.title, ai.us) >= 0).length}건 (옛 화면 ${log.shown.filter((x) => flowOf(x.title, ai.us) >= 0).length}건)`);
  fs.mkdirSync("/tmp/eval", { recursive: true }); fs.writeFileSync(`/tmp/eval/${date}.json`, JSON.stringify(ai.news));
}
const sum = (f) => rows.reduce((a, r) => a + f(r), 0);
const H = sum((r) => r.human);
console.log(`\n### 합계(사람 목록 있는 날) 사람 ${H}건 · 후보에 ${sum((r) => r.inPool)} | 옛 싱크 ${sum((r) => r.old.sync)} (${Math.round(100 * sum((r) => r.old.sync) / H)}%) · 새 싱크 ${sum((r) => r.nw.sync)} (${Math.round(100 * sum((r) => r.nw.sync) / H)}%) | 같은 사건 옛 ${sum((r) => r.old.ev)} (${Math.round(100 * sum((r) => r.old.ev) / H)}%) · 새 ${sum((r) => r.nw.ev)} (${Math.round(100 * sum((r) => r.nw.ev) / H)}%) | 돈 종목 옛 ${sum((r) => r.old.money)} · 새 ${sum((r) => r.nw.money)} / ${sum((r) => r.targets)}`);
console.log(`### 반응: 고른 기사 중 그날 돈 든 종목 기사 옛 ${sum((r) => r.old.hitArt)}/${sum((r) => r.old.n)} · 새 ${sum((r) => r.nw.hitArt)}/${sum((r) => r.nw.n)}`);
const tot = (k) => (f) => sum((r) => f(r[k]));
for (const [k, nm] of [["so", "옛"], ["sn", "새"]]) { const t = tot(k); console.log(`### 채점 ${nm}: 놓침 ${t((s) => s.missed.length)}/${t((s) => s.big)} · 선점 ${t((s) => s.caught.length)}/${t((s) => s.inPool.length)} · 잡음 ${t((s) => s.noise ? s.noise.length : 0)}/${t((s) => s.noise ? s.n : 0)}(장 마감 기록 있는 날만)`); }
console.log("EVALJSON " + JSON.stringify(rows));
