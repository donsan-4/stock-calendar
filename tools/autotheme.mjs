// 미분류 종목 테마 자동 찾기 (12-07 사용자: "검색해보면 알 수 있잖아, 뉴스 같은 거 특징주나")
// 조회순위·거래대금 상위·등락률 상위에 뜬 종목 중 사람 표(SECTOR_FIX)·업종 표(SECTOR_MAP)·최근 30일 장마감 기록 어디에도 없는 종목을
// 네이버 뉴스에서 "종목명 특징주"로 찾아, 그 종목 이름이 들어간 기사 제목의 테마 단어로 분류 → movers-data themes-auto.json
// 화면 우선순위: 사람이 정한 표 > 최근 장마감 기록 > 업종 표 > 이 자동 표 > 회사 이름 단서
// 저장은 종목명·테마·근거 기사 제목 1개·링크만(본문 X). 한 번에 최대 8종목, 찾은 건 14일, 못 찾은 건 하루 뒤 다시 시도.
// 사용법: NAVER_CLIENT_ID=... NAVER_CLIENT_SECRET=... GH_TOKEN=... REPO=donsan-4/stock-calendar node tools/autotheme.mjs [dry]
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO = process.env.REPO || "donsan-4/stock-calendar", BRANCH = "movers-data", GH = process.env.GH_TOKEN, OUT = "themes-auto.json";
const DRY = process.argv[2] === "dry";
const TEST = process.argv[2] === "test" ? process.argv.slice(3).join(" ").split(/[ ,]+/).filter(Boolean) : null; // 시험: 표와 상관없이 이 종목들만 찾아 보고 저장 안 함
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const kDay = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

// 기사 제목 단어 → 테마 (앞에 있을수록 우선, 같은 점수면 먼저 나온 것). 이름은 화면의 기존 테마 이름과 맞춤
export const THEME_KW = [
  [/양자/, "양자암호/보안"], [/보안|해킹|사이버|정보보호|인증서|랜섬/, "양자암호/보안"],
  [/광통신|광모듈|광트랜시버|광케이블/, "광통신"], [/전선|전력망|변압기|송전|배전|전력기기|전력설비/, "전선/전력설비"],
  [/원전|SMR|원자력|소형모듈원자로/, "원전"], [/핵융합/, "핵융합"], [/초전도/, "초전도"],
  [/로봇|휴머노이드|보스턴다이나믹스|아틀라스/, "로봇"], [/HBM|반도체|파운드리|웨이퍼|칩|AI ?가속기|NPU/, "반도체"], [/유리기판/, "유리기판"],
  [/2차전지|이차전지|배터리|리튬|양극재|음극재|전고체/, "2차전지"], [/조선|LNG선|선박|수주.*척/, "조선"],
  [/방산|방위산업|K-방산|미사일|탄약/, "방산"], [/우주|위성|발사체|누리호/, "우주항공"],
  [/신약|임상|바이오|치료제|항암|비만|GLP|의료기기|체외진단|진단키트|헬스케어/, "바이오"], [/스테이블코인|가상자산|비트코인|코인|블록체인/, "가상자산"],
  [/자율주행|전기차|완성차/, "자동차"], [/게임|신작/, "인터넷·게임"], [/엔터|K팝|아이돌|콘서트|드라마/, "엔터·미디어"],
  [/화장품|K뷰티|뷰티/, "화장품·소비재"], [/재건|건설|SOC/, "건설"], [/희토류/, "희토류"], [/남북|대북|북한/, "남북경협"],
  [/수소|연료전지/, "수소"], [/태양광|풍력|신재생/, "신재생에너지"], [/데이터센터|AI|인공지능|GPU/, "AI·소프트웨어"],
  [/지주사|지배구조|자사주/, "지주사"], [/증권|금융지주|은행|밸류업/, "증권·금융"],
];
const ETF = /^(KODEX|TIGER|ACE|RISE|SOL|PLUS|HANARO|KIWOOM|KOSEF|ARIRANG|TIMEFOLIO|TIME|1Q|BNK|WON|KCGI|UNICORN|TRUSTON|FOCUS|VITA|HK|마이다스|에셋플러스|파워|히어로즈)\b|ETN|레버리지|인버스|스팩/;

function loadJs(file) {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, file), "utf8"), ctx);
  return ctx.window;
}
function knownNames() {
  const w = { ...loadJs("data/sectormap.js"), ...loadJs("data/leaders.js"), ...(fs.existsSync(path.join(ROOT, "data/themes-hist.js")) ? loadJs("data/themes-hist.js") : {}) };
  const s = new Set();
  for (const n of Object.keys(w.THEME_HIST || {})) s.add(n);
  for (const names of Object.values(w.SECTOR_MAP || {})) for (const n of names) s.add(n);
  for (const n of Object.keys(w.SECTOR_FIX || {})) s.add(n);
  const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  for (const [d, D] of Object.entries(w.LEADERS || {})) if (d >= since) for (const t of [...(D.themes || []), ...(D.sectors || [])]) for (const x of t.stocks || []) if (x?.name) s.add(x.name);
  return s;
}

const ghH = () => ({ authorization: `Bearer ${GH}`, "x-github-api-version": "2022-11-28", "user-agent": "donsan-autotheme" });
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

async function news(q) {
  const url = `https://naverapihub.apigw.ntruss.com/search/v1/news?query=${encodeURIComponent(q)}&display=40&start=1&sort=date&format=json`;
  const r = await fetch(url, { headers: { "X-NCP-APIGW-API-KEY-ID": process.env.NAVER_CLIENT_ID, "X-NCP-APIGW-API-KEY": process.env.NAVER_CLIENT_SECRET } });
  if (!r.ok) throw new Error(`네이버 HTTP ${r.status}`);
  const strip = (s) => String(s || "").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'");
  // 최근 90일 기사만(옛 테마로 잘못 묶이지 않게, 예: 이글루 2024년 'GPT스토어' 기사)
  const since = Date.now() - 90 * 864e5;
  return ((await r.json()).items || []).filter((x) => !x.pubDate || Date.parse(x.pubDate) >= since).map((x) => ({ title: strip(x.title), desc: strip(x.description), link: x.originallink || x.link }));
}

// 종목 이름이 들어간 제목만 보고, [특징주] 제목은 2배. 설명(서두)은 0.5배. 2점 넘어야 채택
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function pickTheme(name, items) {
  const score = new Map(), why = new Map();
  for (const it of items) {
    // 종목명이 다른 이름의 일부일 때(DL → DL이앤씨)는 빼고, 이름 바로 뒤가 글자·숫자가 아닐 때만
    if (!new RegExp(`${esc(name)}(?![가-힣A-Za-z0-9])`).test(it.title)) continue;
    // 여러 종목을 묶은 제목('[오늘의 특징주] A·B·C 강세')은 어느 종목의 테마인지 몰라 뺌
    const bundle = /오늘의 특징주|특징주 모음|마감 특징주/.test(it.title) || new RegExp(`[·,]\\s*${esc(name)}|${esc(name)}\\s*·`).test(it.title);
    const hit = new Set();
    for (const [re, th] of THEME_KW) {
      if (re.test(it.title)) hit.add(th);
    }
    //  단, 묶음 제목이라도 테마 단어가 하나뿐이면 모두 그 테마(12-08, 예: '화장품주 동반 강세… 코리아나·한국화장품')
    if (bundle && hit.size !== 1) continue;
    const w = /특징주/.test(it.title) ? 2 : 1;
    for (const th of hit) { score.set(th, (score.get(th) || 0) + w); if (!why.has(th) || w === 2) why.set(th, it); }
    for (const [re, th] of THEME_KW) if (!hit.has(th) && re.test(it.desc)) score.set(th, (score.get(th) || 0) + 0.5);
  }
  const best = [...score.entries()].sort((a, b) => b[1] - a[1] || THEME_KW.findIndex(([, t]) => t === a[0]) - THEME_KW.findIndex(([, t]) => t === b[0]))[0];
  if (!best || best[1] < 2) return null;
  const it = why.get(best[0]);
  return { th: best[0], score: best[1], title: it?.title || "", link: it?.link || "" };
}

// ① "종목명 특징주" → ② 못 찾으면 종목명만(따옴표)으로 한 번 더(특징주 기사가 없는 작은 종목, 예: KTcs·나노엔텍, 12-08)
async function findTheme(n) {
  const p = pickTheme(n, await news(`${n} 특징주`));
  if (p) return p;
  await sleep(300);
  return pickTheme(n, await news(`"${n}"`));
}

async function main() {
  if (!process.env.NAVER_CLIENT_ID || !process.env.NAVER_CLIENT_SECRET) { console.log("NAVER 키 없음 — 건너뜀"); return; }
  if (TEST) {
    for (const n of TEST) { const it = await news(`${n} 특징주`); console.log(`  기사 ${it.length}개, 이름 든 제목: ${it.filter((x) => x.title.includes(n)).slice(0, 4).map((x) => x.title).join(" | ")}`); const p = await findTheme(n); console.log(`시험 ${n} → ${p ? `${p.th} (${p.score}점) · ${p.title}` : "못 찾음"}`); await sleep(300); }
    return;
  }
  const known = knownNames();
  // 매분 돌아서 GitHub API 한도(시간당 1,000)를 아끼려고 시간대별로 필요한 파일만: 장전 kw-pre, 정규장 두 파일, 장후 kis-view·kw-view
  const hm = new Date(Date.now() + 9 * 3600e3).toISOString().slice(11, 16);
  const files = hm < "09:00" ? ["intraday/kw-pre.json", "intraday/kis-latest.json"] : hm < "15:50" ? ["intraday/latest.json", "intraday/kis-latest.json"] : ["intraday/kis-view.json", "intraday/kw-view.json"];
  const [cache0, ...srcs] = await Promise.all([ghRead(OUT), ...files.map(ghRead)]);
  const cache = cache0 && typeof cache0 === "object" ? cache0 : {};
  for (const [n, v] of Object.entries(cache)) if (v.v !== 3 && !v.fix) delete cache[n]; // 이름 경계 확인 전 기록은 다시 찾음(사람이 넣은 fix는 그대로)
  const today = kDay(), ago = (d, n) => (Date.parse(today) - Date.parse(d)) / 864e5 >= n;
  // 오늘 화면에 뜰 종목: 두 파일 마지막 스냅샷의 조회순위·거래대금 상위·등락률 상위
  const cand = [];
  for (const f of srcs) {
    if (f?.date !== today) continue;
    const s = (f.snaps || []).at(-1) || {};
    for (const r of [...(s.view || []), ...(s.s || []), ...(s.up || [])]) if (r?.[1] && !cand.includes(r[1])) cand.push(r[1]);
  }
  const todo = cand.filter((n) => !ETF.test(n) && !known.has(n) && !known.has(n.replace(/\d?우[B-C]?$/, ""))
    && (!cache[n] || (!cache[n].fix && (cache[n].th ? ago(cache[n].at, 14) : (cache[n].ts ? Date.now() - cache[n].ts >= 60 * 60e3 : ago(cache[n].at, 1)))))).slice(0, 8);
  // 못 찾은 종목은 1시간 뒤 다시(장중에 새 기사가 나오니까) — 12-08 사용자 "조회순위는 계속 변하잖아" → 수집 매분, 새 미분류만 검색
  console.log(`후보 ${cand.length} · 미분류 새로 찾을 것 ${todo.length}: ${todo.join(", ")}`);
  if (!todo.length) return;
  for (const n of todo) {
    try {
      const p = await findTheme(n);
      cache[n] = p ? { th: p.th, v: 3, at: today, title: p.title.slice(0, 120), link: p.link } : { th: null, v: 3, at: today, ts: Date.now() };
      console.log(`${n} → ${p ? `${p.th} (${p.score}점) · ${p.title}` : "못 찾음"}`);
    } catch (e) { console.log(`${n} 검색 실패: ${e.message}`); }
    await sleep(300);
  }
  // 60일 넘은 기록은 지움
  for (const [n, v] of Object.entries(cache)) if (!v.fix && ago(v.at, 60)) delete cache[n];
  const text = JSON.stringify(cache);
  if (DRY || !GH) { console.log("(업로드 생략)"); return; }
  await ghWrite(OUT, text, `자동 테마 ${today}`);
}
// 다른 도구(radarnews.mjs)가 THEME_KW만 가져다 쓸 때는 실행하지 않음
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.log(`자동 테마 실패: ${e.message}`); });
