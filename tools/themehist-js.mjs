// movers-data themes-hist.json(근거 기사 포함) → data/themes-hist.js(종목→[대표, 보조…]만, 사이트용)
// 사용법: node tools/themehist-js.mjs themes-hist.json
import fs from "node:fs";
const src = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const ETF = /^(KODEX|TIGER|ACE|RISE|SOL|PLUS|HANARO|KIWOOM|KOSEF|ARIRANG|TIMEFOLIO|TIME|1Q|BNK|WON|KCGI|UNICORN|TRUSTON|FOCUS|VITA|HK|마이다스|에셋플러스|파워|히어로즈)\b|ETN|레버리지|인버스|스팩/;
// 이름이 '…지주'로 끝나면 지주사(하림지주 등)
for (const [n, v] of Object.entries(src)) if (/지주$/.test(n) && v) { if (v.th && v.th !== "지주사") v.sub = [v.th, ...(v.sub || [])].slice(0, 3); v.th = "지주사"; }
const rows = Object.entries(src).filter(([n, v]) => v && v.th && !ETF.test(n)).sort(([a], [b]) => a.localeCompare(b, "ko"));
const body = rows.map(([n, v]) => `  ${JSON.stringify(n)}: ${JSON.stringify(v.sub?.length ? [v.th, ...v.sub] : v.th)},`).join("\n");
fs.writeFileSync(new URL("../data/themes-hist.js", import.meta.url), `/* ============================================================
 * 과거 전체 종목 → 테마 표 (자동, ${new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)} 기준 ${rows.length}종목)
 * ------------------------------------------------------------
 * 노트북 키움 일봉(2021-10~)에서 급등·대금 상위였던 종목을 뽑고, 네이버 뉴스 [특징주] 제목으로 테마를 붙임 (tools/themehist.mjs)
 *   형식: "종목": "대표 테마"  또는  "종목": ["대표 테마", "보조 테마", …]  (대표 = 최근 1년 기사 기준)
 * 화면 우선순위: 사람 정정(SECTOR_FIX) > 최근 30일 장마감 기록 > 이 표 > 업종 표(SECTOR_MAP) > 오늘 뉴스 자동
 * 틀린 건 여기서 고치지 말고 data/sectormap.js 의 SECTOR_FIX 에 한 줄 넣기 (다시 돌리면 이 파일은 덮어씀)
 * ============================================================ */
window.THEME_HIST = {
${body}
};
`);
console.log(`${rows.length}종목 저장`);
