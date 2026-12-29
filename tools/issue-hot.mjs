// '지금 이슈' 후보에 많이 찾는 종목의 오늘 재료를 넣기(12-29 사용자 "실시간 조회순위 상위에 있는 애들의 뉴스를 반영하는 로직으로 안되냐")
//   node tools/issue-hot.mjs <hot.json>   → [{ w: 재료 한 줄, th, names: [종목], arts: [{ t, title, url }] }]
//  재료와 묶음은 새로 찾지 않고 레이더 재료 엔진(radarnews.mjs)이 이미 고른 것만 씀. 재료 기사가 없거나 약한(fit 1) 종목은 뺌
//  이 입력만 끄기: disclosure.yml 의 ISSUE_HOT 을 0 으로. 조회순위 순서와 숫자는 결과 파일에 안 남김(hot.json 은 공개 브랜치에 안 올림)
import fs from "node:fs";
import path from "node:path";

export const TOP = 20;
const MIN = 6e4, at = (day, hm) => Date.parse(`${day}T${hm}:00+09:00`);

// files = 조회순위가 든 파일들. 오늘 것 가운데 가장 최근 순위(한 시간 넘게 멈췄으면 안 씀)
export function viewed(files, day, now) {
  let hit = null;
  for (const f of files) {
    if (f?.date !== day) continue;
    const s = (f.snaps || []).filter((x) => x.view?.length && x.t).pop();
    if (s && (!hit || s.t > hit.t)) hit = s;
  }
  return hit && now - at(day, hit.t) <= 60 * MIN ? hit.view.slice(0, TOP).map((r) => r[1]) : [];
}

export function hotOf(names, news, group, day) {
  const art = (n) => {
    const x = news?.[n];
    return x?.title && x.link && x.fit >= 2 && String(x.pub).startsWith(day) ? { t: at(day, x.pub.slice(11, 16)), title: x.title, url: x.link } : null;
  };
  const out = [], done = new Set();
  const push = (list, w, th) => {
    const arts = [...new Map(list.map(art).filter(Boolean).map((a) => [a.url, a])).values()];
    if (arts.length) out.push({ w: w || "", th: th || "", names: list, arts });
  };
  for (const g of group?.groups || []) {
    const list = names.filter((n) => g.stocks?.includes(n) && !done.has(n));
    list.forEach((n) => done.add(n));
    if (list.length) push(list, g.w, g.name);
  }
  const by = new Map(); // 묶음 밖 종목: 같은 기사면 하나로
  for (const n of names) if (!done.has(n) && art(n)) by.set(news[n].link, [...(by.get(news[n].link) || []), n]);
  for (const list of by.values()) push(list, news[list[0]].w, news[list[0]].th);
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const F = process.argv[2], now = Date.now(), day = new Date(now + 9 * 36e5).toISOString().slice(0, 10);
  if (process.env.ISSUE_HOT === "0") { fs.rmSync(F, { force: true }); console.log("[많이 찾는 종목] 꺼 둠"); process.exit(0); }
  if (fs.existsSync(F) && now - fs.statSync(F).mtimeMs < 4 * MIN) process.exit(0);
  const { mdJson } = await import("./md.mjs");
  const read = (f) => mdJson(`intraday/${f}.json`, "donsan-issue").catch(() => null);
  const [news, group, ...files] = await Promise.all([`radar-news-${day}`, `radar-group-${day}`, "latest", "kis-latest", "kis-view", "kis-pre", "kw-pre"].map(read));
  const names = viewed(files, day, now), hot = hotOf(names, news, group, day);
  fs.writeFileSync(F, JSON.stringify(hot));
  console.log(`[많이 찾는 종목] ${names.length}종목 중 재료 있는 묶음 ${hot.length}개`);
}
