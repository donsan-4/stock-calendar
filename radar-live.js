/* 주도테마 탭 맨 위 '실시간 주도테마 BETA' (12-08 사용자: 장중만 탭 맨 위에 베타로)
 * 12-08 15:37 사용자 "장 끝나도 그대로 있어야지" → 늘 보임. 장중엔 1분마다 실시간, 장 끝나면 그날 마지막 화면,
 * 장 전·주말엔 마지막 거래일 화면(제목 옆에 날짜). 아래 하승훈 자료는 그대로.
 * 엔진은 radar.js(숨김 페이지 radar.html과 같음). 처음 보일 때만 radar.css·radar.js·themes-hist.js를 불러옴. 전체는 radar.html. */
(() => {
  const RAW = "https://raw.githubusercontent.com/donsan-4/stock-calendar/movers-data/";
  const V = "20261231-spd";
  const kst = () => new Date(Date.now() + 9 * 3600e3);
  const kDay = () => kst().toISOString().slice(0, 10);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // 12-09: 브랜치 raw는 5분씩 묵힘 → app.js가 만든 dsMovers(최신 sha 고정 주소)를 먼저 씀
  const get = (p) => (window.dsMovers ? window.dsMovers(p) : fetch(`${RAW}${p}?t=${Math.floor(Date.now() / 60000)}`, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null))).catch(() => null);
  const money = (v) => (v >= 10000 ? `${(v / 10000).toFixed(1)}조` : `${Math.round(v).toLocaleString()}억`);
  // 테마 색은 theme-color.js가 조회순위와 같이 정함(12-24 사용자 "위아래 색깔 통일"). 여기선 화면에 뜬 테마 이름만 알려 줌
  let SHOWN = []; // 지금 화면의 카드 이름 전부
  const isSolo = (n) => /^개별\s*이슈/.test(n); // 개별이슈는 테마가 아니라 회색(비중 막대와 같게)
  const setTC = (lead) => window.ThemeColor.show({ card: [...SHOWN, ...lead.slice(0, 5)].filter((n) => !isSolo(n)), more: lead.filter((n) => !isSolo(n)) });
  const tc = (n) => (isSolo(n) ? "var(--line-strong)" : window.ThemeColor.deep(n));
  // 카드 머리 색 진하기(%): 돈이 많이 붙은 테마일수록 진하게, 가장 작은 카드도 색은 보이게 13부터. 반도체 대형주는 늘 대금이 커서 기준(max)에서 뺌
  const tint = (sum, max) => Math.round(13 + 15 * Math.sqrt(Math.min(1, Math.max(0, sum || 0) / (max || 1))));
  let maxSum = 0;
  const CARDS = 6, ROWS = 3, MAXS = 9; // 테마 카드 4 → 6(12-29 사용자 "테마카드가 딱 6개가 끝인가?" → 6개로 "ㅇㅇ"). // 12-08 사용자 "옆으로 스와이프" "6개까진" → 3개씩 두 장. 12-29 사용자 "다 들어가야된다고 원래.. 그래야 시장을 제대로 반영하지" → 세 장(9개)까지
  // ?rdlive=1 이면 장 밖에도 마지막 장중 자료로 보여 줌(확인용)
  const force = /[?&]rdlive=1/.test(location.search);
  // 12-08 사용자 "다 넥장 nxt krx 다 돌아야돼": NXT 프리(08:00~09:00) · KRX 정규장 · NXT 애프터(~20:00) 모두 1분 갱신
  const sess = () => { const n = kst(), d = n.getUTCDay(), hm = n.toISOString().slice(11, 16); if (d < 1 || d > 5) return ""; return hm >= "08:00" && hm < "09:00" ? "pre" : hm >= "09:00" && hm < "15:31" ? "krx" : hm >= "15:31" && hm < "20:05" ? "after" : ""; };
  const live = () => !!sess();

  const loaded = new Map();
  const script = (src) => loaded.get(src) || loaded.set(src, new Promise((res) => {
    const s = document.createElement("script"); s.src = src; s.onload = () => res(); s.onerror = () => { loaded.delete(src); res(); }; // 못 받았으면 다음 갱신 때 다시
    document.head.append(s);
  })).get(src);
  function css() {
    if (document.querySelector("link[data-rdlive]")) return;
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = `radar.css?v=${V}`; l.dataset.rdlive = "1"; document.head.append(l);
  }
  let AUTO = null;
  async function deps() {
    css();
    if (!window.THEME_HIST) await script("data/themes-hist.js?v=20261229-sun");
    if (!window.THEME_RECENT) await script("data/themes-recent.js?v=20261208-1");
    if (!window.THEME_LONG) await script("data/themes-long.js?v=20261212-1"); // 긴 이력(후보 더하기용) — 못 받아도 레이더는 돎
    if (!window.THEME_OWN) await script("data/themes-own.js"); // 우리가 매일 묶어 쌓는 기록(하루 한 번 바뀜). 못 받아도 레이더는 돎
    if (!window.Radar) await script(`radar.js?v=${V}`);
    if (!AUTO) { AUTO = await get("themes-auto.json"); window.AUTO_TH = window.AUTO_TH || AUTO || undefined; }
  }

  // 가로 일봉 막대(radar.html과 같은 모양): 가운데 = 전일 종가, 몸통 = 시가→현재가, 가는 선 = 저가~고가, ±30%
  const isUL = (r) => r >= 29.5 && r <= 30.5; // 상한가는 +29.5~30.5%만(신규상장 첫날 +180% 등은 등락률 그대로)
  const pos = (v) => Math.max(0, Math.min(100, 50 + (v / 30) * 50));
  function dayBar(x) {
    const cur = x.rate, o = x.open ?? 0, h = Math.max(x.high ?? cur, cur, o), l = Math.min(x.low ?? Math.min(o, cur), cur, o);
    const a = pos(Math.min(o, cur)), b = pos(Math.max(o, cur));
    return `<span class="db${cur < o ? " dn" : ""}"><i class="w" style="left:${pos(l)}%;width:${pos(h) - pos(l)}%"></i><i class="bd" style="left:${a}%;width:${Math.max(1.2, b - a)}%"></i><i class="z"></i></span>`;
  }
  const naver = (code) => `https://m.stock.naver.com/domestic/stock/${code}/total`;
  // 12-18 사용자 "빨간 삼각 표시 한번 누르면 테마분류 나오게, 여러 테마가 있잖아 종목마다": 이름 앞 빨간 삼각 → 그 종목 테마 목록(오늘 카드 테마 먼저)
  let thOpen = "";
  // 펼친 칸의 테마도 누르면 테마사전으로(12-23 사용자 "아래거 누르면 테마사전으로 가야되는데")
  function thPop(x, th) {
    if (!window.Radar?.themesOf || !FILE) return "";
    const L = window.Radar.themesOf(x.name, window, mapDay(FILE.date), th && !/개별|^신규|대형주/.test(th) ? th : x.th);
    return `<div class="th-pop" role="group" aria-label="${esc(x.name)} 테마">${L.length ? L.map((t, i) => { const c = `tp-c${i === 0 ? " on" : ""}`, d = dictOf(t); return d ? `<a class="${c}" href="themes.html?q=${encodeURIComponent(d)}">${esc(t)}</a>` : `<span class="${c}">${esc(t)}</span>`; }).join("") : `<span class="tp-n">분류 기록이 아직 없어요</span>`}</div>`;
  }
  // 이름 길이(한글 1, 영문·숫자 0.75): 좁은 카드에서 긴 이름이 잘리지 않고 한 줄에 들어가게 글자를 그만큼만 줄임(12-23 사용자 "한줄로 나오게 해줘", radar.css .nm)
  const nameW = (s) => [...String(s || "가")].reduce((a, c) => a + (/[\x20-\x7e]/.test(c) ? 0.75 : 1), 0);
  function row(x, th) {
    const ul = isUL(x.rate), op = thOpen === x.name;
    return `<li class="${ul ? "ul" : ""}${op ? " tp-open" : ""}"><span class="nm" style="--n:${nameW(x.name)}"><button type="button" class="tht" data-n="${esc(x.name)}" aria-label="${esc(x.name)} 테마 보기" aria-expanded="${op}"></button><a class="stk${x.am ? " am" : ""}${x.e930 ? " e930" : ""}" href="${naver(x.code)}" target="_blank" rel="noopener">${esc(x.name)}</a></span><span class="r${x.rate < 0 ? " dn" : x.rate === 0 ? " z0" : ""}">${ul ? "↑" : x.rate > 0 ? "+" : ""}${x.rate.toFixed(2)}%</span>`
      + `<span class="p${x.rate < 0 ? " dn" : x.rate === 0 ? " z0" : ""}">${x.price ? Math.round(x.price).toLocaleString() : ""}${ul && x.upT ? `<em>${x.upT}</em>` : ""}${x.day1 ? "<em>신규상장</em>" : x.tag ? `<em class="tg">${esc(x.tag)}</em>` : ""}</span><span class="a">${x.amt > 0 ? money(x.amt) : ""}</span>${dayBar(x)}${op ? thPop(x, th) : ""}</li>`;
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest?.("#rdLive .tht");
    if (!b) return;
    e.preventDefault();
    const n = b.dataset.n, li = b.closest("li"), was = li.classList.contains("tp-open");
    document.querySelectorAll("#rdLive li.tp-open").forEach((x) => { x.classList.remove("tp-open"); x.querySelector(".th-pop")?.remove(); x.querySelector(".tht")?.setAttribute("aria-expanded", "false"); });
    thOpen = was ? "" : n;
    if (!was) { const th = li.closest(".rd-card")?.dataset.th || ""; const x = { name: n, th: (window.RD_TH_ALL || {})[n] || "" }; li.classList.add("tp-open"); b.setAttribute("aria-expanded", "true"); li.insertAdjacentHTML("beforeend", thPop(x, th)); }
    const box = document.getElementById("rdLive"); if (box) html = box.innerHTML;
  });
  // 카드 테마 이름 → 테마사전(12-23 이용자 제안 "테마이름 누르면 테마사전으로"). 이름이 사전과 달라도(양자암호/보안, 증권·금융) 별칭으로 찾고, 없으면(신규주) 링크 없음
  const DICT_FIX = { "양자암호/보안": "정보보안", "시스템통합(SI)": "AI, 소프트웨어" }; // 양자암호/보안 카드는 보안주가 대부분
  let dictMap = null;
  function dictOf(name) {
    if (!dictMap) { dictMap = new Map(); for (const [n, ks] of Object.entries(window.THEME_NAMES || {})) for (const k of ks.split(" ")) dictMap.set(k, n); }
    const nz = (s) => s.toLowerCase().replace(/[\s·,./()&-]/g, "");
    const n = String(name || "").replace(/\s*(대형주|소부장|관련주|테마)$/, "");
    if (DICT_FIX[n] && dictMap.size) return DICT_FIX[n];
    for (const k of [n, ...n.split(/[/·,]/)]) { const hit = dictMap.get(nz(k)); if (hit) return hit; }
    return "";
  }
  window.rdDictOf = dictOf; // 시험용
  // 12-29 사용자 "한화솔루션 oci홀딩스는 태양광이지": 엔진은 태양광을 '신재생에너지'로 합쳐 셈 → 그날 사용자가 지정한 이름(SECTOR_TODAY)이 2종목↑이면 화면엔 그 이름
  function label(name) {
    const td = (window.SECTOR_TODAY || {})[mapDay(FILE?.date)] || {}, c = new Map();
    for (const v of Object.values(td)) { if (v === name) continue; let k = v; try { k = window.Radar.canon(v) || v; } catch (e) {} if (k === name) c.set(v, (c.get(v) || 0) + 1); }
    const best = [...c.entries()].sort((a, b) => b[1] - a[1])[0];
    return best && best[1] >= 2 ? best[0] : name;
  }
  function thName(name0) {
    const name = label(name0), d = dictOf(name0);
    return d ? `<a class="rd-dl" href="themes.html?q=${encodeURIComponent(d)}" aria-label="${esc(name)}, 테마사전에서 관련 종목 보기"><b>${esc(name)}</b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></a>` : `<b>${esc(name)}</b>`;
  }
  // 사전에 갔다가 뒤로 오면 누른 카드 자리로(12-23): 화면을 새로 그리는 동안 위 칸들이 늦게 차서 브라우저가 기억한 자리가 어긋남
  //  → 누를 때 카드 이름과 화면 높이를 적어 두고, 돌아오면 칸이 다 찰 때까지(최대 6초, 손대면 바로 그만) 그 높이에 맞춤
  const BACK = "sc:rdBack";
  document.addEventListener("click", (e) => {
    const c = e.target.closest?.("#rdLive .rd-dl, #rdLive a.tp-c")?.closest(".rd-card");
    if (c) try { sessionStorage.setItem(BACK, JSON.stringify([c.dataset.th, Math.round(c.getBoundingClientRect().top)])); } catch {}
  });
  (function backTo() {
    let v = null; try { v = JSON.parse(sessionStorage.getItem(BACK)); sessionStorage.removeItem(BACK); } catch {}
    if (!v || performance.getEntriesByType?.("navigation")[0]?.type !== "back_forward") return;
    history.scrollRestoration = "manual";
    const evs = ["touchstart", "wheel", "keydown", "mousedown"], end = Date.now() + 6000;
    const stop = () => { clearInterval(iv); evs.forEach((n) => removeEventListener(n, stop)); history.scrollRestoration = "auto"; };
    const iv = setInterval(() => {
      if (Date.now() > end) return stop();
      const c = [...document.querySelectorAll("#rdLive .rd-card")].find((x) => x.dataset.th === v[0]);
      const d = c?.offsetParent ? c.getBoundingClientRect().top - v[1] : 0;
      if (Math.abs(d) > 1) scrollBy({ top: d, behavior: "instant" });
    }, 80);
    evs.forEach((n) => addEventListener(n, stop, { passive: true }));
  })();
  // 카드는 늘 세 칸(머리·재료·종목): 나란히 놓인 두 카드의 칸 높이를 맞춤(12-09 사용자 "두 칸 높이 맞춰라", radar.css subgrid)
  function card(t, i) {
    const why = t.why ? (t.why.link === "" ? `<span class="rd-why">${esc(t.why.title)}</span>` : `<a class="rd-why" href="${/^https?:\/\//i.test(t.why.link || "") ? esc(t.why.link) : "radar.html"}" target="_blank" rel="noopener">${esc(t.why.title)}</a>`) : `<span class="rd-why rd-why0"></span>`;
    return `<article class="rd-card${i === 0 ? " top" : ""}${t.mega ? " mega" : ""}${t.etc ? " etc" : ""}${t.etc && !t.why ? " nowhy" : ""}${t.hot30 ? " hot30" : ""}" data-th="${esc(t.name)}" style="--tc:${tc(t.name)};--tk:${tint(t.sum, maxSum)}%"><div class="rd-h">${thName(t.name)}<span class="sum">${t.sum > 0 ? money(t.sum) : ""}</span></div>${why}<div class="rd-bd">${list(t.stocks, t.name)}</div></article>`;
  }
  // 테마 수급(12-08 사용자 "카드 밑 바, 순매수 빨강 순매도 파랑" → "한 화면(카드 안)에 하지 말고"): 카드 아래 따로 한 칸
  //  window.RD_INV = { t, kind: est|close, note, hasP, by: { 종목코드: [개인, 외인, 기관] } } — 테마 카드 종목들 순매수 합(억)
  // 12-08 사용자 "수급 버튼을 비중 막대 칸 오른쪽 아래에 두고 누르면 아래에 보이게" — 펼침은 기억
  let flowOpen = (() => { try { return localStorage.getItem("sc:rlFlow") === "1"; } catch (e) { return false; } })();
  // 12-15 사용자 "드러내 놓으면 별로, 수급 버튼 옆에", "거래대금 흐름": 1위 흐름은 '거래대금 흐름' 버튼을 눌렀을 때만(펼침 기억)
  let tlOpen = (() => { try { return localStorage.getItem("sc:rlTl") === "1"; } catch (e) { return false; } })();
  document.addEventListener("click", (e) => {
    const tb = e.target.closest?.("#rdLive .rl-tbtn");
    if (!tb && !e.target.closest?.("#rdLive .rl-fbtn")) return;
    if (tb) { tlOpen = !tlOpen; try { localStorage.setItem("sc:rlTl", tlOpen ? "1" : "0"); } catch (err) {} }
    else { flowOpen = !flowOpen; try { localStorage.setItem("sc:rlFlow", flowOpen ? "1" : "0"); } catch (err) {} }
    const b = document.getElementById("rdLive"); const bd = b?.querySelector(".rl-body"); if (!bd || !FILE) return;
    const ts = times(), at = atIdx < 0 ? null : ts[atIdx], R = window.Radar.build(FILE, window, NEWS, at); if (!R) return;
    bd.innerHTML = body(R, at); html = b.innerHTML;
  });
  function flows(R, at) {
    const I = window.RD_INV;
    // 12-09 사용자 "수급탭 지금 안 보인다": 버튼은 늘 두고, 자료가 없거나 되감기 중이면 이유 한 줄
    const note = (t) => `<div class="card rl-flow"><p class="rf-tt">테마 수급</p><p class="rf-ft">${t}</p></div>`;
    // 12-09 사용자 "수급탭 자꾸 없어지네": 카드를 옆으로 밀다 되감기 막대를 건드리면 '되감기 중엔 숨겨요'로, 카드 종목에 자료가 없으면 아예 빈칸으로 바뀌던 것
    //  → 되감기 중에도 지금 기준 수급을 그대로 보여 주고(밑줄에 '지금 기준'), 카드 종목 자료가 없으면 다음 추정 시각 한 줄
    const hm = kst().toISOString().slice(11, 16), nextM = ["09:40", "10:10", "11:30", "13:30", "14:40", "15:00", "15:50"].find((m) => m > hm);
    if (!I?.by || I.date !== FILE?.date) return note(FILE?.date === kDay() && hm < "09:45" ? "오늘 수급 추정치는 09:40쯤 첫 자료가 나와요" : "수급 자료를 불러오는 중이에요");
    const L = R.themes.slice(0, CARDS).map((t, i) => {
      const sum = [0, 0, 0]; let n = 0;
      for (const x of t.stocks) { const v = I.by[x.code]; if (!v) continue; n++; v.forEach((a, k) => { if (a != null) sum[k] += a; }); }
      return { t, i, sum, n };
    }).filter((x) => x.n);
    if (!L.length) return note(`지금 카드 종목은 수급 자료가 아직 없어요${FILE?.date === kDay() && nextM ? ` · 다음 추정 ${nextM}쯤` : ""}`);
    const cols = I.hasP ? [1, 2, 0] : [1, 2];
    const sc = Math.max(1, ...L.flatMap((x) => cols.map((k) => Math.abs(x.sum[k]))));
    const cell = (v) => { const w = Math.min(50, (Math.abs(v) / sc) * 50); return `<span class="c"><span class="bar"><i class="${v >= 0 ? "b" : "s"}" style="width:${w.toFixed(1)}%"></i></span><b class="${v >= 0 ? "b" : "s"}">${v > 0 ? "+" : ""}${Math.round(v).toLocaleString()}</b></span>`; };
    const name = ["개인", "외인", "기관"];
    return `<div class="card rl-flow${I.hasP ? " p3" : ""}"><p class="rf-tt">테마 수급 <span>${esc(I.note || "")} ${esc(I.t || "")}</span></p>`
      + `<div class="rf-r rf-hd"><span></span>${cols.map((k) => `<span>${name[k]}</span>`).join("")}</div>`
      + L.map((x) => `<div class="rf-r"><span class="th" style="--tc:${tc(x.t.name)}"><i></i>${esc(x.t.name)}</span>${cols.map((k) => cell(x.sum[k])).join("")}</div>`).join("")
      + `<p class="rf-ft">${at ? "되감기와 상관없이 지금 기준 · " : ""}카드에 든 종목(최대 6개) 순매수 합, 억 · ${I.kind === "close" ? "장 마감 잠정(저녁까지 조금 바뀔 수 있음)" : "장중 추정치(외인·기관만, 하루 5번, 마감과 차이 큼)"}</p></div>`;
  }
  // 카드 9종목 안에 오늘 지정 종목, 조회순위 종목(오르는 것)을 먼저(12-29 사용자 "다 들어가야된다고 원래.. 그래야 시장을 제대로 반영하지", 뷰노가 바이오 10번째라 안 보임)
  //  한도 9는 그대로, 넘치면 맨 뒤의 일반 종목과 바꾸고 순서는 원래 순서대로
  function topN(st, N = MAXS) {
    if (st.length <= N) return st;
    const td = (window.SECTOR_TODAY || {})[mapDay(FILE?.date)] || {}, V = window.VR_NOW, vs = new Set(V && FILE && V.date === FILE.date ? V.rows.map((x) => x.name) : []);
    const pri = (x) => x.rate > 0 && (!!td[x.name] || vs.has(x.name));
    const keep = new Set(st.slice(0, N)), add = st.slice(N).filter(pri);
    for (let i = N - 1; i >= 0 && add.length; i--) { const x = st[i]; if (!pri(x)) { keep.delete(x); keep.add(add.shift()); } }
    return st.filter((x) => keep.has(x));
  }
  function list(st, th) {
    const xs = topN(st), rw = (x) => row(x, th);
    if (xs.length <= ROWS) return `<ol class="rd-ls">${xs.map(rw).join("")}</ol>`;
    const pg = [];
    for (let i = 0; i < xs.length; i += ROWS) pg.push(`<ol class="rd-ls">${xs.slice(i, i + ROWS).map(rw).join("")}</ol>`);
    // PC(마우스)는 밀 수 없으니 점·‹ › 버튼을 눌러 넘김(12-08 사용자 "PC에선 어떻게 스와이프해?")
    return `<div class="rl-pw"><div class="rl-pg">${pg.join("")}</div><button type="button" class="rl-nv prev" aria-label="앞 종목" disabled>‹</button><button type="button" class="rl-nv next" aria-label="다음 종목">›</button></div>`
      + `<div class="rl-dots">${pg.map((_, i) => `<button type="button" aria-label="${i + 1}번째 장"${i ? "" : ' class="on"'}></button>`).join("")}</div>`;
  }

  // 앱이 탭 화면을 다시 그리면 #rdLive가 새로 생김 → 끝날 때 다시 찾고, 도는 중에 또 부르면 끝난 뒤 한 번 더
  let busy = false, again = false, html = "";
  // 장중(레이더가 보일 때) 전일 주도테마·주도주 칸은 맨 아래 접힌 바 하나로(12-08 사용자 "맨 아래 접기로, 바 하나로")
  // 장중엔 전일 자료(주도테마·주도주, 핫한 특징테마, 특징주, 신고가)를 맨 아래 접힌 바로 (2026-12-08 사용자)
  function wrap(b, nodes, lbl, sb) {
    const d = document.createElement("details"); d.className = "rl-prev";
    d.innerHTML = `<summary><span class="lbl">전일 ${esc(lbl)}</span>${sb ? `<span class="sb">${esc(sb)}</span>` : ""}</summary>`;
    d.append(...nodes); b.parentElement.append(d);
  }
  // 테마 알림 기록(12-08 사용자 "괜찮다 바로 배포"): 최근 것 위로 5개, 나머지는 '더 보기'
  const AL_SHOW = 3; // 12-19 사용자 "3개로 하고 나머지는 접기"
  let ALC = { key: "", all: [] };
  function alertsHtml(f, news, at) {
    // 12-08 사용자 "시간 바 밀리는 느낌": 알림 계산이 한 번에 ~0.3초(스냅샷마다 레이더 다시 계산) → 자료당 한 번만 계산하고 되감기 땐 그 시각까지만 거름(결과 같음 확인)
    // 1분마다 같은 자료를 새로 받아도(장 끝난 뒤 등) 내용이 같으면 다시 계산 안 함
    const key = `${f.date}|${lastT(f)}|${f.snaps?.length}|${news ? JSON.stringify(news).length : 0}|${window.AUTO_TH ? Object.keys(window.AUTO_TH).length : 0}`;
    // 12-17 속도 점검(사용자 "앱이 버벅여"): 이 계산이 자료가 바뀔 때마다(장중 1분마다) 폰에서 약 0.9초 화면을 멈춰 세움
    //  → 뒤에서 25ms씩 나눠 계산하고, 끝나면 다시 그림. 그동안은 바로 앞 기록(같은 날짜일 때만)을 그대로 보여 줌
    if (ALC.key !== key) {
      if (!window.Radar.alertsGen) { let all = []; try { all = window.Radar.alerts(f, window, news) || []; } catch (e) {} ALC = { key, all }; }
      else runAlerts(f, news, key);
    }
    const all = ALC.key.split("|")[0] === f.date ? ALC.all : [];
    const AL = (at ? all.filter((a) => a.t <= at) : all.slice()).reverse();
    if (!AL.length) return "";
    const li = (a, i) => `<li class="k-${a.kind}${i >= AL_SHOW ? " fx" : ""}"><span class="t">${esc(a.t)}</span><span class="x">${esc(a.text)}</span></li>`;
    return `<h3 class="sx-h rl-al-h">테마 히스토리 <span class="badge">${AL.length}건</span></h3><div class="card rl-al"><ol class="rd-al">${AL.map(li).join("")}</ol>`
      + (AL.length > AL_SHOW ? `<details class="rl-more"><summary>+${AL.length - AL_SHOW}개 더보기</summary><ol class="rd-al">${AL.slice(AL_SHOW).map((a) => li(a, 0)).join("")}</ol></details>` : "") + `</div>`;
  }
  let ALJ = null;
  function runAlerts(f, news, key) {
    if (ALJ === key) return;
    ALJ = key;
    let it = null;
    try { it = window.Radar.alertsGen(f, window, news); } catch (e) {}
    const step = () => {
      if (ALJ !== key) return; // 더 새 자료로 계산이 다시 시작됨
      const s = performance.now(); let r = { done: true, value: [] };
      try { if (it) do r = it.next(); while (!r.done && performance.now() - s < 25); } catch (e) { r = { done: true, value: [] }; }
      if (!r.done) { setTimeout(step, 0); return; }
      ALC = { key, all: r.value || [] }; ALJ = null;
      const re = () => { if (busy || playing) { setTimeout(re, 200); return; } if (ALC.key !== key) return; html = compose(); paint(); };
      re();
    };
    setTimeout(step, 0);
  }
  // 돈 비중 막대(12-08 사용자 "이건 왜 없어졌나"): radar.html과 같은 막대+범례, 개별이슈는 회색
  function mix(R) {
    const tl = playing ? "" : tline(R); if (!tl) setTC(R.themes.map((t) => t.name)); // 색 번호는 지난 시각 테마까지 한 번에 정해 위·아래 막대·카드 색을 맞춤
    const solo = R.solo.reduce((a, x) => a + x.amt, 0), tot = R.themes.reduce((a, t) => a + t.sum, 0) + solo;
    if (!tot) return playing ? `<div class="rd-mix card"><div class="mx-bar"><i class="etc" style="flex:1"></i></div><div class="mx-lg"><span class="mx-none">아직 같이 오르는 테마가 없어요</span></div></div>` : ""; // 다시보기 첫 장면(08:00)엔 테마가 아직 없어도 자리는 둠
    return `<div class="rd-mix card"><div class="mx-bar">${R.themes.map((t, i) => `<i style="flex:${t.sum};--tc:${tc(t.name)}"></i>`).join("")}${solo ? `<i class="etc" style="flex:${solo}"></i>` : ""}</div>`
      + `<div class="mx-lg">${R.themes.filter((t, i) => i < 5 || t.hot30).map((t) => `<span${t.hot30 ? " data-hot" : ""} style="--tc:${tc(t.name)}"><i></i>${esc(label(t.name))} <b>${Math.round((t.sum / tot) * 100)}%</b></span>`).join("")}</div>`
      + (tl && tlOpen ? tl : "")
      + (FILE ? `<div class="rl-btns">${tl ? `<button type="button" class="rl-fbtn rl-tbtn${tlOpen ? " on" : ""}" aria-expanded="${tlOpen}">거래대금 흐름<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3"/></svg></button>` : ""}<button type="button" class="rl-fbtn${flowOpen ? " on" : ""}" aria-expanded="${flowOpen}">수급<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3"/></svg></button></div>` : "") + `</div>`;
  }
  // 시간대별 돈 이동(12-14 사용자 "타임라인 대신 우린 바가 있는 거 아닌가?" → 티마 타임라인보다 한눈에):
  //  지금 막대 아래에 10:00·12:30·마감 막대를 가늘게 쌓아 '오전엔 A, 오후엔 B'를 바로 비교. 보고 있는 시각(되감기 포함)보다 앞선 시각만.
  //  1위가 바뀌었거나 한 테마 비중이 5%p↑ 늘면 그 막대 밑에 테마+그 시각 재료 한 줄. 색은 위 막대와 같은 테마 색
  const TL_CP = [["09:30", "09:30"], ["10:00", "10:00"], ["12:30", "12:30"], ["15:30", "마감"]];
  const TLC = new Map();
  function tlBuild(t) {
    const k = `${FILE.date}|${FILE.src || ""}|${t}|${NEWS ? JSON.stringify(NEWS).length : 0}`;
    if (!TLC.has(k)) { let R = null; try { R = window.Radar.build(FILE, window, NEWS, t); } catch (e) {} if (TLC.size > 40) TLC.clear(); TLC.set(k, R); }
    return TLC.get(k);
  }
  const tlShare = (R) => {
    const solo = R.solo.reduce((a, x) => a + x.amt, 0), tot = R.themes.reduce((a, t) => a + t.sum, 0) + solo;
    return { tot, solo, m: new Map(R.themes.map((t) => [t.name, tot ? (t.sum / tot) * 100 : 0])) };
  };
  function tline(R) {
    // 12-15 사용자 "돈비중흐름 난해해": 가는 막대 여러 줄 대신 '1위 이어달리기' 한 줄. 같은 1위가 이어지면 하나로, 누르면 그 시각으로
    if (!FILE || FILE.src === "pre" || !R?.t) return "";
    const all = times(), ts = all.filter((x) => x >= "09:00"), rows = [], seen = new Set();
    for (const [cp, lb] of TL_CP) {
      if (cp >= R.t) break;
      const t = ts.filter((x) => x <= cp).pop();
      if (!t || seen.has(t)) continue;
      const P = tlBuild(t); if (!P?.themes?.length) continue;
      seen.add(t); rows.push({ lb, i: all.indexOf(t), R: P });
    }
    if (!rows.length) return "";
    rows.push({ lb: atIdx < 0 ? (!DAY && FILE.date === kDay() ? "지금" : R.t) : R.t, i: atIdx, R, now: true });
    const names = [...R.themes.map((t) => t.name)];
    for (const r of rows) for (const t of r.R.themes) if (!names.includes(t.name)) names.push(t.name);
    setTC(names);
    const L = [];
    // 12-15 사용자 "확연한 것만", "확연한 조정, 확연한 이동": 새 1위가 앞 1위보다 그 시각 비중 10%p↑ 앞설 때만 '바뀜'. 아니면 앞 1위가 이어진 것으로 봄. 바뀜이 없으면 버튼도 안 띄움
    const GAP = 10;
    for (const r of rows) {
      const top = r.R.themes[0]; if (!top) continue; const S = tlShare(r.R);
      // 확연한 이동 = 새 1위가 10%p↑ 앞섬, 확연한 조정 = 앞 1위 비중이 직전 막대보다 10%p↑ 줄어듦 — 둘 다일 때만
      const pv = L.at(-1), same = pv && (pv.top.name === top.name || (S.m.get(top.name) || 0) - (S.m.get(pv.top.name) || 0) < GAP || pv.p - (S.m.get(pv.top.name) || 0) < GAP);
      if (same) { if (r.now) { const keep = r.R.themes.find((t) => t.name === pv.top.name) || top; L[L.length - 1] = { ...r, top: keep, p: Math.round(S.m.get(keep.name) || 0), from: pv.from || pv.lb }; } continue; }
      L.push({ ...r, top, p: Math.round(S.m.get(top.name) || 0) });
    }
    if (L.length < 2) return "";
    const last = L.at(-1), why = window.Radar.clean(last.top.why?.title || last.top.stocks?.find((x) => x.news?.title)?.news.title || "");
    return `<div class="mx-tl"><p class="tl-h">거래대금 1위 흐름</p><div class="tl-run">${L.map((x, k) => `${k ? '<span class="ar">→</span>' : ""}<button type="button" class="tl-st" data-i="${x.now ? -1 : x.i}" style="--tc:${tc(x.top.name)}"><span class="t">${esc(x.from ? x.from + "~" + x.lb : x.lb)}</span><b>${esc(x.top.name)}</b><span class="p">${x.p}%</span></button>`).join("")}</div>`
      + (why ? `<p class="tl-why"><b style="--tc:${tc(last.top.name)}"><i></i>${esc(last.top.name)}</b> ${esc(why)}</p>` : "") + `</div>`;
  }
  // 12-08 사용자: '전일 주도테마·주도주' 바 하나만 누르면 주도테마·주도주 → 핫한 특징테마 → 특징주 → 신고가 순서로 쭉
  function foldPrev(b) {
    const P = b.parentElement; if (!P) return;
    const nodes = [], box = P.querySelector(":scope > .ld-red");
    // 접는 건 '전일' 자료를 보여 줄 때만(오늘 장마감 기록이 아직 없어 앱이 'N.N(요일) 장마감'을 붙인 경우). 오늘 기록이 생기면 그대로 펼침
    if (!/장마감/.test(box?.querySelector(".ld-red-h .sb")?.textContent || "")) return;
    if (box) nodes.push(box);
    for (const key of ["장 마감 한마디", "한마디", "핫한 특징테마", "특징주", "신고가"]) {
      const h = [...P.querySelectorAll(":scope > h3.sx-h")].find((x) => (x.firstChild?.textContent || "").replace("오늘의 ", "").trim() === key);
      if (!h) continue;
      nodes.push(h); const c = h.nextElementSibling; if (c && c.classList.contains("card")) nodes.push(c);
    }
    // 어제 1초 종목압축도 같이 접음(12-24 사용자 "얘도 다른데로 넣자", "접기에 넣던지"): 바로 앞 칸(한마디 또는 주도테마·주도주) 다음 자리
    //  장중엔 오늘 종목이 1분시황 탭에 나오고, 오늘 장마감 기록이 생기면 접지 않으니 원래 자리에 펼쳐짐
    const fc = P.querySelector(":scope > #flowCopy");
    if (fc) { const k = nodes.indexOf(fc.previousElementSibling); nodes.splice(k < 0 ? nodes.length : k + 1, 0, fc); }
    if (!nodes.length) return;
    const lbl = box?.querySelector(".ld-red-h .lbl")?.textContent || "주도테마·주도주";
    const sb = (box?.querySelector(".ld-red-h .sb")?.textContent || "").split(" · ")[0];
    const d = document.createElement("details"); d.className = "rl-prev";
    d.innerHTML = `<summary><span class="lbl">전일 ${esc(lbl)}</span>${sb ? `<span class="sb">${esc(sb)}</span>` : ""}</summary>`;
    d.append(...nodes); P.append(d);
  }
  // 시간 되감기 막대(12-08 사용자 "개쩌는데? 앱에도 넣자"): radar.html과 같은 막대, 끝 = 실시간
  let FILE = null, NEWS = null, atIdx = -1, playing = false;
  function mapDay(d) { return d && window.KR_CAL?.off(d) ? window.KR_CAL.last(d) : d; } // 휴장일 파일 = 직전 거래일 값 → 테마, 뉴스, 묶음, 수급도 그날 것(12-25)
  const PLAY_LB = ["▶ 다시보기", "■ 멈춤"];
  const times = () => (FILE?.snaps || []).filter((x) => x.s?.length).map((x) => x.t); // 막대는 NXT 프리 08:00부터(12-24 사용자 "8시부터 되게"), 프리 자료가 없는 지난 날은 09:00부터
  // 그날 NXT 프리(08:00~09:00): kis-pre.json 은 가장 최근 거래일 것, 지난 날은 날짜별 사본(kis-pre-날짜.json, 12-24부터). 하루치는 한 번만 받음
  const PREC = {};
  async function withPre(f) {
    if (!f?.date || f.src === "pre" || !window.Radar?.withPre) return f;
    let p = PREC[f.date];
    if (!p) {
      p = await get("intraday/kis-pre.json");
      if (p && p.date !== f.date) p = f.date < kDay() ? await get(`intraday/kis-pre-${f.date}.json`) : null;
      if (p?.date === f.date && p.snaps?.length) PREC[f.date] = p; else p = null;
    }
    return window.Radar.withPre(f, p);
  }
  // 관심은 많은데 돈은 작은 테마(12-08 사용자 "조회순위엔 화장품 5개인데 레이더엔 없다" → "그래 그렇게 하자")
  //  조회순위(app.js VR_NOW)에 2종목↑ + 그중 하나 +5%↑인데 레이더 테마 카드엔 없는 테마. 되감기 중엔 안 보임(조회순위는 지금 것뿐)
  // 카드는 늘 4칸 채움(12-11 사용자 "AI소프트웨어 하나밖에 못 잡고 있잖아, 그래도 4갠 채우는 게 기본값"):
  //  주도 카드 → 함께 오른 테마(5%↑ 없는 묶음) → 조회순위 테마(관심은 많은데 돈은 작은) → 혼자 오른 종목 순으로 빈칸을 채움
  // 12-11 사용자 "신규주가 주도주인데 빠지는 게 맞나": 상장 첫날 종목은 테마 돈엔 안 넣고 '신규상장' 카드로 대금 순서에 끼움
  // 12-29 사용자 "우주테마 왜 반영 안됨?"(10:45 조회순위에 AP위성, 스피어, 아주IB투자인데 우주항공은 돈 6위라 카드 밖):
  //  아침 "실시간 조회순위에 있으면 … 카드에 반영", "그래야 시장을 제대로 반영하지"와 같은 결 → 조회순위에 2종목↑ 뜬 테마는 돈 4위 밖이어도 카드로
  const viewMore = (R, have = R.themes.slice(0, CARDS)) => {
    const V = window.VR_NOW;
    const on = new Set(V && FILE && V.date === FILE.date ? (V.rows || []).map((x) => x.name) : []);
    const td = (window.SECTOR_TODAY || {})[mapDay(FILE?.date)] || {};
    // 12-29 사용자 "한화솔루션 oci홀딩스는 태양광이지": 그날 사용자가 지정한 종목이 2개↑ 오르는 테마도 6위 밖이어도 카드로(태양광 9위 979억)
    // 12-29 사용자 "이거 순위 왜 이러냐"(태양광이 '30분 돈 1위'인데 신규주 카드가 테마 자리 하나를 먹어 6위 태양광이 빠짐): 이미 든 카드 말고 나머지 전부에서 찾고, 30분 돈 1위는 늘 카드로
    return R.themes.filter((t) => !have.includes(t)).filter((t) => t.together || t.hot30 || t.stocks.filter((x) => on.has(x.name)).length >= 2 || t.stocks.filter((x) => td[x.name] && x.rate > 0).length >= 2);
  };
  // 12-29 사용자 "제논 그냥 신규주로 묶던가": 그날 사용자가 한 묶음으로 정한 종목(신규주처럼 엔진이 테마 돈에 안 넣는 것)은 2종목↑이면 늘 카드로
  const userMore = (R) => {
    const td = (window.SECTOR_TODAY || {})[mapDay(FILE?.date)] || {}, g = new Map();
    for (const x of R.solo || []) { const t = td[x.name]; if (!t || /개별/.test(t) || !(x.rate > 0)) continue; if (!g.has(t)) g.set(t, []); g.get(t).push(x); }
    return [...g.entries()].filter(([, a]) => a.length >= 2).map(([t, a]) => ({ name: t, user: true, sum: a.reduce((s, x) => s + x.amt, 0), stocks: [...a].sort((p, q) => q.amt - p.amt), why: null }));
  };
  function withIpo(R) {
    const ip = (R.ipo || []).filter((x) => x.amt >= 300);
    if (!ip.length) return [...R.themes.slice(0, CARDS), ...viewMore(R), ...userMore(R)];
    const c = { name: "신규주", ipo: true, sum: ip.reduce((s, x) => s + x.amt, 0), stocks: ip, why: null }; // 12-23 사용자 "상장 첫날 어쩌구 하는 멘트 없애고", 12-28 "상장을 바로한건아니니까 신규주"
    // 12-29 사용자 "이거 순위 왜 이러냐"(신규주 9,424억이 바이오 8,751억 뒤 2번째): 신규주 카드도 대금 순 그대로, 테마 자리(6장)는 따로 셈
    const L = [...R.themes.slice(0, CARDS), c].sort((a, b) => b.sum - a.sum);
    const top = L;
    return [...top, ...viewMore(R, top), ...userMore(R)];
  }
  // 12-18 사용자 "왜 신규상장이 두번째여", "대금으로 보면 아니자니": 빈칸 채운 카드(조회순위 반도체 2.7조 등)가 신규상장(1,083억)보다 뒤에 붙던 것
  //  → 1위(레이더 테마 카드)는 그대로, 2번째부터는 채운 카드까지 모두 대금 순
  const bySum = (out) => (out.length > 1 ? [out[0], ...out.slice(1).sort((a, b) => b.sum - a.sum)] : out);
  // 12-21 사용자 "이런 카드들은 뭐라도 재료 못 붙이겠니": 조회순위로 채운 카드도 재료 줄 = 그날 사람이 정한 줄 > 점검 줄 > 종목 자기 기사(주가 급등·VI 같은 시세 기사 빼고)
  //  근거가 없으면 빈 줄(12-22·12-24 사용자: '조회순위 1종목 · 관심은 많은데 돈은 작은 테마'처럼 숫자만 풀어 쓴 문구 금지)
  function fillWhy(t, a) {
    const h = (window.SECTOR_TODAY_W || {})[mapDay(FILE?.date)]?.[t];
    if (h?.w) return { title: h.w, link: h.link || "" };
    const rt = (window.RADAR_THEME || {})[t]; // 엔진이 기사, 간밤 미장, 시장 맥락으로 쓴 테마 재료 줄(12-22 채움 카드도 판정)
    if (rt?.fix && rt.w) return { title: rt.w, link: rt.link || "" };
    const w = window.RADAR_GROUP?.auditW?.[t]?.w;
    if (w && !/약함|없음|뚜렷하지|불분명/.test(w)) return { title: w, link: "" };
    if (rt?.w && !/약함|없음|뚜렷하지|불분명/.test(rt.w)) return { title: rt.w, link: rt.link || "" };
    const nm = (x) => x.name.replace(/\d?우[B-C]?$/, "");
    for (const x of a) {
      const n = NEWS?.[x.name];
      // 자회사 혼자인 카드는 모회사 기사도 그 종목 재료(12-24 위메이드맥스: 킹넷의 위메이드 인수). 여러 종목 카드엔 안 씀
      const own = n?.via === "p" && a.length === 1 ? n.parent : !n?.via && nm(x);
      if (!n?.title || !own || !n.title.includes(own) || /VI|주가\s*\d|\d+%대?\s*(급등|상승|강세)/.test(n.title)) continue;
      return { title: window.Radar.clean ? window.Radar.clean(n.title) : n.title, link: n.link || "" };
    }
    return null;
  }
  function fillCards(R, N = CARDS) {
    const cn = (t) => { try { return window.Radar.canon(t) || t; } catch (e) { return t; } };
    const out = withIpo(R), has = new Set(out.map((t) => cn(t.name)));
    const add = (t) => { if (out.length < N && t.stocks.length && !has.has(cn(t.name))) { out.push(t); has.add(cn(t.name)); } };
    (R.minor || []).forEach(add);
    const V = window.VR_NOW;
    if (out.length < N && V && FILE && V.date === FILE.date) {
      const g = new Map(), MG = R.mega ? window.Radar.MEGA : null; // 반도체 대형주 카드가 있으면 조회순위 채움에서 그 종목은 뺌(12-18)
      for (const x of V.rows) { if (!x.th || !x.code || x.rate == null || MG?.has(x.name)) continue; const t = cn(x.th); if (!g.has(t)) g.set(t, []); g.get(t).push(x); }
      [...g.entries()].filter(([, a]) => a.some((x) => x.rate > 0)).sort((p, q) => q[1].length - p[1].length || Math.max(...q[1].map((x) => x.rate)) - Math.max(...p[1].map((x) => x.rate)))
        .forEach(([t, a]) => add({ name: t, sum: a.reduce((s, x) => s + (x.amt > 0 ? x.amt : 0), 0), stocks: [...a].sort((p, q) => q.rate - p.rate).map((x) => ({ ...x, amt: x.amt > 0 ? x.amt : 0 })), why: fillWhy(t, a) }));
    }
    const sg = new Map();
    for (const x of R.solo || []) { if (x.ipo) continue; const t = x.th || x.name; if (!sg.has(t)) sg.set(t, []); sg.get(t).push(x); }
    [...sg.entries()].sort((p, q) => q[1].reduce((s, x) => s + x.amt, 0) - p[1].reduce((s, x) => s + x.amt, 0)).forEach(([t, a]) => add({ name: t, sum: a.reduce((s, x) => s + x.amt, 0), stocks: a, why: a[0].news ? { title: a[0].news.title, link: a[0].news.link } : null }));
    return bySum(out);
  }
  function watch(R, shown) {
    const V = window.VR_NOW;
    if (!V || !FILE || V.date !== FILE.date) return "";
    const cn = (t) => { try { return window.Radar.canon(t) || t; } catch (e) { return t; } };
    // 12-16 사용자 "돈작은테마 대금 3000억 넘는데 왜 카드로 안 나오냐": 5번째 이하라 안 보인 레이더 카드까지 빼야 '돈은 작은'이 맞음
    const has = new Set([...(shown || []), ...(R.themes || []), ...(R.minor || [])].map((t) => cn(t.name)));
    const g = new Map();
    for (const x of V.rows) { if (!x.th) continue; const t = cn(x.th); if (has.has(t)) continue; if (!g.has(t)) g.set(t, []); g.get(t).push(x); }
    const L = [...g.entries()].filter(([, a]) => a.length >= 2 && a.some((x) => x.rate >= 5))
      .map(([t, a]) => ({ t, a, sum: a.reduce((s, x) => s + (x.amt > 0 ? x.amt : 0), 0), top: a.reduce((b, x) => ((x.rate ?? -99) > (b.rate ?? -99) ? x : b)) }))
      .sort((p, q) => q.a.length - p.a.length || q.top.rate - p.top.rate).slice(0, 3);
    if (!L.length) return "";
    return `<div class="card rl-watch"><p class="rl-w-h">관심은 많은데 돈은 작은 테마<span>조회순위 ${esc(V.t)}</span></p><ul>`
      + L.map((w) => `<li><b>${esc(w.t)}</b><span class="n">조회 ${w.a.length}종목</span>${w.sum ? `<span class="n">대금 ${money(w.sum)}</span>` : ""}<span class="top">${esc(w.top.name)} <em>+${(+w.top.rate).toFixed(1)}%</em></span></li>`).join("")
      + `</ul></div>`;
  }
  // 12-18 사용자 "1번도 하고"(티마처럼 반도체 대형주 따로): 자리는 compact가 정함(테마 4장 뒤, 개별이슈 옆)
  const withMega = (R, cards) => (R.mega ? [...cards, R.mega] : cards);
  // 12-24 사용자 "신규상장 그걸 개별이슈로 해서 다 넣던지 몰아", "앞으로도 재료 애매하거나 개별이슈는 그렇게 해", "가로 길게 하는 건 왜 그런 거니"
  //  → 한 종목짜리 테마(신규상장주 포함)와 엔진의 개별이슈 종목은 늘 '개별이슈' 카드 하나로 맨 끝에. 카드는 모두 같은 크기, 가로로 늘리지 않음
  //  카드 수가 홀수로 남으면 2종목↑ 테마(more)를 하나 더 채우고, 그것도 없으면 비워 둠
  const ETC = "개별이슈", ETC_MIN = 200; // 엔진 개별이슈는 5%↑·200억↑만(잡주 X, radar.js CARD_MIN과 같은 값)
  function compact(cards, solo, more) {
    const many = cards.filter((t) => t.mega || t.stocks.length > 1), one = cards.filter((t) => !many.includes(t));
    const seen = new Set(many.flatMap((t) => t.stocks.map((x) => x.name))), etc = [];
    const put = (x, tag) => { if (!seen.has(x.name)) { seen.add(x.name); etc.push({ ...x, tag: x.day1 || tag === x.name || /^(신규상장|신규주|개별)/.test(tag || "") ? "" : tag || "" }); } };
    one.forEach((t) => t.stocks.forEach((x) => put(x, t.name)));
    solo.filter((x) => x.rate >= 5 && x.amt >= ETC_MIN).sort((a, b) => b.amt - a.amt).forEach((x) => put(x, x.th));
    // 12-24 사용자 "반도체 대형주는 4등에 계속 있는데 대충 참조만 하면 되니까 5번카드 개별이슈 옆에", "네번째 카드까지 한화면으로 봤을 때 시장을 전체를 조감":
    //  앞 네 자리는 테마로 채우고(more에서 2종목↑ 다음 테마), 반도체 대형주는 그 뒤 개별이슈 바로 앞
    const L = etc.slice(0, MAXS), out = many.filter((t) => !t.mega), mega = many.filter((t) => t.mega);
    const fill = () => { const t = more.find((t) => t.stocks.length > 1 && !out.some((m) => m.name === t.name) && !t.stocks.some((x) => seen.has(x.name))); if (t) { out.push(t); t.stocks.forEach((x) => seen.add(x.name)); } return t; };
    if (mega.length) while (out.length < CARDS && fill());
    if ((out.length + mega.length + (L.length ? 1 : 0)) % 2) fill();
    out.push(...mega);
    if (L.length) out.push({ name: ETC, etc: true, sum: L.reduce((a, x) => a + (x.amt || 0), 0), stocks: L, why: L.length === 1 && one.length ? one[0].why : null });
    return out;
  }
  // 같은 이름 카드는 한 장만, 종목 많은 쪽 자리에(12-29 사용자 "신규주두개네 에러")
  function uniqCards(L) {
    const best = new Map();
    L.forEach((t, i) => { if (t.etc || t.mega) return; const b = best.get(t.name); if (!b || t.stocks.length > b.t.stocks.length) best.set(t.name, { t, i: b ? b.i : i }); });
    return L.flatMap((t, i) => (t.etc || t.mega ? [t] : best.get(t.name).i === i ? [best.get(t.name).t] : []));
  }
  // 12-29 사용자 "테마카드 너무 길다 4개만 보여주고 나머지4개는 접기해": 앞 4장만, 나머지는 접힌 줄(안의 테마 이름이 보이게), 펼친 건 매분 다시 그려도 그대로
  const SHOW = 4;
  let moreOpen = false;
  function moreHtml(L) {
    if (!L.length) return "";
    const nm = L.filter((t) => !t.etc).map((t) => label(t.name)), lb = nm.slice(0, 3).join(", ") + (L.length > 3 ? " 외" : "");
    return `<details class="rl-more"${moreOpen ? " open" : ""}><summary><span>${esc(lb || "개별이슈")}</span><em>${L.length}개 더 보기</em></summary><div class="rd-grid">${L.map((t, i) => card(t, i + SHOW)).join("")}</div></details>`;
  }
  document.addEventListener("toggle", (e) => { if (e.target?.matches?.("#rdLive details.rl-more")) moreOpen = e.target.open; }, true);
  function body(R, at) {
    let cards; const base = withMega(R, at ? (at < "09:00" ? [...withIpo(R), ...(R.minor || [])].slice(0, CARDS) : withIpo(R)) : fillCards(R)), cards0 = compact(base, R.solo || [], at ? R.themes : fillCards(R, CARDS * 3));
    // 같은 이름 카드가 두 번 나오지 않게(12-29 신규주 카드가 그날 묶음과 빈칸 채움 양쪽에서 들어와 두 장)
    cards = uniqCards(cards0);
    window.RD_TH_ALL = R.all || {};
    maxSum = Math.max(0, ...cards.filter((t) => !t.mega && !t.etc).map((t) => t.sum || 0));
    SHOWN = cards.map((t) => t.name); // 막대·범례·카드 색을 한 번에 정하게 mix보다 먼저
    return mix(R) + (flowOpen ? flows(R, at) : "") + `<div class="rd-grid">${cards.slice(0, SHOW).map(card).join("")}</div>${moreHtml(cards.slice(SHOW))}<p class="rl-key"><span class="rd-am-key"></span>12시 이전 1,500억+15% <span class="rd-e9-key">밑줄</span> 9:15 이전 800억+15%</p>`
 + (at ? "" : watch(R, [...base, ...cards])) + (playing ? "" : alertsHtml(FILE, NEWS, at));
  }
  // 지난 날짜 되감기(12-08 스레드 독자 "과거 날짜들 시간대별로 확인은 힘들까요?" → 사용자 "이것도 되냐"):
  //  movers-data intraday에 날짜별 장중 파일(kis-날짜.json·날짜.json, 15:20 이후 저장)이 있는 날만. 12-03부터(12-05 없음)
  let DAY = null, DAYS = null, daysOk = false, rdThKey = "";
  const dLabel = (d) => `${+d.slice(5, 7)}.${+d.slice(8)}`;
  function dayPick() {
    if (!DAYS || DAYS.length < 2) return "";
    return `<select class="rl-day" aria-label="날짜">${DAYS.map((d) => `<option value="${d}"${(DAY || FILE?.date || kDay()) === d ? " selected" : ""}>${d === kDay() ? "오늘" : dLabel(d)}</option>`).join("")}</select>`;
  }
  async function loadDays() {
    if (daysOk) return;
    const L = [kDay()];
    try {
      for (const name of await (window.dsList ? window.dsList("intraday") : fetch("https://api.github.com/repos/donsan-4/stock-calendar/contents/intraday?ref=movers-data").then((r) => (r.ok ? r.json() : [])).then((a) => a.map((x) => x.name)))) { const m = name.match(/^(?:kis-)?(\d{4}-\d{2}-\d{2})\.json$/); if (m && !L.includes(m[1]) && !krOff(m[1])) L.push(m[1]); }
    } catch (e) {}
    DAYS = L.sort().reverse(); daysOk = L.length > 1; // 목록을 못 받았으면 다음 갱신 때 다시(12-22)
  }
  // 12-19 사용자 "넥장까지 다 나온 건데 왜 15:49?": 지난 날 화면(kis-날짜.json은 15:4x에 끝남)에도 NXT 애프터를 이어 붙임
  //  kis-after.json(가장 최근 거래일) 또는 날짜별 사본 kis-after-날짜.json(12-19부터 쌓임)
  async function withAfter(p) {
    if (!p?.snaps?.length || lastT(p) > "15:55") return p;
    let a = await get("intraday/kis-after.json");
    if (a?.date !== p.date) a = await get(`intraday/kis-after-${p.date}.json`);
    if (a?.date !== p.date || !a.snaps?.length) return p;
    const lt = lastT(p);
    return { ...p, src: "after", snaps: [...p.snaps, ...a.snaps.filter((x) => x.t > lt && x.s?.length)] };
  }
  async function showDay(v) {
    stopPlay(); DAY = !v || v === kDay() ? null : v; atIdx = -1;
    if (DAY) {
      const f = await withAfter((await get(`intraday/kis-${DAY}.json`)) || (await get(`intraday/${DAY}.json`)));
      FILE = f?.date === DAY ? await withPre(f) : null; await sideGet(DAY);
      html = compose(); paint();
    } else { html = ""; render(); }
  }
  document.addEventListener("change", (e) => {
    const sel = e.target.closest?.("#rdLive .rl-day"); if (!sel) return;
    showDay(sel.value);
  });
  // 12-12 사용자 "주도테마 탭 날짜를 눌러도 안 바뀜": 아래 날짜(달력·‹ ›)를 고르면 실시간 주도테마도 그날 장중 흐름으로 따라감.
  //  그날 장중 파일이 없거나 '오늘 화면'(today=true)이면 최신(실시간) 화면
  window.setRadarDay = async (ds, today) => {
    if (document.documentElement.dataset.note === "us") return;
    while (busy) await new Promise((r) => setTimeout(r, 100)); // 처음 그리는 중이면 끝난 뒤에(덮어쓰기 방지)
    await deps(); await loadDays();
    const latest = DAYS.find((d) => d !== kDay());
    let t = !today && ds && ds < kDay() && DAYS.includes(ds) ? ds : null;
    if (t && !DAY && t === latest && FILE?.date === t) t = null; // 지금 보이는 최신 화면이 바로 그날이면 그대로(실시간 갱신 유지)
    if (t === DAY) return;
    await showDay(t);
  };
  // 되감기 안내(12-08 사용자 OK): 처음 한 번만, 한 번 만지면 다시 안 뜸
  // 실시간 점은 장중 오늘 자료를 끝(지금)에서 볼 때만. 오늘이 아닌 자료면 시각 앞에 날짜
  const krOff = (d) => !!d && !!window.KR_CAL?.off(d); // 국장 휴장일(app.js KR_OFF). 이날 파일은 직전 거래일 값이라 실시간 아님(12-25)
  const dotOn = () => atIdx < 0 && !DAY && live() && FILE?.date === kDay() && !krOff(FILE.date);
  const ttl = (R) => {
    if (krOff(FILE?.date)) return `${FILE.date === kDay() ? "<b>휴장</b>" : ""}${dLabel(window.KR_CAL.last(FILE.date))}`;
    if (FILE && FILE.date !== kDay() && !DAY) return `${dLabel(FILE.date)} ${(FILE.src === "after" && R.t > "15:30") || R.t < "09:00" ? "<b>NXT</b>" : ""}${R.t}`;
    if (FILE?.src === "pre" || R.t < "09:00") return `<b>NXT</b>${R.t}`;
    if (FILE?.src === "after" && R.t > "15:30") return `<b>NXT</b>${R.t}`;
    return R.t;
  };
  const hintSeen = () => { try { return localStorage.getItem("sc:rlHint") === "1"; } catch (e) { return true; } };
  function compose() {
    if (!FILE) return "";
    const ts = times(), at = atIdx < 0 ? null : ts[atIdx];
    const R = window.Radar.build(FILE, window, NEWS, at);
    // 12-11 사용자 "장 시작하니 어제 걸로 나온다": 오늘 자료면 주도 카드가 아직 없어도 채울 카드(함께 오른·조회순위·개별)가 있으면 오늘 화면 유지
    if (!R || (!R.themes.length && !at && !(FILE.date === kDay() && fillCards(R).length))) return ""; // 되감는 중(at)이면 카드가 없는 이른 시각이어도 칸 유지
    // 앱 조회순위도 레이더가 오늘 돈 흐름으로 굳힌 테마를 먼저 씀(12-08 사용자 "시장의 맥락을 봐야함")
    if (!at && !DAY && FILE.date === kDay()) {
      const m = {};
      for (const [n, th] of Object.entries(R.all || {})) if (th) m[n] = th; // 카드 하한 아래 작은 종목도(12-15)
      for (const t of [...R.themes, ...(R.minor || [])]) for (const x of t.stocks) m[x.name] = t.name;
      for (const x of R.solo || []) if (x.th) m[x.name] = x.th;
      const k = JSON.stringify(m);
      if (k !== rdThKey) { rdThKey = k; window.RD_TH = m; setTimeout(() => window.dispatchEvent(new Event("rd-th")), 0); }
    }
    return `<div class="vr-h rl-h"><h3>실시간 주도테마</h3><span class="bt">BETA</span><span class="vr-t rl-tt">${ttl(R)}</span><span class="fl-live rl-dot"${dotOn() ? "" : " hidden"} title="1분마다 갱신"><i></i></span>${dayPick()}<a class="all" href="radar.html${DAY ? `?d=${DAY}` : ""}" aria-label="전체 보기">전체 ›</a></div>`
      + `<p class="rl-pay">무료 베타 · 추후 유료 전환 예정</p>`
      + (hintSeen() ? "" : `<p class="rl-hint">◀ 밀어서 지난 흐름 보기</p>`)
      + `<div class="rd-time rl-time"><span class="rl-t0">${esc(ts[0] || "09:00")}</span><div class="rl-sw"><input type="range" class="rl-at" min="${hmM(ts[0])}" max="${hmM(ts.at(-1))}" value="${hmM(atIdx < 0 ? ts.at(-1) : ts[atIdx])}" aria-label="시각" />${tks(ts)}</div>${ts.length > 1 ? `<button type="button" class="rl-play">${PLAY_LB[+playing]}</button>` : ""}</div>`
      + `<div class="rl-body">${body(R, at)}</div>`;
  }
  // 시각 버튼(12-15 사용자 "티마처럼 바에 타임라인 드러나게"): 되감기 막대 밑에 09:30·10:00·12:30·마감·지금 버튼, 누르면 카드·막대 전체가 그 시각으로
  const TK = [["09:00", "09:00"], ["09:30", "09:30"], ["10:00", "10:00"], ["12:30", "12:30"], ["15:30", "마감"]];
  function tks(ts) {
    if (FILE?.src === "pre" || ts.length < 2) return "";
    const sw = document.querySelector?.("#rdLive .rl-sw")?.clientWidth || (typeof innerWidth === "number" ? innerWidth * 0.55 : 0), fs = parseFloat(getComputedStyle?.(document.documentElement)?.fontSize) || 16;
    const gap = Math.max(0.17, sw ? (52 * fs / 16) / sw : 0); // 눈금 글자(5자) 하나 폭 약 34px + 여유
    const last = ts.length - 1, out = [], used = new Set(), x = (i) => (hmM(ts[i]) - hmM(ts[0])) / (hmM(ts[last]) - hmM(ts[0])); // 막대는 시각 그대로(12-24: 자료 개수로 자리를 잡으니 재생 때 손잡이 빠르기가 들쭉날쭉, 눈금 글자도 겹침)
    for (const [cp, lb] of TK) {
      const i = ts.reduce((k, t, j) => (t <= cp ? j : k), -1);
      if (i < 0 || i >= last || (cp === "09:00" && i === 0) || used.has(i) || ts[last] <= cp) continue;
      if (out.length && x(i) - x(out.at(-1)[0]) < gap) continue; // 글자 겹치면 앞 것만(12-29 폰 "09:0009:3010:00" → 막대 실제 폭으로 간격 계산, 글자 키운 폰도)
      used.add(i); out.push([i, lb]);
    }
    if (!out.length) return "";
    // 12-15 사용자 "버튼 줄로 드러내면 별로" → 막대 밑 작은 눈금(그 시각 자리에), 누르면 그 시각으로
    return `<div class="rl-tk" role="group" aria-label="시각 고르기">${out.map(([i, lb]) => `<button type="button" data-i="${i}" style="--x:${x(i).toFixed(4)}"${i === atIdx ? ' class="on"' : ""}>${esc(lb)}</button>`).join("")}</div>`;
  }
  const tkOn = (b) => b.querySelectorAll(".rl-tk button").forEach((x) => x.classList.toggle("on", +x.dataset.i === atIdx));
  document.addEventListener("click", (e) => {
    const k = e.target.closest?.("#rdLive .rl-tk button, #rdLive .tl-st"); if (!k || !FILE) return;
    const sl = document.querySelector("#rdLive .rl-at"); if (!sl) return;
    const i = +k.dataset.i; sl.value = i < 0 ? sl.max : hmM(times()[i]);
    if (!hintSeen()) { try { localStorage.setItem("sc:rlHint", "1"); } catch (err) {} document.querySelector("#rdLive .rl-hint")?.remove(); }
    stopPlay(+sl.value); slEl = sl; seek();
  });
  // 되감기: 손가락 따라 input이 연달아 와도 화면은 한 프레임에 한 번만 다시 그림
  let slRaf = 0, slEl = null;
  document.addEventListener("input", (e) => {
    const sl = e.target.closest?.("#rdLive .rl-at"); if (!sl || !FILE) return;
    if (!hintSeen()) { try { localStorage.setItem("sc:rlHint", "1"); } catch (err) {} document.querySelector("#rdLive .rl-hint")?.remove(); }
    stopPlay(+sl.value); slEl = sl; if (!slRaf) slRaf = requestAnimationFrame(seek);
  });
  // 다시보기(12-24 사용자 "실시간주도테마쪽도 다시보기 넣으면 어떨까", "실시간주도주 리플레이 속도로"): 08:00부터 흐르고 끝나면 실시간(맨 끝)으로
  //  속도는 race-page.js frame()과 같음: 정규장 1초에 15분, 15:30 뒤 40분, 1위 테마가 바뀌면 1.2초 멈춤(하루 약 40초)
  //  시각과 막대는 부드럽게, 카드는 10분(15:30 뒤 20분)마다 다음 장면으로 이어짐. 되감아 둔 시각이나 멈춘 자리에서 누르면 거기서 이어짐
  let playT = 0;
  const playLabel = () => { const p = document.querySelector("#rdLive .rl-play"); if (p) p.textContent = PLAY_LB[+playing]; };
  function stopPlay(to) { // to: 막대를 직접 밀었거나 눈금을 누른 자리(그 자리로 감)
    if (!playing) return;
    playing = false; cancelAnimationFrame(playT); playLabel();
    const b = document.getElementById("rdLive"), bd = b?.querySelector(".rl-body"), sl = b?.querySelector(".rl-at");
    b?.classList.remove("rl-playing"); if (sl) { sl.step = "1"; if (atIdx >= 0) { sl.value = hmM(times()[atIdx]); slEl = sl; } }
    if (sl && to != null) sl.value = Math.round(to);
    TWS.clear(); RUN.splice(0).forEach((a) => a.cancel());
    if (bd) { if (atIdx >= 0 && to == null) seek(); bd.style.height = ""; html = b.innerHTML; }
  }
  function startPlay() {
    const b = document.getElementById("rdLive"), bd = b?.querySelector(".rl-body"); if (!bd || !FILE) return;
    if (!hintSeen()) { try { localStorage.setItem("sc:rlHint", "1"); } catch (err) {} b.querySelector(".rl-hint")?.remove(); }
    const ts = times(), last = ts.length - 1, end = hmM(ts[last]); let H = bd.offsetHeight;
    const MH = b.querySelector(".rd-mix")?.offsetHeight || 0; // 재생 중엔 비중 막대 칸·재료 줄·종목 칸 높이를 고정(radar.css .rl-playing, 12-24 사용자 "너무 밀리는 느낌")
    b.style.setProperty("--mh", `${MH}px`); b.classList.add("rl-playing"); // 카드 수가 달라져도 아래 칸이 들썩이지 않게 높이를 잡아 둠
    // 렉 줄이기(12-24 사용자 "너무 렉이 있거나 하면 안돼"): 다음 장면은 미리 다른 프레임에서 계산(next)해 두고, 그릴 때는 바뀐 칸만 갈아 끼움
    const start = atIdx < 0 ? 0 : atIdx, idxAt = (m) => { let k = start; while (k < last && hmM(ts[k + 1]) <= m) k++; return k; };
    let i = start, pm = hmM(ts[i]), nextM = pm, next = null, shown = -1, top = "", prev = 0, slow = 0, vel = 0;
    const make = (m) => { const k = idxAt(m), R = window.Radar.build(FILE, window, NEWS, ts[k]); atIdx = k; const t = document.createElement("template"); t.innerHTML = R ? body(R, ts[k]) : ""; return { m, t }; };
    GEO = null; ema = 16; b.classList.toggle("rl-lite", lite); playing = true; atIdx = i; playLabel(); html = b.innerHTML;
    const step = () => {
      if (!playing) return;
      const box = document.getElementById("rdLive"), sl = box?.querySelector(".rl-at");
      if (!sl) { playing = false; atIdx = -1; html = ""; return; } // 다른 탭으로 감: 돌아오면 실시간
      if (sl.step !== "any") { box.classList.add("rl-playing"); sl.step = "any"; } // 손잡이는 스냅샷 사이도 부드럽게
      const now = Date.now(), dt = Math.min(0.3, (now - (prev || now)) / 1000); prev = now;
      if (!document.hidden) { if (prev) pace(dt); slow -= dt; vel += ((pm > 930 ? 40 : 15) * (slow > 0 ? 0.35 : 1) - vel) * Math.min(1, dt * 5); pm += dt * vel; tween(now); } // 1위가 바뀌면 멈추지 않고 잠깐 천천히(12-24 사용자 "왜 스무스하지가 않을까")
      if (pm >= end) { sl.step = "1"; sl.value = sl.max; slEl = sl; seek(); stopPlay(); render(); return; } // 끝 = 실시간, 그동안 쌓인 새 자료도 바로 받음
      while (i < last && hmM(ts[i + 1]) <= pm) i++;
      if (pm >= nextM) {
        const bd = box.querySelector(".rl-body"), n = next?.m === nextM ? next : make(nextM); next = null;
        const f0 = flipFrom(bd); patch(bd, n.t.content); flipTo(bd, f0);
        const h = bd.scrollHeight; if (h > H) H = h; bd.style.height = `${H}px`;
        const t = bd.querySelector(".rd-card.top")?.dataset.th || "";
        if (top && t !== top) slow = 1.2;
        top = t; while (nextM <= pm) nextM += nextM >= 930 ? 20 : 10;
      } else if (!next && nextM < end) next = make(nextM);
      atIdx = i;
      const mm = Math.floor(pm); // 시계는 스냅샷 간격(장중 5분, 장전과 최근 1시간은 1분)과 상관없이 1분씩 흐름(12-24 사용자 "어느때는 뚝뚝 끊기다가 어느때는 스스스슥"). 멈추면 실제 스냅샷 시각
      if (mm !== shown) { shown = mm; box.querySelector(".rl-tt").innerHTML = ttl({ t: `${String(Math.floor(mm / 60)).padStart(2, "0")}:${String(mm % 60).padStart(2, "0")}` }); box.querySelector(".rl-dot").hidden = true; tkOn(box); }
      sl.value = pm;
      playT = requestAnimationFrame(step);
    };
    step();
  }
  // 새 장면에서 달라진 부분만 바꿈. 카드는 테마 이름, 줄은 종목 이름으로 짝을 맞춰 같은 칸이 이어지게(숫자와 막대가 툭툭 안 바뀌고 움직임)
  const pKey = (x) => (x.nodeType !== 1 ? "" : x.dataset.th || (x.tagName === "LI" && x.querySelector(".tht")?.dataset.n) || (x.parentNode?.classList?.contains("mx-bar") || x.parentNode?.classList?.contains("mx-lg") ? x.className + (x.getAttribute("style") || "").match(/--tc:[^;]*/) : ""));
  function patch(a, b) {
    const A = [...a.childNodes], B = [...b.childNodes], used = new Set(), by = new Map();
    for (const x of A) { const k = pKey(x); if (k && !by.has(k)) by.set(k, x); }
    let at = a.firstChild;
    B.forEach((y, k) => {
      const key = pKey(y), x = key ? by.get(key) : A[k] && !pKey(A[k]) ? A[k] : null;
      if (!x || used.has(x)) { a.insertBefore(y, at); return; }
      used.add(x);
      if (x === at) at = at.nextSibling; else a.insertBefore(x, at);
      if (x.isEqualNode(y)) { if (TWS.size) x.querySelectorAll?.("*").forEach((q) => q.firstChild && TWS.delete(q.firstChild)); return; }
      if (x.nodeType === 3 && y.nodeType === 3) { setText(x, y.data); return; }
      if (x.nodeType === 1 && y.nodeType === 1 && x.tagName === y.tagName && x.childNodes.length && y.childNodes.length) {
        for (const { name } of [...x.attributes]) if (!y.hasAttribute(name)) x.removeAttribute(name);
        for (const { name, value } of [...y.attributes]) if (x.getAttribute(name) !== value) x.setAttribute(name, value);
        patch(x, y);
      } else if (x.nodeType === 1 && y.nodeType === 1 && x.tagName === y.tagName && !x.childNodes.length && !y.childNodes.length) {
        if (x.parentNode.classList.contains("db")) BARS.push([x, x.style.left, x.style.width]);
        for (const { name } of [...x.attributes]) if (!y.hasAttribute(name)) x.removeAttribute(name);
        for (const { name, value } of [...y.attributes]) if (x.getAttribute(name) !== value) x.setAttribute(name, value);
      } else { if (at === x) at = x.nextSibling; x.replaceWith(y); }
    });
    A.forEach((x) => { if (!used.has(x) && x.parentNode === a) x.remove(); });
  }
  // 대금·등락률·비중은 앞 장면 값에서 다음 장면 값까지 이어서 셈(약 0.6초). 끝나거나 멈추면 늘 실제 값
  const TWS = new Map(), BARS = [], SCENE = 620;
  const numOf = (t) => { const m = /^([+-]?)([\d,.]+)(%|억|조)$/.exec(t); return m ? { v: +(m[1] + m[2].replace(/,/g, "")) * (m[3] === "조" ? 10000 : 1), u: m[3] === "%" ? (m[2].includes(".") ? "r" : "%") : "a" } : null; };
  function setText(n, to) {
    const f = numOf(n.data), t = numOf(to);
    if (lite || !f || !t || f.u !== t.u) { TWS.delete(n); n.data = to; return; }
    TWS.set(n, { f: f.v, t: t.v, u: t.u, to, at: Date.now() });
  }
  // 느린 폰: 재생 중 프레임이 초당 45장 아래로 처지면 숫자 세기·막대 움직임을 끄고 값만 바꿈(카드 자리 바뀜은 그대로)
  let lite = false, ema = 16, twAt = 0;
  function pace(dt) {
    if (lite || dt <= 0 || dt > 0.29) return;
    ema += (dt * 1000 - ema) * 0.04;
    if (ema > 22) { lite = true; document.getElementById("rdLive")?.classList.add("rl-lite"); for (const [n, w] of TWS) n.data = w.to; TWS.clear(); }
  }
  function tween(now) {
    if (now - twAt < 60) return; // 숫자는 1초 15번쯤이면 충분(더 잦으면 느린 폰에서 렉)
    twAt = now;
    for (const [n, w] of TWS) {
      const p = (now - w.at) / SCENE;
      if (p >= 1 || !n.isConnected) { n.data = w.to; TWS.delete(n); continue; }
      const v = w.f + (w.t - w.f) * p, s = w.u === "a" ? money(v) : w.u === "%" ? `${Math.round(v)}%` : `${v > 0 ? "+" : ""}${v.toFixed(2)}%`;
      if (n.data !== s) n.data = s;
    }
  }
  // 카드·종목 순서가 바뀌면 순간 이동 대신 옛 자리에서 새 자리로 미끄러짐, 새로 나온 카드는 서서히
  const RUN = [];
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  //  재생 중엔 카드·줄 크기가 정해져 있어 자리 번호만으로 거리를 앎 → 장면마다 화면을 재지 않음(재는 데 드는 배치 계산이 렉의 큰 몫이었음)
  let GEO = null; // 카드 가로 칸 수, 카드 사이 가로·세로 거리, 줄 높이(첫 장면에서 한 번만 잼)
  function geo(bd) {
    const g = bd.querySelector(".rd-grid"), li = [...bd.querySelectorAll(".rd-ls")].find((x) => x.children[1])?.children, st = g && getComputedStyle(g), cw = g?.firstElementChild?.offsetWidth || 0;
    return g ? { cols: st.gridTemplateColumns.split(" ").length, dx: cw + (parseFloat(st.columnGap) || 0), dy: (g.firstElementChild?.offsetHeight || 0) + (parseFloat(st.rowGap) || 0), lh: li ? li[1].offsetTop - li[0].offsetTop : 0 } : null;
  }
  const slots = (bd) => { const m = new Map(); bd.querySelectorAll(".rd-card").forEach((c, i) => { m.set(c, i); c.querySelectorAll(".rd-ls:first-child > li").forEach((l, k) => m.set(l, k)); }); return m; };
  function flipFrom(bd) { BARS.length = 0; return calm() ? null : slots(bd); }
  function flipTo(bd, m) {
    if (!m) return;
    RUN.splice(0).forEach((a) => a.cancel());
    GEO = GEO || geo(bd); if (!GEO) return;
    const go = (el, k, duration, easing) => RUN.push(el.animate(k, { duration, easing })), { cols, dx, dy, lh } = GEO;
    // 일봉 막대는 자리·폭 대신 transform으로 움직여 배치 계산이 없게
    if (!lite) for (const [el, l, w] of BARS) {
      const l0 = parseFloat(l), w0 = parseFloat(w), l1 = parseFloat(el.style.left), w1 = parseFloat(el.style.width);
      if (el.isConnected && w1 > 0 && (l0 !== l1 || w0 !== w1)) go(el, [{ transformOrigin: "0 0", transform: `translateX(${((l0 - l1) / w1) * 100}%) scaleX(${w0 / w1})` }, { transformOrigin: "0 0", transform: "none" }], SCENE, "linear");
    }
    for (const [el, i] of slots(bd)) {
      const f = m.get(el), isC = el.tagName !== "LI";
      if (f == null) { if (isC || m.has(el.closest(".rd-card"))) go(el, [{ opacity: 0 }, { opacity: 1 }], 350, "ease-out"); }
      else if (f !== i) go(el, [{ transform: isC ? `translate(${((f % cols) - (i % cols)) * dx}px,${(Math.floor(f / cols) - Math.floor(i / cols)) * dy}px)` : `translateY(${(f - i) * lh}px)` }, { transform: "none" }], 500, "cubic-bezier(.3,.7,.3,1)");
    }
  }
  document.addEventListener("click", (e) => { if (e.target.closest?.("#rdLive .rl-play")) playing ? stopPlay() : startPlay(); });
  function seek() {
    slRaf = 0; const sl = slEl; if (!sl || !FILE) return;
    const v = +sl.value, ts = times(); atIdx = v >= +sl.max ? -1 : Math.max(0, ts.findLastIndex ? ts.findLastIndex((t) => hmM(t) <= v) : ts.filter((t) => hmM(t) <= v).length - 1);
    const at = atIdx < 0 ? null : ts[atIdx], R = window.Radar.build(FILE, window, NEWS, at); if (!R) return;
    const b = document.getElementById("rdLive");
    b.querySelector(".rl-body").innerHTML = body(R, at);
    b.querySelector(".rl-tt").innerHTML = ttl(R); // NXT는 시각 위 작은 글씨(12-09)
    b.querySelector(".rl-dot").hidden = !dotOn();
    tkOn(b);
    html = b.innerHTML; // 다시 계산(compose) 대신 지금 그린 화면을 그대로 기억
  }
  // 1분 갱신으로 다시 그려도 넘겨 둔 장은 그대로(테마 이름으로 기억)
  const rdHKey = () => `sc:rdH:${innerWidth > 900 ? "pc" : "m"}`;
  const pgKey = (pg) => pg.closest(".rd-card")?.querySelector(".rd-h b")?.textContent || "";
  const paint = () => {
    const b = document.getElementById("rdLive"); if (!b) return;
    if (playing && b.querySelector(".rl-at")) return; // 다시보기 중엔 startPlay가 그림
    if (html) {
      if (b.innerHTML !== html) {
        const keep = new Map([...b.querySelectorAll(".rl-pg")].filter((x) => x.scrollLeft > 0).map((x) => [pgKey(x), x.scrollLeft / (x.clientWidth || 1)]));
        b.innerHTML = html;
        for (const x of b.querySelectorAll(".rl-pg")) { const k = keep.get(pgKey(x)); if (k) { x.scrollLeft = Math.round(k) * x.clientWidth; dots(x); } }
      }
      b.hidden = false; foldPrev(b);
      // 12-20 PageSpeed PC 실제 사용자 CLS 0.34: 이 칸이 자료 받은 뒤 갑자기 생기며 아래 칸을 통째로 밀었음 → 마지막 높이를 기억해 두고 app.js가 그만큼 자리를 미리 잡음(rdHold)
      b.style.minHeight = "";
      try { if (b.offsetHeight) localStorage.setItem(rdHKey(), String(b.offsetHeight)); } catch (e) {}
    } else if (!busy) { b.hidden = true; b.style.minHeight = ""; }
  };
  function dots(pg) {
    const i = Math.round(pg.scrollLeft / (pg.clientWidth || 1)), w = pg.closest(".rl-pw"), n = pg.children.length;
    w?.nextElementSibling?.querySelectorAll("button").forEach((d, j) => d.classList.toggle("on", j === i));
    if (w) { w.querySelector(".prev").disabled = i <= 0; w.querySelector(".next").disabled = i >= n - 1; }
  }
  const goPg = (pg, i) => pg && pg.scrollTo({ left: Math.max(0, Math.min(pg.children.length - 1, i)) * pg.clientWidth, behavior: "smooth" });
  document.addEventListener("click", (e) => {
    const nv = e.target.closest?.("#rdLive .rl-nv");
    if (nv) { const pg = nv.parentElement.querySelector(".rl-pg"); goPg(pg, Math.round(pg.scrollLeft / pg.clientWidth) + (nv.classList.contains("next") ? 1 : -1)); return; }
    const d = e.target.closest?.("#rdLive .rl-dots button");
    if (d) goPg(d.parentElement.previousElementSibling?.querySelector(".rl-pg"), [...d.parentElement.children].indexOf(d));
  });
  document.addEventListener("scroll", (e) => { if (e.target.classList?.contains("rl-pg")) dots(e.target); }, true);
  // 12-31 속도: 하루치 앞 계산을 20ms씩 나눠 먼저(radar.js prime). 결과는 같고 화면만 안 멈춤
  async function primeRun() {
    let it = null;
    try { it = window.Radar?.prime?.(FILE, window, NEWS, atIdx < 0 ? null : times()[atIdx]); } catch (e) {}
    for (let end = !it; !end;) {
      const t0 = performance.now();
      try { while (!end && performance.now() - t0 < 20) end = it.next().done; } catch (e) { return; } // 실패하면 build가 예전처럼 한 번에
      if (!end) await new Promise((r) => setTimeout(r, 0));
    }
  }
  const usOn = () => document.documentElement.dataset.note === "us"; // 미장노트를 보는 동안엔 안 보이는 국장 칸이라 받지도 계산하지도 않음(국장으로 바꾸면 app.js가 다시 부름)
  async function render() {
    if (!document.getElementById("rdLive") || usOn()) return;
    if (busy) { again = true; paint(); return; }
    if ((atIdx >= 0 || DAY) && html) { paint(); return; }
    // 장 밖(장후·밤·주말)엔 자료가 거의 안 바뀜 → 10분에 한 번만 새로 받음(12-08 최적화: 800KB 파일을 매분 받던 것)
    if (!live() && html && Date.now() - lastFetch < 600000) { paint(); return; } // 되감기·지난 날짜 보는 중엔 화면 그대로(끝으로 밀면·오늘 고르면 다시 실시간)
    busy = true;
    try {
      await deps(); await loadDays(); lastFetch = Date.now();
      // 12-08 사용자 "4분 늦음": raw 주소는 CDN이 몇 분 묵혀 줌 → 앱이 1분마다 API로 받은 최신 자료(kis-data 이벤트)를 먼저 씀
      const ss = sess();
      let f = null;
      if (ss === "pre") {
        // NXT 프리마켓: 오늘 자료로 새로 카운팅(NXT 거래대금 상위 30)
        const p = await get("intraday/kis-pre.json");
        if (p?.date === kDay() && p.snaps?.length) f = { ...p, src: "pre" };
      } else {
        f = KIS && KIS.date === kDay() ? KIS : await baseGet();
        // 12-20 사용자 "키움 메인으로 통일": 한투 파일은 수집 때 이미 키움 값으로 맞춰 옴. 한투 수집이 5분 넘게 멈췄는데 키움 서버 자료가 더 새것이면 키움 파일로(예비 순서: 키움 → 한투)
        if (ss === "krx") f = await kwBackup(f);
        // NXT 애프터마켓: KRX 마감 뒤에 NXT 애프터 스냅샷을 이어 붙임(대금 = KRX 마감 + NXT 추가 유입, 등락률 = NXT 현재)
        if (ss !== "krx" && kst().toISOString().slice(11, 16) >= "15:31" && f?.date === kDay()) { // 20시 넘어서도 애프터 마지막 화면 유지
          const a = await tailGet("kis-after");
          if (a?.date === f.date && a.snaps?.length) { const lt = lastT(f); f = { ...f, src: "after", snaps: [...f.snaps, ...a.snaps.filter((x) => x.t > lt && x.s?.length)] }; }
        }
        if (f && f.date !== kDay()) f = await withAfter(f); // 주말·다음 날 아침: 마지막 거래일 kis-latest 도 애프터까지
      }
      // 12-22: 잠깐 끊겨 못 받았거나 앞 시각 자료가 오면 보고 있던 오늘 화면 유지(어제 화면으로 튀지 않게)
      if (FILE?.date === kDay() && (!f || f.date + lastT(f) < FILE.date + lastT(FILE))) f = FILE;
      f = await withPre(f);
      if (window.Radar && f) { FILE = f; await sideGet(f.date); await primeRun(); }
      else FILE = NEWS = null;
      html = compose();
      // 12-11: 정규장 막 열려 오늘 KRX 자료로 카드가 없으면 → 어제 말고 오늘 NXT 프리마켓 마지막 화면
      if (!html && ss && ss !== "pre") {
        const p = await get("intraday/kis-pre.json");
        if (p?.date === kDay() && p.snaps?.length) { FILE = { ...p, src: "pre" }; await sideGet(p.date); html = compose(); }
      }
      // 오늘 자료로 카드가 안 생기면(장 시작 전·휴장) → 마지막 거래일 파일로
      if (!html) {
        const d = (DAYS || []).find((x) => x < kDay());
        const p = d && (await withAfter((await get(`intraday/kis-${d}.json`)) || (await get(`intraday/${d}.json`))));
        // 12-08 사용자 "장 끝나도 수급 버튼 상시로": 마지막 거래일 화면에서도 그날 수급(inv-날짜)을 불러 버튼을 둠
        if (d && p?.date === d) { FILE = await withPre(p); await sideGet(d); await primeRun(); html = compose(); }
      }
    } catch (e) { html = ""; } finally { busy = false; }
    paint();
    if (again) { again = false; render(); }
  }
  let KIS = null, lastFetch = 0;
  const hmM = (t) => (t ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : -1);
  async function kwBackup(f) {
    const nowM = hmM(kst().toISOString().slice(11, 16));
    if (f?.date === kDay() && nowM - hmM(lastT(f)) <= 5) return f;
    const k = await tailGet("latest", "kw-tail");
    return k?.date === kDay() && hmM(lastT(k)) > hmM(f?.date === kDay() ? lastT(f) : "") + 5 ? { ...k, src: "kw" } : f;
  }
  // 테마 수급(종목별 외인·기관·개인, kis.mjs inv): 오늘은 inv-latest, 지난 날짜는 inv-날짜. 시험용으로 미리 넣어 둔 값(RD_INV_FIX)이 있으면 그것
  async function invGet(d) {
    if (window.RD_INV_FIX) { window.RD_INV = window.RD_INV_FIX; return; }
    const j = await get(d === kDay() ? "intraday/inv-latest.json" : `intraday/inv-${d}.json`);
    if (j?.date === d) window.RD_INV = j; else if (window.RD_INV?.date !== d) window.RD_INV = null;
  }
  // 그날 뉴스·재료 줄·묶음·수급. 12-22: 한 번 못 받으면 카드 묶음이 1분 동안 뒤바뀌던 것 → 같은 날짜면 앞서 받은 값 유지
  let SIDE = { d: "" };
  async function sideGet(d0) {
    const d = mapDay(d0);
    const [n, th, g] = await Promise.all([...["news", "theme", "group"].map((k) => get(`intraday/radar-${k}-${d}.json`)), invGet(d)]);
    const o = SIDE.d === d ? SIDE : {};
    SIDE = { d, n: n || o.n || null, th: th || o.th || {}, g: g || o.g || null };
    NEWS = SIDE.n; window.RADAR_THEME = SIDE.th; window.RADAR_GROUP = SIDE.g;
  }
  // 장후엔 kis-latest(약 800KB)가 안 바뀜 → 10분에 한 번만 다시 받음
  let BASE = null, BASE_AT = 0;
  async function baseGet() {
    if (BASE?.date === kDay() && Date.now() - BASE_AT < 600000) return BASE;
    const f = newer(BASE, await get("intraday/kis-latest.json"));
    if (f) { BASE = f; BASE_AT = Date.now(); }
    return f;
  }
  // 큰 파일은 처음·15분마다·끊겼을 때만 전체, 나머지는 최근 3분만 담은 -tail 파일을 이어 붙임(app.js kisGet과 같은 방식)
  const TAILC = {};
  async function tailGet(name, tailName = `${name}-tail`) {
    const c = TAILC[name] || (TAILC[name] = { f: null, at: 0 });
    const full = async () => { const f = await get(`intraday/${name}.json`); if (f?.snaps) { c.f = f; c.at = Date.now(); } return c.f; };
    if (!c.f || c.f.date !== kDay() || Date.now() - c.at > 15 * 60000) return full();
    const t = await get(`intraday/${tailName}.json`);
    if (!t?.snaps?.length || t.date !== c.f.date) return full();
    if (lastT(t) <= lastT(c.f)) return c.f;
    if (t.snaps[0].t > lastT(c.f)) return full();
    const m = new Map(c.f.snaps.map((x) => [x.t, x]));
    for (const x of t.snaps) m.set(x.t, x);
    c.f = { ...c.f, snaps: [...m.values()].sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0)) };
    return c.f;
  }
  const lastT = (f) => f?.snaps?.at(-1)?.t || "";
  const newer = (a, b) => (!a ? b : !b ? a : (a.date + lastT(a)) >= (b.date + lastT(b)) ? a : b);
  window.addEventListener("kis-data", (e) => { const n = newer(KIS, e.detail); if (n !== KIS) { KIS = n; if (document.getElementById("rdLive")) render(); } });
  window.addEventListener("vr-data", () => { if (FILE && atIdx < 0 && !DAY && html) { html = compose(); paint(); } });
  window.renderRadarLive = render;
  window.addEventListener("ds-back", () => { if (document.getElementById("rdLive") && !document.hidden) render(); });
  document.addEventListener("visibilitychange", () => { if (document.getElementById("rdLive") && !document.hidden) render(); }); // 다른 앱에서 돌아오면 바로(12-22)
  setInterval(() => { if (document.getElementById("rdLive") && !document.hidden) render(); }, 60000);
})();
