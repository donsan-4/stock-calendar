// 실시간 주도테마 레이더(radar.html)용 '오늘 왜 오르나' 뉴스 수집 (12-07 사용자: 티마 레이더처럼, 하지만 더 좋게)
// 오늘 거래대금 상위(한투 1분 수집 kis-latest.json, 시장별 30 = 60종목) + 등락률 상위 중 대금 300억↑ 종목 가운데
// 오른 종목만 네이버 뉴스에서 "종목명 특징주"를 찾아, 그날 나온 기사 중 종목 이름이 들어간 제목 1개를 고름
//   → movers-data intraday/radar-news-YYYY-MM-DD.json  { 종목명: { t: 찾은 시각, title, link, th: 제목의 테마 단어 } }
// 저장은 제목·링크만(본문 X). 한 번에 최대 12종목, 못 찾은 종목은 30분 뒤 다시 찾음
// 사용법: NAVER_CLIENT_ID=... NAVER_CLIENT_SECRET=... GH_TOKEN=... node tools/radarnews.mjs [dry] [YYYY-MM-DD(지난 날 다시 채우기)]
import { THEME_KW } from "./autotheme.mjs";

const REPO = process.env.REPO || "donsan-4/stock-calendar", BRANCH = "movers-data", GH = process.env.GH_TOKEN;
const args = process.argv.slice(2);
const DRY = args.includes("dry");
const DAY = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) || null; // 지난 날 채우기(그날 장중 파일 intraday/날짜.json 사용)
const MAX = DAY ? 40 : 12;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const kNow = () => new Date(Date.now() + 9 * 3600e3);
const kDay = () => kNow().toISOString().slice(0, 10);
const kHM = () => kNow().toISOString().slice(11, 16);
const ETF = /^(KODEX|TIGER|ACE|RISE|SOL|PLUS|HANARO|KIWOOM|KOSEF|ARIRANG|TIMEFOLIO|TIME|1Q|BNK|WON|KCGI|UNICORN|TRUSTON|FOCUS|VITA|HK|마이다스|에셋플러스|파워|히어로즈)\b|ETN|레버리지|인버스|스팩/;

const ghH = () => ({ ...(GH ? { authorization: `Bearer ${GH}` } : {}), "x-github-api-version": "2022-11-28", "user-agent": "donsan-radarnews" });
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

const strip = (s) => String(s || "").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'");
async function news(q, sort = "date") {
  const url = `https://naverapihub.apigw.ntruss.com/search/v1/news?query=${encodeURIComponent(q)}&display=${DAY ? 100 : 50}&start=1&sort=${sort}&format=json`;
  let r;
  for (let i = 0; i < 3; i++) { // 429(초당·하루 한도)는 조금 쉬었다 다시
    r = await fetch(url, { headers: { "X-NCP-APIGW-API-KEY-ID": process.env.NAVER_CLIENT_ID, "X-NCP-APIGW-API-KEY": process.env.NAVER_CLIENT_SECRET } });
    if (r.status !== 429) break;
    await sleep(1500 * (i + 1));
  }
  if (!r.ok) throw new Error(`네이버 HTTP ${r.status}`);
  return ((await r.json()).items || []).map((x) => ({ title: strip(x.title), link: x.originallink || x.link, pub: x.pubDate ? new Date(Date.parse(x.pubDate) + 9 * 3600e3).toISOString() : "" }));
}

const reEsc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// 그날(전날 16시~당일 장중) 기사 중 종목 이름이 들어간 제목. [특징주]·상한가·급등 제목 먼저, 여러 종목 묶음 제목은 뺌
function pick(name, items, day, strict = false) {
  const from = new Date(Date.parse(day + "T00:00:00Z") - 8 * 3600e3).toISOString().slice(0, 16); // 전날 16:00(한국 시각)
  const to = day + "T23:59";
  const own = new RegExp(`${reEsc(name)}(?![가-힣A-Za-z0-9])`);
  const ok = items.filter((it) => it.pub && it.pub.slice(0, 16) >= from && it.pub.slice(0, 16) <= to && own.test(it.title)
    && !/오늘의 특징주|특징주 모음|마감 특징주|장마감|마감시황|\[마감/.test(it.title)
    // 자동 시세 기사(주가 ○원 상승·거래대금 ○억·순매수·○위 상승률 등)는 '왜'가 없어 뺌(12-08)
    && !/주가,? \d+월 \d+일|\d[\d,]*원(에)?\s*(마감|상승|하락|…|\.\.\.|,)|\d+(\.\d+)?% (상승|하락|올라|내려)|거래대금 [\d,]+억|순매[수도]|상승률|하락률|만주 거래|\[상한가 종목\]|\[하한가|상한가 종목|급등주|급락주|52주 신고가 종목/.test(it.title)
    && !new RegExp(`[·,]\\s*${reEsc(name)}|${reEsc(name)}\\s*·`).test(it.title)); // 12-08: "[특징주] 종목, …" 쉼표 뒤는 흔한 꼴이라 허용
  if (strict) ok.splice(0, ok.length, ...ok.filter((it) => /특징주|상한가|급등|강세|껑충|들썩|쑥|수혜|기대|계약|수주|공급|승인|돌파|최초|협력|MOU|인수|합병|출시|선정|흑자|최대/.test(it.title)));
  if (!ok.length) return null;
  const score = (it) => (/특징주/.test(it.title) ? 4 : 0) + (/상한가|급등|강세|껑충|들썩|↑|쑥|뛴|오름|상승/.test(it.title) ? 2 : 0) + (it.pub.slice(0, 10) === day ? 1 : 0);
  const best = ok.slice().sort((a, b) => score(b) - score(a) || b.pub.localeCompare(a.pub))[0];
  // 테마는 대표 제목 하나가 아니라 그날 제목 전체로 투표(12-08 사용자 "에스피소프트 뉴스를 보면 양자보안 관련 뉴스가 있거든" — 대표 제목은 'AI 테마')
  const vote = new Map();
  for (const it of ok) { const t = (THEME_KW.find(([re]) => re.test(it.title)) || [])[1]; if (t) vote.set(t, (vote.get(t) || 0) + score(it) + 1); }
  const top = [...vote.entries()].sort((a, b) => b[1] - a[1])[0];
  const th0 = (THEME_KW.find(([re]) => re.test(best.title)) || [])[1] || null;
  const th = top && top[1] > (vote.get(th0) || 0) ? top[0] : th0;
  return { title: best.title.slice(0, 140), link: best.link, th, pub: best.pub.slice(0, 16) };
}

// [특징주] 기사 전체 훑기(12-08 사용자 "코난테크·솔트룩스·셀바스AI 얘넨 재료 이슈에도 있을텐데?"):
//  종목 이름으로만 찾으면 레이더 목록(대금 상위·등락률 상위 300억↑) 밖 종목은 뉴스가 있어도 못 끌어옴
//  → 그날 '[특징주] 종목명, …' 제목을 통째로 훑어 종목 이름을 뽑고 sw:1로 저장 → kis.mjs snap이 멀티시세로 대금·등락률을 붙여 레이더 목록에 넣음(nws)
const SW_SKIP = /^(코스피|코스닥|증시|국내|뉴욕|미국|외인|기관|개인|반도체|2차전지|조선|방산|원전|바이오|로봇|AI|양자|보안|관련주|테마|오늘|오전|오후|장중|상한가|급등주|신고가)$/;
async function sweep(day, cache, now) {
  const items = [];
  for (const start of DAY ? [1, 101, 201, 301, 401, 501, 601, 701, 801, 901] : [1, 101]) {
    const url = `https://naverapihub.apigw.ntruss.com/search/v1/news?query=${encodeURIComponent("[특징주]")}&display=100&start=${start}&sort=date&format=json`;
    const r = await fetch(url, { headers: { "X-NCP-APIGW-API-KEY-ID": process.env.NAVER_CLIENT_ID, "X-NCP-APIGW-API-KEY": process.env.NAVER_CLIENT_SECRET } });
    if (!r.ok) { console.log(`[특징주] 훑기 HTTP ${r.status}`); break; }
    const got = ((await r.json()).items || []).map((x) => ({ title: strip(x.title), link: x.originallink || x.link, pub: x.pubDate ? new Date(Date.parse(x.pubDate) + 9 * 3600e3).toISOString() : "" }));
    items.push(...got);
    if (!got.length || got.at(-1).pub.slice(0, 10) < day) break; // 그날보다 앞선 기사까지 왔으면 그만
    await sleep(250);
  }
  const by = new Map();
  for (const it of items) {
    if (it.pub.slice(0, 10) !== day) continue;
    const m = it.title.match(/^\s*\[특징주\]\s*([^\s,·…'"‘’“”()\[\]!?]{2,20})/);
    if (!m) continue;
    const n = m[1]; // '솔트룩스가'처럼 조사가 붙은 건 kis.mjs가 종목 목록과 맞춰 볼 때 떼어 봄
    if (SW_SKIP.test(n) || /[0-9]+%|억|원$/.test(n)) continue;
    (by.get(n) || by.set(n, []).get(n)).push(it);
  }
  let add = 0;
  for (const [n, its] of by) {
    if (cache[n]?.title) continue;
    const p = pick(n, its, day);
    if (!p) continue;
    cache[n] = { t: now, ...p, sw: 1 };
    add++;
  }
  console.log(`[특징주] 훑기: 기사 ${items.length} · 그날 종목 ${by.size} · 새로 ${add}`);
}

async function main() {
  if (!process.env.NAVER_CLIENT_ID || !process.env.NAVER_CLIENT_SECRET) { console.log("NAVER 키 없음 — 건너뜀"); return; }
  const day = DAY || kDay();
  const latest = await ghRead("intraday/kis-latest.json");
  const src = DAY ? (await ghRead(`intraday/kis-${DAY}.json`)) || (await ghRead(`intraday/${DAY}.json`)) || (latest?.date === DAY ? latest : null) : latest;
  if (src?.date !== day) { console.log(`${day} 장중 자료 없음 — 건너뜀`); return; }
  const OUT = `intraday/radar-news-${day}.json`;
  const cache = (await ghRead(OUT)) || {};
  // 레이더에 들어갈 종목: 그날 스냅샷 전체에서 한 번이라도 대금 상위였던 오른 종목 + 등락률 상위 중 대금 300억↑ (대금 큰 순)
  const best = new Map();
  for (const sn of src.snaps || []) {
    for (const r of sn.s || []) if (r[2] >= 2) best.set(r[1], Math.max(best.get(r[1]) || 0, r[3]));
    for (const r of sn.up || []) if (r[2] >= 5 && r[3] >= 300) best.set(r[1], Math.max(best.get(r[1]) || 0, r[3]));
  }
  // 조회순위(한투 마지막 스냅샷 + 키움 latest)에서 3%↑ 오른 종목도 — 앱 조회순위 테마도 '오늘 특징주 뉴스 테마'를 먼저 쓰게(12-08 사용자)
  const kw = DAY ? null : await ghRead("intraday/latest.json");
  for (const f of [src, kw]) { const sn = (f?.date === day ? f.snaps || [] : []).filter((x) => x.view?.length).pop(); for (const r of sn?.view || []) if (r[2] >= 3 && !best.has(r[1])) best.set(r[1], 0); }
  const now = kHM(), mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  const todo = [...best.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n)
    .filter((n) => !ETF.test(n) && !cache[n]?.fix && (!cache[n] || (DAY ? !cache[n].title : mins(now) - mins(cache[n].t || "00:00") >= (cache[n].title ? 60 : 30)))).slice(0, MAX); // 찾은 것도 1시간마다 새 기사로 다시(테마 투표 갱신)
  try { await sweep(day, cache, DAY ? "15:30" : now); } catch (e) { console.log(`[특징주] 훑기 실패: ${e.message}`); }
  console.log(`${day} 후보 ${best.size} · 새로 찾을 것 ${todo.length}: ${todo.join(", ")}`);
  if (!todo.length) { if (!DRY && GH) await ghWrite(OUT, JSON.stringify(cache), `레이더 뉴스 ${day} ${now}`); return; }
  let fails = 0;
  for (const n of todo) {
    try {
      const nm = n.replace(/\d?우[B-C]?$/, "");
      // 12-08: '종목 특징주' 최신순은 다른 종목 특징주에 밀려 대부분 못 찾음 → 이름을 따옴표로 묶고, 없으면 이름만 최신순
      let p = pick(nm, await news(`"${nm}" 특징주`), day);
      if (!p) p = pick(nm, await news(`"${nm}"`), day, true); // 이름만 검색은 재료 낱말 있는 제목만
      cache[n] = p ? { t: now, ...p } : { t: now };
      console.log(`${n} → ${p ? `${p.th || "-"} · ${p.title}` : "못 찾음"}`);
      fails = 0;
    } catch (e) {
      console.log(`${n} 검색 실패: ${e.message}`);
      if (++fails >= 3) { console.log("연속 실패 — 이번 회차는 멈춤(하루 한도일 수 있음)"); break; }
    }
    await sleep(250);
  }
  if (DRY || !GH) { console.log("(업로드 생략)"); return; }
  await ghWrite(OUT, JSON.stringify(cache), `레이더 뉴스 ${day} ${now}`);
}
main().catch((e) => { console.log(`레이더 뉴스 실패: ${e.message}`); });
