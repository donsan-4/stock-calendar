// 실시간 주도테마 레이더(radar.html)용 '오늘 왜 오르나' 뉴스 수집 (12-07 사용자: 티마 레이더처럼, 하지만 더 좋게)
// 오늘 거래대금 상위(한투 1분 수집 kis-latest.json, 시장별 30 = 60종목) + 등락률 상위 중 대금 300억↑ 종목 가운데
// 오른 종목만 네이버 뉴스에서 "종목명 특징주"를 찾아, 그날 나온 기사 중 종목 이름이 들어간 제목 1개를 고름
//   → movers-data intraday/radar-news-YYYY-MM-DD.json  { 종목명: { t: 찾은 시각, title, link, th: 제목의 테마 단어 } }
// 저장은 제목·링크만(본문 X). 한 번에 최대 12종목, 못 찾은 종목은 30분 뒤 다시 찾음
// 사용법: NAVER_CLIENT_ID=... NAVER_CLIENT_SECRET=... GH_TOKEN=... node tools/radarnews.mjs [dry] [YYYY-MM-DD(지난 날 다시 채우기)]
import { THEME_KW } from "./autotheme.mjs";
import { askJson } from "./claude.mjs";
import { todayList, articleText, parseRadar } from "./infostock.mjs";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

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
  return ((await r.json()).items || []).map(item);
}
// 요약(description)은 '이 기사에 그 종목이 나오나'·테마 단어 보기에만 쓰고 저장하지 않음(본문 복사 금지, 제목·링크만 저장)
const item = (x) => ({ title: strip(x.title), desc: strip(x.description), link: x.originallink || x.link, pub: x.pubDate ? new Date(Date.parse(x.pubDate) + 9 * 3600e3).toISOString() : "" });

// 12-14 사용자 "급등 종목은 그날 뉴스를 찾아 재료와 테마를 바로 붙이는 거, 진짜 중요": 제목의 'OO 관련주·수혜주·테마주'는 시장이 부르는 테마 이름 그대로 씀
//  (리벨리온 3000억 투자 → '리벨리온 관련주'). 흔한 낱말(AI·반도체 등)은 아래 THEME_KW가 이미 이름을 맞춰 주니 빼고, 고유 이름만
const HUB_SKIP = /^(관련|국내|대표|주요|일부|이|그|해당|테마|정책|중소형|대형|코스닥|코스피|바이오|반도체|AI|로봇|원전|조선|방산|2차전지|보안|양자|우주|건설|게임|엔터|화장품|증권|은행|금융|수혜|대장)$/i;
export function hubTheme(text) {
  const m = String(text || "").match(/([가-힣A-Za-z0-9&]{2,12})\s*(?:관련주|수혜주|테마주)/);
  return m && !HUB_SKIP.test(m[1]) && !/^\d/.test(m[1]) ? m[1] : null;
}
const kwTheme = (text) => hubTheme(text) || (THEME_KW.find(([re]) => re.test(text)) || [])[1] || null;
// 기사의 '재료' 낱말(시세 말고 왜 오르는지를 말하는 제목)
const WHY_RE = /특징주|상한가|급등|강세|껑충|들썩|쑥|수혜|기대|계약|수주|공급|승인|돌파|최초|협력|MOU|인수|합병|출시|선정|흑자|최대|투자|지분|개발|허가|임상|관련주/;

const CAND = new Map(); // 이번 실행에서 종목별로 모은 오늘 기사 후보(요약 포함, 저장 X)
let SWEPT = []; // 이번 실행에서 훑은 오늘 [특징주] 기사들(같은 테마 다른 종목 기사로 '왜'를 찾을 때)
const reEsc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// 그날(전날 16시~당일 장중) 기사 중 종목 이름이 들어간 제목. [특징주]·상한가·급등 제목 먼저, 여러 종목 묶음 제목은 뺌
export function pick(name, items, day, strict = false) {
  const from = new Date(Date.parse(day + "T00:00:00Z") - 8 * 3600e3).toISOString().slice(0, 16); // 전날 16:00(한국 시각)
  const to = day + "T23:59";
  // 이름 뒤 조사(아주IB투자도·에이디테크놀로지가)는 허용, 다른 글자가 이어지면(삼성전자우·LG화학적) 다른 이름
  const own = new RegExp(`${reEsc(name)}(?:(?:은|는|이|가|을|를|도|의|와|과|에|로|만)?(?![가-힣A-Za-z0-9]))`);
  const inDay = (it) => it.pub && it.pub.slice(0, 16) >= from && it.pub.slice(0, 16) <= to;
  let ok = items.filter((it) => inDay(it) && own.test(it.title)
    && !/오늘의 특징주|특징주 모음|마감 특징주|장마감|마감시황|\[마감/.test(it.title)
    // 자동 시세 기사(주가 ○원 상승·거래대금 ○억·순매수·○위 상승률 등)는 '왜'가 없어 뺌(12-08)
    && !/주가,? \d+월 \d+일|\d[\d,]*원(에)?\s*(마감|상승|하락|…|\.\.\.|,)|\d+(\.\d+)?% (상승|하락|올라|내려)|거래대금 [\d,]+억|순매[수도]|상승률|하락률|만주 거래|\[상한가 종목\]|\[하한가|상한가 종목|급등주|급락주|52주 신고가 종목/.test(it.title)
    && (it.title.replace(/^\s*\[[^\]]{0,10}\]\s*/, "").search(own) <= 12 || !new RegExp(`[·,]\\s*${reEsc(name)}|${reEsc(name)}\\s*·`).test(it.title))); // 12-08: "[특징주] 종목, …" 쉼표 뒤는 흔한 꼴이라 허용
    // 12-14: 여러 종목 나열 제목은 빼되, 제목 맨 앞 주어로 나란히 나온 것("화신, 화신정공 '보스턴다이나믹스 관련'…")은 그 회사들 기사라 살림
  if (strict) ok.splice(0, ok.length, ...ok.filter((it) => WHY_RE.test(it.title)));
  // 12-14: 제목에 종목 이름이 없어도 요약에 나오면 그 기사가 재료(리벨리온 3000억 투자 기사 → 요약에 SV인베·에이디테크 등).
  //  제목 기사가 없을 때만, 제목이 재료 낱말을 말하고 시세 모음·여러 종목 등락 나열 기사가 아닐 때만. via:"d"로 표시
  let via = null;
  if (!ok.length) {
    ok = items.filter((it) => inDay(it) && it.desc && own.test(it.desc) && WHY_RE.test(it.title)
      && !/오늘의 특징주|특징주 모음|마감 특징주|장마감|마감시황|\[마감|시황|코스피|코스닥|증시|지수|상승률|하락률|급등주|급락주|상한가 종목|외국인|기관|순매[수도]|공매도/.test(it.title)
      && !/\(\+?\d+(\.\d+)?%\)/.test(it.desc.slice(Math.max(0, it.desc.search(own) - 2), it.desc.search(own) + name.length + 12))); // 요약 속 'OO(+6.70%)' 같은 등락 나열은 '왜'가 아님
    if (ok.length) via = "d";
  }
  if (!ok.length) return null;
  const score0 = (it) => (/특징주/.test(it.title) ? 4 : 0) + (/상한가|급등|강세|껑충|들썩|↑|쑥|뛴|오름|상승/.test(it.title) ? 2 : 0) + (it.pub.slice(0, 10) === day ? 1 : 0);
  CAND.set(name, ok.slice().sort((a, b) => score0(b) - score0(a) || b.pub.localeCompare(a.pub)).slice(0, 6)); // Claude 판정용 후보(아래 judge)
  const score = (it) => (/특징주/.test(it.title) ? 4 : 0) + (/상한가|급등|강세|껑충|들썩|↑|쑥|뛴|오름|상승/.test(it.title) ? 2 : 0) + (it.pub.slice(0, 10) === day ? 1 : 0);
  const best = ok.slice().sort((a, b) => score(b) - score(a) || b.pub.localeCompare(a.pub))[0];
  // 테마는 대표 제목 하나가 아니라 그날 제목 전체로 투표(12-08 사용자 "에스피소프트 뉴스를 보면 양자보안 관련 뉴스가 있거든" — 대표 제목은 'AI 테마')
  const vote = new Map();
  // 12-14: 제목이 '…반도...'처럼 잘려 테마 낱말이 빠지는 일(에이디테크 'AI 가속기 기업과 273억 규모 반도...' → AI로 감) → 제목에 없으면 요약 낱말로 보충
  const cut = (t) => /(\.\.\.|…)\s*$/.test(t);
  const thOf = (it) => (cut(it.title) && it.desc ? kwTheme(it.title.replace(/(\.\.\.|…)\s*$/, "") + " " + it.desc) : kwTheme(it.title)) || (it.desc ? kwTheme(it.desc) : null);
  for (const it of ok) { const t = thOf(it); if (t) vote.set(t, (vote.get(t) || 0) + score(it) + 1); }
  const top = [...vote.entries()].sort((a, b) => b[1] - a[1])[0];
  const th0 = thOf(best);
  const th = top && top[1] > (vote.get(th0) || 0) ? top[0] : th0;
  const hub = th && ok.some((it) => hubTheme(it.title) === th || (it.desc && hubTheme(it.desc) === th)) ? 1 : 0; // 시장이 부르는 'OO 관련주' 이름 → 레이더가 옛 테마로 안 옮김
  return { title: best.title.slice(0, 140), link: best.link, th, pub: best.pub.slice(0, 16), ...(via ? { via } : {}), ...(hub ? { hub } : {}) };
}

// [특징주] 기사 전체 훑기(12-08 사용자 "코난테크·솔트룩스·셀바스AI 얘넨 재료 이슈에도 있을텐데?"):
//  종목 이름으로만 찾으면 레이더 목록(대금 상위·등락률 상위 300억↑) 밖 종목은 뉴스가 있어도 못 끌어옴
//  → 그날 '[특징주] 종목명, …' 제목을 통째로 훑어 종목 이름을 뽑고 sw:1로 저장 → kis.mjs snap이 멀티시세로 대금·등락률을 붙여 레이더 목록에 넣음(nws)
const SW_SKIP = /^(코스피|코스닥|증시|국내|뉴욕|미국|외인|기관|개인|반도체|2차전지|조선|방산|원전|바이오|로봇|AI|양자|보안|관련주|테마|오늘|오전|오후|장중|상한가|급등주|신고가)$/;
async function sweep(day, cache, now, names = []) {
  const items = [];
  for (const start of DAY ? [1, 101, 201, 301, 401, 501, 601, 701, 801, 901] : [1, 101]) {
    const url = `https://naverapihub.apigw.ntruss.com/search/v1/news?query=${encodeURIComponent("[특징주]")}&display=100&start=${start}&sort=date&format=json`;
    const r = await fetch(url, { headers: { "X-NCP-APIGW-API-KEY-ID": process.env.NAVER_CLIENT_ID, "X-NCP-APIGW-API-KEY": process.env.NAVER_CLIENT_SECRET } });
    if (!r.ok) { console.log(`[특징주] 훑기 HTTP ${r.status}`); break; }
    const got = ((await r.json()).items || []).map(item);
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
  // 12-14: 훑은 [특징주] 기사 요약에 레이더 종목 이름이 나오면(제목엔 다른 종목) 그 기사를 재료로 — 네이버 호출 추가 없이
  //  (리벨리온 3000억 투자 특징주 제목은 SV인베인데 요약에 아주IB투자·에이디테크가 나옴). 자기 기사가 이미 있으면 안 건드림
  let viaD = 0;
  const today = items.filter((it) => it.pub.slice(0, 10) === day);
  SWEPT = today;
  for (const n of names) {
    if (cache[n]?.title || ETF.test(n)) continue;
    const nm = n.replace(/\d?우[B-C]?$/, "");
    const p = pick(nm, today, day);
    if (!p) continue;
    cache[n] = { t: now, ...p };
    viaD++;
  }
  console.log(`[특징주] 훑기: 기사 ${items.length} · 그날 종목 ${by.size} · 새로 ${add} · 요약에서 찾은 레이더 종목 ${viaD}`);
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
  try { await sweep(day, cache, DAY ? "15:30" : now, [...best.keys()]); } catch (e) { console.log(`[특징주] 훑기 실패: ${e.message}`); }
  // 12-14 사용자 "화신정공 이 뉴스로 갔다고"(11:25에 못 찾고 11:38 기사가 나옴): 10%↑·대금 300억↑인데 재료 못 찾은 종목은 30분 말고 10분마다 다시
  const info0 = new Map(); for (const r of [...((src.snaps || []).at(-1)?.s || []), ...((src.snaps || []).at(-1)?.up || [])]) if (r[1] && !info0.has(r[1])) info0.set(r[1], r[2]);
  const todo = [...best.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n)
    .filter((n) => !ETF.test(n) && !cache[n]?.fix && (!cache[n] || (DAY ? !cache[n].title : mins(now) - mins(cache[n].t || "00:00") >= (cache[n].title && cache[n].via !== "s" ? 60 : (best.get(n) || 0) >= 300 && (info0.get(n) ?? 0) >= 10 ? 10 : 30)))).slice(0, MAX); // 찾은 것도 1시간마다 새 기사로 다시(테마 투표 갱신)
  console.log(`${day} 후보 ${best.size} · 새로 찾을 것 ${todo.length}: ${todo.join(", ")}`);
  const touched = new Set(Object.keys(cache).filter((n) => cache[n]?.t === now && cache[n].title)); // 이번 훑기에서 새로 찾은 종목
  let fails = 0;
  for (const n of todo) {
    try {
      const nm = n.replace(/\d?우[B-C]?$/, "");
      // 12-08: '종목 특징주' 최신순은 다른 종목 특징주에 밀려 대부분 못 찾음 → 이름을 따옴표로 묶고, 없으면 이름만 최신순
      let p = pick(nm, await news(`"${nm}" 특징주`), day);
      if (!p) p = pick(nm, await news(`"${nm}"`), day, true); // 이름만 검색은 재료 낱말 있는 제목만
      cache[n] = p ? { t: now, ...p } : cache[n]?.title ? { ...cache[n], t: now } : { t: now }; // 다시 찾다 못 찾으면 앞서 찾은 재료 유지
      console.log(`${n} → ${p ? `${p.th || "-"} · ${p.title}` : "못 찾음"}`);
      touched.add(n);
      fails = 0;
    } catch (e) {
      console.log(`${n} 검색 실패: ${e.message}`);
      if (++fails >= 3) { console.log("연속 실패 — 이번 회차는 멈춤(하루 한도일 수 있음)"); break; }
    }
    await sleep(250);
  }
  try { await infostock(day, now, src, cache, DRY || !GH); } catch (e) { console.log(`인포스탁 오전장 특징주 실패: ${e.message}`); }
  // 12-14 사용자 "니가 그 정도는 볼 수 있잖아": 규칙은 후보 모으기만, 마지막 고르기(이 종목이 왜 오르나·어느 테마 재료인가)는 Claude가 기사를 읽고 판단
  const last = (src.snaps || []).at(-1) || {};
  const info = new Map();
  for (const r of [...(last.s || []), ...(last.up || []), ...(last.nws || []), ...(last.view || [])]) if (r[1] && !info.has(r[1])) info.set(r[1], { rate: r[2], amt: r[3] });
  try { await judge(day, now, cache, [...touched], info, DRY || !GH); } catch (e) { console.log(`Claude 판정 실패(규칙 결과 유지): ${e.message}`); }
  try { await themeJudge(day, now, src, cache, DRY || !GH); } catch (e) { console.log(`테마 공통 재료 실패: ${e.message}`); }
  try { await groupJudge(day, now, src, cache, DRY || !GH); } catch (e) { console.log(`그날 재료 묶음 실패: ${e.message}`); }
  if (DRY || !GH) { console.log("(업로드 생략)"); return; }
  await ghWrite(OUT, JSON.stringify(cache), `레이더 뉴스 ${day} ${now}`);
}

// Claude 판정: 이번 회차에 찾은(또는 못 찾은) 종목마다 오늘 기사 후보(제목+요약 앞부분)를 보여 주고
//   ① 오늘 이 종목이 오르는 이유를 가장 타당하게 말하는 기사 하나(없으면 같은 날 다른 종목 [특징주] 기사 중 같은 재료를 말하는 것, 그래도 없으면 없음)
//   ② 그 재료로 시장이 묶는 테마 이름 ③ 테마 설명력(fit 1~3) ④ 재료 한 줄(제 말로, 기사 문장 복사 X)
//  저장은 제목·링크·테마·한 줄만(요약은 판단에만 쓰고 버림). 키 없음·하루 상한·실패면 규칙 결과 그대로
//  비용: Haiku, 한 회차 1번(최대 15종목), 하루 최대 AI_MAX번 — 회차 기록 intraday/radar-ai-날짜.json
const AI_MAX = +(process.env.RADAR_AI_MAX || 250);
const THEME_NAMES = [...new Set(THEME_KW.map(([, t]) => t))];
async function judge(day, now, cache, names, info, dry) {
  if (!process.env.ANTHROPIC_API_KEY) return;
  const hot = (n) => { const x = info.get(n); return x && (x.rate >= 5 || x.amt >= 500); };
  // 기사 후보가 있는 종목 + 못 찾았어도 많이 오른 종목(8%↑, 같은 테마 다른 종목 기사로 이유를 찾아 봄)
  const list = names.filter((n) => !ETF.test(n) && !cache[n]?.fix && (CAND.get(n.replace(/\d?우[B-C]?$/, ""))?.length ? hot(n) || cache[n]?.sw : (info.get(n)?.rate ?? 0) >= 8)).slice(0, 15);
  if (!list.length) return;
  const LOG = `intraday/radar-ai-${day}.json`;
  const led = (dry ? null : await ghRead(LOG)) || { calls: 0 };
  if (led.calls >= AI_MAX) { console.log(`Claude 판정: 오늘 ${led.calls}번 써서 건너뜀`); return; }
  const shared = SWEPT.slice(0, 80).map((it, i) => ({ i, title: it.title }));
  const stocks = list.map((n) => {
    const x = info.get(n) || {};
    return { n, rate: x.rate ?? null, amt: x.amt ?? null, arts: (CAND.get(n.replace(/\d?우[B-C]?$/, "")) || []).map((it, i) => ({ i, t: it.pub.slice(11, 16), title: it.title, sum: (it.desc || "").slice(0, 160) })) };
  });
  const themesToday = [...new Set(Object.values(cache).map((v) => v?.th).filter(Boolean))];
  const sys = `너는 한국 주식 단타 트레이더의 장중 보조다. 오늘 급등하거나 거래대금이 몰린 종목마다 '왜 오르나'(재료)와 '시장이 그 재료로 묶는 테마'를 정한다.
원칙:
- 오늘 재료가 그 종목의 옛 테마보다 우선. 업종이 아니라 지금 시장이 그 종목을 사고파는 테마(현대차가 로봇 재료로 오르면 로봇).
- arts(그 종목 이름이 제목이나 요약에 나온 오늘 기사) 중 오늘 오르는 이유를 가장 타당하게 설명하는 기사 하나를 a로. 종목 이름만 나오고 이유가 아닌 기사(시세 나열, 다른 회사 이야기, 시황 모음, 악재)는 고르지 마.
- arts에 이유가 없으면 shared(오늘 다른 종목 [특징주] 제목) 중 이 종목에도 같은 재료가 확실히 해당하는 것을 s로(예: 같은 업종 신약 승인 소식에 비만약주 동반 강세). 확실하지 않으면 a=-1, s=-1.
- th: 테마 이름. 가능하면 목록(themes)의 이름을 그대로 쓰고, 시장이 'OO 관련주'라 부르는 고유 재료(예: 리벨리온)면 그 이름을 씀. 모르겠으면 null.
- fit: 고른 기사가 그 테마 움직임을 얼마나 잘 설명하나 3=핵심 재료, 2=관련, 1=약함.
- w: 재료 한 줄, 20자 안팎, 네 말로(기사 문장 복사 금지), 가운뎃점 쓰지 말 것. 추측·전망 말고 사실.
JSON만: {"r":[{"n":"종목","a":번호또는-1,"s":번호또는-1,"th":"테마"|null,"fit":1~3,"w":"한 줄"}]}`;
  const user = JSON.stringify({ day, themes: [...new Set([...THEME_NAMES, ...themesToday])], stocks, shared });
  const res = await askJson("레이더 재료 판정", sys, user, 2500);
  led.calls++;
  if (!dry) await ghWrite(LOG, JSON.stringify(led), `레이더 AI 판정 ${day} ${now}`).catch(() => {});
  if (!res?.r?.length) { console.log("Claude 판정 없음 — 규칙 결과 유지"); return; }
  let n = 0;
  for (const r of res.r) {
    if (!list.includes(r.n)) continue;
    const arts = CAND.get(r.n.replace(/\d?우[B-C]?$/, "")) || [];
    // 12-14: 다른 종목 기사(shared)를 빌려 쓰는 건 Claude가 확신(fit 2↑)할 때만(화신정공에 오리엔트정공 거래재개 기사가 fit 1로 붙은 일)
    const it = Number.isInteger(r.a) && r.a >= 0 ? arts[r.a] : Number.isInteger(r.s) && r.s >= 0 && r.fit >= 2 ? SWEPT[r.s] : null;
    const th = typeof r.th === "string" && r.th.trim() ? r.th.trim().slice(0, 20) : null;
    const w = typeof r.w === "string" ? r.w.replace(/·/g, ", ").trim().slice(0, 40) : "";
    const fit = [1, 2, 3].includes(r.fit) ? r.fit : 1;
    if (!it) { // Claude가 '이유 기사 없음'이라 본 종목: 규칙이 붙인 기사도 이유가 아니면 떼어 냄(종목 이름만 맞는 기사 방지)
      if (cache[r.n]?.title && !cache[r.n].sw) { cache[r.n] = { t: cache[r.n].t, ai: 1 }; n++; }
      continue;
    }
    cache[r.n] = { ...(cache[r.n]?.sw ? { sw: 1 } : {}), t: now, title: it.title.slice(0, 140), link: it.link, pub: it.pub.slice(0, 16), th, ai: 1, fit, ...(w ? { w } : {}),
      ...(th && !THEME_NAMES.includes(th) ? { hub: 1 } : {}), ...(Number.isInteger(r.s) && r.s >= 0 && !(r.a >= 0) ? { via: "s" } : {}) };
    n++;
  }
  console.log(`Claude 판정: ${list.length}종목 중 ${n}개 반영 (오늘 ${led.calls}번째)`);
}
main().catch((e) => { console.log(`레이더 뉴스 실패: ${e.message}`); });
// 테마 공통 재료(12-14 사용자 "로봇은 다들 튀어오르니까 CES 기대감이 낫지 않냐"):
//  한 테마에서 여러 종목이 같이 오르는 날엔 종목 하나 기사보다 테마 전체를 움직이는 공통 재료가 카드 재료 줄로 맞음
//  → 화면과 같은 엔진(radar.js)으로 지금 카드를 만들고, 5%↑ 종목이 3개 이상인 카드마다 네이버 '"테마" 관련주'(테마당 1시간에 1번)로 오늘 기사를 모아
//    Claude가 '여러 종목을 같이 움직이는 공통 재료'가 있는지 판단. 있으면 그 한 줄+기사, 없으면 null(카드는 종목 기사 중 가장 타당한 것)
//  저장 intraday/radar-theme-날짜.json { 테마: { t, w, title, link, pub } | { t } }
function engine() {
  const ctx = { window: {}, console };
  ctx.self = ctx.window;
  for (const f of ["data/sectormap.js", "data/leaders.js", "data/leaders-auto.js", "data/themes-hist.js", "data/themes-recent.js", "data/themes-long.js", "radar.js"]) {
    const fp = path.join(ROOT, f);
    if (fs.existsSync(fp)) try { vm.runInNewContext(fs.readFileSync(fp, "utf8"), ctx); } catch (e) { console.log(`${f} 읽기 실패: ${e.message}`); }
  }
  return ctx.window;
}
async function themeJudge(day, now, src, cache, dry) {
  if (!process.env.ANTHROPIC_API_KEY) return;
  const W = engine();
  if (!W.Radar?.build) return;
  W.AUTO_TH = (await ghRead("themes-auto.json")) || {};
  const R = W.Radar.build(src, W, cache);
  const OUT = `intraday/radar-theme-${day}.json`;
  const tc = (await ghRead(OUT)) || {};
  const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  const cards = (R?.themes || []).filter((t) => t.stocks.filter((x) => !x.big && x.rate >= 5).length >= 3)
    .filter((t) => !tc[t.name] || mins(now) - mins(tc[t.name].t || "00:00") >= 60).slice(0, 4);
  if (!cards.length) return;
  const LOG = `intraday/radar-ai-${day}.json`;
  const led = (dry ? null : await ghRead(LOG)) || { calls: 0 };
  if (led.calls >= AI_MAX) return;
  const from = new Date(Date.parse(day + "T00:00:00Z") - 8 * 3600e3).toISOString().slice(0, 16);
  const pack = [];
  for (const t of cards) {
    let arts = [];
    // 12-14 사용자 "반도체 재료는 가온칩스 저게 맞아?": 테마 전체를 미는 재료는 '관련주' 기사 말고 '반도체주 강세' 같은 시황 기사에 있음 → 두 갈래로 모음
    const tn = t.name.replace(/\/.*/, "");
    // 12-14 하승훈 비교: 바이오 재료가 美 바이오시밀러 규제완화 법안 상원 통과였는데 못 잡음 → 법안·정책 기사도 한 갈래 더
    for (const q of [`"${tn}" 관련주`, `${tn}주 강세`, `${tn} 법안 정책`]) {
      try { for (const it of await news(q)) if (it.pub.slice(0, 16) >= from && !arts.some((a) => a.link === it.link)) arts.push(it); } catch (e) { console.log(`${t.name} 테마 기사 실패: ${e.message}`); }
      await sleep(250);
    }
    arts = arts.slice(0, 16);
    pack.push({ th: t.name, stocks: t.stocks.filter((x) => !x.big).slice(0, 8).map((x) => ({ n: x.name, rate: +x.rate.toFixed(1), why: cache[x.name]?.w || cache[x.name]?.title || null })),
      arts: arts.map((it, i) => ({ i, t: it.pub.slice(5, 16), title: it.title, sum: (it.desc || "").slice(0, 140) })), _arts: arts });
  }
  const mk = await (async () => { try { const r = await fetch(`https://api.github.com/repos/${REPO}/contents/market.json?ref=market-data`, { headers: { ...ghH(), accept: "application/vnd.github.raw" } }); return r.ok ? JSON.parse(await r.text()) : null; } catch { return null; } })();
  const us = mk ? { brief: (mk.usbrief?.lines || []).map((l) => String(l).replace(/\*\*/g, "")), strong: (mk.us?.sec || []).map((x) => `${x.n} ${x.pct}%`), weak: (mk.us?.wk || []).map((x) => `${x.n} ${x.pct}%`), d: mk.us?.d } : null;
  const sys = `너는 한국 주식 단타 트레이더의 장중 보조다. 테마 카드마다 여러 종목이 같이 오르고 있다. 이 테마 종목들을 '같이' 움직이는 공통 재료가 오늘 기사(arts)에 있는지 판단한다.
- 공통 재료 = 테마 전체에 기대를 주는 사실이나 행사(예: CES 앞둔 로봇 기대감, 정부 정책, 빅테크 발표, 업황 지표). 종목 하나의 개별 계약은 공통 재료가 아님.
- 법안 통과, 규제 완화, 정부 정책, 종전 협상 같은 정책·지정학 사실이 기사에 있으면 그게 가장 센 공통 재료일 때가 많음(예: 美 바이오시밀러 규제완화 법안 상원 통과 → 바이오). 먼저 확인해.
- 종목 하나의 계약·수주·공급 기사(예: 가온칩스 296억 계약, OO억 검사장비 공급)를 테마 카드 재료로 고르지 마. 그건 그 종목 재료일 뿐. 지금 대금이 큰 대장 종목들이 같이 오른 이유여야 함.
- 간밤 미장(us: 마감 요약, 강한·약한 섹터)이 그 테마를 미는 게 분명하면(예: 美 반도체지수 급등 → 국장 반도체 동반 강세) u=true로 하고 w에 그걸 써. 이때 a는 그걸 말하는 기사가 arts에 있으면 그 번호, 없으면 -1.
- arts에도 us에도 근거가 없거나 공통 재료가 약하면 지어내지 말고 a=-1, u=false, w="" ("뚜렷한 재료 없음" 같은 말을 w에 쓰지 마). 기자 추측성 '수혜 기대'만 있는 기사도, 실제로 여러 종목이 같이 오르는 오늘엔 공통 재료로 볼 수 있음(행사·발표 일정 등 사실이 있을 때).
- w: 재료 한 줄, 20자 안팎, 네 말로(기사 문장 복사 금지), 가운뎃점 쓰지 말 것.
JSON만: {"r":[{"th":"테마","a":번호또는-1,"u":true또는false,"w":"한 줄"}]}`;
  const res = await askJson("레이더 테마 공통 재료", sys, JSON.stringify({ day, us, cards: pack.map(({ _arts, ...x }) => x) }), 1500);
  led.calls++;
  if (!dry) await ghWrite(LOG, JSON.stringify(led), `레이더 AI 판정 ${day} ${now}`).catch(() => {});
  for (const p of pack) {
    const r = (res?.r || []).find((x) => x.th === p.th);
    const it = r && Number.isInteger(r.a) && r.a >= 0 ? p._arts[r.a] : null;
    let w = typeof r?.w === "string" ? r.w.replace(/·/g, ", ").trim().slice(0, 40) : "";
    if (/약함|없음|뚜렷하지|불분명|확인 안|모름/.test(w) || /\d[\d,]*억.{0,12}(계약|수주|공급)/.test(w)) w = ""; // 종목 하나 계약은 테마 재료 아님 // '공통 재료 약함' 같은 말은 재료가 아님
    tc[p.th] = it && w ? { t: now, w, title: it.title.slice(0, 140), link: it.link, pub: it.pub.slice(0, 16), ...(r.u === true ? { u: 1 } : {}) }
      : r?.u === true && w ? { t: now, w, link: "", u: 1 } : { t: now }; // 간밤 미장이 근거면 기사 링크 없이 한 줄만
  }
  console.log(`테마 공통 재료: ${pack.map((p) => `${p.th}=${tc[p.th].w || "없음"}`).join(", ")}`);
  if (!dry) await ghWrite(OUT, JSON.stringify(tc), `레이더 테마 재료 ${day} ${now}`);
}

// 그날 재료로 한 테마 묶기(12-14 사용자 "하승훈 거 보면 다 뭉뚱그려서 하나로 묶잖아, 그거 알면서 왜 그렇게 안 해?"):
//  하승훈 '오늘의 핫한 특징테마'처럼 같은 재료로 움직인 종목은 한 테마로, 테마 이유는 그날 공통 재료 한 줄. 업종식으로 잘게 쪼개지 않음
//  → 10분마다 Claude가 지금 레이더 종목 전체(등락·대금·종목 재료 한 줄·지금 카드)와 간밤 미장을 보고 다시 묶음.
//    예시는 leaders.js의 최근 하승훈 특징테마(테마 이름+이유+종목). 개별 재료 종목은 '개별 이슈'(묶지 않음)
//  저장 intraday/radar-group-날짜.json { t, groups: [{ name, w, stocks: [종목] }] } → radar.js가 사람 고정표 다음, 종목 테마 후보보다 먼저 씀
function hshExamples(W, day) {
  const days = Object.keys(W.LEADERS || {}).filter((d) => d < day).sort().slice(-4);
  const out = [];
  for (const d of days) for (const t of W.LEADERS[d].themes || []) {
    if (!t.reason || /개별/.test(t.name)) continue;
    out.push({ d, name: t.name, reason: t.reason, stocks: (t.stocks || []).map((x) => x.name).slice(0, 5) });
  }
  return out.slice(-14);
}
async function groupJudge(day, now, src, cache, dry) {
  if (!process.env.ANTHROPIC_API_KEY) return;
  const OUT = `intraday/radar-group-${day}.json`;
  const old = (dry ? null : await ghRead(OUT)) || {};
  const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  if (old.t && mins(now) - mins(old.t) < 10) return;
  const W = engine();
  if (!W.Radar?.build) return;
  W.AUTO_TH = (await ghRead("themes-auto.json")) || {};
  W.RADAR_GROUP = null; // 지난 묶음에 끌려가지 않게 원래 엔진 결과를 보여 줌
  const R = W.Radar.build(src, W, cache);
  if (!R) return;
  const LOG = `intraday/radar-ai-${day}.json`;
  const led = (dry ? null : await ghRead(LOG)) || { calls: 0 };
  if (led.calls >= AI_MAX) return;
  // 종목마다 시장에서 불려 온 테마 후보(사람 고정표·정정, 엔진 후보, 3년 이력 최근 것, 오늘 기사 테마) → Claude가 오늘 상황에 맞는 걸 고름
  const candOf = (x) => {
    const b = x.name.replace(/\d?우[B-C]?$/, ""), a = [];
    const add = (t) => { if (t && !a.includes(t)) a.push(t); };
    add(W.SECTOR_FIX?.[x.name] || W.SECTOR_FIX?.[b]); add(W.AUTO_TH?.[x.name]?.th);
    (x.c?.list || []).forEach(add);
    (W.THEME_LONG?.[b] || []).slice(-6).reverse().forEach((r) => add(r[1]));
    add(cache[x.name]?.th);
    return a.slice(0, 6);
  };
  const row = (x, card) => ({ n: x.name, rate: +(+x.rate).toFixed(1), amt: Math.round(x.amt), card, cands: candOf(x), why: cache[x.name]?.w || cache[x.name]?.title || null });
  const stocks = [];
  for (const t of [...(R.themes || []), ...(R.minor || [])]) for (const x of t.stocks) if (!x.big) stocks.push(row(x, t.name));
  for (const x of R.solo || []) stocks.push(row(x, "개별"));
  if (stocks.length < 4) return;
  const mk = await (async () => { try { const r = await fetch(`https://api.github.com/repos/${REPO}/contents/market.json?ref=market-data`, { headers: { ...ghH(), accept: "application/vnd.github.raw" } }); return r.ok ? JSON.parse(await r.text()) : null; } catch { return null; } })();
  const us = mk ? { brief: (mk.usbrief?.lines || []).map((l) => String(l).replace(/\*\*/g, "")), strong: (mk.us?.sec || []).map((x) => `${x.n} ${x.pct}%`), weak: (mk.us?.wk || []).map((x) => `${x.n} ${x.pct}%`) } : null;
  const sys = `너는 한국 주식 단타 트레이더의 장중 보조다. 지금 오르는 종목들을 '그날 재료' 기준으로 테마로 묶는다. 하승훈 '오늘의 핫한 특징테마' 방식(examples 참고):
- 같은 재료로 같이 움직인 종목은 하나의 테마로 뭉뚱그려 묶는다. 업종식으로 잘게 쪼개지 않는다(반도체 장비·반도체 설계를 따로 두지 말고 그날 같은 이유면 '반도체').
- 테마 이름은 짧게, 시장이 부르는 이름(로봇, 반도체, 양자암호/보안, 창투사, 자동차/부품 등). 지금 카드 이름(card)이 맞으면 그대로 써서 화면이 흔들리지 않게.
- 테마 이유 w는 그 테마 전체를 움직인 공통 재료 한 줄(예: "CES 2027 로봇 사업 공개 기대감 지속", "美 반도체지수 급등에 반도체주 강세"). 종목 하나의 계약 기사는 테마 이유가 아님. 근거(why, us)에 없는 사실은 지어내지 마. 모르면 w는 "".
- 자기만의 재료로 혼자 오른 종목은 묶지 말고 빼(개별 이슈). 한 테마는 2종목 이상. 액면병합·거래재개·신규상장·감자 같은 테마와 무관한 이유로 오른 종목도 개별 이슈.
- w는 지금 그 테마에서 돈(amt)이 가장 많이 몰리고 가장 많이 오른 종목들이 오른 이유와 맞아야 함. 아침 재료가 지금 대장들과 안 맞으면 지금 대장들의 공통 이유로(news: 오늘 [특징주] 제목들, themeNews: 테마별 공통 재료 후보 참고).
- 종목 하나의 계약·수주·공급 기사(예: "OO억 검사장비 공급계약")는 테마 이유가 아님.
- 한 테마 안에 돈이 몰린 흐름이 둘이면(예: 바이오에서 면역항암 임상 기대 종목들과 비만약 반등 종목들) 쪼개지 말고 한 테마로 묶어(12-14 사용자 "바이오로 돈이 들어오는지 아닌지를 알아야 하잖아"), 대금이 큰 흐름을 앞에 두고 w에 둘 다 짧게 써(예: "면역항암 임상 기대, 비만약주도 반등").
- w에 종목 이름을 쓰지 마. "OO 상한가 후 동반 강세"처럼 종목 하나를 이유로 삼지 말고, 그 테마 전체가 오른 바깥 재료(정책, 해외 소식, 업황, 행사)를 써. 그런 재료가 근거에 없으면 w는 "".
- 한 종목은 한 테마에만. 대금(amt, 억)이 큰 종목이 테마를 정하는 중심.
- 한 종목이 여러 테마에 걸리면(cands: 시장에서 그 종목을 불러 온 테마 후보들, 사람이 붙인 것 포함) 기록 순서가 아니라 오늘 시장 상황에 가장 맞는 테마로. 같은 후보를 가진 종목들이 오늘 같이 오르고 그 재료 기사가 있으면 그 테마(예: 미래에셋벤처투자 = 우주항공, 리벨리온, 창투사 후보 → 리벨리온 투자 소식에 창투사들이 같이 오르는 날이면 창투사, 스페이스X 소식에 우주주가 같이 오르는 날이면 우주항공).
- 테마 이유는 정책·법안·지정학 사실(policy: 오늘 법안 통과, 규제 완화, 종전 기대 같은 기사 제목)을 먼저 확인해. 예: 美 바이오시밀러 규제완화 법안 상원 통과 → 바이오, 미-이란·러-우 종전 기대 → '전후 재건'(철강, 건설기계, 건설 종목을 한 테마로).
- infostock(있으면): 증권정보 전문사 인포스탁의 오늘 오전장 특징주(stocks: 종목, 테마, 이유)와 오전 테마 강약(theme). 사람이 시장을 보고 쓴 정답에 가까우니 그 종목의 테마와 재료는 이것을 따르고, 같은 재료로 오른 다른 종목도 그 테마로 묶어.
- w는 30자 안팎, 네 말로, 가운뎃점 쓰지 말 것.
JSON만(설명·코드블록 없이, 개별 이슈 종목은 적지 마): {"groups":[{"name":"테마","w":"이유 한 줄","stocks":["종목",...]}]}`;
  // 12-14 하승훈 비교: '전후 재건'(종전 기대)·바이오(美 규제완화 법안) 같은 정책·지정학 재료를 못 봄 → 그날 정책·법안·종전 기사 제목도 같이 줌
  const from = new Date(Date.parse(day + "T00:00:00Z") - 8 * 3600e3).toISOString().slice(0, 16);
  const policy = [];
  for (const q of ["법안 통과 관련주", "규제 완화 수혜주", "종전 기대감 관련주", "정부 정책 수혜 강세"]) {
    try { for (const it of await news(q)) if (it.pub.slice(0, 16) >= from && !policy.some((p) => p.link === it.link)) policy.push(it); } catch (e) { console.log(`정책 기사 실패(${q}): ${e.message}`); }
    await sleep(250);
  }
  const res = await askJson("레이더 그날 재료 묶음", sys, JSON.stringify({ day, now, us, policy: policy.slice(0, 30).map((it) => `${it.pub.slice(11, 16)} ${it.title}`), examples: hshExamples(W, day), themeNews: Object.fromEntries(Object.entries((await ghRead(`intraday/radar-theme-${day}.json`)) || {}).filter(([, v]) => v.w).map(([k, v]) => [k, v.w])), infostock: IS_HINT, news: SWEPT.slice(0, 60).map((it) => `${it.pub.slice(11, 16)} ${it.title}`), stocks: stocks.sort((a, b) => b.amt - a.amt).slice(0, 70) }), 8000); // 12-14: 3,000토큰에서 JSON이 잘려 실패
  led.calls++;
  if (!dry) await ghWrite(LOG, JSON.stringify(led), `레이더 AI 판정 ${day} ${now}`).catch(() => {});
  const names = new Set(stocks.map((x) => x.n)), used = new Set();
  const groups = [];
  for (const g of res?.groups || []) {
    const name = typeof g.name === "string" ? g.name.trim().slice(0, 20) : "";
    const st = (Array.isArray(g.stocks) ? g.stocks : []).filter((n) => names.has(n) && !used.has(n));
    if (!name || /개별/.test(name) || st.length < 2) continue;
    st.forEach((n) => used.add(n));
    let w = typeof g.w === "string" ? g.w.replace(/·/g, ", ").trim().slice(0, 50) : "";
    // 12-14 사용자 "자동차에 오리엔트정공 상한가 재료가 붙었는데 이건 좀": 테마 이유에 종목 이름이 들어가면 개별 재료라 지움(그럼 테마 공통 재료 파일 쪽 한 줄이 보임)
    if ([...names].some((n) => n.length >= 2 && w.includes(n.replace(/\d?우[B-C]?$/, ""))) || /상한가 후|약함|없음|\d[\d,]*억.{0,12}(계약|수주|공급)/.test(w)) w = "";
    groups.push({ name, w, stocks: st });
  }
  if (!groups.length) console.log("그날 재료 묶음: 결과 없음 — 엔진 결과 유지");
  else console.log(`그날 재료 묶음: ${groups.map((g) => `${g.name}(${g.stocks.length}) ${g.w}`).join(" / ")}`);
  // 묶음 다음 카드 검사(12-15): 묶음 결과로 화면 카드를 다시 만들고, 카드마다 종목의 오늘 재료가 카드 재료와 맞는지 Claude가 한 번 더 봄
  let out = {};
  try { out = await cardCheck(day, now, src, cache, W, groups, led, dry); } catch (e) { console.log(`카드 검사 실패(묶음만 씀): ${e.message}`); }
  for (const g of groups) g.stocks = g.stocks.filter((n) => !(n in out) || out[n] === g.name);
  for (const [n, to] of Object.entries(out)) { const g = to && groups.find((x) => x.name === to); if (g && !g.stocks.includes(n)) g.stocks.push(n); }
  const keep = groups.filter((g) => g.stocks.length >= 2);
  if (!keep.length && !Object.keys(out).length) return;
  if (!dry) await ghWrite(OUT, JSON.stringify({ t: now, groups: keep, ...(Object.keys(out).length ? { out } : {}) }), `레이더 재료 묶음 ${day} ${now}`);
}

// 카드 검사(12-15 독자 지적: 매드업(재료 없음)이 로봇 카드 맨 위, RFHIC(통신장비)가 AI 소프트웨어 카드에. 사용자 "이러면 내가 장중 계속 봐야돼잖아",
//  "테마분류는 시장따라 가야된다고, 니가 시장을 봐야돼"):
//  화면과 같은 엔진으로 지금 카드를 만들고, 카드마다 '이 종목이 오늘 이 카드 재료로 움직이나'를 Claude가 검사.
//  근거 = 종목의 오늘 기사 재료(why), 시장이 최근 그 종목을 산 테마(mkt), 같은 카드 동료들의 재료, 카드 공통 재료(w)
//  안 맞으면 맞는 다른 카드(to) 또는 개별(null). 결과는 radar-group 파일 out에 → radar.js가 다른 모든 후보보다 먼저 씀
async function cardCheck(day, now, src, cache, W, groups, led, dry) {
  if (led.calls >= AI_MAX) return {};
  W.RADAR_GROUP = { groups };
  const R = W.Radar.build(src, W, cache);
  if (!R) return {};
  const tc = (await ghRead(`intraday/radar-theme-${day}.json`)) || {};
  const D = W.Radar.dict(W, day);
  const cards = (R.themes || []).filter((t) => t.stocks.filter((x) => !x.big).length >= 2).slice(0, 8).map((t) => ({
    th: t.name, w: groups.find((g) => g.name === t.name)?.w || tc[t.name]?.w || "",
    stocks: t.stocks.filter((x) => !x.big).slice(0, 10).map((x) => ({ n: x.name, rate: +(+x.rate).toFixed(1), amt: Math.round(x.amt),
      why: cache[x.name]?.w || cache[x.name]?.title || null, mkt: [...(W.Radar.cands(x.name, D, cache).mk || [])].slice(0, 5) })),
  }));
  if (!cards.length) return {};
  const sys = `너는 한국 주식 단타 트레이더의 장중 검수자다. 실시간 테마 카드에 잘못 들어간 종목을 골라낸다. 독자가 보고 "이 종목이 왜 이 테마냐"고 지적하는 실수를 막는 게 목적.
판단 기준은 업종이나 본업이 아니라 '오늘 시장이 그 종목을 무슨 재료로 사고 있나'다(현대차가 로봇 재료로 오르면 로봇이 맞음).
종목마다 근거:
- why: 오늘 그 종목이 오른 이유 기사(없으면 null)
- mkt: 시장이 최근 그 종목을 실제로 사고판 테마들(특징테마·장마감 기록)
- 카드 w(카드 공통 재료)와 같은 카드 다른 종목들의 why
빼야 하는 경우(out에 넣음):
1. why가 카드 재료와 다른 재료를 말함(예: 로봇 카드인데 why가 실적·계약·유증·액면병합 등 자기만의 다른 이유).
2. why가 null이고 mkt에도 카드 테마가 없음(옛 기록 곁가지로 끌려온 것).
3. why가 null이고 mkt에 카드 테마가 있어도, 그 종목 성격상 오늘 카드 재료(w)와 이어지지 않는 게 분명함.
옮길 곳: 다른 카드 테마가 그 종목 why나 mkt와 확실히 맞으면 to에 그 카드 이름(cards의 th 그대로), 아니면 to=null(개별 이슈).
근거(why, mkt)로 카드 재료와 이어지는 게 보이지 않으면 뺀다(애매하면 개별). 이어지면 그대로 둔다.
JSON만: {"out":[{"n":"종목","to":"카드 이름"|null,"r":"이유 10자 안팎"}]}`;
  const res = await askJson("레이더 카드 검사", sys, JSON.stringify({ day, now, cards }), 1500);
  led.calls++;
  if (!dry) await ghWrite(`intraday/radar-ai-${day}.json`, JSON.stringify(led), `레이더 AI 판정 ${day} ${now}`).catch(() => {});
  const names = new Set(cards.flatMap((c) => c.stocks.map((x) => x.n))), ths = new Set(cards.map((c) => c.th)), out = {};
  for (const o of res?.out || []) {
    if (!names.has(o?.n)) continue;
    const to = typeof o.to === "string" && ths.has(o.to) ? o.to : null;
    if (to && cards.find((c) => c.th === to)?.stocks.some((x) => x.n === o.n)) continue; // 지금 그 카드면 그대로
    out[o.n] = to;
  }
  console.log(`카드 검사: ${Object.keys(out).length ? Object.entries(out).map(([n, t]) => `${n}→${t || "개별"}`).join(", ") : "뺄 종목 없음"}`);
  return out;
}

export const __test = { judge, groupJudge, engine, CAND, setSwept: (a) => { SWEPT = a; } }; // 시험용

// 인포스탁 오전장 특징주(12-15 사용자 "키움증권 오전장 특징주 나오잖아", "그게 키가 될 듯, 그 시간대 확인해서 바로 재분류")
//  인포스탁데일리 '[MMDD시황레이더]'(보통 11:20~11:45) + '[테마시황]'(10:50쯤)을 10:40~15:40에 5분마다 RSS로 확인(tools/infostock.mjs)
//  새 글이 뜨면: 오른 종목마다 테마·재료 한 줄을 Claude가 우리 말로 정해 레이더 뉴스(cache)에 '정답'으로 넣음
//   → { is:1, fix:1, ai:1, fit:3 } 이라 규칙·Claude 재판정이 덮지 않고, radar.js는 사람 고정표(SECTOR_FIX) 종목만 빼고 이 테마로 먼저 잠금(사람 기록이 늘 우선)
//   테마시황 요약과 종목 정답은 그날 재료 묶음(groupJudge)에 infostock으로 넘겨 같은 재료 종목도 같이 묶이게
//  저장 intraday/radar-is-날짜.json { t, radar:{link,pub}, theme:{link,pub,w}, stocks:{ 종목: {code, th, w, dir} } }(원문 문장 저장 X)
let IS_HINT = null;
async function infostock(day, now, src, cache, dry) {
  if (DAY) return;
  const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  const OUT = `intraday/radar-is-${day}.json`;
  const st = (await ghRead(OUT)) || { stocks: {} };
  const apply = () => {
    for (const [n, x] of Object.entries(st.stocks || {})) {
      if (x.dir < 0) continue;
      cache[n] = { t: x.t || now, title: `[인포스탁 오전장 특징주] ${n}`, link: st.radar?.link, pub: (st.radar?.pub || "").replace(" ", "T"), ...(x.th ? { th: x.th } : {}), ai: 1, fit: 3, ...(x.w ? { w: x.w } : {}), is: 1, fix: 1 };
    }
    const ss = Object.entries(st.stocks || {}).filter(([, x]) => x.dir >= 0).map(([n, x]) => ({ n, th: x.th || null, w: x.w || "" }));
    IS_HINT = ss.length || st.theme?.w ? { theme: st.theme?.w || null, stocks: ss } : null;
  };
  apply();
  if (mins(now) < mins("10:40") || mins(now) > mins("15:40")) return;
  if (st.radar && st.theme) return; // 둘 다 받음
  if (st.t && mins(now) - mins(st.t) < 5) return;
  const { radar, theme } = await todayList(day);
  st.t = now;
  const newRadar = !st.radar && radar[0], newTheme = !st.theme && theme[0];
  if (!newRadar && !newTheme) { if (!dry) await ghWrite(OUT, JSON.stringify(st), `인포스탁 확인 ${day} ${now}`).catch(() => {}); console.log("인포스탁: 새 글 없음"); return; }
  // 오늘 장중 자료의 코드→이름(레이더와 같은 이름으로 넣기)
  const byCode = new Map();
  for (const sn of src.snaps || []) for (const k of ["s", "up", "nws", "view"]) for (const r of sn[k] || []) if (r[0] && r[1]) byCode.set(String(r[0]).replace(/^A/, ""), { n: r[1], rate: r[2], amt: r[3] });
  let rows = [], themeTxt = "";
  if (newRadar) rows = parseRadar(await articleText(newRadar.link)).map((x) => ({ ...x, n: byCode.get(x.code)?.n || x.n, rate: byCode.get(x.code)?.rate ?? null }));
  if (newTheme) themeTxt = (await articleText(newTheme.link)).replace(/^\[[^\]]*\]\s*/, "").slice(0, 900);
  console.log(`인포스탁: ${newRadar ? `시황레이더 ${newRadar.pub} ${rows.length}종목(${rows.map((x) => `${x.n}${x.dir < 0 ? "↓" : ""}`).join(", ")})` : ""} ${newTheme ? `테마시황 ${newTheme.pub}` : ""}`);
  let res = null;
  if (process.env.ANTHROPIC_API_KEY) {
    const LOG = `intraday/radar-ai-${day}.json`;
    const led = (dry ? null : await ghRead(LOG)) || { calls: 0 };
    if (led.calls < AI_MAX) {
      const themesToday = [...new Set(Object.values(cache).map((v) => v?.th).filter(Boolean))];
      const sys = `너는 한국 주식 단타 트레이더의 장중 보조다. 증권정보 전문사 인포스탁의 오늘 오전장 특징주(stocks: 종목, 이유 제목, 본문 앞부분)와 오전 테마 시황(themeTxt)을 읽고 정리한다.
- 종목마다 th: 지금 시장이 그 재료로 그 종목을 사고파는 테마 이름(업종 말고 재료 기준, 짧게). 가능하면 themes 목록 이름을 그대로, 목록에 없으면 시장이 부르는 이름. 테마와 무관한 개별 이유(실적 전망, 목표가, 거래재개 등)면 null.
- 종목마다 w: 오르는(내리는) 이유 한 줄, 20자 안팎, 네 말로 줄여 쓰기(기사 문장 복사 금지), 가운뎃점 쓰지 말 것, 사실만.
- theme: themeTxt가 있으면 오전 테마 강약 한 줄, 40자 안팎, 네 말로(예: "AI 챗봇 로봇 강세, 반도체 전력 약세"). 없으면 "".
JSON만: {"r":[{"n":"종목","th":"테마"|null,"w":"한 줄"}],"theme":""}`;
      res = await askJson("인포스탁 오전장 특징주", sys, JSON.stringify({ day, themes: [...new Set([...THEME_NAMES, ...themesToday])], stocks: rows.map((x) => ({ n: x.n, rate: x.rate, why: x.why, body: x.body.slice(0, 300) })), themeTxt }), 2000);
      led.calls++;
      if (!dry) await ghWrite(LOG, JSON.stringify(led), `레이더 AI 판정 ${day} ${now}`).catch(() => {});
    }
  }
  if (newRadar) {
    st.radar = { link: newRadar.link, pub: newRadar.pub };
    for (const x of rows) {
      const r = (res?.r || []).find((y) => y.n === x.n) || {};
      const th = typeof r.th === "string" && r.th.trim() ? r.th.trim().slice(0, 20) : x.dir >= 0 ? kwTheme(x.why) : null;
      const w = typeof r.w === "string" ? r.w.replace(/·/g, ", ").trim().slice(0, 40) : "";
      st.stocks[x.n] = { code: x.code, dir: x.dir, t: now, ...(th ? { th } : {}), ...(w ? { w } : {}) };
    }
  }
  if (newTheme) st.theme = { link: newTheme.link, pub: newTheme.pub, w: typeof res?.theme === "string" ? res.theme.replace(/·/g, ", ").trim().slice(0, 60) : "" };
  apply();
  console.log(`인포스탁 반영: ${Object.entries(st.stocks).map(([n, x]) => `${n}=${x.th || "-"}(${x.w || ""})`).join(" / ")}${st.theme?.w ? ` · 테마시황 ${st.theme.w}` : ""}`);
  if (!dry) await ghWrite(OUT, JSON.stringify(st), `인포스탁 오전장 특징주 ${day} ${now}`);
}
