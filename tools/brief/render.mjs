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
  .replace(/~~(.+?)~~/g, (_, t) => `<span class="sk" data-b="mark" data-t="${nextT()}">${t}</span>`)
  .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br>");
const arrow = (dn) => `<svg viewBox="0 0 40 40"><path d="${dn ? "M20 6v26M9 22l11 11 11-11" : "M20 34V8M9 18L20 7l11 11"}"/></svg>`;
const isDn = (v) => /^\s*-/.test(String(v)) || /\s-\d[\d.,]*%\s*$/.test(String(v)) || /하락|↓/.test(String(v));
const abs = (v) => String(v).replace(/^\s*[+-]/, "");
const signed = (v) => /^\s*[+-]\d/.test(String(v)) || /상승|하락|↑|↓/.test(String(v));
const num = (x) => { const m = String(x).replace(/,/g, "").match(/-?\d+(\.\d+)?/); return m ? +m[0] : NaN; };
const fromTo = (v) => { const m = String(v).match(/^(.+?)\s*(?:→|->)\s*(.+)$/); if (!m) return null; const a = num(m[1]), b = num(m[2]); return { a: m[1].trim(), b: m[2].trim(), dn: b < a }; };
const fmt = (v, d) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (it) => it.chg / (it.price - it.chg) * 100;

const plain = (t) => String(t ?? "").replace(/\[\[-?(.+?)\]\]/g, "$1").replace(/~~(.+?)~~/g, "$1").replace(/\*\*(.+?)\*\*/g, "$1").replace(/\s*\n\s*/g, " ").trim();
// ── 블록 종류 (장면 안에서 위→아래 순서대로)
const B = {
  tag: (t) => `<div class="tagrow"><span class="chip tag" data-b="pop" data-t="${nextT()}">${esc(t)}</span></div>`,
  sub: (t) => { const f = nextT(); return `<p class="sub" data-b="focus" data-t="${f}">${md(t)}</p>`; },
  cap: (t) => { const f = nextT(); return `<p class="cap" data-b="focus" data-t="${f}">${md(t)}</p>`; },
  more: (t) => `<p class="more">${md(t)}</p>`, // 카드에만 보이는 설명 한 줄(영상에선 숨김)
  quote: (t) => { const f = nextT(); return `<div class="quote" data-b="focus" data-t="${f}">${md(t)}</div>`; },
  ask: (t) => { const f = nextT(); return `<div class="ask" data-b="focus" data-t="${f}">${md(t)}</div>`; },
  note: (t) => { const f = nextT(); return `<div class="note" data-b="glow" data-t="${f}">${md(t)}</div>`; },
  label: (t) => `<div class="k2">${esc(t)}</div>`,
  chips: (a) => `<div class="chips">${a.map((n) => `<span class="chip" data-b="pop" data-t="${nextT()}">${md(n)}</span>`).join("")}</div>`,
  flow: ([a, b]) => { const t1 = nextT(), t2 = nextT(), t3 = nextT(); return `<div class="flow"><span class="chip lg" data-b="pop" data-t="${t1}">${md(a)}</span><span class="fa" data-b="slide" data-t="${t2}">→</span><span class="chip lg dark" data-b="pop" data-t="${t3}">${md(b)}</span></div>`; },
  stats: (a, vs) => `<div class="stats${vs ? " vs" : ""}${a.length === 1 ? " one" : ""}">${a.map(({ k, v }, i) => { const t = nextT(), dn = isDn(v);
      if (!/\d/.test(String(v))) return `${vs && i ? `<div class="vsx">VS</div>` : ""}<div class="st"><div class="k">${esc(k)}</div><div class="big na">${esc(v)}</div></div>`; // 숫자 없음(확인 중 등)
      const vx = vs && i ? `<div class="vsx" data-b="pop" data-t="${t - .3}">VS</div>` : "", ch = fromTo(v);
      // "26조 → 15.1조": 앞 값은 작게 윗줄, 바뀐 값만 크게(숫자+단위 한 덩어리). 줄면 파랑↓·늘면 빨강↑
      if (ch) return `${vx}<div class="st"><div class="k">${esc(k)}</div><div class="from">${esc(ch.a)} →</div><div class="big ${ch.dn ? "dn-t" : "up-t"}" data-b="pulse" data-t="${t}"><i data-b="drop" data-dir="${ch.dn ? "dn" : "up"}" data-t="${t}">${arrow(ch.dn)}</i>${esc(ch.b)}</div></div>`;
      // 부호 없는 값(VIX 21.67, 3.7조 등)은 화살표·상승색 없이 검정
      if (!signed(v)) return `${vx}<div class="st"><div class="k">${esc(k)}</div><div class="big" data-b="pulse" data-t="${t}">${esc(v)}</div></div>`;
      return `${vx}<div class="st"><div class="k">${esc(k)}</div><div class="big ${dn ? "dn-t" : "up-t"}" data-b="pulse" data-t="${t}"><i data-b="drop" data-dir="${dn ? "dn" : "up"}" data-t="${t}">${arrow(dn)}</i>${esc(abs(v))}</div></div>`; }).join("")}</div>`,
  vs: (a) => B.stats(a, true),
  rows: (a) => `<div class="list r2">${a.map(([k, v]) => { if (/^[+-]?\d/.test(String(v)) && /%$/.test(String(v))) { const t = nextT(), dn = isDn(v); return `<div class="row"><div class="nm">${esc(k)}</div><div class="pill ${dn ? "dn" : "up"}" data-b="pop" data-t="${t}"><i data-b="drop" data-dir="${dn ? "dn" : "up"}" data-t="${t}">${arrow(dn)}</i>${esc(abs(v))}</div></div>`; }
      const f = nextT(); return `<div class="row" data-b="focus" data-t="${f}"><div class="nm">${esc(k)}</div><div class="val sm">${md(v)}</div></div>`; }).join("")}</div>`,
  // 주간판(12-26 "이번 주 돈의 흐름"): 테마 × 요일 돈 지도. heat: {days:["월",…], rows:[["보안",[29830,…,null]],…]} 단위 억, 칸이 진할수록 큰돈, 요일 칸 순서대로 나타남
  heat: ({ days, rows }) => { const mx = Math.max(...rows.flatMap((r) => r[1].map((v) => v || 0))), t0 = nextT(), jo = (v) => (v >= 950 ? `${(v / 10000).toFixed(1)}조` : `${Math.round(v / 10) * 10}억`); beat += days.length;
    const cell = (v, j) => { if (v == null) return `<div class="hc na">-</div>`; const a = .1 + .9 * Math.pow(v / mx, .8); return `<div class="hc${a > .66 ? " w" : ""}" style="background-color:rgba(200,16,46,${a.toFixed(2)})" data-b="pop" data-t="${(t0 + .6 * j).toFixed(2)}">${jo(v)}</div>`; };
    return `<div class="heat${rows.length > 6 ? " many" : ""}" style="grid-template-columns:190px repeat(${days.length},1fr)"><div></div>${days.map((d) => `<div class="hd">${esc(d)}</div>`).join("")}${rows.map(([n, vs]) => `<div class="hn">${esc(n)}</div>${vs.map(cell).join("")}`).join("")}</div>`; },
  // 요일별 주도주와 그다음 날: [요일, 종목, 대금, 그날 등락, 다음 날 등락|null]
  leaders: (a) => `<div class="list ld${a.length > 6 ? " many" : ""}"><div class="row lh"><span class="d"></span><span class="n">종목, 대금</span><span class="p">그날</span><span class="p">다음 날</span></div>${a.map(([d, n, amt, r, nx]) => { const t = nextT(), pl = (v, tt) => v == null ? `<span class="p nx">${esc(SC.nextDay ?? "월요일")}</span>` : `<span class="p"><span class="pill ${isDn(v) ? "dn" : "up"}" data-b="pop" data-t="${tt.toFixed(2)}">${esc(v)}</span></span>`; return `<div class="row" data-b="focus" data-t="${t}"><span class="d">${esc(d)}</span><span class="n"><b>${esc(n)}</b><em>${esc(amt)}</em></span>${pl(r, t)}${pl(nx, t + .25)}</div>`; }).join("")}</div>`,
  // 테마마다 오른 이유와 지금 상태: [테마, 이유, 상태, "up"|"dn"|""]
  why: (a) => `<div class="list wy">${a.map(([n, w, st, c]) => { const t = nextT(); return `<div class="row" data-b="focus" data-t="${t}"><div class="wl"><b>${esc(n)}</b><span>${md(w)}</span></div><span class="ws ${c || ""}" data-b="pop" data-t="${(t + .2).toFixed(2)}">${esc(st)}</span></div>`; }).join("")}</div>`,
  schedule: (a) => `<div class="list">${a.map(([d, e]) => `<div class="row"><div class="day" data-b="pop" data-t="${nextT()}">${esc(d)}</div><div class="val ev">${md(e)}</div></div>`).join("")}</div>`,
};
const BLOCK_ORDER = Object.keys(B);

// ── 장면 종류: numbers(밤사이 숫자, market.json 자동) / page(보통 장면) / end(마무리)
const NUM_ITEMS = SC.numbers || [["us10y", "미국채 10년"], ["ixic", "나스닥"], ["spx", "S&P 500"], ["sox", "필라델피아 반도체"], ["btc", "비트코인"], ["ewy", "EWY 한국 ETF"]];
function numbersScene(s) {
  const its = NUM_ITEMS.map(([id, nm]) => ({ id, nm, it: G(id) })).filter((x) => x.it);
  const rows = its.map(({ nm, it }) => { const y = it.kind === "yield", dn = it.chg < 0, t = nextT();
    const chg = y ? `${fmt(Math.abs(it.chg * 100), 0)}bp` : `${fmt(Math.abs(pct(it)), 1)}%`;
    return `<div class="row"><div class="nm">${nm}</div><div class="val">${fmt(it.price, y ? 3 : 2)}${y ? "%" : ""}</div><div class="pill ${dn ? "dn" : "up"}" data-b="pop" data-t="${t}"><i data-b="drop" data-dir="${dn ? "dn" : "up"}" data-t="${t}">${arrow(dn)}</i>${chg}</div></div>`; }).join("");
  const eq = its.filter((x) => x.it.kind !== "yield"), dnN = eq.filter((x) => x.it.chg < 0).length;
  const auto = dnN === eq.length ? "전부 [[-하락]]으로 끝났습니다" : dnN === 0 ? "전부 [[상승]]으로 끝났습니다" : "방향이 [[엇갈렸습니다]]";
  const big = eq.slice().sort((a, b) => Math.abs(pct(b.it)) - Math.abs(pct(a.it)))[0];
  const bigTxt = big ? `제일 크게 움직인 건 [[${big.nm.replace(/ .*/, "")} ${pct(big.it) > 0 ? "+" : "-"}${fmt(Math.abs(pct(big.it)), 1)}%]]` : "";
  const h1 = md(s.title || auto);
  return `<div class="eyebrow">${esc(s.eyebrow || "밤사이 숫자")}</div><h1 class="h1s">${h1}</h1><div class="list">${rows}</div><div class="foot">${md(s.foot || bigTxt)}</div>`;
}
function pageScene(s) {
  let h = `<div class="eyebrow">${esc(s.eyebrow || "")}</div>`;
  const blocks = s.blocks || [];
  const pre = blocks.filter((b) => b.tag); pre.forEach((b) => { h += B.tag(b.tag); });
  h += `<h1${s.small ? ' class="h1s"' : ""}>${md(s.title || "")}</h1>`;
  for (const b of blocks) { const k = Object.keys(b)[0]; if (k === "tag") continue; if (!B[k]) throw new Error("모르는 블록: " + k); h += B[k](b[k]); }
  return h;
}
// 12-15 사용자 "카드뉴스·영상 첫 슬라이드는 더 자극적으로, 후킹성으로"(1분국장·1분미장 공통): 첫 장 = 어두운 표지 한 장
//  kicker(빨간 작은 꼬리표) + 큰 후킹 제목(2줄) + 큰 숫자 하나(big) + 아래 한 줄(sub). 첫 프레임부터 다 보임(썸네일·스크롤 멈춤)
function hookScene(s) {
  beat = 1; // 첫 강조는 1.2초쯤: 첫 프레임은 이미 다 보이고, 숫자·형광펜이 차례로 팡
  const kick = s.kicker ? `<div class="hk-kick" data-b="pop" data-t=".35">${esc(s.kicker)}</div>` : "";
  const title = `<h1 class="hk-t">${md(s.title || "")}</h1>`;
  let big = "";
  if (s.big?.v != null) { const v = String(s.big.v), t = nextT(), dn = isDn(v), sg = signed(v) && /\d/.test(v);
    big = `<div class="hk-big"><div class="k">${esc(s.big.k || "")}</div><div class="v${sg ? (dn ? " dn-t" : " up-t") : ""}" data-b="pulse" data-t="${t}">${sg ? `<i>${arrow(dn)}</i>${esc(abs(v))}` /* 화살표는 첫 프레임부터(썸네일) */ : esc(v)}</div></div>`; }
  const sub = `<div class="hk-foot"><p class="hk-sub">${md(s.sub || "")}</p><span class="hk-go" data-b="pop" data-t="${nextT()}">1분 정리 →</span></div>`;
  return `<div class="hk-top"><img src="${LOGO}"><span>${esc(SC.brand || "돈산 국장노트")}</span><span class="hk-lb">${esc(SC.label || "1분 시황")}</span></div><div class="hk-body">${kick}${title}${big}</div>${sub}`;
}
const endScene = (s) => `<div class="endw"><div class="lg2"><img src="${LOGO}"></div><h1 class="h1e">${md(s.title || "내일 아침에\n[[다시 뵙겠습니다]]")}</h1><div class="brand">돈산 국장노트 · donsan.kr</div></div>`;

const S = SC.scenes.map((s) => { beat = 0; const kind = s.kind || "page";
  const h = kind === "numbers" ? numbersScene(s) : kind === "end" ? endScene(s) : kind === "hook" ? hookScene(s) : pageScene(s);
  return { len: s.len || (kind === "end" ? 4.4 : kind === "hook" ? 4.2 : Math.max(7.4, 0.7 + 0.5 * beat + 3.2)), h, alt: s.alt || plain(s.title), kind }; });
let t0 = 0; S.forEach((s) => { s.start = t0; t0 += s.len; }); const TOTAL = t0;

// 세로판 자리: 카드(1080×1350)를 RS배로 줄여 가운데, 위 RY까지 훅 줄. 아래 ~480px은 릴스·틱톡 자막·버튼이 덮는 자리라 비움
const RS = .88, RW = Math.round(1080 * RS), RH = Math.round(1350 * RS), RX = Math.round((1080 - RW) / 2), RY = 262;
const HOOK = plain(SC.hook || SC.title || SC.scenes[0]?.title), REY = [plain(SC.scenes[0]?.kicker || SC.scenes[0]?.eyebrow) || "", SC.series ?? "1분 시황"].filter(Boolean).join(" · ");
const css = `${[["Regular", 400], ["Medium", 500], ["SemiBold", 600], ["Bold", 700], ["ExtraBold", 800]].map(([n, w]) => `@font-face{font-family:P;font-weight:${w};src:url(file://${FD}${n}.woff2)}`).join("")}
*{margin:0;box-sizing:border-box}body{width:1080px;height:1350px;overflow:hidden;background:#fafaf8;margin:0}#stage{position:absolute;left:0;top:0;width:1080px;height:1350px;overflow:hidden;background:#fafaf8}body,#stage{font-family:P,"Noto Color Emoji";color:#111418;letter-spacing:-.025em;font-feature-settings:"tnum"}
.top{position:absolute;left:84px;right:84px;top:64px;display:flex;align-items:center;gap:16px;font:600 26px P;color:#8a9099}.top img{width:40px;height:40px;border-radius:9px}.top .r{margin-left:auto}
.bar{position:absolute;left:84px;right:84px;top:124px;height:3px;background:#ececE8}.bar i{display:block;height:100%;background:#111418}
body.card .bar i{background:#c8102e}
.sc{position:absolute;left:84px;right:84px;top:170px;bottom:90px;display:none;flex-direction:column;justify-content:center}
.eyebrow{font:700 30px P;color:#c8102e;letter-spacing:0;margin-bottom:26px;display:flex;align-items:center;gap:12px}.eyebrow:before{content:"";width:28px;height:4px;background:#c8102e}
h1{font:800 86px/1.18 P;letter-spacing:-.04em}.h1s{font-size:68px;margin-bottom:34px}
.hl{position:relative;z-index:0;white-space:nowrap}.hl:after{content:"";position:absolute;left:-4px;right:-4px;bottom:4px;height:38%;background:#ffe45c;z-index:-1;transform-origin:left;transform:scaleX(var(--m,0))}.hl.b:after{background:#bcd5ff}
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
.heat{display:grid;gap:8px;align-items:center}.hd{font:700 32px P;color:#8a9099;text-align:center;padding-bottom:4px}.hn{font:700 38px P}.hc{height:80px;border-radius:12px;display:flex;align-items:center;justify-content:center;font:700 36px P;color:#111418}.hc.w{color:#fff}.hc.na{background:#f0f0ec;color:#b4b8be}
.ld .row{height:100px;gap:14px}.ld .lh{height:52px;font:600 26px P;color:#8a9099}.ld .d{width:44px;font:700 34px P;color:#8a9099}.ld .n{flex:1;white-space:nowrap}.ld b{font:700 40px P}.ld em{font:500 30px P;color:#7b818a;margin-left:12px}.ld .p{width:196px;text-align:center;flex:none}.ld .pill{min-width:0;font-size:33px;padding:10px 0}.ld .nx{font:600 30px P;color:#8a9099}.ld.many .row{height:84px}.ld.many .lh{height:48px}.ld.many .pill{padding:7px 0}.heat.many .hc{height:70px}
.wy .row{height:128px}.wl{flex:1}.wl b{display:block;font:700 40px P}.wl span{font:500 32px P;color:#5b616b}.ws{white-space:nowrap;font:700 32px P;border-radius:12px;padding:12px 20px;background:#ececE8;color:#5b616b}.ws.up{background:#ffe9ec;color:#e0243b}.ws.dn{background:#e9f1ff;color:#1b64da}
/* 후킹 표지(첫 장, 12-15): 카드 전체를 덮는 어두운 바탕 + 빨간 빛, 흰 큰 제목, 큰 숫자. 형광펜은 글자색(노랑·하늘)+밑줄로 */
.sc.hk{left:0;right:0;top:0;bottom:0;z-index:5;padding:64px 84px 76px;justify-content:space-between;color:#fff;background:radial-gradient(900px 620px at 92% 6%,rgba(200,16,46,.55),transparent 62%),radial-gradient(700px 500px at 0% 100%,rgba(200,16,46,.22),transparent 60%),#121417}
.hk-top{display:flex;align-items:center;gap:16px;font:600 26px P;color:#a9afb8}.hk-top img{width:40px;height:40px;border-radius:9px}.hk-lb{margin-left:auto;font:700 26px P;color:#fff;background:#c8102e;border-radius:999px;padding:8px 20px}
.hk-body{display:flex;flex-direction:column}
.hk-kick{align-self:flex-start;font:800 34px P;color:#fff;background:#c8102e;border-radius:12px;padding:10px 22px;margin-bottom:34px;letter-spacing:-.01em}
.hk-t{font:900 112px/1.14 P;letter-spacing:-.05em;color:#fff;word-break:keep-all}
.hk .hl{color:#ffe45c}.hk .hl:after{background:#ffe45c;height:9px;bottom:-2px;opacity:.9}.hk .hl.b{color:#8fc0ff}.hk .hl.b:after{background:#8fc0ff}.hk-sub .hl:after{height:5px;bottom:-4px}
.hk-t .sk{color:#7d838c}.hk-t b{color:#ff5a6a}
.hk-big{margin-top:56px}.hk-big .k{font:700 34px P;color:#a9afb8;margin-bottom:6px}.hk-big .v{display:flex;align-items:center;gap:8px;font:900 176px/1 P;letter-spacing:-.05em;white-space:nowrap;color:#fff}
.hk-big .v.up-t{color:#ff4d5e}.hk-big .v.dn-t{color:#5fa0ff}.hk-big .v i{display:inline-flex;width:112px;height:112px}.hk-big .v svg{width:100%;height:100%}.hk-big .v svg path{stroke-width:5}
.hk-foot{display:flex;align-items:flex-end;justify-content:space-between;gap:30px}.hk-sub{font:600 42px/1.4 P;color:#d4d8de}.hk-sub b{color:#fff;font-weight:800}.hk-go{flex:none;font:800 32px P;color:#121417;background:#fff;border-radius:999px;padding:14px 28px}
/* 영상 효과(12-07): 위→아래 읽는 순서대로 줄마다 노란빛이 한 번 스치고, 그 줄의 숫자·칩만 한 번 팡·반짝. 반복 없음. 카드(정지)에선 숨김 */
.pill,.chip,.day{background-image:linear-gradient(105deg,transparent calc(var(--sh,-1)*170% - 70%),rgba(255,255,255,.6) calc(var(--sh,-1)*170% - 50%),transparent calc(var(--sh,-1)*170% - 30%))!important}
.hl{display:inline-block}.st{position:relative}
.flash{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none;z-index:9}
body.card .flashbody.card .pill,body.card .chip,body.card .day{background-image:none!important}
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
${S.map((s, i) => `<div class="sc${s.kind === "hook" ? " hk" : ""}" id="s${i}">${s.h}</div>`).join("")}</div>
<script>const S=${JSON.stringify(S.map(({ start, len }) => ({ start, len })))},TOTAL=${TOTAL};
const cl=x=>Math.max(0,Math.min(1,x)),eo=p=>1-Math.pow(1-p,3),bn=x=>{const n=7.5625,d=2.75;if(x<1/d)return n*x*x;if(x<2/d)return n*(x-=1.5/d)*x+.75;if(x<2.5/d)return n*(x-=2.25/d)*x+.9375;return n*(x-=2.625/d)*x+.984375};
const sn=x=>Math.sin(Math.PI*cl(x)),ring=(e,k,c)=>{if(k>0&&k<.6){const q=k/.6;e.style.boxShadow='0 0 0 '+(16*eo(q))+'px rgba('+c+','+(.22*(1-q))+')'}else e.style.boxShadow=''};
window.render=t=>{document.querySelector('.bar i').style.width=100*cl(t/TOTAL)+'%';let fl=0;
 // 세로판 훅 줄: 첫 프레임부터 보이고(썸네일·스크롤 멈춤용), 살짝 커졌다 자리 잡은 뒤 노란 형광펜이 한 번 그어짐. 그 뒤엔 가만히
 {const r=document.querySelector('#rh .t'),q=cl(t/.45);r.style.transform='scale('+(r._f||1)*(1+.05*(1-eo(q)))+')';r.style.setProperty('--m',eo(cl((t-.35)/.55)))}
 S.forEach((s,i)=>{const el=document.getElementById('s'+i),L=t-s.start;if(L<0||L>=s.len){el.style.display='none';return}el.style.display='flex';
  // 휙: 장면이 오른쪽에서 휙 들어오고 왼쪽으로 휙 나감 + 넘어갈 때 하얀 번쩍
  const a=i===0?1:cl(L/.32),o=cl((s.len-L)/.32); // 첫 장면은 첫 프레임부터 다 보임(릴스·틱톡 첫 화면·썸네일)el.style.opacity=Math.min(a,o);el.style.transform='translateX('+((1-eo(a))*50-(1-eo(o))*50)+'px)';
    const h=el.querySelector('h1');if(h){const q=cl((L-.08)/.5);h.style.transform='scale('+(1+.025*Math.sin(Math.PI*q))+')';h.style.transformOrigin='left center'}
  const live=L<s.len-.6; // 끝나기 직전엔 다 멈춤(카드 = 정지 화면)
  el.querySelectorAll('[data-b]').forEach(e=>{const k=L-(+e.dataset.t),b=e.dataset.b;
   if(b==='drop'){const q=cl(k/.7),up=e.dataset.dir==='up';e.style.opacity=k<0?0:1;let y=up?34*(1-eo(q)):-34*(1-bn(q));e.style.transform='translateY('+y+'px)'}
   else if(b==='slide'){const q=cl(k/.4);e.style.opacity=q;e.style.transform='translateX('+(-30*(1-eo(q)))+'px)'}
   else if(b==='pop'){let z=k>0&&k<.45?Math.sin(Math.PI*k/.45)*.14:0;e.style.transform='scale('+(1+z)+')';
     ring(e,k,e.classList.contains('dn')?'27,100,218':'200,16,46');e.style.setProperty('--sh',k>.25&&k<.95?(k-.25)/.7:-1)}
   else if(b==='pulse'){let z=k>0&&k<.5?Math.sin(Math.PI*k/.5)*.1:0;e.style.transform='scale('+(1+z)+')';
     const c=e.classList.contains('dn-t')?'27,100,218':'224,36,59',g=k>0&&k<1.1?sn(k/1.1):0;e.style.textShadow=g?'0 0 '+(18*g)+'px rgba('+c+','+(.3*g)+')':'';}
   else if(b==='mark'){e.style.setProperty('--m',eo(cl(k/.5)));const z=k>.45&&k<.85?sn((k-.45)/.4)*.08:0;e.style.transform='scale('+(1+z)+')'}
   else if(b==='shake'){const q=cl(k/.7);e.style.transform='translateX('+(k>0&&k<.7?Math.sin(k*42)*12*(1-q):0)+'px)'}
   else if(b==='focus'){const z=k>0&&k<.6?sn(k/.6):0;e.style.background=z?'rgba(255,228,92,'+(.22*z)+')':'';e.style.borderRadius='10px'}
   else if(b==='glow'){ring(e,k,'200,16,46');const z=k>0&&k<.45?Math.sin(Math.PI*k/.45)*.04:0;e.style.transform='scale('+(1+z)+')'}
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
  // 12-11: JPEG 프레임은 full range(yuvj)라 그대로 두면 안드로이드 텔레그램 등에서 바탕이 크림↔회색으로 깜빡임 → 일반 영상 범위(tv, bt709)로 바꿔 구움
  const FPS = 30, N = Math.round(TOTAL * FPS), raw = path.join(outDir, "_raw.mp4");
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-", "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-c:v", "libx264", "-crf", "18", "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", raw], { stdio: ["pipe", "inherit", "inherit"] });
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
