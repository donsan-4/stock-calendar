/* 장전뉴스 원문(스레드 글 형식) → data/premarket.js 하루치 블록 초안
 *
 *   node tools/premarket.mjs 원문.txt 2026-12-01      ← 블록을 화면에 출력
 *   node tools/premarket.mjs 원문.txt 2026-12-01 --write   ← data/premarket.js 맨 위에 바로 넣기
 *
 * 원문 규칙
 *   ✅ 헤드라인                → 이슈 (다음 "테마 : 종목, …" 줄까지 여러 줄 가능)
 *   테마 : 종목, 종목, …       → 관련주 (줄이 바뀌어도 이어서 읽음, 앞 테마 뒤에 오면 하위 묶음)
 *   제목 줄 + URL 줄           → 뉴스 (URL 다음 줄에 제목이 와도 됨, 기사 본문 문단은 버림)
 * 결과는 초안입니다. 오타·중복은 사람이(또는 Claude가) 한 번 확인하세요.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [file, date, flag] = process.argv.slice(2);
if (!file || !/^\d{4}-\d{2}-\d{2}$/.test(date || "")) {
  console.error("사용법: node tools/premarket.mjs 원문.txt YYYY-MM-DD [--write]");
  process.exit(1);
}
const lines = fs.readFileSync(file, "utf8").replace(/\r/g, "").split("\n").map((l) => l.trim());

const URL_RE = /^https?:\/\/\S+$/i;
const THEME_RE = /^([^:：]{1,20}?)\s*[:：]\s*(.*)$/;
const splitStocks = (s) => s.split(/[,，]/).map((x) => x.trim()).filter(Boolean);
const decode = (s) => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;|&#34;/g, '"');

const themes = [];
const news = [];
let pendingIssues = [];
let cur = null; // 지금 읽는 테마(또는 하위 묶음)
let inNews = false;
let lastText = null; // 뉴스 제목 후보

for (let i = 0; i < lines.length; i++) {
  const l = decode(lines[i]);
  if (!l) { continue; }
  if (/^✅/.test(l)) { pendingIssues.push(l.replace(/^✅\s*/, "")); cur = null; continue; }
  if (URL_RE.test(l)) {
    inNews = true; cur = null;
    let title = lastText;
    if (!title) { // URL 다음 줄이 제목인 경우
      const nx = lines.slice(i + 1).find(Boolean);
      if (nx && !URL_RE.test(nx)) { title = decode(nx); i = lines.indexOf(nx, i + 1); }
    }
    let url = l;
    try { const u = new URL(l); [...u.searchParams.keys()].filter((k) => k.startsWith("utm_")).forEach((k) => u.searchParams.delete(k)); url = u.toString(); } catch {}
    if (!news.some((n) => n.url === url)) news.push({ title: title || "", url });
    lastText = null;
    continue;
  }
  const m = !inNews && l.match(THEME_RE);
  if (m && !/https?$/i.test(m[1])) {
    const name = m[1].trim();
    if (pendingIssues.length || !themes.length) {
      cur = { name, issues: pendingIssues, stocks: splitStocks(m[2]) };
      themes.push(cur); pendingIssues = [];
    } else {
      const parent = themes[themes.length - 1];
      cur = { name, stocks: splitStocks(m[2]) };
      (parent.subs ||= []).push(cur);
    }
    continue;
  }
  if (cur && !inNews && /[,，]/.test(l)) { cur.stocks.push(...splitStocks(l)); continue; }
  if (pendingIssues.length && !cur && !inNews) { pendingIssues.push(l); continue; } // ✅ 없는 두 번째 헤드라인
  // 뉴스 제목 후보 (제목 다음에 오는 "언론사 · 시간" 줄이나 본문 문단은 무시)
  if (lastText && (/·\s*\d{1,2}:\d{2}$/.test(l) || l.length > 120)) continue;
  inNews = inNews || !!themes.length;
  lastText = l.length <= 120 ? l : lastText;
}
// 테마 안 중복 종목 제거
for (const t of themes) {
  t.stocks = [...new Set(t.stocks)];
  t.subs?.forEach((u) => { u.stocks = [...new Set(u.stocks)]; });
}

const q = (s) => JSON.stringify(s);
const block = `  ${q(date)}: {
    themes: [
${themes.map((t) => `      {
        name: ${q(t.name)},
        issues: [${t.issues.map(q).join(", ")}],
        stocks: [${t.stocks.map(q).join(", ")}],${t.subs ? `
        subs: [
${t.subs.map((u) => `          { name: ${q(u.name)}, stocks: [${u.stocks.map(q).join(", ")}] },`).join("\n")}
        ],` : ""}
      },`).join("\n")}
    ],
    news: [
${news.map((n) => `      { title: ${q(n.title)}, url: ${q(n.url)} },`).join("\n")}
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
  console.log(`✓ data/premarket.js 에 ${date} 추가 (테마 ${themes.length}개, 뉴스 ${news.length}건)`);
} else {
  process.stdout.write(block);
  console.error(`테마 ${themes.length}개, 뉴스 ${news.length}건`);
}
