// 텔방 속보 고르기 되짚기(아무것도 안 보냄): 지난 기사 기록을 시간 순서대로 다시 흘려 새 기준이면 무엇이 나갔을지 출력
//   node tools/tgturn-eval.mjs <news-log 폴더> <tgnews.json> 2026-12-22 2026-12-23 …
import fs from "node:fs";
import path from "node:path";
import { similar, outletOf } from "./autonews.mjs";
import { turnCand, judgeTurns } from "./tgturn.mjs";

const [dir, tg, ...days] = process.argv.slice(2);
const by = new Map(), add = (x) => { if (x?.t && x.url && !by.has(x.url)) by.set(x.url, { ...x, at: Date.parse(x.t + ":00+09:00") }); };
for (const f of fs.readdirSync(path.join(dir, "log"))) for (const x of JSON.parse(fs.readFileSync(path.join(dir, "log", f), "utf8")).live || []) add(x);
const st = JSON.parse(fs.readFileSync(tg, "utf8"));
for (const x of [...(st.hist || []), ...(st.prev || []), ...(st.items || [])]) add(x);
const all = [...by.values()].filter((x) => !x.minor && outletOf(x.url).name && !x.rss && !x.xq && turnCand(x.title)).sort((a, b) => a.at - b.at);
const STEP = 3 * 60e3;
const run = async (day, seen, sent) => {
  const out = [], list = all.filter((x) => x.t.startsWith(day));
  let calls = 0, fail = 0, i = 0;
  while (i < list.length) {
    const end = Math.floor(list[i].at / STEP) * STEP + STEP, pool = [];
    for (; i < list.length && list[i].at < end; i++) if (![...seen, ...pool].some((x) => end - x.at < 3 * 36e5 && similar(x.title, list[i].title) >= 0.7)) pool.push(list[i]);
    if (!pool.length) continue;
    const r = await judgeTurns(pool.map((x) => ({ ...x, t: x.at })), sent.filter((x) => end - x.at < 36 * 36e5)); calls++;
    if (!r) { fail++; continue; }
    seen.push(...pool);
    for (const c of r) { sent.push({ at: c.at, title: c.title }); out.push(`${kst(c.at)} [${c.kind}] ${c.title} (${c.src}) ← ${c.turnWhy}`); }
  }
  return `\n== ${day}: 후보 ${list.length}건, 물음 ${calls}번(실패 ${fail}), 텔방 ${out.length}건\n${out.join("\n")}`;
};
const kst = (t) => new Date(t + 9 * 36e5).toISOString().slice(11, 16);
const log = console.log; console.log = () => {};   // 호출마다 찍히는 비용 줄은 숨김
// 이어진 날짜는 보낸 기록을 물려받아 차례로, 떨어진 날짜끼리는 한꺼번에
const chains = [];
for (const d of days) { const c = chains.at(-1); if (c && Date.parse(d) - Date.parse(c.at(-1)) === 864e5) c.push(d); else chains.push([d]); }
const res = (await Promise.all(chains.map(async (c) => { const seen = [], sent = [], o = []; for (const d of c) o.push(await run(d, seen, sent)); return o; }))).flat();
console.log = log;
for (const r of res) console.log(r);
try { const c = JSON.parse(fs.readFileSync(process.env.AI_COST_FILE, "utf8")); console.log(`\n비용 $${c.usd.toFixed(3)}, ${c.calls}번`, JSON.stringify(c.by)); } catch {}
