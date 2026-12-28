// 우리 기록(12-25 사용자 "우리가 분류하는 로직 엔진을 갖춰야돼", 한 달 계획 1주차): 매일 장마감 뒤 남의 자료 없이 묶은 결과를 쌓아 다음 날부터 테마 근거로 씀
//  data/themes-own.js  window.THEME_OWN = { 종목: [[yymmdd, 테마, 1?], ...] } (날짜 오름차순, 테마는 대표 이름)
//   셋째 칸 1 = 근거가 있던 날(사용자가 정한 테마이거나 그날 자기 기사가 그 테마를 말함). 없으면 같이 올라서 따라 묶인 날
//   → radar.js는 근거가 있던 테마거나 서로 다른 날 두 번 넘게 묶인 테마만 씀. 하루 잘못 묶인 게 다음 날 근거가 되어 굳는 일을 막기 위함
//  만들기: node tools/radarnews.mjs group own save (kis.yml 장마감 뒤 하루 한 번)
import fs from "node:fs";
import vm from "node:vm";

export const OWN_FILE = "data/themes-own.js";
const KEEP = 270; // 남겨 둘 날 수(달력 기준 약 9개월)
const SKIP = /개별|신규상장|신규주|대형주/;
const short = (d) => d.slice(2).replace(/-/g, "");

// 그날 마감 화면(Radar.build 결과)에서 2종목 이상 묶인 카드 → { 종목: [테마, 근거 1|0] }
export function ownRows(R, W, cache, day) {
  const cn = (t) => W.Radar.canon(t) || t, out = {};
  for (const g of [...(R?.themes || []), ...(R?.minor || [])]) {
    const th = cn(g.name), st = g.stocks.filter((x) => !x.big && !x.ipo);
    if (!th || SKIP.test(th) || st.length < 2) continue;
    for (const x of st) {
      const n = x.name.replace(/\d?우[B-C]?$/, ""), nw = cache?.[x.name] || cache?.[n];
      const set = [W.SECTOR_TODAY?.[day]?.[x.name], W.SECTOR_TODAY?.[day]?.[n], W.SECTOR_FIX?.[x.name], W.SECTOR_FIX?.[n]].some((t) => t && cn(t) === th);
      const own = !!nw?.title && !nw.is && nw.title.includes(n) && nw.th && cn(nw.th) === th && !(nw.ai && +nw.fit < 2);
      if (!out[n] || set || own) out[n] = [th, set || own ? 1 : 0];
    }
  }
  return out;
}

// 표에 하루 치 넣기(같은 날은 새로 씀, 오래된 날은 뺌)
export function addDay(table, day, rows) {
  const d = short(day), from = short(new Date(Date.parse(day) - KEEP * 864e5).toISOString().slice(0, 10)), out = {};
  for (const n of [...new Set([...Object.keys(table || {}), ...Object.keys(rows)])].sort()) {
    const a = (table?.[n] || []).filter((r) => r[0] !== d && r[0] >= from);
    if (rows[n]) a.push([d, rows[n][0], ...(rows[n][1] ? [1] : [])]);
    if (a.length) out[n] = a.sort((x, y) => x[0].localeCompare(y[0]));
  }
  return out;
}

export const hasDay = (table, day) => Object.values(table || {}).some((a) => a.some((r) => r[0] === short(day)));

// 앞선 거래일의 우리 묶음(그날 이전 n일) → 묶는 AI에게 '이어지는 이슈'로 보여 줌
export function ownPrev(table, day, n = 3) {
  const by = new Map();
  for (const [s, a] of Object.entries(table || {})) for (const [d, t] of a) if (d < short(day)) { if (!by.has(d)) by.set(d, new Map()); const m = by.get(d); m.set(t, [...(m.get(t) || []), s]); }
  return [...by.keys()].sort().slice(-n).map((d) => ({ d: `20${d.slice(0, 2)}-${d.slice(2, 4)}-${d.slice(4)}`, groups: [...by.get(d)].map(([name, stocks]) => ({ name, stocks })).sort((a, b) => b.stocks.length - a.stocks.length) }));
}

export const toJs = (table) => `/* 자동 생성(tools/ownlog.mjs): 우리 엔진이 남의 자료 없이 그날 묶은 테마 기록. 손으로 고치지 마세요. 종목: [[날짜, 테마, 근거 있던 날이면 1]] */\nwindow.THEME_OWN = {\n${Object.entries(table).map(([n, a]) => `${JSON.stringify(n)}:${JSON.stringify(a)}`).join(",\n")}\n};\n`;
export function parseJs(src) { const w = {}; vm.runInNewContext(src || "", { window: w }); return w.THEME_OWN || {}; }

// main의 최신 표에 하루 치를 더해 올림. 다른 커밋과 부딪히면 다시 읽어서 더함
export async function saveDay(day, rows, { repo, token, file }) {
  if (!token) { const t = addDay(fs.existsSync(file) ? parseJs(fs.readFileSync(file, "utf8")) : {}, day, rows); fs.writeFileSync(file, toJs(t)); return "파일만 씀"; }
  const H = { authorization: `Bearer ${token}`, "x-github-api-version": "2022-11-28", "user-agent": "donsan-ownlog" }, url = `https://api.github.com/repos/${repo}/contents/${OWN_FILE}`;
  for (let i = 0; i < 4; i++) {
    const g = await fetch(`${url}?ref=main`, { headers: H });
    if (!g.ok && g.status !== 404) throw new Error(`우리 기록 읽기 실패 HTTP ${g.status}`); // 못 읽었는데 새로 쓰면 쌓은 기록이 날아감
    const cur = g.ok ? await g.json() : null, prev = cur ? Buffer.from(cur.content || "", "base64").toString("utf8") : "";
    if (cur && !prev) throw new Error("우리 기록 읽기 실패(빈 내용)");
    const body = toJs(addDay(parseJs(prev), day, rows));
    if (body === prev) return "변동 없음";
    const r = await fetch(url, { method: "PUT", headers: { ...H, "content-type": "application/json" }, body: JSON.stringify({ message: `우리 테마 기록 ${day}`, branch: "main", content: Buffer.from(body).toString("base64"), ...(cur ? { sha: cur.sha } : {}) }) });
    if (r.ok) { await fetch(`https://api.github.com/repos/${repo}/pages/builds`, { method: "POST", headers: H }).catch(() => {}); return "올림"; }
    if (r.status !== 409 && r.status !== 422) throw new Error(`우리 기록 올리기 실패 HTTP ${r.status}`);
    await new Promise((s) => setTimeout(s, 1500 * (i + 1)));
  }
  throw new Error("우리 기록 올리기 충돌 반복");
}
