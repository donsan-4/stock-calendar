// '지금 이슈' 순위(12-29 사용자 승인): 최근 기사에서 같은 사건을 묶고, 그 사건을 다룬 언론사 수로 순위를 매김
//   node tools/issues.mjs <rss.json> <폴더> [hot.json]   → 폴더/issues.json(화면용), 폴더/state.json(다음 회차용). 바뀐 게 있으면 폴더/changed 파일을 만듦
//   node tools/issues.mjs --show <rss.json>   → AI 에게 줄 글만 찍어 봄(호출 안 함)
//  묶기 1차 = 제목 비교(규칙), 2차 = Claude(새 묶음을 있던 이슈에 넣거나 새 이슈로, 제목과 설명). 세기와 순위, 한 시간 전 비교는 전부 코드가 함
//  AI 에는 아직 안 묶인 새 묶음만 줌(12-29: 매번 전부 주니 생각하다 답이 잘려 한 시간 동안 못 묶음). 이슈가 아니라고 뺀 것도 기억해 다시 안 물음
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
// 평일 07~20시(한국)는 최근 4시간, 밤과 주말은 기사가 적어 6시간. 처음엔 낮 2시간이었는데 오전 10시에 나와 종일 종목이 움직인 소식(12-29 태양광, 변전소 확충)이 점심에 사라져 늘림
export const isDay = (now) => { const k = kst(now), h = k.getUTCHours(), d = k.getUTCDay(); return d >= 1 && d <= 5 && h >= 7 && h < 20; };
export const winOf = (now) => (isDay(now) ? 4 : 6);

export const clean = (s) => String(s || "").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const DROP = /브랜드 ?평판|퀴즈|정답은|운세|로또|날씨|부고|\[인사\]|\[포토|\[표\]|\[게시판\]|특가|할인 ?행사|팬미팅|컴백|재계약 ?\[공식\]|지분율? ?\d|보유율|전환사채 .*만기 전|급등락 ?주|상한가 ?종목|매매동향|투자전략|굿모닝 ?증시|개장 ?시황|\[개장\]|주가 ?전망|반등 ?전망|순매수 ?상위/;
export const noise = (t) => DROP.test(t) || ["목표가", "주택 도급"].includes(tgNoise(t)) || /["'”’][^"'”’]{0,12}(證|증권)$|-[가-힣A-Z]{2,6}(證|증권)?$/.test(t);

const core = (t) => t.replace(/\[[^\]]{1,12}\]|\([^)]{0,8}\)|【[^】]*】/g, " ").replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();
const grams = (t) => { const c = core(t), s = new Set(); for (let i = 0; i < c.length - 1; i++) s.add(c.slice(i, i + 2)); return s; };

// 후보 기사: 주소 겹침 빼고 시간 안쪽만. h = 언론사(주소 기준)
//  wire = 거르기 전 전체 기사(rssnews.mjs). 후보 목록은 같은 소식을 하나만 남기고 제목 낱말로도 걸러서, 그것만 세면 실제로 다룬 언론사 수보다 훨씬 적음
//   (12-29 사용자 "지금 태양광 뜨거운데?": 변전소 113곳 확충을 20곳 넘게 썼는데 6곳으로 세어 순위에서 밀림). raw 표시는 묶음을 AI 에 물을 때만 씀
//  hot = 많이 찾는 종목의 오늘 재료 기사(issue-hot.mjs). 창보다 이른 기사도 남겨 이슈에 붙이되, 언론사 수는 똑같이 창 안의 것만 셈
export function articles(rss, now, hours) {
  const m = new Map();
  for (const x of (rss.hot || []).flatMap((g) => g.arts)) {
    const title = clean(x.title), o = outletOf(x.url);
    if (o.host && x.t <= now + 5 * MIN) m.set(x.url, { t: x.t, title, url: x.url, h: o.host, src: o.name || o.host, minor: !o.name, g: grams(title) });
  }
  for (const x of [...(rss.nv || []), ...(rss.rss || []), ...(rss.wire || []).map((y) => ({ ...y, raw: 1 }))]) {
    if (!x?.url || !x.title || x.t > now + 5 * MIN || x.t <= now - hours * H || m.has(x.url)) continue;
    const title = clean(x.title);
    if (title.length < 8 || noise(title)) continue;
    const o = outletOf(x.url);
    if (o.host) m.set(x.url, { t: x.t, title, url: x.url, h: o.host, src: o.name || x.src || o.host, minor: !o.name, ...(x.raw ? { raw: 1 } : {}), g: grams(title) });
  }
  return [...m.values()].sort((a, b) => a.t - b.t);
}
const hosts = (a) => new Set(a.map((x) => x.h)).size;
// 비슷한 제목 찾기(similar 와 같은 셈). 전체 기사는 3시간에 수천 건이라 하나씩 다 견주지 않고 두 글자 조각으로 찾음
class Near {
  constructor() { this.a = []; this.ix = new Map(); }
  add(x, key) { if (x.g.size <= 5) return; const i = this.a.push({ n: x.g.size, key }) - 1; for (const g of x.g) { const l = this.ix.get(g); if (l) l.push(i); else this.ix.set(g, [i]); } }
  best(x, min) {
    if (x.g.size <= 5) return null;
    const n = new Map(); let s = min, hit = null;
    for (const g of x.g) for (const i of this.ix.get(g) || []) n.set(i, (n.get(i) || 0) + 1);
    for (const [i, k] of n) { const v = k / Math.min(x.g.size, this.a[i].n); if (v > s) { s = v; hit = this.a[i].key; } }
    return hit;
  }
}

export function cluster(list) {
  const cs = [], ix = new Near();
  for (const x of list) {
    let c = ix.best(x, 0.45);
    if (c) c.push(x); else cs.push((c = [x]));
    if (c.length <= 8) ix.add(x, c);
  }
  return cs.sort((a, b) => hosts(b) - hosts(a) || b.at(-1).t - a.at(-1).t);
}

// 물어볼 만한 묶음: 우리 기준을 넘은 기사가 하나라도 있거나, 시장 반응 기사이거나, 다섯 곳 넘게 쓴 것(나머지 전체 기사는 있는 이슈에 붙이는 데만 씀)
const REACT = /특징주|관련주|테마주/;
export const askable = (c) => c.some((x) => !x.raw || REACT.test(x.title)) || hosts(c) >= 5;

// AI 에 주는 줄: 아직 안 묶인 묶음마다 언론사 수와 서로 다른 제목 몇 개. 두 곳 이상 먼저, 한 곳짜리는 이름 있는 언론사만 새것부터
export function lines(cs, max = 60) {
  const hot = cs.filter((c) => c.hot), two = cs.filter((c) => !c.hot && hosts(c) > 1), one = cs.filter((c) => !c.hot && hosts(c) === 1 && !c[0].minor).sort((a, b) => b.at(-1).t - a.at(-1).t);
  return [...hot, ...two, ...one.slice(0, 20)].slice(0, max).map((c, i) => {
    const t = [];
    for (const x of [...c].sort((a, b) => a.minor - b.minor)) if (t.length < (hosts(c) >= 4 ? 4 : 2) && !t.some((y) => similar(y.g, x.g) > 0.85)) t.push(x);
    return { c, text: `${i + 1}. ${c.hot ? `★ ${c.hot.names.join(", ")}: ${c.hot.w || "재료 한 줄 없음"} ` : ""}(${hosts(c)}곳) ${t.map((x) => x.title).join(" / ")}` };
  });
}
export const prompt = (ls, issues) => `[있는 이슈]\n${issues.map((i) => `${i.id}: ${i.t}`).join("\n") || "없음"}\n\n[새 묶음]\n${ls.map((x) => x.text).join("\n")}`;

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
이미 있는 이슈 목록과, 새로 들어온 기사 제목 묶음 목록을 받는다. 괄호 안은 다룬 언론사 수다. 묶음마다 셋 중 하나로 정한다.
가. 있는 이슈와 같은 사건이면 add 에 넣는다. 같은 사건의 시장 반응(유가, 관련주 등락)도 그 이슈에 넣는다.
나. 있는 이슈에 없는 새 이슈면 new 에 쓴다. 같은 사건인 묶음 번호는 합친다. 테마만 같고 사건이 다르면 합치지 않는다. 한 번호는 한 곳에만 쓴다.
다. 이슈가 아니면 아무 데도 쓰지 않는다. 대부분의 묶음은 여기에 해당한다.
이슈로 남기는 것: 주가나 업종, 시장 전체를 움직일 만한 일. 정책과 규제, 지정학, 금리와 환율, 큰 수주와 계약, 실적, 임상과 허가, 인수합병, 기술 제재, 큰 사고, 시장이 주목하는 신기술.
이슈가 아닌 것: 회사가 돌린 홍보 기사(서비스와 상품 출시, 가입 채널 확대, 작은 업무협약, 스타트업 소액 투자, 전시 참가, 기부와 사회공헌, 수상)는 여러 언론사가 실었어도 뺀다. 정치권 공방과 탄핵, 재판, 연예, 스포츠, 사건사고, 학교, 생활 정보, 지자체 행사, 증권사 목표가와 종목 의견, 자잘한 지분 공시, 매일 나오는 장 시작과 마감 시황과 전망(배당락, 반등 전망 등), 해마다 하는 행사와 대책(연말 통신망 관리 등)도 뺀다. 간밤 뉴욕증시 마감은 까닭이 되는 사건의 이슈에 넣는다.
있는 이슈에 넣은 새 묶음으로 이 일에 움직이는 업종이나 종목이 드러났으면 upd 에 그 이슈의 글을 새로 쓴다(new 와 같은 칸, n 은 빼고). 제목은 처음 사건을 중심에 그대로 두고 움직인 업종이나 종목만 덧붙인다. 다른 나라의 입장이나 곁가지 소식으로 제목을 바꾸지 않는다. 드러난 게 없으면 쓰지 않는다.
있는 이슈 가운데 아래 '이슈가 아닌 것'에 드는 게 있으면 drop 에 이름표를 쓴다.
★ 묶음은 투자자들이 지금 많이 찾는 종목과, 그 종목이 오늘 움직인 재료 한 줄이다. 이 재료가 있는 이슈의 사건에서 나왔으면(예: 변전소를 늘린다는 이슈와, 그 덕에 오른 태양광 종목) add 에 넣고 upd 로 글에 그 업종과 종목을 드러낸다. 맞는 이슈가 없으면 언론사 수가 적어도 new 에 쓰고, 같은 재료인 ★ 묶음끼리는 합친다. 다만 재료가 주가 등락이나 반발 매수, 증권사 의견, 상장 뒤 매수세뿐이면 쓰지 않는다. ★ 줄의 종목 이름은 s 에 쓸 수 있다.
있는 이슈 둘이 같은 사건이면 merge 에 이름표 둘을 쓴다.
new 에 쓸 것
- n: 묶음 번호들
- r: 아주 짧은 제목. 띄어쓰기까지 세어 15자를 절대 넘기지 않는다. 좁은 칸에 들어가 넘치면 잘린다. 예) "CXMT 제재 풀려 D램 긴장" "앱클론 임상 2상 성공" "삼성D AR 글라스 개발"
- t: 자세한 제목, 32자 안쪽. 주인공, 일어난 일, 제목들에 나온 영향까지. "~해요"로 끝내지 말고 기사 제목처럼 짧게 끊는다
- w: 처음 보는 사람도 알 수 있는 설명 두 문장, 합쳐서 60~110자. "~했어요", "~예요"처럼 부드러운 말투
- th: 테마. 다음 중 하나만: ${[...dictNames(), ...EXTRA].map((x) => `"${x}"`).join(" ")}
- s: 제목에 이름이 나온 국내 상장사 중 이 이슈로 주가가 움직일 만한 곳, 최대 3개. 사고나 해킹을 당한 회사는 수혜주처럼 넣지 않는다. 없으면 []
지킬 것: 제목들에 있는 사실만 쓴다. 같은 회사의 다른 이름(CXMT 와 창신메모리)을 두 회사처럼 쓰지 않는다. 숫자는 제목에 있는 그대로만 쓰고 새로 계산하지 않는다. 제목에 없는 이유, 심리, 영향, 전망을 지어내지 않는다. 특히 무엇이 오르내린 까닭은 제목에 적힌 대로만 쓴다(예: 유가가 확전 우려가 줄어 내렸다는 제목이 있으면 '위험 회피로 내렸다'고 쓰면 틀림). 모르면 설명을 짧게 쓴다. 가운뎃점, 화살표, 말줄임표를 쓰지 않는다. 매수나 매도를 권하지 않는다.
JSON 객체 하나로만 답한다: {"add":{"i3":[2]},"merge":[["i3","i7"]],"drop":["i9"],"upd":{"i3":{"r":"","t":"","w":"","th":"","s":[]}},"new":[{"n":[1,5],"r":"","t":"","w":"","th":"","s":[]}]}. 넣을 것이 없으면 빈 채로 둔다. 길게 고민하지 말고 바로 답한다`;

const numsOf = (s) => (String(s).replace(/(\d),(?=\d{3})/g, "$1").match(/\d+(?:\.\d+)?/g) || []);
export const numbersOk = (s, src) => { const have = new Set(numsOf(src)); return numsOf(s).every((n) => have.has(n)); };
const plain = (s) => clean(s).replace(/유\s*[,·ㆍ]\s*무인/g, "유무인"); // 가운뎃점을 쉼표로 바꾸면 '유, 무인'이 됨
const tidy = (s, n) => { s = plain(s).replace(/\s*[·ㆍ]\s*/g, ", ").replace(/\s*(→|…|\.{3}|⋯)\s*/g, ", ").replace(/,\s*$/, ""); return s.length > n ? s.slice(0, n - 1).trim() + "…" : s; };

// 짧은 제목이 길면 낱말 중간이 아니라 쉼표나 띄어쓰기에서 끊음(12-29 첫 결과에서 '삼성, CES 2027에 C랩 스타…'처럼 잘림)
export const short = (s, n = 20) => { s = tidy(s, 99); if (s.length <= n) return s; const c = s.slice(0, n + 1), k = c.lastIndexOf(","), b = k >= 8 ? k : c.lastIndexOf(" "); return s.slice(0, b >= 6 ? b : n).replace(/[,\s]+$/, ""); };

// 묶음이 그 이슈 이야기가 맞나: 글자가 거의 안 겹치면 AI 가 번호를 잘못 쓴 것(12-29 '삼성전자 영업익' 이슈에 다른 회사 성금 기사가 들어감)
export const related = (arts, ...texts) => texts.map(grams).some((g) => arts.some((x) => similar(x.g, g) >= 0.07));

// AI 답을 그대로 믿지 않고 확인: 없는 번호, 겹친 번호, 딴 이야기, 제목에 없는 숫자와 종목은 버림. issues 를 고치고 새 이슈를 붙여 돌려줌
// 제목 머리의 [특징주] 같은 표시 떼기(12-29 '[특징주] 서진시스템')
export const bare = (s) => String(s || "").replace(/^\s*(\[[^\]]*\]\s*)+/, "");
export function accept(out, ls, issues = [], nextId = 1, now = 0, titleOf = new Map()) {
  const used = new Set(), themes = new Set([...dictNames(), ...EXTRA]), names = stockNames(), arr = (x) => (Array.isArray(x) ? x : []);
  const nums = (x, text, more = []) => [...new Set(arr(x).map(Number))].filter((i) => ls[i - 1] && !used.has(i) && related([...ls[i - 1].c, ...(ls[i - 1].c.hot ? [{ g: grams(ls[i - 1].c.hot.w) }] : [])], text, ...more));
  const by = new Map(issues.map((i) => [i.id, i]));
  for (const p of arr(out?.merge)) {
    const [a, b] = arr(p).map((x) => by.get(x));
    if (!a || !b || a === b || similar(grams(`${a.t} ${a.w}`), grams(`${b.t} ${b.w}`)) < 0.22) continue;
    a.urls.push(...b.urls); by.delete(b.id);
  }
  // 이슈가 아니라고 다시 본 것(12-29 '대법원장 탄핵 심판'이 순위에 오름). 종목이 붙은 이슈는 안 지움
  const gone = arr(out?.drop).map((x) => by.get(x)).filter((i) => i && !i.s?.length).slice(0, 5);
  gone.forEach((i) => by.delete(i.id));
  const moved = new Set(); // 시장 반응 기사가 새로 붙은 이슈만 글을 고쳐 씀(12-29 쿠바 공습 제목이 곁가지인 '호주 총리 반대'로 바뀜)
  for (const [id, n] of Object.entries(out?.add && typeof out.add === "object" ? out.add : {})) {
    const i = by.get(id); if (!i) continue;
    for (const k of nums(n, `${i.r} ${i.t} ${i.w}`, i.urls.map((u) => titleOf.get(u)).filter(Boolean).slice(-12))) { used.add(k); if (ls[k - 1].c.hot || ls[k - 1].c.some((x) => REACT.test(x.title))) moved.add(id); i.urls.push(...ls[k - 1].c.map((x) => x.url)); }
  }
  // 제목과 설명 확인: 숫자와 종목은 묶인 기사 제목에 있는 것만
  const hotNames = (urls) => ls.filter((x) => x.c.hot && x.c.some((y) => urls.includes(y.url))).flatMap((x) => x.c.hot.names); // 재료 엔진이 이 기사로 움직였다고 이미 가린 종목
  const write = (it, titles, urls) => {
    const more = hotNames(urls), src = titles.join(" "), g = grams(it.t), top = [...titles].sort((a, b) => similar(grams(b), g) - similar(grams(a), g))[0].replace(/^\s*\[[^\]]*\]\s*|\s*\[[^\]]*\]\s*$/g, "").replace(/(…|\.{3}|⋯)\s*[^\s]*$/, ""); // 기사 제목을 그대로 쓸 때 [특징주] 같은 머리와 잘린 꼬리는 뗌(12-29 '[특징주] 서진시스템'이 순위 제목으로 나옴)
    let r = short(bare(it.r)), t = tidy(bare(it.t), 44), w = plain(it.w).replace(/\s*[·ㆍ]\s*/g, ", ");
    if (!numbersOk(t, src)) t = tidy(top, 44);
    if (!numbersOk(r, src)) r = short(t);
    w = w.split(/(?<=[요다]\.)\s+/).filter((x) => x && numbersOk(x, src)).join(" ").slice(0, 170);
    const s = [...new Set(arr(it.s).map(clean))].filter((x) => x.length > 1 && (more.includes(x) || (src.includes(x) && names.has(x)))).slice(0, 3);
    return { r, t, w, th: themes.has(it.th) ? it.th : "", s };
  };
  for (const [id, it] of Object.entries(out?.upd && typeof out.upd === "object" ? out.upd : {})) {
    const i = by.get(id), titles = i ? i.urls.map((u) => titleOf.get(u)).filter(Boolean) : [];
    if (!i || !moved.has(id) || !it?.t || !it.r || !it.w || !titles.length || similar(grams(`${it.t} ${it.w}`), grams(`${i.t} ${i.w}`)) < 0.22) continue;
    const x = write(it, titles, i.urls);
    if (x.w) Object.assign(i, { ...x, th: x.th || i.th, s: x.s.length ? x.s : i.s });
  }
  for (const it of arr(out?.new)) {
    if (!it?.t || !it.r) continue;
    const n = nums(it.n, `${it.r} ${it.t} ${it.w}`);
    if (!n.length) continue;
    const arts = n.flatMap((i) => ls[i - 1].c), id = `i${nextId++}`;
    n.forEach((i) => used.add(i));
    by.set(id, { id, at: now, ...write(it, arts.map((x) => x.title), arts.map((x) => x.url)), urls: arts.map((x) => x.url) });
  }
  // 이슈가 아니라고 본 묶음(두 곳 이상). 한 곳짜리는 나중에 커질 수 있어 기억 안 함
  const no = ls.filter((x, k) => !used.has(k + 1) && (x.c.hot || hosts(x.c) > 1)).map((x) => x.c.map((y) => y.url)).concat(gone.map((i) => i.urls));
  return { issues: [...by.values()], nextId, no };
}

// 새로 들어온 기사를 이미 있는 이슈에 붙이기(AI 부르는 사이에도 숫자가 살아 있게)
export function attach(issues, list) {
  const ix = new Near(), by = new Map(list.map((x) => [x.url, x])), taken = new Set(issues.flatMap((i) => i.urls)), mem = issues.map((i) => i.urls.map((u) => by.get(u)).filter(Boolean));
  mem.forEach((m, i) => m.forEach((x) => ix.add(x, i + 1)));
  const left = [];
  for (const x of list) {
    if (taken.has(x.url)) continue;
    const k = ix.best(x, 0.5);
    if (k) { mem[k - 1].push(x); issues[k - 1].urls.push(x.url); ix.add(x, k); } else left.push(x);
  }
  return { mem, left };
}

// 순위: 최근 win 시간에 다룬 언론사 수. 화살표는 같은 기사들로 한 시간 전 순위를 다시 세어 비교(new = 그때는 두 곳 미만)
//  mix = 많이 찾는 종목 하나를 언론사 몇 곳으로 칠지(0 = 언론사 수만. 12-29 사용자가 카드에서 '같이 반영하기'를 골라 disclosure.yml 에서 10). 화면의 숫자는 늘 언론사 수 그대로
export function rank(issues, mem, now, win, hot = [], mix = 0) {
  const cnt = (a, end) => hosts(a.filter((x) => x.t > end - win * H && x.t <= end));
  const rows = issues.map((i, k) => ({ i, a: mem[k], c: cnt(mem[k], now), o: cnt(mem[k], now - H), v: mix ? viewCount(i, hot) : 0 }));
  const pt = (x, k = x.c) => k + x.v * mix;
  const show = rows.filter((x) => x.c >= MIN_OUT || (x.c && x.c + x.v >= MIN_OUT)).sort((a, b) => pt(b) - pt(a) || b.c - a.c || b.o - a.o || b.a.at(-1).t - a.a.at(-1).t).slice(0, MAX);
  // 지금 보이는 이슈 가운데 한 시간 전에도 있던 것끼리만 순서를 비교(빠진 이슈, 새 이슈 때문에 화살표가 흔들리지 않게)
  const now2 = show.filter((x) => x.o >= 2), was = [...now2].sort((a, b) => pt(b, b.o) - pt(a, a.o) || now2.indexOf(a) - now2.indexOf(b));
  return show.map((x) => {
    const g = grams(x.i.t), sim = new Map(x.a.map((y) => [y, similar(y.g, g)])), news = []; // 이름 있는 언론사, 이슈 제목과 가까운 기사 먼저. 같은 곳과 거의 같은 제목은 한 번만
    for (const y of [...x.a].sort((p, q) => p.minor - q.minor || sim.get(q) - sim.get(p) || q.t - p.t)) if (news.length < 5 && !news.some((z) => z.h === y.h || similar(z.g, y.g) > 0.8)) news.push(y);
    return { id: x.i.id, r: x.i.r, t: x.i.t, w: x.i.w, th: x.i.th, ...(dictNames().includes(x.i.th) ? { q: 1 } : {}), s: x.i.s, c: x.c, m: x.o < 2 ? "new" : was.indexOf(x) - now2.indexOf(x), n: news.map((y) => [y.title, y.src, y.t, y.url]) };
  });
}

// 언제 다시 묶나: 낮 10분, 저녁 30분, 자정~07시 60분마다. 새 묶음이 없으면 안 부름. 아직 안 묶인 큰 소식(5곳↑)이 있으면 4분 뒤 바로(직전 호출이 실패했으면 기다림)
export function due(st, now, cs) {
  if (!cs.some((c) => c.hot || hosts(c) > 1)) return false;
  const gap = now - (st.tryAt || 0);
  if (gap >= (isDay(now) ? 10 : st.fail ? 15 : kst(now).getUTCHours() < 7 ? 60 : 30) * MIN) return true;
  return gap >= 4 * MIN && !st.fail && cs.some((c) => hosts(c) >= 5);
}

// 많이 찾는 종목의 재료 묶음을 이슈에 잇기: 기사 하나라도 이미 이슈에 있으면 나머지도 그 이슈로, 처음이면 AI 에 물을 묶음으로(뺀 적 있으면 다시 안 물음)
export function hotClusters(hot, issues, no, list) {
  const by = new Map(list.map((x) => [x.url, x])), out = [];
  for (const g of hot || []) {
    const urls = g.arts.map((a) => a.url).filter((u) => by.has(u)), i = issues.find((x) => urls.some((u) => x.urls.includes(u)));
    if (!urls.length) continue;
    if (i) { i.urls.push(...urls.filter((u) => !issues.some((x) => x.urls.includes(u)))); continue; }
    if (urls.every((u) => no.has(u))) continue;
    out.push(Object.assign(urls.map((u) => by.get(u)), { hot: g }));
  }
  return out;
}

// 보이는 이슈에 묶인 많이 찾는 종목 수
export const viewCount = (i, hot) => new Set((hot || []).filter((g) => g.arts.some((a) => i.urls.includes(a.url))).flatMap((g) => g.names)).size;

export async function run(rss, st = {}, now = Date.now(), ask = askJson, mix = +process.env.ISSUE_MIX || 0) {
  const win = winOf(now), list = articles(rss, now, win + 1);
  if (st.v !== 2) st = {};
  st = { v: 2, issues: [], no: [], hno: [], nextId: 1, ...st };
  st.issues = st.issues.map((i) => ({ ...i, r: bare(i.r) || i.r, t: bare(i.t) || i.t })); // 전에 만들어 둔 이슈도
  // 뺀 묶음도 이슈처럼 기사를 끌어당기게 해서 같은 홍보 기사가 다시 올라오지 않게 함
  const all = [...st.issues, ...st.no.map((urls) => ({ urls }))];
  const hc = hotClusters(rss.hot, st.issues, new Set(st.hno), list), hu = new Set(hc.flatMap((c) => c.map((x) => x.url)));
  let { mem, left } = attach(all, list.filter((x) => !hu.has(x.url)));
  const cs = [...hc, ...cluster(left).filter(askable)];
  if (st.at && !st.fail && !cs.some((c) => c.hot || hosts(c) > 1)) st.at = now; // 새로 물을 게 없으면 지금 순위가 최신
  if (list.length >= 10 && due(st, now, cs)) {
    st.tryAt = now;
    const ls = lines(cs), got0 = await ask("지금 이슈", system(), prompt(ls, st.issues), 16000);
    st.fail = got0 ? 0 : 1;
    if (got0) {
      const got = accept(got0, ls, st.issues, st.nextId, now, new Map(list.map((x) => [x.url, x.title])));
      st.issues = got.issues; st.nextId = got.nextId; st.no.push(...got.no); st.at = now;
      const all = new Set(st.issues.flatMap((i) => i.urls)); st.no = st.no.map((u) => u.filter((x) => !all.has(x))); // 전에 뺐던 기사라도 이슈가 됐으면 뺀 목록에서 지움
      st.hno.push(...[...hu].filter((u) => !all.has(u)));
      mem = attach(st.issues, list.filter((x) => !st.no.some((u) => u.includes(x.url)))).mem;
    } else console.warn("[지금 이슈] 이번에는 못 묶음, 직전 이슈로 다시 셈");
  }
  const here = new Set(list.map((x) => x.url)), keep = (u) => [...new Set(u)].filter((x) => here.has(x));
  const items = rank(st.issues, mem, now, win, rss.hot, mix);
  st.issues = st.issues.map((i) => ({ ...i, urls: keep(i.urls) })).filter((i) => i.urls.length);
  st.no = st.no.map(keep).filter((u) => u.length); st.hno = keep(st.hno);
  return { st, out: { t: now, at: st.at || 0, win, items } };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const read = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
  if (process.argv[2] === "--show") {
    const rss = read(process.argv[3]), now = +process.argv[4] || Math.max(...rss.rss.map((x) => x.seen || x.t));
    console.log(system() + "\n\n" + [prompt(lines(cluster(articles(rss, now, winOf(now))).filter(askable)), [])].join("\n"));
  } else {
    const [, , rssF, dir] = process.argv, rss = read(rssF);
    if (!rss) { console.log("[지금 이슈] 기사 파일 없음"); process.exit(0); }
    rss.wire = read(path.join(path.dirname(rssF), "wire.json"))?.items || [];
    rss.hot = read(process.argv[4] || "") || [];
    const old = read(`${dir}/issues.json`), { st, out } = await run(rss, read(`${dir}/state.json`) || {});
    const same = (x) => JSON.stringify([x?.at, x?.win, (x?.items || []).map((i) => [i.id, i.c, i.m])]);
    // 순위가 그대로여도 10분에 한 번은 시각을 새로 올림(멈춘 것과 구분)
    if (same(old) !== same(out) || out.t - (old?.t || 0) > 10 * MIN) { fs.writeFileSync(`${dir}/issues.json`, JSON.stringify(out)); fs.writeFileSync(`${dir}/changed`, "1"); }
    fs.writeFileSync(`${dir}/state.json`, JSON.stringify(st));
    console.log(`[지금 이슈] ${out.items.length}개, ${out.items.slice(0, 5).map((i) => `${i.r} ${i.c}곳`).join(" / ")}`);
  }
}
