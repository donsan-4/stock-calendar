/* 테마사전 (themes.html, 12-23 사용자 "우주를 검색하면 관련 종목이 쫙 깔끔하게", "마인드맵같이", "원 하나에서 양쪽으로")
 *  가운데 원 = 테마(또는 종목), 양쪽 가지 = 갈래, 그 아래 = 종목. 미국 종목을 가운데 두면 엮인 국내 종목이 나옴("블룸에너지 -> 두산퓨얼셀, 비나텍 이런식으로도"). 자료는 data/themedict.js */
(() => {
  // ── 검색 (tests/themedict.test.mjs 에서도 씀) ──
  const norm = (s) => String(s || "").toLowerCase().replace(/[\s·,./()&-]/g, "");
  const parseStock = (s) => { const i = s.indexOf("="), a = i < 0 ? s : s.slice(0, i); return { name: a.replace(/\*$/, ""), top: a.endsWith("*"), memo: i < 0 ? "" : s.slice(i + 1) }; };
  function index(DICT, US = []) {
    const themes = [...DICT, ...US].map((t, i) => ({ name: t.n, us: i >= DICT.length, news: t.news || [], none: t.none || "", keys: [t.n, ...t.n.split(","), ...t.k].map(norm).filter(Boolean), branches: t.b.map(([name, ss, soft]) => ({ name, soft: !!soft, stocks: ss.map(parseStock) })) }));
    const stocks = new Map(); // 종목 → 들어 있는 자리들
    for (const t of themes) for (const b of t.branches) for (const s of b.stocks) { if (!stocks.has(s.name)) stocks.set(s.name, []); stocks.get(s.name).push({ theme: t, branch: b, memo: s.memo }); }
    return { themes, stocks };
  }
  // 연관테마: 같은 종목이 많이 겹치는 테마 순(2종목 이상). [테마, 겹치는 종목들]
  function related(ix, name, max = 6) {
    const m = new Map();
    for (const b of ix.themes.find((t) => t.name === name).branches) for (const s of b.stocks) for (const { theme: t } of ix.stocks.get(s.name)) {
      if (t.us || t.name === name) continue;
      if (!m.has(t.name)) m.set(t.name, []);
      m.get(t.name).push(s.name);
    }
    return [...m].filter(([, ss]) => ss.length > 1).sort((a, b) => b[1].length - a[1].length).slice(0, max);
  }
  // 받침에 맞춰 '로 / 으로' (방산으로, 반도체로, 철강으로, 의료AI로)
  const ro = (s) => { const c = s.charCodeAt(s.length - 1) - 0xac00, j = c >= 0 && c < 11172 ? c % 28 : 0; return s + (j && j !== 8 ? "으로" : "로"); };
  // 점수 순: 테마 이름·별칭이 똑같음 > 종목 이름이 똑같음 > 앞 글자가 같음 > 들어 있음
  function find(ix, q) {
    const k = norm(q);
    if (!k) return [];
    const out = [];
    for (const t of ix.themes) {
      const br = t.branches.some((b) => b.name.split(",").some((x) => norm(x) === k));
      const sc = norm(t.name) === k ? 100 : t.keys.includes(k) ? 95 : br ? 80 : t.keys.some((x) => x.startsWith(k)) ? 70 : k.length > 1 && (t.keys.some((x) => x.includes(k)) || t.branches.some((b) => norm(b.name).includes(k))) ? 50 : 0;
      if (sc) out.push({ type: "theme", name: t.name, sc });
    }
    for (const n of ix.stocks.keys()) {
      const x = norm(n), sc = x === k ? 90 : x.startsWith(k) ? 60 : k.length > 1 && x.includes(k) ? 40 : 0;
      if (sc) out.push({ type: "stock", name: n, sc });
    }
    return out.sort((a, b) => b.sc - a.sc);
  }
  // 가지를 양쪽으로: 순서대로 더 짧은 쪽에 붙임(왼쪽 먼저)
  function split(branches) {
    const L = [], R = []; let l = 0, r = 0;
    for (const b of branches) { const h = b.stocks.length + 2; if (l <= r) { L.push(b); l += h; } else { R.push(b); r += h; } }
    return [L, R];
  }
  if (typeof window === "undefined" || !window.document) { globalThis.ThemeDict = { index, find, split, norm, related, ro }; return; }

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // 긴 이름은 낱말 사이에서만 줄이 바뀌게(AST/스페이스/모바일, 한화에어로/스페이스)
  const nm = (s) => esc(s).replace(/([가-힣A-Z])(?=에어로|스페이스모바일|테크놀로지|벤처투자|베스틸지주|머트리얼즈|첨단소재|전자재료|동양철관|하이메탈|머티리얼즈|솔루션|마린엔진|인베스트먼트|엔터테인먼트|벤처스|로보틱스|시스템|어플라이언스|이노베이션|사이언스|홀딩스|오토메이션|케미컬|일렉트로닉스|바이오$)/g, "$1<wbr>").replace(/(에어로|디펜스앤)(?=스페이스)|(스페이스)(?=모바일)/g, "$&<wbr>");
  // 갈래 이름은 쉼표 뒤에서 먼저 줄이 바뀌게
  const br = (s) => (s.includes(", ") ? s.split(", ").map((x, i, a) => `<span>${esc(x)}${i < a.length - 1 ? "," : ""}</span>`).join(" ") : nm(s));
  const DICT = window.THEME_DICT || [], IX = index(DICT, window.THEME_US), INFO = window.THEME_STOCK || {};
  const CODES = window.STOCK_CODES || {}, CODES2 = window.THEME_CODES || {};
  const HOME = DICT[0]?.n || "";
  const isMobile = () => matchMedia("(max-width: 900px), (pointer: coarse)").matches;
  const stockUrl = (n) => {
    const c = CODES[n] || CODES2[n];
    if (c) return isMobile() ? `https://m.stock.naver.com/domestic/stock/${c}/total` : `https://finance.naver.com/item/main.naver?code=${c}`;
    return `https://search.naver.com/search.naver?query=${encodeURIComponent(n + " 주가")}`;
  };

  // ── 다크 모드 (다른 페이지와 같은 저장값) ──
  $("themeBtn").addEventListener("click", () => {
    const el = document.documentElement, cur = el.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"), next = cur === "dark" ? "light" : "dark";
    el.dataset.theme = next;
    try { localStorage.setItem("sc:theme", JSON.stringify(next)); } catch {}
  });

  // ── 마인드맵 ──
  let cur = null;
  // 뒤로가기: 메인에서 바로 왔으면 보던 자리 그대로, 사전 안에서 옮겨 다녔거나 링크로 들어왔으면 메인으로
  let moved = false;
  document.querySelector(".sub-back").addEventListener("click", (e) => {
    let from = null; try { from = new URL(document.referrer); } catch {}
    if (!moved && history.length > 1 && from?.origin === location.origin && !/themes\.html$/.test(from.pathname)) { e.preventDefault(); history.back(); }
  });
  const leaf = (s) => `<li><button type="button" class="td-s${s.top ? " top" : ""}" data-s="${esc(s.name)}">${nm(s.name)}</button></li>`;
  const side = (bs, cls, from) => `<div class="td-side ${cls}">${bs.map((b) => `<section class="td-b${b.soft ? " soft" : ""}" style="--c:var(--b${from.indexOf(b) % 6})"><h3>${b.go ? `<button type="button" class="td-p" data-t="${esc(b.go)}">${br(b.name)}</button>` : `<span class="td-p">${br(b.name)}</span>`}</h3><ul>${b.stocks.map(leaf).join("")}</ul></section>`).join("")}</div>`;
  // 원 안 이름: 원을 넘지 않을 때까지 조금씩 작게
  function fit(hub) {
    const b = hub.firstElementChild, r = document.createRange();
    b.style.fontSize = ""; r.selectNodeContents(b);
    for (let f = parseFloat(getComputedStyle(b).fontSize); f > 10; f -= 0.5) {
      const q = r.getBoundingClientRect();
      if (Math.hypot(q.width, q.height) <= hub.offsetWidth - 10 && q.height <= hub.offsetHeight - 30) break;
      b.style.fontSize = `${f - 0.5}px`;
    }
  }
  function draw() {
    const map = $("tdMap"), svg = map.querySelector("svg"), hub = map.querySelector(".td-hub");
    if (!svg || !hub) return;
    fit(hub);
    const o = map.getBoundingClientRect(), h = hub.getBoundingClientRect();
    const cx = h.left + h.width / 2 - o.left, cy = h.top + h.height / 2 - o.top, r = h.width / 2;
    svg.setAttribute("viewBox", `0 0 ${o.width} ${o.height}`);
    let d = ""; const dash = (b) => (b.classList.contains("soft") ? " s" : "");
    for (const b of map.querySelectorAll(".td-b")) {
      const left = !!b.closest(".l"), sg = left ? -1 : 1, p = b.querySelector(".td-p").getBoundingClientRect();
      const px = (left ? p.right : p.left) - o.left, py = p.top + p.height / 2 - o.top;
      // 원 둘레에서 가지 쪽으로 조금씩 벌어져 나감
      const a = Math.max(-1.15, Math.min(1.15, Math.atan2(py - cy, Math.abs(px - cx) + r * 1.6)));
      const sx = cx + sg * r * Math.cos(a), sy = cy + r * Math.sin(a), mx = (sx + px) / 2;
      d += `<path class="m${dash(b)}" style="stroke:${getComputedStyle(b).getPropertyValue("--c")}" d="M${sx} ${sy}C${mx} ${sy} ${mx} ${py} ${px} ${py}"/>`;
      const ls = [...b.querySelectorAll(".td-s")].map((x) => x.getBoundingClientRect());
      const wide = getComputedStyle(b).display === "flex";
      for (const q of ls) {
        const ly = q.top + q.height / 2 - o.top, lx = (left ? q.right : q.left) - o.left;
        if (wide) { const ex = (left ? p.left : p.right) - o.left, m2 = (ex + lx) / 2; d += `<path class="${dash(b)}" style="stroke:${getComputedStyle(b).getPropertyValue("--c")}" d="M${ex} ${py}C${m2} ${py} ${m2} ${ly} ${lx} ${ly}"/>`; }
        else { const vx = px + sg * 7; d += `<path class="${dash(b)}" style="stroke:${getComputedStyle(b).getPropertyValue("--c")}" d="M${vx} ${p.bottom - o.top}V${ly - 7}Q${vx} ${ly} ${vx + sg * 7} ${ly}"/>`; }
      }
    }
    svg.innerHTML = d;
  }
  function show(x, push) {
    let bs, n;
    if (x.type === "theme") {
      const t = IX.themes.find((y) => y.name === x.name); bs = t.branches;
      n = new Set(bs.flatMap((b) => b.stocks.map((s) => s.name))).size;
    } else bs = IX.stocks.get(x.name).map(({ theme, branch }) => ({ name: theme.name, go: theme.name, soft: branch.soft, stocks: branch.stocks.filter((s) => s.name !== x.name).slice(0, 6) }));
    cur = x;
    const [L, R] = split(bs);
    $("tdMap").innerHTML = `<svg aria-hidden="true"></svg>${side(L, "l", bs)}<div class="td-mid"><div class="td-hub${x.name.length > 4 ? " long" : ""}"><b>${br(x.name)}</b><span>${x.type === "theme" ? `${n}종목` : `${bs.length}갈래`}</span></div></div>${side(R, "r", bs)}`;
    const t = x.type === "theme" && IX.themes.find((y) => y.name === x.name);
    $("tdNote").textContent = !t ? "이 종목과 엮인 테마, 미국 종목이에요. 이름을 누르면 전체가 펼쳐져요."
      : t.us ? `${t.none ? `${t.none} ` : ""}실선은 기사로 확인한 관계, 점선은 같은 업종이라 함께 움직이는 종목이에요.`
      : "굵은 이름은 2023년 8월부터 쌓인 기록에서 이 테마로 10일 이상 묶인 종목이에요. 종목을 누르면 재료와 연관기업이 나와요.";
    more(t, x.name);
    $("tdNote").hidden = false; $("tdNone").hidden = true; $("tdMap").hidden = false;
    for (const b of document.querySelectorAll(".td-all [data-t]")) b.setAttribute("aria-pressed", String(x.type === "theme" && b.dataset.t === x.name));
    closeCard();
    draw();
    document.title = `${x.name} 관련 종목 · 테마사전 · 돈산 국장노트`;
    if (push) moved = true;
    if (push) try { history.pushState(null, "", `?q=${encodeURIComponent(x.name)}`); } catch {}
  }
  // 재료 한 줄: 날짜 + 내용(누르면 기사)
  const day = (s) => s.split("-").join("."); // 2026-12-23 → 2026.12.23
  const news = (ms) => `<ul class="td-n">${ms.map(([d, t, u]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener"><span>${esc(day(d))}</span>${esc(t)}</a></li>`).join("")}</ul>`;
  const row = (h, body, tag = "h4") => (body ? `<${tag} class="${tag === "h3" ? "td-h3" : ""}">${h}</${tag}>${body}` : "");
  const facts = (info, tag) => row("재료", info.m && news(info.m), tag)
    + row("연관기업", info.r && `<ul class="td-k">${info.r.map(([k, x, u]) => `<li><span>${esc(k)}</span>${IX.stocks.has(x) ? `<button type="button" class="td-s" data-s="${esc(x)}">${esc(x)}</button>` : `<b>${esc(x)}</b>`}<a href="${esc(u)}" target="_blank" rel="noopener" aria-label="${esc(x)} 관계 근거">근거</a></li>`).join("")}</ul>`, tag);
  // 지도 아래: 테마 공통 재료, 연관테마(겹치는 종목). 종목이 가운데면 그 종목의 재료, 연관기업
  function more(t, n) {
    const rel = t && !t.us ? related(IX, t.name) : [];
    $("tdMore").innerHTML = !t ? facts(INFO[n] || {}, "h3") : `${t.news.length ? `<h3 class="td-h3">최근 재료</h3>${news(t.news)}` : ""}${rel.length ? `<h3 class="td-h3">연관테마</h3><dl class="td-r">${rel.map(([n, ss]) => `<div><dt><button type="button" data-t="${esc(n)}">${br(n)}</button></dt><dd>${ss.slice(0, 6).map((s) => `<button type="button" class="td-s" data-s="${esc(s)}">${nm(s)}</button>`).join("")}${ss.length > 6 ? `<span>외 ${ss.length - 6}종목</span>` : ""}</dd></div>`).join("")}</dl>` : ""}`;
  }
  function none(q) {
    cur = null;
    $("tdMap").hidden = true; $("tdNote").hidden = true; more(null); closeCard();
    $("tdNone").hidden = false; $("tdNone").textContent = `'${q}'는 아직 사전에 없어요. 아래 테마에서 골라 보세요.`;
  }

  // ── 종목 카드 (아래에서 올라옴) ──
  function openCard(n) {
    const at = IX.stocks.get(n) || [], here = at.find((a) => cur?.type === "theme" && a.theme.name === cur.name);
    const spot = here || at[0], memo = spot ? spot.memo || spot.branch.name : "", info = INFO[n] || {};
    const us = at.filter((a) => a.theme.us), th = at.filter((a) => !a.theme.us);
    // 이 종목이 테마로 묶인 날 수(모아 둔 기록 전체)
    const days = th.map((a) => [a.theme.name, window.THEME_DAYS?.[a.theme.name]?.[n]]).filter(([, x]) => x)
      .map(([t, [c, last]]) => `<p class="td-d">${esc(ro(t))} 묶인 날 <b>${c}일</b>, 최근 ${esc(day(last))}</p>`).join("");
    const chip = (a) => `<button type="button" data-t="${esc(a.theme.name)}"${cur?.name === a.theme.name ? ' aria-pressed="true"' : ""}>${esc(a.theme.name)}</button>`;
    $("tdCard").innerHTML = `<div class="td-c-h"><b>${esc(n)}</b><button type="button" class="td-x" aria-label="닫기">×</button></div>${memo ? `<p>${esc(memo)}</p>` : ""}${days}<div class="td-c-b">`
      + facts(info)
      + row("미국 종목", us.length && `<div class="td-c-t">${us.map(chip).join("")}</div>`)
      + row("테마", th.length && `<div class="td-c-t">${th.map(chip).join("")}</div>`)
      + `</div><a class="td-go" href="${esc(stockUrl(n))}" target="_blank" rel="noopener">네이버증권에서 차트 보기</a>`;
    $("tdCard").hidden = false;
    for (const b of document.querySelectorAll(".td-s")) b.classList.toggle("on", b.dataset.s === n);
  }
  function closeCard() { $("tdCard").hidden = true; for (const b of document.querySelectorAll(".td-s.on")) b.classList.remove("on"); }

  // ── 검색창 ──
  const input = $("tdQ"), sug = $("tdSug");
  const hideSug = () => { sug.hidden = true; input.setAttribute("aria-expanded", "false"); };
  function suggest() {
    const r = find(IX, input.value).slice(0, 8);
    sug.innerHTML = r.map((x) => `<li><button type="button" data-k="${x.type}" data-n="${esc(x.name)}"><b>${esc(x.name)}</b><span>${x.type === "stock" ? "종목" : IX.themes.find((t) => t.name === x.name).us ? "미국 종목" : "테마"}</span></button></li>`).join("");
    sug.hidden = !r.length; input.setAttribute("aria-expanded", String(!!r.length));
  }
  const pick = (x) => { input.value = x.name; input.blur(); hideSug(); show(x, true); };
  input.addEventListener("input", suggest);
  input.addEventListener("focus", () => { input.select(); });
  $("tdForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = input.value.trim(); if (!q) return;
    const r = find(IX, q)[0];
    if (r) pick(r); else { hideSug(); none(q); }
  });
  document.addEventListener("click", (e) => {
    const s = e.target.closest("#tdSug [data-n]"); if (s) return pick({ type: s.dataset.k, name: s.dataset.n });
    if (!e.target.closest("#tdForm")) hideSug();
    const t = e.target.closest("[data-t]"); if (t) { pick({ type: "theme", name: t.dataset.t }); if (t.closest(".td-all, #tdCard, #tdMore")) scrollTo({ top: $("tdForm").getBoundingClientRect().top + scrollY - document.querySelector(".masthead").offsetHeight - 12, behavior: "smooth" }); return; }
    const l = e.target.closest(".td-s"); if (l) return openCard(l.dataset.s);
    if (e.target.closest(".td-x") || !e.target.closest("#tdCard")) closeCard();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { hideSug(); closeCard(); } });

  // ── 시작 ──
  function fromUrl() {
    const q = new URLSearchParams(location.search).get("q");
    const r = q ? find(IX, q)[0] : { type: "theme", name: HOME };
    input.value = q ? (r ? r.name : q) : "";
    if (r) show(r); else none(q);
  }
  const all = (us) => IX.themes.filter((t) => t.us === us).map((t) => `<button type="button" data-t="${esc(t.name)}" aria-pressed="false">${esc(t.name)}</button>`).join("");
  $("tdAll").innerHTML = all(false); $("tdUs").innerHTML = all(true);
  if (window.THEME_DICT_DAY) $("tdDay").textContent = `${day(window.THEME_DICT_DAY)} 기준`;
  fromUrl();
  addEventListener("popstate", fromUrl);
  new ResizeObserver(draw).observe($("tdMap"));
  document.fonts?.ready.then(draw);
})();
