// 시험 공용 도구 (node:test 전용, 외부 패키지 없음)
//  - 브라우저 파일(app.js·race-page.js 등)은 즉시 실행 함수 안에 규칙이 있어 그대로 import 할 수 없음
//    → 소스에서 이름으로 선언 한 개(const NAME = …; / function NAME(…) {…})를 잘라 와서 따로 돌림(운영 코드는 손대지 않음)
//  - window 에 붙는 파일(strength.js·data/*.js)은 vm 으로 돌려 window 를 돌려받음
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

// 소스에서 선언 하나의 끝(깊이 0의 ; 또는 함수 본문 끝 })까지 잘라냄. 문자열·템플릿·주석은 건너뜀
export function extract(src, name) {
  const re = new RegExp(`(?:^|[\\s;{}])((?:const|let|var)\\s+${name}\\s*=|function\\s+${name}\\s*\\()`, "m");
  const m = re.exec(src);
  if (!m) throw new Error(`선언을 못 찾음: ${name}`);
  const start = m.index + m[0].indexOf(m[1]);
  const isFn = m[1].startsWith("function");
  let depth = 0, i = start, seenBody = false;
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "/") { i = src.indexOf("\n", i); if (i < 0) i = src.length; continue; }
    if (c === "/" && src[i + 1] === "*") { i = src.indexOf("*/", i + 2) + 1; continue; }
    if (c === '"' || c === "'" || c === "`") { i = skipStr(src, i); continue; }
    if (c === "/" && /[=(,:!&|?{};\[]\s*$/.test(src.slice(Math.max(0, i - 20), i))) { i = skipRe(src, i); continue; }
    if ("([{".includes(c)) { depth++; if (c === "{") seenBody = true; }
    else if (")]}".includes(c)) { depth--; if (isFn && depth === 0 && c === "}" && seenBody) return src.slice(start, i + 1); }
    else if (!isFn && depth === 0 && (c === ";" || c === "\n" && /^\s*(const|let|function|\/\/|$)/.test(src.slice(i + 1, i + 40)) && balancedTail(src.slice(start, i)))) return src.slice(start, i + (c === ";" ? 1 : 0));
  }
  return src.slice(start);
}
const balancedTail = (s) => !/[=,(]\s*$/.test(s.trimEnd());
function skipStr(s, i) {
  const q = s[i];
  for (i++; i < s.length; i++) {
    if (s[i] === "\\") { i++; continue; }
    if (q === "`" && s[i] === "$" && s[i + 1] === "{") { let d = 1; i += 2; for (; i < s.length && d; i++) { if (s[i] === "{") d++; else if (s[i] === "}") d--; else if ("'\"`".includes(s[i])) i = skipStr(s, i); } i--; continue; }
    if (s[i] === q) return i;
  }
  return i;
}
function skipRe(s, i) {
  let cls = false;
  for (i++; i < s.length; i++) {
    if (s[i] === "\\") { i++; continue; }
    if (s[i] === "[") cls = true; else if (s[i] === "]") cls = false;
    else if (s[i] === "/" && !cls) { while (/[a-z]/i.test(s[i + 1] || "")) i++; return i; }
    else if (s[i] === "\n") return i;
  }
  return i;
}

// 선언 여러 개를 잘라 한곳에서 돌리고 names 를 객체로 돌려줌. ctx = 그 선언들이 쓰는 바깥 값
export function pickFns(file, names, ctx = {}) {
  const src = read(file);
  const code = names.map((n) => extract(src, n)).join("\n");
  const keys = Object.keys(ctx);
  return new Function(...keys, `${code}\nreturn { ${names.join(", ")} };`)(...keys.map((k) => ctx[k]));
}

// window 에 붙이는 파일 실행
export function loadWin(file, win = {}) {
  vm.runInNewContext(read(file), { window: win, self: win, globalThis: win, console });
  return win;
}

// 한국 시각 문자열 → ms ("2026-12-21T09:00" 은 KST)
export const kst = (s) => Date.parse(`${s.length === 10 ? s + "T00:00" : s}:00+09:00`);
