// 테마 뉴스 관심도: 키워드별로 네이버 뉴스에 기사가 몇 건 올라왔는지 세어 trend.json 으로 저장합니다.
// GitHub Actions(.github/workflows/trend.yml)가 약 30분마다 실행해 trend-data 브랜치에 올립니다.
//
// 세는 방법
//  · 네이버 검색 API(뉴스, 2026-07부터 NAVER API HUB로 이관: naverapihub.apigw.ntruss.com/search/v1/news)는 기간 필터가 없고 total 은 "전체 기간" 건수라서 하루 건수로 쓸 수 없습니다.
//  · 그래서 최신순(sort=date)으로 받아 각 기사의 발행 시각(pubDate)을 한국 시간 "시(hour)" 단위 칸에 나눠 셉니다.
//  · 한 번에 최대 1,100건(100건×11쪽)까지만 받을 수 있으므로, 지난번에 센 시각(2시간 여유)까지만 다시 받아
//    그 사이 시간 칸만 새로 덮어씁니다. 시간 칸이 하루 24칸 다 차면 그날 합계를 days 에 남깁니다.
//  · 처음 실행할 때는 받을 수 있는 만큼(최대 30일) 거슬러 올라가 과거 기록을 채웁니다.
//  · 같은 키워드에 검색어가 여러 개면 기사 주소로 중복을 빼고 합칩니다.
//  · 사진 기사는 빼고, 같은 언론사가 같은 제목으로 여러 번 올린 기사는 한 건으로 셉니다(trendpick.mjs).
// 기사 본문은 저장하지 않습니다. 화면에 보여줄 최신 기사 3건의 제목·언론사 링크만 남깁니다.
//
// 사용법: NAVER_CLIENT_ID=... NAVER_CLIENT_SECRET=... node trend.mjs <출력 경로> [이전 trend.json 경로]
//         node trend.mjs --demo <출력 경로>   (API 키 없이 화면 확인용 가짜 데이터)
import { readFile, writeFile } from "node:fs/promises";
import { checkLeads } from "./lead.mjs";
import { isPhoto, dropRepeats, pickLatest } from "./trendpick.mjs";

// id: 고정 이름(바꾸면 기록이 끊김), name: 화면 표시, group: 묶음, q: 네이버 검색어(여러 개면 합산)
export const KEYWORDS = [
  { id: "semi", name: "반도체", group: "반도체", q: ["반도체"] },
  { id: "hbm", name: "HBM", group: "반도체", q: ["HBM"] },
  { id: "glass", name: "유리기판", group: "반도체", q: ["유리기판"] },
  { id: "mlcc", name: "MLCC", group: "반도체", q: ["MLCC"] },
  { id: "aidc", name: "AI 데이터센터", group: "AI·전력", q: ["AI 데이터센터"] },
  { id: "grid", name: "전력기기·변압기", group: "AI·전력", q: ["변압기", "전력기기"] },
  { id: "smr", name: "원전·SMR", group: "AI·전력", q: ["SMR", "원전"] },
  { id: "fuelcell", name: "연료전지·SOFC", group: "AI·전력", q: ["연료전지", "SOFC"] },
  { id: "solar", name: "태양광", group: "AI·전력", q: ["태양광"] },
  { id: "battery", name: "2차전지", group: "2차전지", q: ["2차전지", "이차전지"] },
  { id: "ssb", name: "전고체", group: "2차전지", q: ["전고체"] },
  { id: "lithium", name: "리튬", group: "2차전지", q: ["리튬"] },
  { id: "robot", name: "로봇", group: "로봇·자율주행", q: ["로봇"] },
  { id: "humanoid", name: "휴머노이드", group: "로봇·자율주행", q: ["휴머노이드"] },
  { id: "auto", name: "자율주행", group: "로봇·자율주행", q: ["자율주행"] },
  { id: "drone", name: "드론·UAM", group: "로봇·자율주행", q: ["UAM", "드론"] },
  { id: "quantum", name: "양자컴퓨터", group: "양자·보안", q: ["양자컴퓨터", "양자암호"] },
  { id: "security", name: "해킹·보안", group: "양자·보안", q: ["해킹", "정보보안"] },
  { id: "space", name: "우주항공", group: "우주·방산·조선", q: ["우주항공", "스페이스X"] },
  { id: "defense", name: "방산", group: "우주·방산·조선", q: ["방산"] },
  { id: "ship", name: "조선", group: "우주·방산·조선", q: ["조선업", "조선사"] },
  { id: "obesity", name: "비만치료제", group: "바이오·소비", q: ["비만치료제", "비만약"] },
  { id: "licensing", name: "신약 기술수출", group: "바이오·소비", q: ["기술수출"] },
  { id: "beauty", name: "K뷰티·화장품", group: "바이오·소비", q: ["K뷰티", "화장품 수출"] },
  { id: "nk", name: "남북경협", group: "정책·이슈", q: ["남북경협", "남북회담"] },
  { id: "stable", name: "스테이블코인", group: "정책·이슈", q: ["스테이블코인"] },
  { id: "valueup", name: "밸류업", group: "정책·이슈", q: ["밸류업"] },
  { id: "rare", name: "희토류", group: "정책·이슈", q: ["희토류"] },
  { id: "tariff", name: "관세", group: "정책·이슈", q: ["관세"] },
];

const HOUR = 3600e3, DAY = 24 * HOUR, KST = 9 * HOUR;
// 세는 기준: 제목이나 기사 서두(원문 페이지의 og:description 등 앞 200자, tools/lead.mjs)에 검색어가 들어간 기사만
// (네이버 검색은 본문 어디에 한 번만 나와도 잡혀서 지나가듯 언급한 기사가 급증처럼 보였고, 제목만 세면 너무 적었음.
//  네이버가 주는 description 은 검색어 주변 문장이라 서두가 아님 → 원문을 직접 열어 확인)
// 서두 확인 결과는 lead-cache.json(trend-data 브랜치, 기사 주소 → 1/0/-1)에 1일 보관해 같은 기사를 다시 열지 않음
// 원문을 못 연 기사(-1)는 제목에 있을 때만 셈
// 기준을 바꾸면 이전 기록과 섞이지 않게 mode 가 다른 기록은 버리고 처음부터 다시 쌓음
const COUNT_MODE = "lead-page-noreact";
// 반응 기사(주가가 움직인 뒤 따라 쓴 기사)는 세지 않음: 주가보다 먼저 나온 기사만 남기려고
export const REACT = /특징주|급등|급락|훨훨|껑충|치솟|폭등|폭락|불기둥|상승\s*탄력|상한가|하한가|강세|약세|급반등|오름세|내림세|상승세|하락세|상승폭|하락폭|들썩|동반\s*(상승|하락)|신고가|신저가|[↑↓]|\d+(\.\d+)?%\s*(대\s*)?(상승|하락|올라|내려|뛰|급|↑|↓)|마감\]|시황|장중|장 초반|개장|프리마켓|주가\s*(상승|하락|급등|급락|폭등|폭락)/;
// 장전 기사: 거래일(평일, 공휴일은 따로 안 봄) 전날 16시 ~ 그날 9시(한국 시간, 17시간)에 나온 기사.
// 월요일도 일요일 16시부터라 창 길이가 늘 같음
const PRE_FROM = 16, PRE_TO = 9;
// 기록이 잘못 쌓인 키워드만 처음부터 다시 쌓기 (값을 바꾸면 한 번 다시 받음)
//  stable: 12/2 첫 수집 때 네이버가 일부만 줘서 지난 30일이 0으로 기록됨
const REBUILD = { stable: "2026-12-02b" };
const LEAD_PER_KW = 400, LEAD_PER_RUN = 12000; // 한 번 실행에 원문 확인 상한 (처음 기준 바꿀 때만 걸림)
let leadCache = {}, leadLeft = LEAD_PER_RUN;
const squash = (s) => String(s || "").replace(/\s+/g, "").toLowerCase();
export const titleHas = (title, qs) => { const t = squash(title); return qs.some((q) => t.includes(squash(q))); };
const KEEP_HOURS_DAYS = 3;   // 시간 칸은 최근 3일치만 보관
const KEEP_DAYS = 90;        // 일별 합계는 90일 보관
const BACKFILL_DAYS = 30;    // 첫 실행 때 거슬러 올라가는 최대 기간
const MARGIN = 2 * HOUR;     // 지난번 수집 시각보다 2시간 더 앞까지 다시 셈 (늦게 색인되는 기사 대비)

const kstHour = (t) => new Date(t + KST).toISOString().slice(0, 13); // "2026-12-02T09"
const kstDate = (t) => new Date(t + KST).toISOString().slice(0, 10);
const hourStart = (t) => Math.floor((t + KST) / HOUR) * HOUR - KST;
const strip = (s) => String(s || "").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim();

async function naver(query, start) {
  // NAVER API HUB(네이버 클라우드 플랫폼). 옛 개발자센터(openapi.naver.com)는 2026-07-31 신규 발급 종료
  const url = `https://naverapihub.apigw.ntruss.com/search/v1/news?query=${encodeURIComponent(query)}&display=100&start=${start}&sort=date&format=json`;
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "X-NCP-APIGW-API-KEY-ID": process.env.NAVER_CLIENT_ID, "X-NCP-APIGW-API-KEY": process.env.NAVER_CLIENT_SECRET },
        signal: AbortSignal.timeout(15000),
      });
      if (res.status === 401 || res.status === 403) throw Object.assign(new Error(`인증 실패 HTTP ${res.status}: ${await res.text()}`), { fatal: true });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (e.fatal) throw e;
      lastErr = e; await new Promise((ok) => setTimeout(ok, 1000 * (attempt + 1)));
    }
  }
  throw lastErr;
}

// 한 검색어를 최신순으로 since 시각까지 받기. 1,100건에서 끊기면 reached = 가장 오래된 기사 시각
async function fetchSince(query, since) {
  const items = [];
  for (let start = 1; start <= 1000; start += 100) {
    const j = await naver(query, start);
    const page = j.items || [];
    for (const it of page) {
      const t = Date.parse(it.pubDate);
      if (Number.isFinite(t)) items.push({ t, key: it.originallink || it.link, title: strip(it.title), link: it.originallink || it.link });
    }
    // 마지막 쪽이 아닌데 덜 온 경우(네이버가 가끔 적게 줌)는 '다 받음'으로 치지 않음 → 받은 데까지만 셈
    if (page.length < 100) return start - 1 + page.length < (j.total || 0) && items.length ? { items, complete: false, reached: Math.min(...items.map((x) => x.t)) } : { items, complete: true };
    const oldest = Math.min(...page.map((it) => Date.parse(it.pubDate)).filter(Number.isFinite));
    if (oldest < since) return { items, complete: true };
    await new Promise((ok) => setTimeout(ok, 120)); // 초당 호출 제한 여유
  }
  return { items, complete: false, reached: Math.min(...items.map((x) => x.t)) };
}

async function collect(kw, prev, now) {
  if (REBUILD[kw.id] && prev && prev.rebuild !== REBUILD[kw.id]) prev = null; // 다시 쌓기: 이전 기록 통째로 버림
  const hours = { ...(prev?.hours || {}) };
  const days = { ...(prev?.days || {}) };
  const firstRun = !prev?.lastFetch;
  // 시간 칸 경계(정각)부터 받아야 그 칸을 통째로 다시 셀 수 있음
  const target = hourStart(firstRun ? now - BACKFILL_DAYS * DAY : Math.max(prev.lastFetch - MARGIN, now - BACKFILL_DAYS * DAY));
  // 검색어별로 받고, 모두가 빠짐없이 덮은 구간(coverFrom 이후)만 센다
  let coverFrom = target, capped = false;
  const seen = new Map();
  for (const q of kw.q) {
    const r = await fetchSince(q, target);
    if (!r.complete) { capped = true; coverFrom = Math.max(coverFrom, hourStart(r.reached) + HOUR); }
    for (const it of r.items) if (!seen.has(it.key)) seen.set(it.key, it);
  }
  // 제목에 없는 기사만 원문 서두 확인(최신순). 확인 못 한 기사가 남으면 그 시각까지만 센 것으로 봄
  const got = dropRepeats([...seen.values()].filter((x) => x.t <= now + 10 * 60e3 && !REACT.test(x.title) && !isPhoto(x)));
  const ck = (x) => `${kw.id}|${x.key}`; // 같은 기사도 키워드마다 따로 판단
  const need = got.filter((x) => x.t >= coverFrom && !titleHas(x.title, kw.q)).sort((a, b) => b.t - a.t).map((x) => ({ ...x, key: ck(x) }));
  const budget = Math.max(0, Math.min(LEAD_PER_KW, leadLeft));
  const r = await checkLeads(need, (lead) => titleHas(lead, kw.q), leadCache, { budget, conc: 24, now });
  leadLeft -= r.fetched;
  const unchecked = need.filter((x) => !(x.key in leadCache));
  if (unchecked.length) { capped = true; coverFrom = Math.max(coverFrom, hourStart(unchecked[0].t) + HOUR); }
  const all = got.filter((x) => titleHas(x.title, kw.q) || leadCache[ck(x)]?.[0] === 1);
  // coverFrom ~ 현재 시각까지 시간 칸을 0으로 깔고 센다(0건도 '셌음'으로 기록)
  for (let h = coverFrom; h <= now; h += HOUR) hours[kstHour(h)] = 0;
  for (const x of all) if (x.t >= coverFrom) hours[kstHour(x.t)] = (hours[kstHour(x.t)] || 0) + 1;
  // 하루 24칸이 다 있으면 그날 합계 확정, 오늘은 지금까지 합계
  const today = kstDate(now);
  const byDate = {};
  for (const [h, n] of Object.entries(hours)) (byDate[h.slice(0, 10)] ||= []).push(n);
  for (const [d, arr] of Object.entries(byDate)) {
    if (d === today || arr.length >= 24) days[d] = arr.reduce((a, b) => a + b, 0);
  }
  // 장전 기사 수: 창(전날 16시~그날 9시)의 시간 칸이 다 있으면 확정, 지금 진행 중인 창은 지금까지 합계
  const pre = { ...(prev?.pre || {}) };
  let preLive = null;
  for (let i = -1; i <= 31; i++) {
    const d = kstDate(now - i * DAY);
    if (!isTradingDay(d)) continue;
    const to = Date.parse(d + `T0${PRE_TO}:00:00+09:00`), from = to - (24 - PRE_FROM + PRE_TO) * HOUR;
    if (from > now) continue;
    let sum = 0, full = true;
    for (let t = from; t < to; t += HOUR) { const v = hours[kstHour(t)]; if (v == null) { if (t <= now) full = false; } else sum += v; }
    if (now < to) { if (full) { pre[d] = sum; preLive = d; } }
    else if (full) pre[d] = sum;
  }
  for (const d of Object.keys(pre)) if (d < kstDate(now - KEEP_DAYS * DAY)) delete pre[d];
  // 오래된 칸 정리
  const hourCut = kstDate(now - KEEP_HOURS_DAYS * DAY), dayCut = kstDate(now - KEEP_DAYS * DAY);
  for (const h of Object.keys(hours)) if (h.slice(0, 10) < hourCut) delete hours[h];
  for (const d of Object.keys(days)) if (d < dayCut) delete days[d];
  const latest = pickLatest(all, prev?.latest);
  return {
    id: kw.id, name: kw.name, group: kw.group, q: kw.q,
    lastFetch: now, capped, rebuild: REBUILD[kw.id], latest,
    hours: sortObj(hours), days: sortObj(days), pre: sortObj(pre), preLive,
  };
}
const isTradingDay = (d) => { const w = new Date(d + "T00:00:00Z").getUTCDay(); return w !== 0 && w !== 6; };
const sortObj = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));

// 화면 확인용 가짜 데이터: 평소 수준 + 요일 효과 + 몇몇 키워드만 최근 급증
function demo(now) {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const base = { semi: 1400, hbm: 160, glass: 25, mlcc: 18, aidc: 120, grid: 90, smr: 260, fuelcell: 35, solar: 140, battery: 330, ssb: 30, lithium: 70, robot: 620, humanoid: 60, auto: 150, drone: 210, quantum: 45, security: 380, space: 70, defense: 240, ship: 160, obesity: 40, licensing: 55, beauty: 80, nk: 25, stable: 110, valueup: 75, rare: 60, tariff: 900 };
  const spike = { fuelcell: [3.4, 2.2], quantum: [2.6, 1.8], humanoid: [1.9, 1.3], stable: [0.6, 0.8], rare: [1.7, 2.1], glass: [2.2, 1.1] };
  const W = [0.2, 0.15, 0.1, 0.1, 0.15, 0.4, 0.9, 1.5, 1.9, 1.8, 1.6, 1.4, 1.3, 1.4, 1.5, 1.6, 1.5, 1.3, 1.1, 0.9, 0.7, 0.6, 0.45, 0.3];
  const WS = W.reduce((a, b) => a + b, 0), H = (h) => W[h] / WS;
  const keywords = KEYWORDS.map((kw) => {
    const days = {}, hours = {};
    for (let i = 30; i >= 0; i--) {
      const t = now - i * DAY, d = kstDate(t);
      const dow = new Date(t + KST).getUTCDay();
      const wk = dow === 0 || dow === 6 ? 0.45 : 1;
      const sp = spike[kw.id] ? (i === 0 ? spike[kw.id][0] : i === 1 ? spike[kw.id][1] : 1) : 1;
      const n = Math.round(base[kw.id] * wk * sp * (0.8 + rnd() * 0.4));
      days[d] = n;
      if (i <= 2) {
        const dayStart = Date.parse(d + "T00:00:00+09:00");
        let sum = 0;
        for (let h = 0; h < 24; h++) {
          const ht = dayStart + h * HOUR;
          if (ht > now) break;
          const v = Math.round(n * H(h) * (0.8 + rnd() * 0.4));
          hours[kstHour(ht)] = v; sum += v;
        }
        days[d] = sum;
      }
    }
    return { id: kw.id, name: kw.name, group: kw.group, q: kw.q, lastFetch: now, capped: false, demo: true,
      latest: [{ t: now - 20 * 60e3, title: `(예시) ${kw.name} 관련 기사 제목이 여기에 표시됩니다`, link: "https://news.naver.com/" }],
      hours, days };
  });
  return { updated: now, demo: true, keywords };
}

const args = process.argv.slice(2);
const now = Date.now();
if (args[0] === "--demo") {
  await writeFile(args[1] || "trend.json", JSON.stringify(demo(now)));
  console.log("가짜 데이터 저장:", args[1] || "trend.json");
  process.exit(0);
}
const [out = "trend.json", oldPath, cachePath] = args;
if (!process.env.NAVER_CLIENT_ID || !process.env.NAVER_CLIENT_SECRET) {
  console.log("NAVER_CLIENT_ID / NAVER_CLIENT_SECRET 이 없어 수집을 건너뜁니다. (저장소 Settings → Secrets 에 등록)");
  process.exit(3);
}
let old = {}, restored = null;
if (oldPath) {
  // 2026-12-19 사고: 지난 기록을 못 불러온 걸 "{}"로 받아 '기준이 바뀜'으로 보고 기록을 통째로 지웠음
  // → 파일을 못 읽거나 깨졌으면 이번 회차는 건너뜀(기존 기록 그대로). 기록을 지우는 건 mode 가 실제로 다를 때만
  let o;
  try { o = JSON.parse(await readFile(oldPath, "utf8")); } catch (e) { console.error("이전 기록을 못 읽어 이번 회차는 건너뜁니다:", e.message); process.exit(4); }
  restored = o.restored || null;
  if (o.demo || (o.mode && o.mode !== COUNT_MODE)) console.log("세는 기준이 바뀌어 기록을 처음부터 다시 쌓습니다.");
  else if (!o.mode && process.env.TREND_FRESH !== "1") { console.error("이전 기록이 비어 있어 이번 회차는 건너뜁니다(처음부터 쌓으려면 TREND_FRESH=1)."); process.exit(4); }
  else for (const k of o.keywords || []) old[k.id] = k;
}
// 한 번만: 지워지기 전 기록(스냅샷)에서 빠진 날짜·시간 칸을 다시 채움. RESTORE_TAG 가 바뀔 때만 다시 돎
const RESTORE_TAG = "2026-12-19-wipe";
if (process.env.RESTORE_PATH && restored !== RESTORE_TAG) {
  try {
    const snap = JSON.parse(await readFile(process.env.RESTORE_PATH, "utf8"));
    if (snap.mode === COUNT_MODE) {
      const cut = kstDate(snap.updated); // 스냅샷 날짜 전날까지는 하루치가 다 찬 값이라 스냅샷 값을 씀
      let n = 0;
      for (const s of snap.keywords || []) {
        const k = old[s.id];
        if (!k) continue;
        k.days = { ...(k.days || {}) }; k.hours = { ...(k.hours || {}) }; k.pre = { ...(k.pre || {}) };
        for (const [d, v] of Object.entries(s.days || {})) if (d < cut) { k.days[d] = v; n++; }
        for (const [h, v] of Object.entries(s.hours || {})) if (!(h in k.hours)) k.hours[h] = v;
        for (const [d, v] of Object.entries(s.pre || {})) if (d < cut || !(d in k.pre)) k.pre[d] = v;
      }
      restored = RESTORE_TAG;
      console.log(`지워지기 전 기록 복구: 일별 ${n}칸`);
    }
  } catch (e) { console.warn("복구 스냅샷을 못 읽음:", e.message); }
}
if (cachePath) { try { leadCache = JSON.parse(await readFile(cachePath, "utf8")); } catch {} }
const keywords = [];
let ok = 0;
for (const kw of KEYWORDS) {
  try {
    keywords.push(await collect(kw, old[kw.id], now));
    ok++;
  } catch (e) {
    if (e.fatal) { console.error(e.message); process.exit(1); }
    console.warn(`[실패] ${kw.name}: ${e.message}`);
    if (old[kw.id]) keywords.push({ ...old[kw.id], stale: true });
  }
}
if (!ok) { console.error("모든 키워드 수집 실패"); process.exit(1); }
await writeFile(out, JSON.stringify({ updated: now, mode: COUNT_MODE, restored, keywords }));
if (cachePath) {
  for (const [k, v] of Object.entries(leadCache)) if (now - v[1] > DAY) delete leadCache[k]; // 1일 지난 확인 결과 정리
  await writeFile(cachePath, JSON.stringify(leadCache));
  console.log(`서두 확인 ${LEAD_PER_RUN - leadLeft}건 · 보관 ${Object.keys(leadCache).length}건`);
}
console.log(`${ok}/${KEYWORDS.length}개 키워드 저장 → ${out}`);
