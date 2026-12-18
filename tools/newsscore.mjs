// 당일뉴스 채점(12-18 사용자 "우리가 고른 거를 잘 고르면 되는 거 아닌가"): 남의 목록은 정답지가 아니라 놓침 확인용
//  놓침 = 남의 목록(premarket.js 그날) 중 '큰 사건'(후보에서 여러 기사가 다룬 소식)을 아침 화면이 빠뜨린 수
//  선점 = 그날 돈 든 종목(고가 +10%·대금 300억↑) 중 아침 후보에 기사가 있던 종목 / 그중 화면이 잡은 종목
//  잡음 = 화면에 올린 회사 기사 중 그 회사도 바구니도 조용했던 기사(고가 3% 미만·대금 평소 1.2배 미만, newsreact 기록)
// 사용: node tools/newsscore.mjs 2026-12-17 [2026-12-18 ...] (news-log shown = 그날 아침 자동 화면 기준)
import fs from "node:fs";
import { sameEvent } from "./tgnews.mjs";
import { similar } from "./autonews.mjs";
import { sameStory } from "./newsrecall.mjs";

const RAW = "https://raw.githubusercontent.com/donsan-4/stock-calendar";
const get = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`${r.status} ${u}`); return r.json(); };
export const premarketOf = (date) => { const w = {}; new Function("window", fs.readFileSync("data/premarket.js", "utf8"))(w); return w.PREMARKET?.[date]?.news || []; };
const sameEv = (a, b) => sameStory(a, b) || sameEvent(a.title, b.title) || similar(a.title, b.title) >= 0.33;
const BIG_COVER = 4; // 후보에서 같은 소식 기사 4건 이상 = 큰 사건

export async function moneyNames(date) {
  const names = new Set();
  try {
    const j = await get(`${RAW}/movers-data/movers/kis-${date}.json`);
    for (const x of [...(j.top_rate || []), ...(j.top_amount || [])]) if (x.high_ret >= 10 && x.amt_eok >= 300 && !/스팩|\d호$/.test(x.name)) names.add(x.name);
  } catch {
    const j = await get(`${RAW}/movers-data/intraday/kis-latest.json`).catch(() => null);
    if (j?.date === date) for (const r of j.snaps.at(-1).s) if ((r[4] ?? r[2]) >= 10 && r[3] >= 300) names.add(r[1]);
  }
  return [...names];
}
const MOVED_REACT = /특징주|조회공시|투자경고|투자주의|상한가|급등|강세|장 ?초반|장중|주가|↑|\d%\s?(상승|올라|뛰|껑충)/;

// items = 화면 기사, pool = 그날 후보 전체(news-log live), lists = 남의 목록, money = 돈 든 종목, react = newsreact 기록(없으면 잡음 못 잼)
export function scoreDay({ items, pool, lists = [], money = [], react = null }) {
  const cover = (t) => { let c = 0; for (const x of pool) if (similar(t, x.title) >= 0.35) c++; return c; };
  const big = lists.filter((h) => cover(h.title) >= BIG_COVER);
  const missed = big.filter((h) => !items.some((x) => sameEv(h, x)));
  // 돈 든 종목: 반응 기사(특징주·급등) 말고 재료 기사가 아침 후보에 있었나
  const inPool = money.filter((n) => pool.some((x) => x.title.includes(n) && !MOVED_REACT.test(x.title)));
  const caught = inPool.filter((n) => items.some((x) => x.title.includes(n)));
  let noise = null;
  if (react?.news) {
    const quiet = (r) => r.cos?.length && r.cos.every((c) => (c.h ?? 0) < 3 && (c.amtX ?? 0) < 1.2) && (!r.themeOut || (r.themeOut.h ?? 0) < 3);
    noise = items.filter((x) => { const r = react.news.find((y) => sameStory(x, y)); return r && quiet(r); });
  }
  return { n: items.length, big: big.length, missed, money: money.length, inPool, caught, noise };
}

export async function scoreDate(date, items = null) {
  const log = await get(`${RAW}/news-log/log/${date}.json`);
  const react = await get(`${RAW}/movers-data/backtest/newsreact/${date}.json`).catch(() => null);
  return scoreDay({ items: items || log.shown, pool: log.live, lists: premarketOf(date), money: await moneyNames(date), react });
}

export const fmtScore = (s) => `놓침 ${s.missed.length}/${s.big} · 선점 ${s.caught.length}/${s.inPool.length}(돈 든 종목 ${s.money}) · 잡음 ${s.noise ? `${s.noise.length}/${s.n}` : "아직(장 마감 뒤)"}`;

if (process.argv[1]?.endsWith("newsscore.mjs")) {
  const { listed } = await import("./tgnews.mjs");
  const st = await get(`${RAW}/disclosure-data/tgnews.json`).catch(() => null);
  if (st?.listed) listed(st.listed);
  for (const date of process.argv.slice(2)) {
    const s = await scoreDate(date);
    console.log(`\n=== ${date} ${fmtScore(s)}`);
    for (const h of s.missed) console.log("  놓침:", h.title.slice(0, 60));
    console.log("  선점:", s.caught.join(", ") || "-", "| 못 잡음:", s.inPool.filter((n) => !s.caught.includes(n)).join(", ") || "-");
    for (const x of s.noise || []) console.log("  잡음:", x.title.slice(0, 60));
  }
}
