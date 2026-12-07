// 1분 시황 렌더러: 대본(JSON) 한 장 → 카드뉴스(01.webp~) + 1분 영상(video.mp4) + poster.webp
// 사용: node tools/brief/render.mjs <대본.json> <market.json> <출력폴더> [--preview] [--no-video] [--no-reels]
// 12-07: 인스타 릴스·틱톡용 세로판 reels.mp4(1080×1920) + reels-cover.jpg 도 같이 만듦(사장님이 직접 올림). 사이트 영상은 같은 프레임에서 카드 부분만 잘라 씀
// 대본 형식은 tools/brief/README.md 참고. 장면 디자인 = 12-05 리포트형 v2(밝은 #fafaf8, Pretendard)
import fs from "node:fs"; import path from "node:path"; import { spawn, execFileSync } from "node:child_process"; import { createRequire } from "node:module"; import { sfxWav, sfxEvents } from "./sfx.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const [scriptPath, marketPath, outDir] = process.argv.slice(2);
const PREVIEW = process.argv.includes("--preview"), NOVIDEO = process.argv.includes("--no-video"), REELS = !process.argv.includes("--no-reels");
if (!scriptPath || !marketPath || !outDir) { console.error("사용: render.mjs 대본.json market.json 출력폴더"); process.exit(1); }
const SC = JSON.parse(fs.readFileSync(scriptPath, "utf8"));
const MK = JSON.parse(fs.readFileSync(marketPath, "utf8"));
const ALL = [...(MK.items || []), ...(MK.extra || [])], G = (id) => ALL.find((x) => x.id === id);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const FD = path.dirname(require.resolve("pretendard/package.json")) + "/dist/web/static/woff2/Pretendard-";
const LOGO = `file://${ROOT}/icons/icon-192.png`;
fs.mkdirSync(outDir, { recursive: true });

// ── 글 속 표시: [[노란 형광펜]] [[-파란 형광펜]] ~~빨간 취소선~~ **굵게(진하게)** 줄바꿈 \n
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
let beat = 0; const nextT = () => +(0.7 + 0.5 * beat++).toFixed(2);
const md = (s) => esc(s)
  .replace(/\[\[(-?)(.+?)\]\]/g, (_, b, t) => `<span class="hl${b ? " b" : ""}" data-b="mark" data-t="${nextT()}">${t}</span>`)
  .replace(/~~(.+?)~~/g, (_, t) => `<span class="sk" data-b="strike" data-t="${nextT()}">${t}</span>`)
  .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br>");
const arrow = (dn) => `<svg viewBox="0 0 40 40"><path d="${dn ? "M20 6v26M9 22l11 11 11-11" : "M20 34V8M9 18L20 7l11 11"}"/></svg>`;
const isDn = (v) => /^\s*-/.test(String(v)) || /하락|↓/.test(String(v));
const abs = (v) => String(v).replace(/^\s*[+-]/, "");
const signed = (v) => /^\s*[+-]\d/.test(String(v)) || /상승|하락|↑|↓/.test(String(v));
const num = (x) => { const m = String(x).replace(/,/g, "").match(/-?\d+(\.\d+)?/); return m ? +m[0] : NaN; };
const fromTo = (v) => { const m = String(v).match(/^(.+?)\s*(?:→|->)\s*(.+)$/); if (!m) return null; const a = num(m[1]), b = num(m[2]); return { a: m[1].trim(), b: m[2].trim(), dn: b < a }; };
const fmt = (v, d) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (it) => it.chg / (it.price - it.chg) * 100;

// ── 손으로 그린 듯한 주석(12-08 사용자 "강의 듣는 느낌, 밑줄·동그라미·형광펜"): 빨간 펜 동그라미·밑줄. 장면마다 조금씩 다른 모양
// 모양은 화면에서 실제 크기를 잰 뒤 브라우저가 그림(가로세로 비율이 달라도 펜 굵기가 똑같게). data-s = 모양 씨앗
let annSeed = 0; const circleSvg = () => `<svg class="ann o" data-s="${++annSeed}"><path pathLength="1"/></svg>`, ulineSvg = () => `<svg class="ann u" data-s="${++annSeed}"><path pathLength="1"/></svg>`;
// 장면 안 등락률 알약 중 가장 크게 움직인 하나만 동그라미(다 치면 강조가 아님)
const circleBiggest = (h) => { let best = null, bv = -1; for (const m of h.matchAll(/<div class="pill (?:dn|up)" data-b="pop" data-t="([\d.]+)">(?:<i[^>]*>.*?<\/i>)?([\d.,]+)(%|bp)/g)) { const v = +m[2].replace(/,/g, "") * (m[3] === "bp" ? .1 : 1); if (v > bv) { bv = v; best = m; } }
  if (!best) return h; const i = best.index, end = h.indexOf("</div>", i); return h.slice(0, i) + best[0].replace('data-b="pop"', 'data-b="circle"') + h.slice(i + best[0].length, end) + circleSvg() + h.slice(end); };

// ── 블록 종류 (장면 안에서 위→아래 순서대로)
const B = {
  tag: (t) => `<div class="tagrow"><span class="chip tag" data-b="pop" data-t="${nextT()}">${esc(t)}</span></div>`,
  sub: (t) => { const f = nextT(); return `<p class="sub" data-b="cue" data-t="${f}">${md(t)}</p>`; },
  cap: (t) => { const f = nextT(); return `<p class="cap" data-b="cue" data-t="${f}">${md(t)}</p>`; },
  more: (t) => `<p class="more">${md(t)}</p>`, // 카드에만 보이는 설명 한 줄(영상에선 숨김)
  quote: (t) => { const f = nextT(); return `<div class="quote" data-b="cue" data-t="${f}">${md(t)}</div>`; },
  ask: (t) => { const f = nextT(); return `<div class="ask" data-b="cue" data-t="${f}">${md(t)}</div>`; },
  note: (t) => { const f = nextT(); return `<div class="note" data-b="cue" data-t="${f}">${md(t)}</div>`; },
  label: (t) => `<div class="k2">${esc(t)}</div>`,
  chips: (a) => `<div class="chips">${a.map((n) => `<span class="chip" data-b="pop" data-t="${nextT()}">${md(n)}</span>`).join("")}</div>`,
  flow: ([a, b]) => { const t1 = nextT(), t2 = nextT(), t3 = nextT(); return `<div class="flow"><span class="chip lg" data-b="pop" data-t="${t1}">${md(a)}</span><span class="fa" data-b="slide" data-t="${t2}">→</span><span class="chip lg dark" data-b="pop" data-t="${t3}">${md(b)}</span></div>`; },
  stats: (a, vs) => `<div class="stats${vs ? " vs" : ""}${a.length === 1 ? " one" : ""}">${a.map(({ k, v }, i) => { const t = nextT(), dn = isDn(v);
      if (!/\d/.test(String(v))) return `${vs && i ? `<div class="vsx">VS</div>` : ""}<div class="st"><div class="k">${esc(k)}</div><div class="big na">${esc(v)}</div></div>`; // 숫자 없음(확인 중 등)
      const vx = vs && i ? `<div class="vsx" data-b="pop" data-t="${t - .3}">VS</div>` : "", ch = fromTo(v);
      // "26조 → 15.1조": 앞 값은 작게 윗줄, 바뀐 값만 크게(숫자+단위 한 덩어리). 줄면 파랑↓·늘면 빨강↑
      if (ch) return `${vx}<div class="st"><div class="k">${esc(k)}</div><div class="from">${esc(ch.a)} →</div><div class="big ${ch.dn ? "dn-t" : "up-t"}" data-b="uline" data-t="${t}"><i data-b="drop" data-dir="${ch.dn ? "dn" : "up"}" data-t="${t}">${arrow(ch.dn)}</i>${esc(ch.b)}${ulineSvg()}</div></div>`;
      // 부호 없는 값(VIX 21.67, 3.7조 등)은 화살표·상승색 없이 검정
      if (!signed(v)) return `${vx}<div class="st"><div class="k">${esc(k)}</div><div class="big" data-b="uline" data-t="${t}">${esc(v)}${ulineSvg()}</div></div>`;
      return `${vx}<div class="st"><div class="k">${esc(k)}</div><div class="big ${dn ? "dn-t" : "up-t"}" data-b="uline" data-t="${t}"><i data-b="drop" data-dir="${dn ? "dn" : "up"}" data-t="${t}">${arrow(dn)}</i>${esc(abs(v))}${ulineSvg()}</div></div>`; }).join("")}</div>`,
  vs: (a) => B.stats(a, true),
  rows: (a) => circleBiggest(`<div class="list r2">${a.map(([k, v]) => { if (/^[+-]?\d/.test(String(v)) && /%$/.test(String(v))) { const t = nextT(), dn = isDn(v); return `<div class="row"><div class="nm">${esc(k)}</div><div class="pill ${dn ? "dn" : "up"}" data-b="pop" data-t="${t}"><i data-b="drop" data-dir="${dn ? "dn" : "up"}" data-t="${t}">${arrow(dn)}</i>${esc(abs(v))}</div></div>`; }
      const f = nextT(); return `<div class="row" data-b="cue" data-t="${f}"><div class="nm">${esc(k)}</div><div class="val sm">${md(v)}</div></div>`; }).join("")}</div>`),
  schedule: (a) => `<div class="list">${a.map(([d, e]) => `<div class="row"><div class="day" data-b="pop" data-t="${nextT()}">${esc(d)}</div><div class="val ev">${md(e)}</div></div>`).join("")}</div>`,
};
const BLOCK_ORDER = Object.keys(B);

// ── 장면 종류: numbers(밤사이 숫자, market.json 자동) / page(보통 장면) / end(마무리)
const NUM_ITEMS = SC.numbers || [["us10y", "미국채 10년"], ["ixic", "나스닥"], ["spx", "S&P 500"], ["sox", "필라델피아 반도체"], ["btc", "비트코인"], ["ewy", "EWY 한국 ETF"]];
function numbersScene(s) {
  const its = NUM_ITEMS.map(([id, nm]) => ({ id, nm, it: G(id) })).filter((x) => x.it);
  const eq = its.filter((x) => x.it.kind !== "yield"), dnN = eq.filter((x) => x.it.chg < 0).length;
  const auto = dnN === eq.length ? "전부 [[-하락]]으로 끝났습니다" : dnN === 0 ? "전부 [[상승]]으로 끝났습니다" : "방향이 [[엇갈렸습니다]]";
  const h1 = md(s.title || auto); // 제목 형광펜이 표보다 먼저 그어지게(위→아래 순서)
  const rows = its.map(({ nm, it }) => { const y = it.kind === "yield", dn = it.chg < 0, t = nextT();
    const chg = y ? `${fmt(Math.abs(it.chg * 100), 0)}bp` : `${fmt(Math.abs(pct(it)), 1)}%`;
    return `<div class="row"><div class="nm">${nm}</div><div class="val">${fmt(it.price, y ? 3 : 2)}${y ? "%" : ""}</div><div class="pill ${dn ? "dn" : "up"}" data-b="pop" data-t="${t}"><i data-b="drop" data-dir="${dn ? "dn" : "up"}" data-t="${t}">${arrow(dn)}</i>${chg}</div></div>`; }).join("");
  const big = eq.slice().sort((a, b) => Math.abs(pct(b.it)) - Math.abs(pct(a.it)))[0];
  const bigTxt = big ? `제일 크게 움직인 건 [[${big.nm.replace(/ .*/, "")} ${pct(big.it) > 0 ? "+" : "-"}${fmt(Math.abs(pct(big.it)), 1)}%]]` : "";
  return `<div class="eyebrow">${esc(s.eyebrow || "밤사이 숫자")}</div><h1 class="h1s">${h1}</h1>${circleBiggest(`<div class="list">${rows}</div>`)}<div class="foot">${md(s.foot || bigTxt)}</div>`;
}
function pageScene(s) {
  let h = `<div class="eyebrow">${esc(s.eyebrow || "")}</div>`;
  const blocks = s.blocks || [];
  const pre = blocks.filter((b) => b.tag); pre.forEach((b) => { h += B.tag(b.tag); });
  h += `<h1${s.small ? ' class="h1s"' : ""}>${md(s.title || "")}</h1>`;
  for (const b of blocks) { const k = Object.keys(b)[0]; if (k === "tag") continue; if (!B[k]) throw new Error("모르는 블록: " + k); h += B[k](b[k]); }
  return h;
}
const endScene = (s) => `<div class="endw"><div class="lg2"><img src="${LOGO}"></div><h1 class="h1e">${md(s.title || "내일 아침에\n[[다시 뵙겠습니다]]")}</h1><div class="brand">돈산 국장노트 · donsan.kr</div></div>`;

const S = SC.scenes.map((s) => { beat = 0; const kind = s.kind || "page";
  const h = kind === "numbers" ? numbersScene(s) : kind === "end" ? endScene(s) : pageScene(s);
  return { len: s.len || (kind === "end" ? 4.4 : Math.max(7.4, 0.7 + 0.5 * beat + 3.2)), h, alt: s.alt || "" }; });
let t0 = 0; S.forEach((s) => { s.start = t0; t0 += s.len; }); const TOTAL = t0;

// 세로판 자리: 카드(1080×1350)를 RS배로 줄여 가운데, 위 RY까지 훅 줄. 아래 ~480px은 릴스·틱톡 자막·버튼이 덮는 자리라 비움
const RS = .88, RW = Math.round(1080 * RS), RH = Math.round(1350 * RS), RX = Math.round((1080 - RW) / 2), RY = 262;
const plain = (t) => String(t ?? "").replace(/\[\[-?(.+?)\]\]/g, "$1").replace(/~~(.+?)~~/g, "$1").replace(/\*\*(.+?)\*\*/g, "$1").replace(/\s*\n\s*/g, " ").trim();
const HOOK = plain(SC.hook || SC.title || SC.scenes[0]?.title), REY = [plain(SC.scenes[0]?.eyebrow) || "", "1분 시황"].filter(Boolean).join(" · ");
const css = `${[["Regular", 400], ["Medium", 500], ["SemiBold", 600], ["Bold", 700], ["ExtraBold", 800]].map(([n, w]) => `@font-face{font-family:P;font-weight:${w};src:url(file://${FD}${n}.woff2)}`).join("")}
*{margin:0;box-sizing:border-box}body{width:1080px;height:1350px;overflow:hidden;background:#fafaf8;margin:0}#stage{position:absolute;left:0;top:0;width:1080px;height:1350px;overflow:hidden;background:#fafaf8}body,#stage{font-family:P,"Noto Color Emoji";color:#111418;letter-spacing:-.025em;font-feature-settings:"tnum"}
.top{position:absolute;left:84px;right:84px;top:64px;display:flex;align-items:center;gap:16px;font:600 26px P;color:#8a9099}.top img{width:40px;height:40px;border-radius:9px}.top .r{margin-left:auto}
.bar{position:absolute;left:84px;right:84px;top:124px;height:3px;background:#ececE8}.bar i{display:block;height:100%;background:#111418}
body.card .bar i{background:#c8102e}
.sc{position:absolute;left:84px;right:84px;top:170px;bottom:90px;display:none;flex-direction:column;justify-content:center}
.eyebrow{font:700 30px P;color:#c8102e;letter-spacing:0;margin-bottom:26px;display:flex;align-items:center;gap:12px}.eyebrow:before{content:"";width:28px;height:4px;background:#c8102e}
h1{font:800 86px/1.18 P;letter-spacing:-.04em}.h1s{font-size:68px;margin-bottom:34px}
.hl{position:relative;z-index:0;white-space:nowrap}.hl:after{content:"";position:absolute;left:-6px;right:-6px;bottom:3px;height:42%;background:#ffe45c;opacity:.92;border-radius:4px 9px 5px 10px;z-index:-1;transform-origin:left;transform:rotate(-.7deg) scaleX(var(--m,0))}.hl.b:after{background:#bcd5ff}
.list{border-top:2px solid #111418}.row{display:flex;align-items:center;height:104px;border-bottom:1px solid #e4e4df;gap:20px}.nm{font:600 34px P;color:#5b616b;flex:1}.val{font:700 50px P}
.pill{white-space:nowrap;display:flex;align-items:center;gap:4px;min-width:200px;justify-content:center;font:700 36px P;padding:12px 18px;border-radius:14px}.pill.dn{background:#e9f1ff;color:#1b64da}.pill.up{background:#ffe9ec;color:#e0243b}
.pill i,.big i{display:inline-flex;width:38px;height:38px}.big i{width:54px;height:54px}.pill svg,.big svg{width:100%;height:100%}svg path{fill:none;stroke:currentColor;stroke-width:4.5;stroke-linecap:round;stroke-linejoin:round}
.foot{margin-top:38px;font:600 44px P;color:#3a3f47}
.stats{display:flex;gap:28px;margin:70px 0 60px}.st{flex:1;background:#fff;border-radius:28px;padding:34px 40px;box-shadow:0 1px 0 #e9e9e4,0 18px 40px rgba(17,20,24,.06)}.stats.one .st{flex:0 0 470px}.k{font:600 32px P;color:#7b818a;margin-bottom:10px}.big{display:flex;align-items:center;gap:6px;font:800 96px P;letter-spacing:-.04em;white-space:nowrap}.stats.vs .big{font-size:84px}.from{font:700 40px P;color:#8a9099;margin:4px 0 2px;white-space:nowrap}
.cap{font:500 48px/1.45 P;color:#5b616b;margin-top:30px}.cap b{color:#111418;font-weight:800}
.more{font:500 38px/1.5 P;color:#7b818a;margin-top:30px;display:none}body.card .more{display:block}
.sk{position:relative;color:#9aa0a8}.sk:after{content:"";position:absolute;left:-4px;right:-4px;top:52%;height:5px;background:#e0243b;transform-origin:left;transform:scaleX(var(--m,0))}
.up-t{color:#e0243b}.big.na{font-size:56px;color:#9aa0a8}.dn-t{color:#1b64da}.sub{font:600 40px/1.45 P;color:#5b616b;margin-top:26px}.k2{font:600 30px P;color:#8a9099;margin:54px 0 18px}
.chips{display:flex;flex-wrap:wrap;gap:14px}h1+.chips,h1+.tagrow{margin-top:34px}.chip{white-space:nowrap;display:inline-flex;align-items:center;font:700 40px P;background:#fff;border-radius:999px;padding:14px 30px;box-shadow:0 1px 0 #e9e9e4,0 10px 24px rgba(17,20,24,.06)}
.chip.lg{font-size:46px;padding:22px 36px}.chip.dark{background:#111418;color:#fff}.chip.tag{font-size:30px;background:#c8102e;color:#fff;padding:8px 22px;box-shadow:none}.tagrow{margin-bottom:18px}
.quote{margin-top:60px;font:800 60px/1.3 P;color:#111418;border-left:8px solid #111418;padding-left:30px}
.flow{display:flex;align-items:center;flex-wrap:wrap;gap:22px;margin:60px 0 30px}.fa{font:800 60px P;color:#8a9099}
.r2{margin-top:40px}.val.sm{font-size:44px;margin-left:auto}.vs{align-items:center}.vsx{font:800 40px P;color:#8a9099}
.ask{margin-top:60px;font:600 56px/1.35 P;color:#5b616b}.ask b{font-weight:800;color:#111418;font-size:76px}
.day{font:700 34px P;color:#fff;background:#111418;border-radius:12px;padding:10px 18px;min-width:130px;text-align:center}.val.ev{flex:1;font-size:54px;padding-left:16px}
.note{margin-top:50px;background:#fff;border-radius:24px;padding:30px 36px;font:500 40px/1.45 P;color:#3a3f47;box-shadow:0 1px 0 #e9e9e4,0 18px 40px rgba(17,20,24,.06)}.note b{font-weight:800;color:#c8102e}
.endw{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;height:100%;gap:40px}.lg2 img{width:170px;height:170px;border-radius:36px;box-shadow:0 18px 40px rgba(17,20,24,.1)}.h1e{font-size:80px}.brand{font:700 36px P;color:#c8102e}
.list .row .val:not(.ev){margin-left:auto}
/* 영상 효과(12-08 사용자 "브리핑·강의 듣는 느낌, 위→아래로 눈이 따라가게"): 왼쪽 빨간 포인터가 읽는 줄을 위→아래로 짚고,
   아직 안 읽은 줄은 옅게 → 짚으면 또렷. 강조는 선생님 빨간 펜처럼 형광펜 긋기·밑줄·동그라미(장면당 가장 큰 숫자 하나만). 카드(정지)는 다 그려진 화면 */
.hl{display:inline-block}.st,.pill,.big{position:relative}
.flash{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none;z-index:9}
.ptr{position:absolute;left:-36px;top:0;width:7px;height:60px;border-radius:4px;background:#c8102e;opacity:0}body.card .ptr{display:none}
.ann{position:absolute;pointer-events:none;overflow:visible}.ann path{fill:none;stroke:#e0243b;stroke-width:5;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1 1;stroke-dashoffset:1;opacity:.88}
.pill .ann.o,.ann.o{left:-22px;top:-18px;width:calc(100% + 44px);height:calc(100% + 36px)}.big .ann.u{left:0;bottom:-10px;width:100%;height:24px}.big .ann.u path{stroke-width:6}
/* 세로판(릴스·틱톡 9:16): 위 = 오늘 한 줄(훅), 가운데 = 카드 영상 0.88배, 아래 = 앱 자막 자리(비움). 오른쪽 버튼 자리 피해 가운데 정렬 */
#rh,#rf{display:none}body.reels{height:1920px;background:#efeee9}
body.reels #stage{left:${RX}px;top:${RY}px;transform:scale(${RS});transform-origin:0 0;box-shadow:0 2px 0 #e4e3dd,0 30px 70px rgba(17,20,24,.10)}
body.reels #rh{display:block;position:absolute;left:${RX}px;right:${RX}px;top:118px}
#rh .ey{font:700 30px P;color:#c8102e;letter-spacing:0;display:flex;align-items:center;gap:12px;margin-bottom:14px}#rh .ey:before{content:"";width:26px;height:4px;background:#c8102e}
#rh .t{display:inline-block;position:relative;z-index:0;font:800 56px/1.12 P;letter-spacing:-.04em;white-space:nowrap;transform-origin:left center}
#rh .t:after{content:"";position:absolute;left:-4px;right:-4px;bottom:2px;height:34%;background:#ffe45c;z-index:-1;transform-origin:left;transform:scaleX(var(--m,0))}
body.reels #rf{display:block;position:absolute;left:0;right:0;top:${RY + RH + 34}px;text-align:center;font:600 28px P;color:#9aa0a8}`;
const page = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>
<div id="rh"><div class="ey">${esc(REY)}</div><div class="t">${esc(HOOK)}</div></div><div id="rf">돈산 국장노트 · donsan.kr</div><div id="stage"><div class="top"><img src="${LOGO}"><span>돈산 국장노트</span><span class="r">${esc(SC.label || "1분 시황")}</span></div><div class="bar"><i></i></div><div class="flash"></div>
${S.map((s, i) => `<div class="sc" id="s${i}"><span class="ptr"></span>${s.h}</div>`).join("")}</div>
<script>const S=${JSON.stringify(S.map(({ start, len }) => ({ start, len })))},TOTAL=${TOTAL};
const cl=x=>Math.max(0,Math.min(1,x)),eo=p=>1-Math.pow(1-p,3),bn=x=>{const n=7.5625,d=2.75;if(x<1/d)return n*x*x;if(x<2/d)return n*(x-=1.5/d)*x+.75;if(x<2.5/d)return n*(x-=2.25/d)*x+.9375;return n*(x-=2.625/d)*x+.984375};
const sn=x=>Math.sin(Math.PI*cl(x)),ring=(e,k,c)=>{if(k>0&&k<.6){const q=k/.6;e.style.boxShadow='0 0 0 '+(16*eo(q))+'px rgba('+c+','+(.22*(1-q))+')'}else e.style.boxShadow=''};
window.render=t=>{document.querySelector('.bar i').style.width=100*cl(t/TOTAL)+'%';let fl=0;
 // 세로판 훅 줄: 첫 프레임부터 보이고(썸네일·스크롤 멈춤용), 살짝 커졌다 자리 잡은 뒤 노란 형광펜이 한 번 그어짐. 그 뒤엔 가만히
 {const r=document.querySelector('#rh .t'),q=cl(t/.45);r.style.transform='scale('+(r._f||1)*(1+.05*(1-eo(q)))+')';r.style.setProperty('--m',eo(cl((t-.35)/.55)))}
 S.forEach((s,i)=>{const el=document.getElementById('s'+i),L=t-s.start;if(L<0||L>=s.len){el.style.display='none';return}el.style.display='flex';
  // 휙: 장면이 오른쪽에서 휙 들어오고 왼쪽으로 휙 나감 + 넘어갈 때 하얀 번쩍
  const a=i===0?1:cl(L/.32),o=cl((s.len-L)/.32); // 첫 장면은 첫 프레임부터 다 보임(릴스·틱톡 첫 화면·썸네일)
  el.style.opacity=Math.min(a,o);el.style.transform='translateX('+((1-eo(a))*24-(1-eo(o))*24)+'px)';
  // 짚을 자리(위→아래 순서): 처음 보일 때 한 번 위치를 잰다
  if(!el._cues){const top=n=>{let y=0;while(n&&n!==el){y+=n.offsetTop;n=n.offsetParent}return y},m=new Map();
   el._cues=[...el.querySelectorAll('[data-b]')].filter(e=>e.dataset.b!=='drop').map(e=>{const bx=e.closest('.row,.st')||e,dt=e.closest('h1,.tagrow')?null:e.closest('.row,.st,.flow,.chips,.sub,.cap,.quote,.ask,.note,.foot');return{t:+e.dataset.t,y:top(bx),h:Math.max(44,bx.offsetHeight),dt}}).sort((p,q)=>p.t-q.t);
   el._cues.forEach(c=>{if(c.dt)m.set(c.dt,Math.min(m.get(c.dt)??99,c.t))});el._dim=[...m];
   // 손그림 동그라미·밑줄: 실제 크기(px)로 경로를 만든다. 동그라미는 한 바퀴 조금 넘게 돌고 끝이 살짝 안쪽으로, 밑줄은 살짝 휘게
   el.querySelectorAll('.ann').forEach(v=>{let sd=+v.dataset.s*9301+49297;const r=()=>(sd=(sd*16807)%2147483647)/2147483647,P=v.parentElement,o=v.classList.contains('o');
    const W=o?P.offsetWidth+44:P.offsetWidth,H=o?P.offsetHeight+36:24;v.setAttribute('viewBox','0 0 '+W+' '+H);let d='';
    if(o){const a0=-2.5+r()*.4,sw=2*Math.PI+.45+r()*.25,cx=W/2,cy=H/2,rx=W/2-5,ry=H/2-5,n=48;for(let x=0;x<=n;x++){const p=x/n,a=a0+sw*p,w=1+.03*Math.sin(p*9+r())-.05*p;d+=(x?'L':'M')+(cx+rx*w*Math.cos(a)).toFixed(1)+' '+(cy+ry*w*Math.sin(a)+p*4).toFixed(1)}}
    else{const y0=10+r()*5,y1=8+r()*6;d='M3 '+y0.toFixed(1)+' C '+(W*.3).toFixed(1)+' '+(y0-5).toFixed(1)+', '+(W*.66).toFixed(1)+' '+(y1+6).toFixed(1)+', '+(W-3)+' '+y1.toFixed(1)}
    v.querySelector('path').setAttribute('d',d)})}
  {const cs=el._cues,p=el.querySelector('.ptr');let j=-1;cs.forEach((c,x)=>{if(L>=c.t)j=x});
   if(j<0)p.style.opacity=0;else{const c=cs[j],pv=cs[j-1]||c,q=eo(cl((L-c.t)/.38));p.style.opacity=j===0?q:1;p.style.top=(pv.y+(c.y-pv.y)*q)+'px';p.style.height=(pv.h+(c.h-pv.h)*q)+'px'}
   el._dim.forEach(([d,t])=>{d.style.opacity=(.34+.66*eo(cl((L-t+.12)/.4))).toFixed(3)})}
    const h=el.querySelector('h1');if(h){const q=cl((L-.08)/.5);h.style.transform='scale('+(1+.025*Math.sin(Math.PI*q))+')';h.style.transformOrigin='left center'}
  const live=L<s.len-.6; // 끝나기 직전엔 다 멈춤(카드 = 정지 화면)
  el.querySelectorAll('[data-b]').forEach(e=>{const k=L-(+e.dataset.t),b=e.dataset.b;
   if(b==='drop'){const q=cl(k/.7),up=e.dataset.dir==='up';e.style.opacity=k<0?0:1;let y=up?34*(1-eo(q)):-34*(1-bn(q));e.style.transform='translateY('+y+'px)'}
   else if(b==='slide'){const q=cl(k/.4);e.style.opacity=q;e.style.transform='translateX('+(-30*(1-eo(q)))+'px)'}
   else if(b==='pop'){let z=k>0&&k<.4?Math.sin(Math.PI*k/.4)*.06:0;e.style.transform='scale('+(1+z)+')'}
   else if(b==='circle'||b==='uline'){const d=b==='circle'?.62:.42,io=x=>x<.5?2*x*x:1-Math.pow(-2*x+2,2)/2;e.querySelector('.ann path').style.strokeDashoffset=1-io(cl(k/d))}
   else if(b==='strike'){e.style.setProperty('--m',eo(cl(k/.3)))}
   else if(b==='pulse'){let z=k>0&&k<.5?Math.sin(Math.PI*k/.5)*.1:0;e.style.transform='scale('+(1+z)+')';
     const c=e.classList.contains('dn-t')?'27,100,218':'224,36,59',g=k>0&&k<1.1?sn(k/1.1):0;e.style.textShadow=g?'0 0 '+(18*g)+'px rgba('+c+','+(.3*g)+')':'';}
   else if(b==='mark'){const x=cl(k/.55);e.style.setProperty('--m',x<.5?2*x*x:1-Math.pow(-2*x+2,2)/2)} // 형광펜: 천천히 시작→쭉→천천히 멈춤
   else if(b==='shake'){const q=cl(k/.7);e.style.transform='translateX('+(k>0&&k<.7?Math.sin(k*42)*12*(1-q):0)+'px)'}
  });
 });document.querySelector('.flash').style.opacity=fl};
// 카드(정지 화면): i번째 장면을 다 그려진 상태로, 진행 막대는 몇 번째 장인지
window.card=i=>{document.body.classList.add('card');const s=S[i];render(s.start+s.len-.36);document.getElementById('s'+i).style.opacity=1;document.getElementById('s'+i).style.transform='none';document.querySelector('.bar i').style.width=100*(i+1)/S.length+'%'};</script></body></html>`;
const html = path.join(outDir, "_page.html"); fs.writeFileSync(html, page);
const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}); /* 로컬에서 브라우저 따로 있으면 CHROME_PATH */ const pg = await b.newPage({ viewport: { width: 1080, height: 1350 } });
await pg.goto("file://" + html); await pg.evaluate(() => document.fonts.ready);
// 카드: 장면마다 다 그려진 정지 화면 → webp
const pad = (i) => String(i).padStart(2, "0");
for (let i = 0; i < S.length; i++) {
  await pg.evaluate((i) => card(i), i);
  const png = path.join(outDir, `_c${pad(i + 1)}.png`); await pg.screenshot({ path: png });
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", png, "-c:v", "libwebp", "-quality", "82", path.join(outDir, `${pad(i + 1)}.webp`)]);
  if (!PREVIEW) fs.rmSync(png);
}
await pg.evaluate(() => document.body.classList.remove("card"));
if (!NOVIDEO) {
  // 세로판이면 한 번 찍은 1080×1920 프레임에서 사이트용(카드 부분만 잘라냄)·세로판을 같이 뽑음
  if (REELS) { await pg.setViewportSize({ width: 1080, height: 1920 }); await pg.evaluate((w) => { document.body.classList.add("reels"); const r = document.querySelector("#rh .t"); r._f = Math.min(1, w / r.scrollWidth); }, 1080 - 2 * RX); }
  const FPS = 30, N = Math.round(TOTAL * FPS), raw = path.join(outDir, "_raw.mp4");
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", raw], { stdio: ["pipe", "inherit", "inherit"] });
  for (let f = 0; f < N; f++) { await pg.evaluate((t) => render(t), f / FPS); const buf = await pg.screenshot({ type: "jpeg", quality: 90 }); if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r)); }
  ff.stdin.end(); await new Promise((r) => ff.on("close", r));
  // 사이트용: 864×1080, crf26 (약 1MB), 첫 장면 다 그려진 화면을 포스터로
  const SITE = REELS ? `crop=${RW - 4}:${RH - 4}:${RX + 2}:${RY + 2},scale=864:1080:flags=lanczos` /* 가장자리 2px 안쪽(바깥 그림자 섞임 방지) */ : "scale=864:1080";
  // 효과음(12-07 사용자): 슥슥(강조 그을 때)·톡(숫자 튈 때)·휙(장면 넘김). NOSFX=1 이면 예전처럼 무음. 사이트·세로판 같은 소리
  const wav = process.env.NOSFX ? null : path.join(outDir, "_sfx.wav"); if (wav) sfxWav(sfxEvents(S), TOTAL, wav, fs);
  const AUD = (br) => wav ? ["-i", wav, "-c:a", "aac", "-b:a", br, "-shortest"] : ["-an"];
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", raw, ...AUD("64k"), "-vf", SITE, "-c:v", "libx264", "-preset", "slow", "-crf", "26", "-pix_fmt", "yuv420p", "-movflags", "+faststart", path.join(outDir, "video.mp4")]);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", String((S[0].len - .5).toFixed(2)), "-i", raw, "-frames:v", "1", "-vf", SITE, "-c:v", "libwebp", "-quality", "80", path.join(outDir, "poster.webp")]);
  // 세로판: 1080×1920 30fps H.264 High + 소리 트랙(효과음, NOSFX면 무음 트랙 — 소리 트랙 없으면 일부 앱이 음악 얹기 오류) → 앱에서 음악 얹어 올려도 됨
  if (REELS) {
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", raw, ...(wav ? ["-i", wav] : ["-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo"]), "-shortest", "-c:v", "libx264", "-preset", "slow", "-crf", "21", "-profile:v", "high", "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", path.join(outDir, "reels.mp4")]);
    // 표지: 첫 장면이 다 그려진 화면(훅 줄 포함)
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", String((S[0].len - .5).toFixed(2)), "-i", raw, "-frames:v", "1", "-q:v", "2", path.join(outDir, "reels-cover.jpg")]);
  }
  if (wav && !PREVIEW) fs.rmSync(wav);
  if (!PREVIEW) fs.rmSync(raw);
}
await b.close(); if (!PREVIEW) fs.rmSync(html);
const m = Math.floor(TOTAL / 60), s = Math.round(TOTAL % 60);
fs.writeFileSync(path.join(outDir, "meta.json"), JSON.stringify({ cards: S.length, videoLen: `${m}:${String(s).padStart(2, "0")}`, seconds: +TOTAL.toFixed(1), alts: S.map((x) => x.alt) }, null, 1));
console.log(`카드 ${S.length}장, 영상 ${TOTAL.toFixed(1)}초 → ${outDir}`);
