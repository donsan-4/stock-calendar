// 테마사전(data/themedict.js)에서 재료가 비어 있는 종목의 기사 후보 받기 (12-23 사용자 "재료칸도 붙여줘")
// 종목마다 네이버 뉴스 "종목명 특징주"를 관련도순으로 한 번만 검색 → 종목 이름이 든 제목·링크·날짜만 movers-data themedict-news.json 에 모음(본문 X)
// 고르기는 사람이 확인하면서 따로 함. 화면은 이 파일을 읽지 않음
// 네이버 검색은 실시간 재료 엔진과 한도를 같이 씀 → 장 끝난 뒤(20시 이후)에만 돌리고, 한 번에 최대 NAVER_MAX_CALLS(기본 600)회, 429가 오면 바로 멈추고 그때까지 저장
// 사용법: node tools/themedict-news.mjs [시험용 종목,종목]   (kis.yml mode=themedict)
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { mdJson, mdWrite } from "./md.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), OUT = "themedict-news.json", UA = "donsan-themedict";
const own = !!(process.env.NAVER_CLIENT_ID2 && process.env.NAVER_CLIENT_SECRET2);
const ID = own ? process.env.NAVER_CLIENT_ID2 : process.env.NAVER_CLIENT_ID, SECRET = own ? process.env.NAVER_CLIENT_SECRET2 : process.env.NAVER_CLIENT_SECRET;
const MAX = +(process.env.NAVER_MAX_CALLS || 600);
const strip = (s) => String(s || "").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const day = (s) => new Date(Date.parse(s) + 9 * 3600e3).toISOString().slice(0, 10);

const w = {};
vm.runInNewContext(fs.readFileSync(path.join(ROOT, "data/themedict.js"), "utf8"), { window: w });
const names = new Set(w.THEME_DICT.flatMap((t) => t.b.flatMap(([, ss]) => ss.map((s) => s.split("=")[0].replace(/\*$/, "")))));
const test = (process.argv[2] || "").split(",").filter(Boolean);
const out = (await mdJson(OUT, UA)) || {};
const want = test.length ? test : [...names].filter((n) => !w.THEME_STOCK[n]?.m && !out[n]);
if (!ID || !SECRET) { console.log("NAVER 키 없음"); process.exit(0); }
console.log(`${own ? "별도 키" : "공용 키"} · 대상 ${want.length}종목 · 상한 ${MAX}회`);
let calls = 0;
for (const n of want) {
  if (calls >= MAX) { console.log("상한 도달"); break; }
  calls++;
  const r = await fetch(`https://naverapihub.apigw.ntruss.com/search/v1/news?query=${encodeURIComponent(`${n} 특징주`)}&display=100&start=1&sort=sim&format=json`, { headers: { "X-NCP-APIGW-API-KEY-ID": ID, "X-NCP-APIGW-API-KEY": SECRET }, signal: AbortSignal.timeout(20000) }).catch(() => null);
  if (r?.status === 429) { console.log(`한도 초과(429), ${n}에서 멈춤`); break; }
  if (!r?.ok) { console.log(`${n} 실패 ${r?.status ?? "연결 안 됨"}`); continue; }
  const items = ((await r.json()).items || []).map((x) => [day(x.pubDate), strip(x.title), x.originallink || x.link]).filter((x) => x[1].includes(n) && x[0] >= "2025-01");
  out[n] = items.sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 40);
  await new Promise((s) => setTimeout(s, 150));
}
// 고를 때 보려고 실행 기록에도 남김(제목·링크·날짜뿐)
for (const [n, x] of Object.entries(out)) if (x.length) console.log(`TD\t${JSON.stringify([n, x])}`);
await mdWrite(OUT, JSON.stringify(out), `테마사전 기사 후보 ${Object.keys(out).length}종목`, UA);
console.log(`끝: 검색 ${calls}회, 기사 있는 종목 ${Object.values(out).filter((x) => x.length).length}/${Object.keys(out).length}`);
