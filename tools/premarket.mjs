/* 장전뉴스 원문(기사 제목 + 링크 목록) → data/premarket.js 하루치 블록 초안
 *
 *   node tools/premarket.mjs 원문.txt 2026-12-02           ← 블록을 화면에 출력
 *   node tools/premarket.mjs 원문.txt 2026-12-02 --write   ← data/premarket.js 맨 위에 바로 넣기
 *
 * 원문 규칙: 제목 줄 + URL 줄 (URL 다음 줄에 제목이 와도 됨). "언론사 · 06:52" 줄과 기사 본문 문단은 버립니다.
 * 같은 주소는 한 번만 넣습니다. theme은 모두 "미분류"로 나오니, 뉴스마다 테마·섹터를 붙여 주세요(Claude가 함).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [file, date, flag] = process.argv.slice(2);
if (!file || !/^\d{4}-\d{2}-\d{2}$/.test(date || "")) {
  console.error("사용법: node tools/premarket.mjs 원문.txt YYYY-MM-DD [--write]");
  process.exit(1);
}
const decode = (s) => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;|&#34;/g, '"');
const lines = decode(fs.readFileSync(file, "utf8")).replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean);
const URL_RE = /^https?:\/\/\S+$/i;
const isMeta = (l) => /·\s*\d{1,2}:\d{2}$/.test(l) || l.length > 140; // "언론사 · 시간" 또는 본문 문단
const fixTitle = (t) => t.replace(/^(단독|이슈 분석|속보|종합)\]/, "[$1]");
const cleanUrl = (l) => {
  try { const u = new URL(l); [...u.searchParams.keys()].filter((k) => k.startsWith("utm_")).forEach((k) => u.searchParams.delete(k)); return u.toString(); } catch { return l; }
};

const news = [];
let title = null;
for (let i = 0; i < lines.length; i++) {
  const l = lines[i];
  if (URL_RE.test(l)) {
    let t = title;
    if (!t && lines[i + 1] && !URL_RE.test(lines[i + 1]) && !isMeta(lines[i + 1])) t = lines[++i]; // 주소 다음 줄이 제목
    const url = cleanUrl(l);
    if (!news.some((n) => n.url === url)) news.push({ theme: "미분류", title: fixTitle(t || ""), url });
    title = null;
  } else if (!isMeta(l) && !/^✅/.test(l)) {
    title = l; // URL 바로 앞 줄이 제목
  }
}
// 제목이 같은 기사(다른 주소)는 하나만
const seen = new Set();
const out = news.filter((n) => { const k = n.title.replace(/\s+/g, ""); if (k && seen.has(k)) return false; seen.add(k); return true; });

const q = (s) => JSON.stringify(s);
const block = `  ${q(date)}: {
    news: [
${out.map((n) => `      { theme: ${q(n.theme)}, title: ${q(n.title)}, url: ${q(n.url)} },`).join("\n")}
    ],
  },
`;

if (flag === "--write") {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const target = path.join(root, "data/premarket.js");
  let src = fs.readFileSync(target, "utf8");
  if (src.includes(`${q(date)}:`)) { console.error(`! ${date} 블록이 이미 있습니다. 직접 고쳐주세요.`); process.exit(1); }
  src = src.replace("window.PREMARKET = {\n", `window.PREMARKET = {\n${block}`);
  fs.writeFileSync(target, src);
  console.log(`✓ data/premarket.js 에 ${date} 추가 (뉴스 ${out.length}건)`);
} else {
  process.stdout.write(block);
  console.error(`뉴스 ${out.length}건 (중복 ${lines.filter((l) => URL_RE.test(l)).length - out.length}건 제외)`);
}
