// '지금 이슈' 순위(12-29 사용자 승인): 최근 기사에서 같은 사건을 묶고, 그 사건을 다룬 언론사 수로 순위를 매김
//   node tools/issues.mjs <rss.json> <폴더>   → 폴더/issues.json(화면용), 폴더/state.json(다음 회차용). 바뀐 게 있으면 폴더/changed 파일을 만듦
//   node tools/issues.mjs --show <rss.json>   → AI 에게 줄 글만 찍어 봄(호출 안 함)
//  묶기 1차 = 제목 비교(규칙), 2차 = Claude(같은 사건 합치기, 제목과 설명). 세기와 순위, 한 시간 전 비교는 전부 코드가 함
//  돈(거래대금)은 순위에 안 넣음(12-29 사용자 "돈 붙이는게 맞나", "애매하잖아"). 증권사 목표가 기사도 뺌
//  AI 가 안 되면 직전 이슈를 그대로 두고 다시 세기만 함. 화면은 at(마지막으로 묶은 시각)이 오래되면 숨김
import fs from "node:fs";
import path from "node:path";
import { similar, outletOf } from "./autonews.mjs";
import { listed, tgNoise } from "./tgnews.mjs";
import { askJson } from "./claude.mjs";

const H = 36e5, MIN = 6e4;
export const MAX = 20, MIN_OUT = 3;
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), "..");

const kst = (t) => new Date(t + 9 * H);
// 평일 07~20시(한국)는 최근 2시간, 밤과 주말은 기사가 적어 6시간
export const isDay = (now) => { const k = kst(now), h = k.getUTCHours(), d = k.getUTCDay(); return d >= 1 && d <= 5 && h >= 7 && h < 20; };
export const winOf = (now) => (isDay(now) ? 2 : 6);

export const clean = (s) => String(s || "").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const DROP = /브랜드 ?평판|퀴즈|정답은|운세|로또|날씨|부고|\[인사\]|\[포토|\[표\]|\[게시판\]|특가|할인 ?행사|팬미팅|컴백|재계약 ?\[공식\]|지분율? ?\d|보유율|전환사채 .*만기 전|급등락 ?주|상한가 ?종목|매매동향|투자전략|굿모닝 ?증시|주가 ?전망|반등 ?전망|순매수 ?상위/;
export const noise = (t) => DROP.test(t) || ["목표가", "주택 도급"].includes(tgNoise(t)) || /["'”’][^"'”’]{0,12}(證|증권)$|-[가-힣A-Z]{2,6}(證|증권)?$/.test(t);

const core = (t) => t.replace(/\[[^\]]{1,12}\]|\([^)]{0,8}\)|【[^】]*】/g, " ").replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();
const grams = (t) => { const c = core(t), s = new Set(); for (let i = 0; i < c.length - 1; i++) s.add(c.slice(i, i + 2)); return s; };

// 후보 기사: 주소 겹침 빼고 시간 안쪽만. h = 언론사(주소 기준)
export function articles(rss, now, hours) {
  const m = new Map();
  for (const x of [...(rss.nv || []), ...(rss.rss || [])]) {
    if (!x?.url || !x.title || x.t > now + 5 * MIN || x.t <= now - hours * H || m.has(x.url)) continue;
    const title = clean(x.title);
    if (title.length < 8 || noise(title)) continue;
    const o = outletOf(x.url);
    if (o.host) m.set(x.url, { t: x.t, title, url: x.url, h: o.host, src: o.name || x.src || o.host, minor: !o.name, g: grams(title) });
  }
  return [...m.values()].sort((a, b) => a.t - b.t);
}
const hosts = (a) => new Set(a.map((x) => x.h)).size;
const near = (x, c, min) => { let s = min; let hit = 0; for (const y of c.slice(0, 8)) { const v = similar(x.g, y.g); if (v > s && x.g.size > 5 && y.g.size > 5) { s = v; hit = v; } } return hit; };

export function cluster(list) {
  const cs = [];
  for (const x of list) {
    let best = null, s = 0;
    for (const c of cs) { const v = near(x, c, 0.45); if (v > s) { s = v; best = c; } }
    if (best) best.push(x); else cs.push([x]);
  }
  return cs.sort((a, b) => hosts(b) - hosts(a) || b.at(-1).t - a.at(-1).t);
}

// AI 에 주는 줄: 묶음마다 언론사 수와 서로 다른 제목 몇 개. 기존 이슈에 있던 묶음은 이름표를 붙여 이어지게
export function lines(cs, prev = [], max = 130) {
  const of = new Map(prev.flatMap((p) => (p.urls || []).map((u) => [u, p.id])));
  const pick = cs.filter((c, i) => hosts(c) > 1 || !c[0].minor || i < 40).slice(0, max);
  return pick.map((c, i) => {
    const t = [];
    for (const x of [...c].sort((a, b) => a.minor - b.minor)) if (t.length < (hosts(c) >= 4 ? 5 : 3) && !t.some((y) => similar(y.g, x.g) > 0.85)) t.push(x);
    const id = c.map((x) => of.get(x.url)).find(Boolean) || "";
    return { c, id, text: `${i + 1}. (${hosts(c)}곳${id ? `, 기존 ${id}` : ""}) ${t.map((x) => x.title).join(" / ")}` };
  });
}

export const EXTRA = ["증시", "지정학", "금리·환율", "정책", "에너지", "디스플레이", "금융", "유통·소비", "기업"].map((x) => x.replace("·", ", "));
let DICT = null;
export function dictNames() {
  if (DICT) return DICT;
  const w = {}; new Function("window", fs.readFileSync(path.join(ROOT, "data/themedict-names.js"), "utf8"))(w);
  return (DICT = Object.keys(w.THEME_NAMES));
}
let NAMES = null;
export function stockNames() {
  if (NAMES) return NAMES;
  NAMES = new Set(listed());
  for (const f of ["themes-hist.js", "themes-long.js", "themes-recent.js"]) try { // "종목": 꼴의 이름만
    for (const m of fs.readFileSync(path.join(ROOT, "data", f), "utf8").matchAll(/"([^"\n]{2,20})"\s*:/g)) NAMES.add(m[1]);
  } catch {}
  return NAMES;
}

export const system = () => `너는 한국 주식 투자자에게 "지금 시장에서 가장 많이 다뤄지는 이슈"를 정리해 주는 편집자다.
기사 제목 묶음 목록을 받는다. 괄호 안은 다룬 언론사 수다. 아래 순서로 정리해라.
1. 같은 사건이면 묶음 번호를 합친다. 사건 하나가 이슈 하나다. 테마만 같고 사건이 다르면 합치지 않는다. 같은 사건의 시장 반응(유가, 관련주 등락)은 그 사건에 넣는다. 한 번호는 한 이슈에만 넣는다.
2. 주식시장과 상관없는 것은 뺀다: 연예, 스포츠, 사건사고, 생활 정보, 판촉과 신제품 식품, 지자체 행사, 단순 홍보, 증권사 목표가와 종목 의견, 자잘한 지분 공시, 매일 나오는 시황 전망(배당락, 반등 전망 등), 해마다 하는 연례행사와 대책(연말 통신망 관리, 새해 인사 등), 특정 회사 주가와 상관없는 작은 업무협약. 간밤 뉴욕증시 마감은 이유가 되는 사건이 있으면 그 사건에 넣는다.
3. 남은 것 중 언론사 수를 합쳐 많은 순서로 최대 ${MAX}개를 고른다.
이슈마다 쓸 것
- n: 묶음 번호들
- id: 묶음에 '기존 i12'처럼 이름표가 있고 같은 사건이면 그 이름표, 아니면 ""
- r: 아주 짧은 제목. 띄어쓰기까지 세어 15자를 절대 넘기지 않는다. 좁은 칸에 들어가 넘치면 잘린다. 예) "CXMT 제재 풀려 D램 긴장" "앱클론 임상 2상 성공" "삼성D AR 글라스 개발"
- t: 자세한 제목, 32자 안쪽. 주인공, 일어난 일, 제목들에 나온 영향까지. "~해요"로 끝내지 말고 기사 제목처럼 짧게 끊는다
- w: 처음 보는 사람도 알 수 있는 설명 두 문장, 합쳐서 60~110자. "~했어요", "~예요"처럼 부드러운 말투
- th: 테마. 다음 중 하나만: ${[...dictNames(), ...EXTRA].map((x) => `"${x}"`).join(" ")}
- s: 제목에 이름이 나온 국내 상장사 중 이 이슈로 주가가 움직일 만한 곳, 최대 3개. 사고나 해킹을 당한 회사는 수혜주처럼 넣지 않는다. 없으면 []
지킬 것: 제목들에 있는 사실만 쓴다. 숫자는 제목에 있는 그대로만 쓰고 새로 계산하지 않는다. 제목에 없는 이유, 심리, 영향, 전망을 지어내지 않는다. 특히 무엇이 오르내린 까닭은 제목에 적힌 대로만 쓴다(예: 유가가 확전 우려가 줄어 내렸다는 제목이 있으면 '위험 회피로 내렸다'고 쓰면 틀림). 모르면 설명을 짧게 쓴다. 가운뎃점, 화살표, 말줄임표를 쓰지 않는다. 매수나 매도를 권하지 않는다.
JSON 객체 하나로만 답한다: {"issues":[{"n":[1,5],"id":"","r":"","t":"","w":"","th":"","s":[]}]}`;

const numsOf = (s) => (String(s).replace(/(\d),(?=\d{3})/g, "$1").match(/\d+(?:\.\d+)?/g) || []);
export const numbersOk = (s, src) => { const have = new Set(numsOf(src)); return numsOf(s).every((n) => have.has(n)); };
const tidy = (s, n) => { s = clean(s).replace(/\s*[·ㆍ]\s*/g, ", ").replace(/\s*(→|…|\.{3}|⋯)\s*/g, ", ").replace(/,\s*$/, ""); return s.length > n ? s.slice(0, n - 1).trim() + "…" : s; };

// 짧은 제목이 길면 낱말 중간이 아니라 쉼표나 띄어쓰기에서 끊음(12-29 첫 결과에서 '삼성, CES 2027에 C랩 스타…'처럼 잘림)
export const short = (s, n = 20) => { s = tidy(s, 99); if (s.length <= n) return s; const c = s.slice(0, n + 1), k = c.lastIndexOf(","), b = k >= 8 ? k : c.lastIndexOf(" "); return s.slice(0, b >= 6 ? b : n).replace(/[,\s]+$/, ""); };

// AI 답을 그대로 믿지 않고 확인: 없는 번호, 겹친 번호, 제목에 없는 숫자와 종목은 버림
export function accept(out, ls, prev = [], nextId = 1) {
  const used = new Set(), ids = new Set(), themes = new Set([...dictNames(), ...EXTRA]), known = new Set(prev.map((p) => p.id)), names = stockNames(), res = [];
  for (const it of Array.isArray(out?.issues) ? out.issues : []) {
    const n = [...new Set((Array.isArray(it?.n) ? it.n : []).map(Number))].filter((i) => ls[i - 1] && !used.has(i));
    if (!n.length || !it.t || !it.r) continue;
    const arts = n.flatMap((i) => ls[i - 1].c), src = arts.map((x) => x.title).join(" ");
    const top = [...arts].sort((a, b) => a.minor - b.minor)[0].title;
    let r = short(it.r), t = tidy(it.t, 44), w = clean(it.w).replace(/\s*[·ㆍ]\s*/g, ", ");
    if (!numbersOk(t, src)) t = tidy(top, 44);
    if (!numbersOk(r, src)) r = short(t);
    w = w.split(/(?<=[요다]\.)\s+/).filter((x) => x && numbersOk(x, src)).join(" ").slice(0, 170);
    n.forEach((i) => used.add(i));
    let id = known.has(it.id) && !ids.has(it.id) && n.some((i) => ls[i - 1].id === it.id) ? it.id : "";
    if (!id) id = `i${nextId++}`;
    ids.add(id);
    const s = [...new Set((Array.isArray(it.s) ? it.s : []).map(clean))].filter((x) => x.length > 1 && src.includes(x) && names.has(x)).slice(0, 3);
    res.push({ id, r, t, w, th: themes.has(it.th) ? it.th : "", s, urls: arts.map((x) => x.url) });
  }
  return { issues: res, nextId };
}

// 새로 들어온 기사를 이미 있는 이슈에 붙이기(AI 부르는 사이에도 숫자가 살아 있게)
export function attach(issues, list) {
  const by = new Map(list.map((x) => [x.url, x])), taken = new Set(issues.flatMap((i) => i.urls)), mem = issues.map((i) => i.urls.map((u) => by.get(u)).filter(Boolean));
  const left = [];
  for (const x of list) {
    if (taken.has(x.url)) continue;
    let k = -1, s = 0.5;
    mem.forEach((m, i) => { for (const y of m.slice(-25)) { const v = x.g.size > 5 && y.g.size > 5 ? similar(x.g, y.g) : 0; if (v > s) { s = v; k = i; } } });
    if (k >= 0) { mem[k].push(x); issues[k].urls.push(x.url); } else left.push(x);
  }
  return { mem, left };
}

// 순위: 최근 win 시간에 다룬 언론사 수. 화살표는 같은 기사들로 한 시간 전 순위를 다시 세어 비교(new = 그때는 두 곳 미만)
export function rank(issues, mem, now, win) {
  const cnt = (a, end) => hosts(a.filter((x) => x.t > end - win * H && x.t <= end));
  const rows = issues.map((i, k) => ({ i, a: mem[k], c: cnt(mem[k], now), o: cnt(mem[k], now - H) }));
  const show = rows.filter((x) => x.c >= MIN_OUT).sort((a, b) => b.c - a.c || b.o - a.o || b.a.at(-1).t - a.a.at(-1).t).slice(0, MAX);
  // 지금 보이는 이슈 가운데 한 시간 전에도 있던 것끼리만 순서를 비교(빠진 이슈, 새 이슈 때문에 화살표가 흔들리지 않게)
  const now2 = show.filter((x) => x.o >= 2), was = [...now2].sort((a, b) => b.o - a.o || now2.indexOf(a) - now2.indexOf(b));
  return show.map((x) => {
    const g = grams(x.i.t), sim = new Map(x.a.map((y) => [y, similar(y.g, g)])), news = []; // 이름 있는 언론사, 이슈 제목과 가까운 기사 먼저. 같은 곳과 거의 같은 제목은 한 번만
    for (const y of [...x.a].sort((p, q) => p.minor - q.minor || sim.get(q) - sim.get(p) || q.t - p.t)) if (news.length < 5 && !news.some((z) => z.h === y.h || similar(z.g, y.g) > 0.8)) news.push(y);
    return { id: x.i.id, r: x.i.r, t: x.i.t, w: x.i.w, th: x.i.th, ...(dictNames().includes(x.i.th) ? { q: 1 } : {}), s: x.i.s, c: x.c, m: x.o < 2 ? "new" : was.indexOf(x) - now2.indexOf(x), n: news.map((y) => [y.title, y.src, y.t, y.url]) };
  });
}

// 언제 다시 묶나: 낮 12분, 저녁 30분, 자정~07시 60분마다(한 번에 약 0.004달러). 아직 안 묶인 큰 소식(5곳↑)이 있으면 4분 뒤 바로
export function due(st, now, left) {
  const gap = now - (st.tryAt || 0);
  if (gap >= (isDay(now) ? 12 : kst(now).getUTCHours() < 7 ? 60 : 30) * MIN) return true;
  return gap >= 4 * MIN && hosts(cluster(left.filter((x) => x.t > now - H))[0] || []) >= 5;
}

export async function run(rss, st = {}, now = Date.now(), ask = askJson) {
  const win = winOf(now), list = articles(rss, now, win + 1);
  st = { issues: [], nextId: 1, ...st };
  let { mem, left } = attach(st.issues, list);
  if (list.length >= 10 && due(st, now, left)) {
    st.tryAt = now;
    const fresh = list.filter((x) => x.t > now - win * H), ls = lines(cluster(fresh), st.issues);
    const out = await ask("지금 이슈", system(), ls.map((x) => x.text).join("\n"), 9000);
    const got = accept(out, ls, st.issues, st.nextId);
    if (got.issues.length) {
      // 한 시간 전 비교에 쓰게 같은 이름표였던 이슈의 앞선 기사(지금 창 밖)도 이어받음. 다른 이슈로 간 기사는 빼고
      const moved = new Set(got.issues.flatMap((i) => i.urls)), old = new Map(st.issues.map((i) => [i.id, i.urls])), seen = new Set(fresh.map((x) => x.url));
      for (const i of got.issues) i.urls.push(...(old.get(i.id) || []).filter((u) => !moved.has(u) && !seen.has(u)));
      st.issues = got.issues; st.nextId = got.nextId; st.at = now;
      ({ mem, left } = attach(st.issues, list));
    } else console.warn("[지금 이슈] 이번에는 못 묶음, 직전 이슈로 다시 셈");
  }
  const here = new Set(list.map((x) => x.url));
  const items = rank(st.issues, mem, now, win);
  st.issues = st.issues.map((i) => ({ ...i, urls: i.urls.filter((u) => here.has(u)) })).filter((i) => i.urls.length);
  return { st, out: { t: now, at: st.at || 0, win, items } };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const read = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
  if (process.argv[2] === "--show") {
    const rss = read(process.argv[3]), now = +process.argv[4] || Math.max(...rss.rss.map((x) => x.seen || x.t));
    console.log(system() + "\n\n" + lines(cluster(articles(rss, now, winOf(now)))).map((x) => x.text).join("\n"));
  } else {
    const [, , rssF, dir] = process.argv, rss = read(rssF);
    if (!rss) { console.log("[지금 이슈] 기사 파일 없음"); process.exit(0); }
    const old = read(`${dir}/issues.json`), { st, out } = await run(rss, read(`${dir}/state.json`) || {});
    const same = (x) => JSON.stringify([x?.at, x?.win, (x?.items || []).map((i) => [i.id, i.c, i.m])]);
    // 순위가 그대로여도 10분에 한 번은 시각을 새로 올림(멈춘 것과 구분)
    if (same(old) !== same(out) || out.t - (old?.t || 0) > 10 * MIN) { fs.writeFileSync(`${dir}/issues.json`, JSON.stringify(out)); fs.writeFileSync(`${dir}/changed`, "1"); }
    fs.writeFileSync(`${dir}/state.json`, JSON.stringify(st));
    console.log(`[지금 이슈] ${out.items.length}개, ${out.items.slice(0, 5).map((i) => `${i.r} ${i.c}곳`).join(" / ")}`);
  }
}
