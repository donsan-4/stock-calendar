/* 지난날 당일뉴스 고르기 되짚기 — 고르는 규칙을 바꿨을 때 화면이 어떻게 달라지는지 봄(화면·자료 안 바꿈)
 *
 *   node tools/newsreplay.mjs <news-log 폴더> <날짜,날짜…> [목록.txt] [결과.json]
 *
 * news-log 의 log/날짜.json live(그날 후보 전체·점수 r)에서 07:40 이전 것만으로 다시 고름.
 *   전 = 회사당 제한 없음·어제 움직인 종목 가산 없음 / 후 = 회사당 1건 + 어제 움직인 종목(movers-data 장마감 상위, 고가 +10%↑) 가산
 * 목록.txt(tools/newsrecall.mjs 형식)를 주면 같은 소식 겹침도 셈. 주도테마 칸 두 배·관심도는 기록에 없어 양쪽 다 뺌.
 */
import fs from "node:fs";
import path from "node:path";
import { liveFill, listed } from "./tgnews.mjs";
import { movedNames } from "./autonews.mjs";
import { parseList, sameStory } from "./newsrecall.mjs";

const [logDir, daysArg, listFile, outFile] = process.argv.slice(2);
if (!logDir || !daysArg) { console.log("사용법: node tools/newsreplay.mjs <news-log 폴더> <날짜,날짜…> [목록.txt] [결과.json]"); process.exit(1); }
const list = listFile ? parseList(fs.readFileSync(listFile, "utf8")) : {};
try { listed((await (await fetch("https://raw.githubusercontent.com/donsan-4/stock-calendar/disclosure-data/tgnews.json", { signal: AbortSignal.timeout(20000) })).json()).listed); } catch { console.log("상장사 이름표 못 받음 — 회사 판별이 약해짐"); }
const res = {};
for (const day of daysArg.split(",")) {
  let log; try { log = JSON.parse(fs.readFileSync(path.join(logDir, "log", `${day}.json`), "utf8")); } catch { console.log(`${day}: 기록 없음`); continue; }
  const cut = `${day}T07:40`, now = Date.parse(`${cut}:00+09:00`);
  const items = (log.live || []).filter((x) => x.t <= cut);
  const moved = await movedNames(day);
  const a = liveFill({ items }, now, { scored: true, perCompany: 0 });
  const b = liveFill({ items }, now, { scored: true, moved });
  const hit = (f) => (list[day] || []).filter((m) => f.news.some((x) => sameStory(x, m))).length;
  res[day] = { moved: [...moved], before: a.news, after: b.news };
  console.log(`${day}: 후보 ${items.length} · 어제 움직인 종목 ${moved.size} | 전 ${a.news.length}건(움직인 종목 기사 ${a.news.filter((x) => movedInTitle(x.title, moved)).length}) → 후 ${b.news.length}건(${b.news.filter((x) => x.moved).length})` +
    (list[day] ? ` | 목록 ${list[day].length}건과 겹침 전 ${hit(a)} → 후 ${hit(b)}` : ""));
}
function movedInTitle(t, moved) { for (const n of moved) if (n.length >= 3 && t.includes(n)) return true; return false; }
if (outFile) fs.writeFileSync(outFile, JSON.stringify(res));
