(() => {
  "use strict";

  const EVENTS = window.EVENTS || [];
  const CATS = window.EVENT_CATEGORIES || {};
  const LEADERS = window.LEADERS || {};
  const CODES = window.STOCK_CODES || {};
  // 2026-12-02: 자동 수집 기사가 너무 많아(약 40~100건) 화면에서 뺐다가,
  // 2026-12-03 사용자 결정으로 다시 붙임 — 이제 자동 기사는 텔레그램 채널 분석 로직으로 거른 15건만(tools/autonews.mjs).
  // 사람이 고른 기사(premarket.js)가 늘 테마 맨 위, 같은 소식의 자동 기사는 숨김.
  const SHOW_AUTONEWS = true;
  // 2026-12-07: 사람이 고른 기사가 28건인 날 자동 기사가 12건만 붙어 '삼성전자 냉각업체 인수'(자동 31번째)가 빠짐 → 사람 기사 + 자동 최대 50건(테마마다 2건만 보이고 나머지는 접힘)
  // 2026-12-09 사용자: 기본 30건, 큰 이슈가 있는 날(autonews big: true)만 40건까지
  const NEWS_MAX = 40, NEWS_MAX_BIG = 45;   // 12-18 사용자 "40건이어도 되는데 선별이 중요해"
  const PREMARKET = SHOW_AUTONEWS ? mergeAutoNews(window.PREMARKET || {}, window.AUTONEWS || {}) : (window.PREMARKET || {});
  const NEWS_DATES = window.NEWS_DATES || {};
  // 당일뉴스 = 사람이 고른 기사(data/premarket.js) + 아침 자동 수집 기사(data/autonews.js, auto: true).
  // labels.js 에 hide: true 로 적은 자동 기사는 뺍니다(사용자가 지우라고 한 기사).
  // 사람이 고른 기사와 같은 주소이거나 제목이 거의 같은 자동 기사는 뺍니다. 자동 기사만 있는 날도 당일뉴스로 보입니다.
  function mergeAutoNews(manual, auto) {
    const grams = (t) => { const c = String(t || "").replace(/\[[^\]]{1,12}\]|\([^)]{0,8}\)/g, " ").replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase(), s = new Set(); for (let i = 0; i < c.length - 1; i++) s.add(c.slice(i, i + 2)); return s; };
    const sim = (A, B) => { if (!A.size || !B.size) return 0; let n = 0; for (const g of A) if (B.has(g)) n++; return n / Math.min(A.size, B.size); };
    const out = { ...manual };
    for (const [d, A] of Object.entries(auto)) {
      const mine = manual[d]?.news || [];
      const mg = mine.map((n) => grams(n.title));
      // 하루 합계 NEWS_MAX 건까지만 자동 기사로 채움(사람이 고른 기사가 많은 날은 자동 기사를 적게·안 붙임)
      // 사람 목록에 autoFrom("YYYY-MM-DDTHH:MM")이 있으면 그 시각 뒤에 나온 자동 기사만 붙임(12-22 사용자: 직접 고른 30건만)
      const from = manual[d]?.autoFrom || "";
      const extra = (A.news || []).filter((n) => { if (String(n.date || "") < from) return false; if ((window.NEWS_LABELS || {})[n.url]?.hide) return false; const g = grams(n.title); return !mine.some((m, i) => m.url === n.url || sim(mg[i], g) >= 0.6); })
        .slice(0, Math.max(0, (A.big ? NEWS_MAX_BIG : NEWS_MAX) - mine.length)).map((n) => ({ ...n, auto: true }));
      if (mine.length || extra.length) out[d] = { ...(manual[d] || {}), news: [...mine, ...extra] };
    }
    return out;
  }
  const DOW = ["일", "월", "화", "수", "목", "금", "토"];

  // 오늘의 특징주: 거래대금 형광펜 기준 (둘 다 넘어야 노란 하이라이트)
  const AMT_HL_MIN = 2000;  // 거래대금 (억) 이상
  const RATE_HL_MIN = 15;   // 등락률 (%) 이상
  const isAmtHl = (r) => r.amount != null && r.rate != null && r.amount >= AMT_HL_MIN && r.rate >= RATE_HL_MIN;

  // 섹터 색상: 자주 쓰는 섹터는 고정, 나머지는 이름으로 자동 배정
  const SECTOR_COLORS = {
    "로봇": "#f97316",
    "양자·보안": "#7c3aed",
    "반도체": "#2563eb",
    "전력설비": "#0d9488",
    "전선/전력설비": "#0d9488",
    "증권": "#db2777",
    "남북경협": "#65a30d",
    "2차전지": "#16a34a",
    "바이오": "#e11d48",
    "방산": "#475569",
    "조선": "#0891b2",
  };
  const PALETTE = ["#f97316", "#7c3aed", "#2563eb", "#0d9488", "#db2777", "#65a30d", "#0891b2", "#ca8a04", "#e11d48", "#4f46e5"];
  const sectorColor = (name) => {
    if (SECTOR_COLORS[name]) return SECTOR_COLORS[name];
    let h = 0;
    for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return PALETTE[h % PALETTE.length];
  };

  // ── 날짜 유틸 ──
  const pad = (n) => String(n).padStart(2, "0");
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const mondayOf = (d) => { const x = new Date(d); const w = (x.getDay() + 6) % 7; x.setDate(x.getDate() - w); return x; };
  // 국장 휴장일(race-page.js·lesson.js 와 같은 목록, 시험이 같은지 확인). 12-25 사용자 "휴장이라 해줘":
  //  휴장일에도 수집이 돌아 직전 거래일 시세가 '오늘' 날짜로 쌓임 → 장중으로 보이던 것을 '휴장'과 직전 거래일로 표시
  const KR_OFF = new Set(["2026-12-25", "2026-12-31", "2027-01-01", "2027-02-08", "2027-02-09", "2027-03-01", "2027-05-05", "2027-05-13", "2027-08-16", "2027-09-14", "2027-09-15", "2027-09-16", "2027-10-04", "2027-10-11", "2027-12-27", "2027-12-31"]);
  function krLast(d) { const x = new Date(d + "T00:00:00Z"); while (x.getUTCDay() % 6 === 0 || KR_OFF.has(x.toISOString().slice(0, 10))) x.setUTCDate(x.getUTCDate() - 1); return x.toISOString().slice(0, 10); }
  window.KR_CAL = { off: (d) => KR_OFF.has(d), last: krLast }; // radar-live.js 도 씀
  const todayStr = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // 한국 날짜(12-22: 해외에서 열면 기기 날짜라 하루 어긋남)
  const fmtLong = (s) => { const d = parse(s); return `${d.getMonth() + 1}.${d.getDate()}(${DOW[d.getDay()]})`; }; // 날짜 표기는 앱 전체 '12.4(금)' 하나로 (첫 방문 점검 2, 2026-12-06)
  const md = fmtLong;
  // ── 종목 → 네이버증권 (코드 없으면 네이버 검색) ──
  const isMobile = () => window.matchMedia("(max-width: 900px), (pointer: coarse)").matches;
  const stockUrl = (x) => {
    const code = x.code || CODES[x.name];
    if (code) return isMobile() ? `https://m.stock.naver.com/domestic/stock/${code}/total` : `https://finance.naver.com/item/main.naver?code=${code}`;
    return `https://search.naver.com/search.naver?query=${encodeURIComponent(x.name + " 주가")}`;
  };
  const stockA = (x, cls = "") => `<a class="stk ${cls}" href="${stockUrl(x).replace(/&/g, "&amp;")}" target="_blank" rel="noopener" title="${String(x.name).replace(/"/g, "&quot;")} 차트 보기 (네이버증권)">${esc(x.name)}</a>`;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ── 일정 인덱스 (여러 날 일정 펼치기) ──
  const byDate = {};
  // 늘 ★★★ 핵심인 일정 (2026-12-06 사용자): FOMC·TSMC(실적·월매출)·미국 CPI는 events.js에 hot을 안 적어도 자동으로 핵심. 빼려면 hot: false
  const CORE_RE = /FOMC|TSMC|CPI/i;
  EVENTS.forEach((e) => { if (e.hot !== false && CORE_RE.test(e.title || "")) e.hot = true; });
  // 미국 일정 한국시간 (12-08 사용자 "매번 FOMC 한국시간 쳐본다"): events.js에 et(미국 동부시각 "14:00" · "장전" · "장후")만 적으면
  // 서머타임까지 자동 계산해 '한국 12.10(목) 04:00'으로 보여줌. 날짜 칸은 그대로 미국 날짜
  // 12-15 속도 점검: 일정마다 Intl.DateTimeFormat 을 새로 만들던 것(첫 화면 CPU 약 0.17초, 폰 4배 느림 기준) → 한 번 만들어 재사용
  let NY_FMT = null;
  const etToKst = (date, hm) => {
    const [y, mo, d] = date.split("-").map(Number), [h, mi] = hm.split(":").map(Number);
    const guess = Date.UTC(y, mo - 1, d, h, mi);
    const p = Object.fromEntries((NY_FMT ||= new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })).formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
    const off = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - guess; // 뉴욕 = UTC + off (-5h / 서머타임 -4h)
    const k = new Date(guess - off + 9 * 3600e3); // 한국 = UTC+9
    const pad = (n) => String(n).padStart(2, "0");
    return { date: `${k.getUTCFullYear()}-${pad(k.getUTCMonth() + 1)}-${pad(k.getUTCDate())}`, md: `${k.getUTCMonth() + 1}.${k.getUTCDate()}(${"일월화수목금토"[k.getUTCDay()]})`, hm: `${pad(k.getUTCHours())}:${pad(k.getUTCMinutes())}` };
  };
  EVENTS.forEach((e) => {
    if (!e.et) return;
    try {
      if (e.et === "장전") { const k = etToKst(e.date, "09:30"); e._kst = `한국 ${k.md} ${k.hm} 개장 전 발표`; e._ksort = "00:00"; }
      else if (e.et === "장후") { const k = etToKst(e.date, "16:00"); e._kst = `한국 ${k.md} ${k.hm} 이후 (장마감 후)`; e._ksort = "99:99"; }
      else { const k = etToKst(e.date, e.et); e._kst = `한국 ${k.md} ${k.hm}`; e._ksort = (k.date > e.date ? "24:" : "") + k.hm; }
    } catch (_) { /* 시간 형식 오류는 표시만 생략 */ }
  });
  EVENTS.forEach((e, i) => {
    const start = parse(e.date);
    const end = e.until ? parse(e.until) : start;
    for (let d = start; d <= end; d = addDays(d, 1)) {
      (byDate[ymd(d)] ||= []).push({ ...e, _i: i });
    }
  });
  const leaderDates = Object.keys(LEADERS).sort();
  const latestLeader = leaderDates.filter((d) => d <= todayStr).pop() || leaderDates[leaderDates.length - 1] || todayStr;
  const newsDates = Object.keys(PREMARKET).sort();
  const latestNews = newsDates.filter((d) => d <= todayStr).pop() || newsDates[newsDates.length - 1] || todayStr;
  const SECTIONS = ["news", "leaders", "events"];
  // 탭마다 "기록 있는 날짜" 목록 (일정 탭은 날짜 제한 없음)
  const datesOf = (sec) => sec === "leaders" ? leaderDates : sec === "news" ? newsDates : null;
  const hasData = (sec, ds) => sec === "leaders" ? !!LEADERS[ds] : sec === "news" ? !!PREMARKET[ds] : true;
  const latestOf = (sec) => sec === "news" ? latestNews : sec === "leaders" ? latestLeader : todayStr;

  // ── 상태 ──
  const store = {
    get(k, f) { try { const v = localStorage.getItem("sc:" + k); return v == null ? f : JSON.parse(v); } catch { return f; } },
    set(k, v) { try { localStorage.setItem("sc:" + k, JSON.stringify(v)); } catch {} },
  };
  const state = {
    section: store.get("section", "leaders"),
    mode: store.get("mode", "month"),
    selected: latestLeader,
    anchor: null, // 보고 있는 달(1일) 또는 주(월요일)
    off: new Set(store.get("off", [])),
    hotOnly: false, // '핵심 일정만' 스위치는 일정이슈 목록의 ★★★ 칩으로 옮김 (2026-12-05)
    star: store.get("star", 1), // 일정이슈 목록 중요도 거르기: 1 전체 · 2 ★★ 이상 · 3 ★★★ 핵심만
  };

  // URL 해시로 특정 날짜 공유: #2026-11-30 (주도테마) · #events/2026-12-09 (일정·이슈) · #news/2026-12-01 (장전뉴스)
  // (예전 형식 #leaders-month/2026-11-30 도 그대로 열림)
  let hashOn = false; // 처음 들어온 주소에 날짜가 없으면, 사용자가 날짜를 고르기 전까지 주소를 깨끗하게 유지
  const readHash = () => {
    let h = ""; try { h = decodeURIComponent(location.hash.slice(1)); } catch (e) {} // '#%' 같은 깨진 주소에도 화면은 떠야 함
    const m = h.match(/^(?:(leaders|events|news)(?:-(month|week))?(?:\/|$))?(\d{4}-\d{2}-\d{2})?$/);
    if (!m || !h) return false;
    state.section = m[1] || "leaders";
    if (m[2]) state.mode = m[2];
    if (m[3] && ymd(parse(m[3])) === m[3]) state.selected = m[3];
    else if (m[1]) state.selected = latestOf(state.section);
    hashOn = true;
    return !!m[3];
  };
  const openedWithDate = readHash();
  const shareHash = () => state.section === "leaders" ? `#${state.selected}` : `#${state.section}/${state.selected}`;
  if (!SECTIONS.includes(state.section)) state.section = "leaders";
  if (!openedWithDate && state.section === "news") state.selected = latestNews;
  if (!["month", "week"].includes(state.mode)) state.mode = "month";

  const resetAnchor = () => {
    const d = parse(state.selected);
    state.anchor = state.mode === "week" ? mondayOf(d) : new Date(d.getFullYear(), d.getMonth(), 1);
  };
  resetAnchor();

  const filtered = (ds) => (byDate[ds] || [])
    .filter((e) => !state.off.has(e.cat) && (!state.hotOnly || e.hot))
    .sort((a, b) => (b.hot ? 1 : 0) - (a.hot ? 1 : 0) || (a.time || a._ksort || "").localeCompare(b.time || b._ksort || "") || a._i - b._i);
  const allOn = (ds) => (byDate[ds] || []).slice().sort((a, b) => (b.hot ? 1 : 0) - (a.hot ? 1 : 0) || a._i - b._i);

  // ── DOM ──
  const $ = (id) => document.getElementById(id);
  const el = { cal: $("calendar"), detail: $("detail"), chips: $("chips"), filters: $("filters"), summary: $("sectorSummary"),
    label: $("periodLabel"), hot: $("hotOnly"), pop: $("popover"), popTitle: $("popTitle"), popList: $("popList") };

  // 상한가는 +29.5~30.5%만 (12-19 사용자: 다비오 상장 첫날 +180%를 상한가로 표시 → 신규상장·가격제한 없는 날은 등락률 그대로)

  const isUL = (r) => r >= 29.5 && r <= 30.5;

  const rateHtml = (r) => {
    if (r == null) return "";
    const cls = isUL(r) ? "rate limit" : r < 0 ? "rate neg" : "rate";
    return `<span class="${cls}">${r > 0 ? "+" : ""}${r.toFixed(2)}%</span>`;
  };
  // 거래대금은 한 색(UI/UX 점검 9, 2026-12-06: 회색·굵은 검정·노란 세 가지 → 노란 표시만 남김)
  const amtHtml = (a, hl) => a == null ? "" : `<span class="amt-v${hl ? " amt-hl" : ""}">${a.toLocaleString()}억</span>`;
  const tt = (e) => e.mark ? `<mark class="hl">${esc(e.title)}</mark>` : esc(e.title);
  const catOf = (c) => CATS[c] || { label: c, color: "#94a3b8" };

  // ── 렌더 ──
  let lastView = "";
  function render() {
    document.querySelectorAll(".tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.section === state.section)));
    document.querySelector(".tabs").dataset.active = state.section;
    document.querySelectorAll("#doors [data-section]").forEach((d) => { const on = d.dataset.section === state.section; d.setAttribute("aria-selected", String(on)); d.tabIndex = on ? 0 : -1; });
    document.querySelectorAll("#modeSeg button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === state.mode)));
    document.body.dataset.section = state.section;
    const desc = state.section === "leaders" ? "특징테마에서 고른 그날의 주도섹터와 주도주"
      : state.section === "news" ? "장 시작 전 모은 뉴스를 테마·섹터별로 정리"
      : "증시 일정과 이슈 · 빨간색은 핵심 일정";
    $("sectionDesc").textContent = desc;
    document.querySelector(".toolbar").hidden = !desc;
    el.filters.hidden = state.section !== "events";
    el.hot.checked = state.hotOnly;
    renderLabel();
    renderChips();
    renderSummary();
    if (state.mode === "week") renderWeek(); else renderMonth();
    renderDetail();
    // 보는 화면(탭/월·주/기간)이 바뀔 때만 살짝 페이드인
    const vk = `${state.section}|${state.mode}|${ymd(state.anchor)}`;
    if (vk !== lastView) { lastView = vk; el.cal.classList.remove("enter"); void el.cal.offsetWidth; el.cal.classList.add("enter"); }
    const h = shareHash();
    if (hashOn && location.hash !== h) history.replaceState(null, "", h);
  }

  function renderLabel() {
    const a = state.anchor;
    if (state.mode === "week") {
      const e = addDays(a, 6);
      el.label.textContent = a.getMonth() === e.getMonth()
        ? `${a.getMonth() + 1}월 ${a.getDate()}–${e.getDate()}일`
        : `${a.getMonth() + 1}.${a.getDate()} – ${e.getMonth() + 1}.${e.getDate()}`;
    } else {
      el.label.textContent = `${a.getFullYear()}년 ${a.getMonth() + 1}월`;
    }
  }

  function visibleRange() {
    if (state.mode === "week") return [state.anchor, addDays(state.anchor, 6)];
    const first = state.anchor;
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    return [first, last];
  }

  function renderChips() {
    if (state.section !== "events") return;
    const [s, e] = visibleRange();
    const counts = {};
    for (let d = new Date(s); d <= e; d = addDays(d, 1)) (byDate[ymd(d)] || []).forEach((ev) => { counts[ev.cat] = (counts[ev.cat] || 0) + 1; });
    el.chips.innerHTML = Object.entries(CATS).map(([k, c]) =>
      `<button class="chip ${state.off.has(k) ? "off" : ""}" data-cat="${k}" style="--c:${c.color}" aria-pressed="${!state.off.has(k)}">
        <span class="dot"></span><span class="label">${esc(c.label)}</span><span class="cnt">${counts[k] || 0}</span></button>`).join("");
  }

  function renderSummary() {
    if (state.section !== "leaders") { el.summary.innerHTML = ""; return; }
    const [s, e] = visibleRange();
    const cnt = {};
    leaderDates.forEach((d) => { if (d >= ymd(s) && d <= ymd(e)) LEADERS[d].sectors.forEach((x) => { cnt[x.name] = (cnt[x.name] || 0) + 1; }); });
    const items = Object.entries(cnt).sort((a, b) => b[1] - a[1]);
    el.summary.innerHTML = items.length
      ? `<div class="summary-row" role="group" aria-label="${state.mode === "week" ? "이번 주" : "이번 달"} 주도섹터"><span class="summary-tags">${items.map(([n, c]) =>
          `<span class="s-tag" style="--c:${sectorColor(n)}">${esc(n)} <b>${c}회</b></span>`).join("")}</span></div>`
      : "";
  }

  function cellClasses(d, inMonth) {
    const ds = ymd(d);
    return ["cell", inMonth ? "" : "out", d.getDay() === 6 ? "sat" : "", d.getDay() === 0 ? "sun" : "",
      ds === todayStr ? "today" : "", ds === state.selected ? "selected" : ""].filter(Boolean).join(" ");
  }

  function sectorBlocks(ds, max = 3) {
    const L = LEADERS[ds];
    if (!L) return "";
    return L.sectors.slice(0, max).map((s) =>
      `<div class="sec" style="--c:${sectorColor(s.name)}"><span class="n">${esc(s.name)}</span>${s.stocks.map((x) =>
        `<span class="st"><span class="sn">${esc(x.name)}</span>${x.rate != null ? `<span class="sr">${isUL(x.rate) ? "상한가" : "+" + x.rate.toFixed(1) + "%"}</span>` : ""}</span>`).join("")}</div>`).join("");
  }

  let calFull = false;
  function renderMonth() {
    const first = state.anchor;
    const L5 = state.section !== "events"; // 주도테마·장전뉴스는 평일(월~금)만
    let start = mondayOf(first);
    if (L5 && (first.getDay() === 0 || first.getDay() === 6)) start = addDays(start, 7);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    const end = addDays(mondayOf(last), 6);
    const MAX = 4;
    const days = L5 ? ["월", "화", "수", "목", "금"] : ["월", "화", "수", "목", "금", "토", "일"];
    // 2주만 보이고 나머지는 접기 (2026-12-06 사용자): 고른 날이 있는 주 + 그 앞 주(첫 주면 다음 주). '한 달 펼치기'로 전체
    // 기준 = 이번 주(오늘). 고른 날이 지난주~이번 주 밖이면 고른 날의 주. 2주 안에서 날짜를 눌러도 칸이 안 움직이게
    const tw = mondayOf(parse(todayStr));
    const inWin = state.selected >= ymd(addDays(tw, -7)) && state.selected <= ymd(addDays(tw, 6));
    const baseW = ymd(inWin ? tw : mondayOf(parse(state.selected)));
    const fold = !calFull && state.selected >= ymd(start) && state.selected <= ymd(end);
    let w0 = ymd(addDays(parse(baseW), -7));
    if (w0 < ymd(mondayOf(start))) w0 = baseW;
    const w1 = ymd(addDays(parse(w0), 7));
    let html = `<div class="dow ${L5 ? "five" : ""}">${days.map((x) => `<div>${x}</div>`).join("")}</div><div class="grid ${L5 ? "five" : ""}">`;
    for (let d = new Date(start); d <= end; d = addDays(d, 1)) {
      if (L5 && (d.getDay() === 0 || d.getDay() === 6)) continue;
      if (fold) { const mw = ymd(mondayOf(d)); if (mw !== w0 && mw !== w1) continue; }
      const ds = ymd(d);
      const inMonth = d.getMonth() === first.getMonth();
      let body = "";
      if (state.section === "leaders") {
        body = sectorBlocks(ds) + dots((LEADERS[ds]?.sectors || []).map((x) => sectorColor(x.name)));
      } else if (state.section === "news") {
        body = newsBlocks(ds) + dots(newsGroups(ds).filter((x) => x.name !== UNCAT).map((x) => themeColor(x.name)));
      } else {
        const evs = filtered(ds);
        body = evs.slice(0, MAX).map(evRow).join("");
        if (evs.length > MAX) body += `<button class="more" data-more="${ds}">+${evs.length - MAX}개 더보기</button>`;
        if (evs.length) body += `<span class="mdots">${evs.slice(0, 6).map((e) => `<i style="--c:${e.hot ? "var(--hot)" : catOf(e.cat).color}"></i>`).join("")}</span>`;
      }
      html += `<div class="${cellClasses(d, inMonth)}" data-date="${ds}" role="button" tabindex="0" aria-label="${fmtLong(ds)}">
        <span class="dnum">${d.getDate()}</span>${body}</div>`;
    }
    const canFold = state.selected >= ymd(start) && state.selected <= ymd(end);
    el.cal.innerHTML = html + "</div>" + (canFold ? `<button type="button" class="as-fold cal-fold" data-calfull aria-expanded="${calFull}"><span>${calFull ? "2주만 보기" : "한 달 펼치기"}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>` : "");
  }

  // 모바일 달력 칸: 글자 대신 색 점만 (누르면 아래에 상세)
  const dots = (colors) => colors.length ? `<span class="mdots">${colors.slice(0, 6).map((c) => `<i style="--c:${c}"></i>`).join("")}</span>` : "";

  // 발행 시각: n.date → data/newsdates.js(자동 수집) → 주소 속 날짜(20261130 등)
  const newsDate = (n) => {
    const d = n.date || NEWS_DATES[n.url];
    if (d) return d;
    const m = String(n.url || "").match(/(20[2-3]\d)-?(0[1-9]|1[0-2])-?(0[1-9]|[12]\d|3[01])/);
    return m ? `${m[1]}-${m[2]}-${m[3]}` : "";
  };
  // 테마 안 기사 순서: 발행 시각이 늦은(최신) 기사가 위.
  // 시각을 모르는 기사는 붙여넣은 순서상 바로 앞 기사의 시각을 빌려 그 기사 바로 위에 두고,
  // 시각이 같으면 나중에 붙여넣은 기사가 위.
  function newestFirst(list) {
    let prev = "";
    return list.map((n, idx) => {
      const d = newsDate(n);
      let key = /T\d{2}:\d{2}/.test(d) ? d.slice(0, 16) : "";
      if (!key) key = d && prev.slice(0, 10) !== d ? `${d}T00:00` : prev;
      else prev = key;
      return { n, idx, key };
    }).sort((a, b) => (a.key < b.key) - (a.key > b.key) || b.idx - a.idx).map((x) => x.n);
  }

  // 장전뉴스: 뉴스를 theme별로 묶기 (기사 많은 테마부터, 같으면 가나다, 미분류는 맨 아래)
  const UNCAT = "미분류";
  const themeColor = (n) => n === UNCAT ? "#94a3b8" : sectorColor(n);
  function newsGroups(ds) {
    const P = PREMARKET[ds];
    if (!P) return [];
    const m = new Map();
    // 테마 안: 신선·연속·확장 라벨 붙은 기사 먼저(라벨 많은 순), 그다음 사람이 고른 기사 → 자동 기사, 각각 최신순
    const S = snpOf(ds);
    const tagN = (n) => { const s = S.get(n); return s && !s.market ? s.tags.length : 0; };
    newestFirst(P.news || []).sort((a, b) => tagN(b) - tagN(a) || !!a.auto - !!b.auto).forEach((n) => { const t = (n.theme || "").trim() || UNCAT; if (!m.has(t)) m.set(t, []); m.get(t).push(n); });
    return [...m.entries()].map(([name, items], i) => ({ name, items, i }))
      .sort((a, b) => (a.name === UNCAT) - (b.name === UNCAT) || b.items.length - a.items.length || a.name.localeCompare(b.name, "ko"));
  }
  // ── 재료 점수 신선·연속·확장 (strength.js · 자동 초안, data/labels.js 로 사람이 고친 값이 우선) ──
  const SNP = window.SNP;
  const LABELS = window.NEWS_LABELS || {};
  const MOVERS = {}; // 날짜별 장마감 상위 종목 (movers-data 브랜치, 한투 우선·키움 백업, 장 마감 뒤 올라옴)
  const MOVERS_SRC = "https://raw.githubusercontent.com/donsan-4/stock-calendar/movers-data/movers/";
  function loadMovers(ds) {
    if (ds in MOVERS || ds > todayStr || KR_OFF.has(ds)) return; // 휴장일은 장마감 파일이 없음(12-26: 헛요청 404)
    MOVERS[ds] = null;
    // 한투(GitHub 서버, 전 종목 계산) kis-날짜.json 이 우선, 없으면 키움(노트북) 기록 (2026-12-05 사용자: 한투 우선·키움 백업)
    // 12-20: 시세 원자료 비공개 → 중계 서버(relay.js dsMovers) 먼저, 없으면 예전 공개 브랜치
    const get = (f) => (window.dsMovers ? window.dsMovers(`movers/${f}.json`) : fetch(`${MOVERS_SRC}${f}.json?t=${Math.floor(Date.now() / 600000)}`, { cache: "no-cache" }).then((r) => r.ok ? r.json() : null)).catch(() => null);
    get(`kis-${ds}`).then((j) => j?.date === ds ? j : get(ds)).then((j) => {
        if (!j || j.date !== ds) return;
        MOVERS[ds] = j; delete snpCache[ds];
        if (ds === briefDay && typeof renderBrief === "function") renderBrief();
        if (state.section === "news" && state.selected === ds) renderDetail();
      }).catch(() => {});
  }
  let baseNames = null;
  const snpCache = {};
  function snpOf(ds) {
    if (!SNP || !PREMARKET[ds]) return new Map();
    if (snpCache[ds]) return snpCache[ds];
    if (!baseNames) {
      baseNames = new Set(Object.keys(CODES));
      for (const d of Object.values(LEADERS)) for (const x of [...(d.sectors || []).flatMap((s) => s.stocks || []), ...(d.themes || []).flatMap((s) => s.stocks || []), ...(d.features || []), ...(d.highs || [])]) if (x?.name) baseNames.add(x.name);
    }
    const names = new Set(baseNames), moves = {};
    const M = MOVERS[ds];
    if (M) for (const r of [...(M.top_rate || []), ...(M.top_amount || [])]) { if (r.name?.length >= 3) names.add(r.name); if (r.ret != null) moves[r.name] = r.ret; }
    const Ld = LEADERS[ds];
    if (Ld) for (const x of [...(Ld.sectors || []).flatMap((s) => s.stocks || []), ...(Ld.themes || []).flatMap((s) => s.stocks || []), ...(Ld.features || []), ...(Ld.highs || [])]) if (x?.name && x.rate != null && moves[x.name] == null) moves[x.name] = x.rate;
    const from = ymd(addDays(parse(ds), -7));
    const history = [];
    for (const d of newsDates) if (d >= from && d < ds) for (const n of PREMARKET[d].news || []) history.push({ day: d, title: n.title || "", url: n.url });
    // 며칠 뒤(3일 안) 기사: 연속성 '후속 기사' 확인용 (지난 날짜를 볼 때만 채워짐)
    const to = ymd(addDays(parse(ds), 3)), later = [];
    for (const d of newsDates) if (d > ds && d <= to) for (const n of PREMARKET[d].news || []) later.push({ day: d, title: n.title || "", url: n.url });
    const ctx = { later, day: ds, history, names: [...names].sort((a, b) => b.length - a.length), moves, interest: window.AUTONEWS?.[ds]?.interest || {}, labels: LABELS };
    const out = new Map();
    // 사흘 넘게 지난 기사(원문 발행일 기준)는 '신선' 라벨을 떼고 날짜에 연도까지 표시 (첫 방문 점검 2, 2026-12-06: 2022년 기사가 신선으로 붙어 있었음). 사람이 labels.js에 f를 적었으면 그 값 우선
    const oldBefore = ymd(addDays(parse(ds), -3));
    for (const n of PREMARKET[ds].news || []) {
      const sc = SNP.score(n, ctx), nd = newsDate(n).slice(0, 10);
      if (nd && nd < oldBefore && LABELS[n.url]?.f == null && sc.tags) { sc.tags = sc.tags.filter((k) => k !== "f"); sc.old = true; if (sc.why?.f) sc.why.f = ["사흘 넘게 지난 기사"]; }
      out.set(n, sc);
    }
    out.moves = moves; // 기사 아래 '장 마감 반응' 줄에 씀
    return (snpCache[ds] = out);
  }
  // 칩: 신3·연1·확2 (마우스를 올리면 이유)
  const snpTitle = (s) => ["f", "c", "p"].map((k) => `${SNP.LONG[k]}: ${s.why[k].join(", ") || "-"}`).concat(s.manual ? `직접 고친 값${s.note ? ` (${s.note})` : ""}` : "자동 초안 점수 · 참고용").join("\n");
  // 기사 아래 라벨: 높은(2점 이상) 항목만 '신선' '연속' '확장' 태그로 — 라벨 없는 기사는 거르면 됨
  const snpBadge = (s) => {
    if (!s || s.market) return "";
    const hi = s.tags;
    return hi.length ? `<span class="snp${s.manual ? " fixed" : ""}" title="${esc(snpTitle(s))}">${hi.map((k) => `<em class="snp-${k}">${SNP.NAMES[k]}</em>`).join("")}</span>` : "";
  };

  // 달력 칸에는 테마 이름 + 기사 수
  function newsBlocks(ds, max = 4) {
    const g = newsGroups(ds).filter((x) => x.name !== UNCAT);
    return g.slice(0, max).map((t) => `<div class="sec nsec" style="--c:${themeColor(t.name)}"><span class="n">${esc(t.name)} <b>${t.items.length}</b></span></div>`).join("")
      + (g.length > max ? `<span class="nmore">+${g.length - max}</span>` : "");
  }

  const evRow = (e) => `<div class="ev ${e.hot ? "hot" : ""}" style="--c:${e.hot ? "var(--hot)" : catOf(e.cat).color}" title="${esc(e.title)}">
    <span class="dot"></span><span class="t">${e.time ? `<b>${esc(e.time)}</b> ` : ""}${tt(e)}</span></div>`;

  function renderWeek() {
    const nDays = state.section === "events" ? 7 : 5;
    let html = `<div class="week ${nDays === 5 ? "five" : ""}">`;
    for (let i = 0; i < nDays; i++) {
      const d = addDays(state.anchor, i);
      const ds = ymd(d);
      const isL = state.section !== "events";
      const evs = isL ? [] : filtered(ds);
      const secs = state.section === "leaders" ? weekSectors(ds) : state.section === "news" ? weekNews(ds) : "";
      const cls = ["wcol", d.getDay() === 6 ? "sat" : "", d.getDay() === 0 ? "sun" : "", ds === todayStr ? "today" : "", !evs.length && !secs ? "empty-day" : ""].join(" ");
      html += `<div class="${cls}" data-date="${ds}">
        <div class="whead"><b>${d.getDate()}</b><span>${DOW[d.getDay()]}요일</span></div>
        <div class="wbody">${secs}${evs.map((e) => {
          const c = catOf(e.cat);
          return `<div class="witem ${e.hot ? "hot" : ""}" style="--c:${c.color}"><span class="c">${esc(c.label)}</span><span class="t">${tt(e)}</span></div>`;
        }).join("") || (secs ? "" : `<div class="wempty">${isL ? (d.getDay() % 6 === 0 ? "휴장" : "기록 없음") : "일정 없음"}</div>`)}</div></div>`;
    }
    el.cal.innerHTML = html + "</div>";
  }

  function weekSectors(ds) {
    const L = LEADERS[ds];
    if (!L) return "";
    return L.sectors.map((s) => `<div class="wsec" style="--c:${sectorColor(s.name)}">
      <span class="n">${esc(s.name)}</span>
      ${s.reason ? `<span class="r">${esc(s.reason)}</span>` : ""}
      <ul>${s.stocks.map((x) => `<li>${stockA(x)}${x.rate != null ? rateHtml(x.rate) : ""}</li>`).join("")}</ul>
    </div>`).join("");
  }

  function weekNews(ds) {
    return newsGroups(ds).map((t) => `<div class="wsec" style="--c:${themeColor(t.name)}">
      <span class="n">${esc(t.name)} · ${t.items.length}</span>
      ${t.items.slice(0, 2).map((x) => `<span class="r">${esc(x.title)}</span>`).join("")}
    </div>`).join("");
  }

  // 뉴스 출처: src가 없으면 주소로 자동 표시
  const SRC = {
    "bloomberg.com": "블룸버그", "aitimes.com": "AI타임스", "hankyung.com": "한국경제", "mk.co.kr": "매일경제",
    "dailysecu.com": "데일리시큐", "thefairnews.co.kr": "더페어뉴스", "yeouidonews.com": "여의도뉴스", "g-enews.com": "글로벌이코노믹",
    "v.daum.net": "다음뉴스", "edaily.co.kr": "이데일리", "financialpost.co.kr": "파이낸셜포스트", "paxetv.com": "팍스경제TV",
    "thebell.co.kr": "더벨", "etoday.co.kr": "이투데이", "jnilbo.com": "전남일보", "datatooza.com": "데이터투자",
    "bloter.net": "블로터", "thepharmanews.net": "더파마뉴스", "naver.me": "네이버뉴스", "biz.sbs.co.kr": "SBS Biz",
    "newsprime.co.kr": "프라임경제", "newspim.com": "뉴스핌", "digitaltoday.co.kr": "디지털투데이", "yna.co.kr": "연합뉴스",
    "yonhapnewstv.co.kr": "연합뉴스TV", "chosun.com": "조선일보", "joongang.co.kr": "중앙일보", "donga.com": "동아일보",
    "sedaily.com": "서울경제", "mt.co.kr": "머니투데이", "news.mt.co.kr": "머니투데이", "asiae.co.kr": "아시아경제",
    "fnnews.com": "파이낸셜뉴스", "heraldcorp.com": "헤럴드경제", "zdnet.co.kr": "지디넷코리아", "etnews.com": "전자신문",
    "thelec.kr": "디일렉", "reuters.com": "로이터", "cnbc.com": "CNBC", "wsj.com": "WSJ", "ft.com": "FT", "news1.kr": "뉴스1",
    "newsis.com": "뉴시스", "inews24.com": "아이뉴스24", "biz.chosun.com": "조선비즈", "hankookilbo.com": "한국일보",
  };
  // 네이버뉴스 주소의 언론사 번호
  const NAVER_OFFICE = { "009": "매일경제", "015": "한국경제", "029": "디지털타임스", "277": "아시아경제", "293": "블로터", "366": "조선비즈", "421": "뉴스1", "001": "연합뉴스", "008": "머니투데이", "011": "서울경제", "014": "파이낸셜뉴스", "018": "이데일리", "016": "헤럴드경제" };
  const newsSrc = (n) => {
    if (n.src) return n.src;
    try {
      const u = new URL(n.url);
      const host = u.hostname.replace(/^(www|m)\./, "");
      if (/news\.naver\.com$/.test(host)) { const o = u.pathname.match(/article\/(\d{3})\//); return (o && NAVER_OFFICE[o[1]]) || "네이버뉴스"; }
      return SRC[host] || SRC[host.split(".").slice(-2).join(".")] || SRC[host.split(".").slice(-3).join(".")] || host;
    } catch { return ""; }
  };
  const safeUrl = (u) => /^https?:\/\//i.test(u || "") ? esc(u) : "#";

  const fmtNewsDate = (d) => {
    const m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/);
    return m ? { day: `${m[1] !== todayStr.slice(0, 4) ? m[1].slice(2) + "." : ""}${+m[2]}.${+m[3]}`, time: m[4] || "" } : null; // 앱 전체 '12.4' 표기 (앞 0 없이), 올해가 아니면 연도도 (22.4.7)
  };
  // 재료 성적표(2차 아이디어 1, 2026-12-06): 기사에 나온 종목이 그날 장 마감에 얼마나 움직였는지 기사 아래 한 줄로
  // (장 마감 기록·상위 종목 자료가 올라온 날만, 오른 순 2개까지 · 참고용)
  const newsReact = (sc, S) => {
    const mv = S?.moves;
    if (!sc || !mv) return "";
    const rx = [...new Set(sc.companies || [])].filter((x) => mv[x] != null).map((x) => ({ x, r: +mv[x] })).sort((a, b) => b.r - a.r).slice(0, 2);
    return rx.length ? `<div class="nrx"><span class="k">장 마감 반응</span>${rx.map(({ x, r }) => `<span class="v">${esc(x)}<b class="${r > 0 ? "up" : r < 0 ? "dn" : ""}">${r > 0 ? "+" : ""}${r.toFixed(1)}%</b></span>`).join("")}</div>` : "";
  };
  const newsItem = (n, S) => {
    const d = fmtNewsDate(newsDate(n));
    const sc = S?.get(n);
    return `<li class="${n.auto ? "auto" : ""}"><a href="${safeUrl(n.url)}" target="_blank" rel="noopener noreferrer">
      <span class="t">${esc(n.title || newsSrc(n))}</span>
      <span class="m">${snpBadge(sc)}<span class="src">${esc(newsSrc(n))}</span>${d ? `<span class="dt"><b>${d.day}</b>${d.time ? `<i>${d.time}</i>` : ""}</span>` : ""}<span class="go" role="img" title="언론사 원문 기사 보기" aria-label="언론사 원문 기사 보기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg></span></span></a>${newsReact(sc, S)}</li>`;
  };

  // 당일뉴스 테마 칩: 3줄까지만 보이고 나머지는 '테마 전체 보기'로 접어 둠 (줄 수는 화면 너비에 따라 실제로 재서 판단)
  const JUMP_ROWS = 3;
  function fitJump() {
    const nav = el.detail.querySelector(".pm-jump"), btn = nav?.nextElementSibling;
    if (!nav || !btn?.matches("[data-jumpmore]")) return;
    nav.style.maxHeight = "";
    const tops = [...new Set([...nav.children].map((a) => a.offsetTop))].sort((a, b) => a - b);
    const over = tops.length > JUMP_ROWS;
    btn.hidden = !over;
    if (over && !nav.classList.contains("open")) {
      const cut = [...nav.children].filter((a) => a.offsetTop <= tops[JUMP_ROWS - 1]);
      nav.style.maxHeight = Math.max(...cut.map((a) => a.offsetTop + a.offsetHeight)) - nav.children[0].offsetTop + 1 + "px";
    }
  }
  new MutationObserver(fitJump).observe(el.detail, { childList: true });
  addEventListener("resize", fitJump);

  // 재료 성격 필터(2026-12-05 사용자): 신선·연속·확장 칩을 켜고 끔. 여러 개 켜면 모두 달린 기사만, 다시 누르면 꺼짐. 색은 라벨과 같은 색
  const snpFilter = new Set();
  document.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.closest?.("[data-snphelp]")) { e.preventDefault(); e.target.click(); } });
  let snpHelp = false; // 재료 성격 ⓘ 풀이 펼침 (첫 방문 점검 2, 2026-12-06)
  // 테마마다 위 2개만 보이고 나머지는 '+N개 더보기'로 접어 둠 (펼친 테마는 날짜|테마 이름으로 기억 → 필터를 바꿔도 유지)
  const NEWS_FOLD = 2;
  const pmOpen = new Set();
  // 테마도 위 5개만 보이고 나머지는 '나머지 테마 N개 더보기'로 접음 (UI/UX 점검 2026-12-06, 모바일 한 화면 5장 넘던 길이 줄이기)
  const THEME_FOLD = 5;
  const pmThemesOpen = new Set();
  function newsDetail(ds) {
    loadMovers(ds);
    const S = snpOf(ds);
    const on = ["f", "c", "p"].filter((k) => snpFilter.has(k));
    const match = (n) => { const t = S.get(n)?.tags || []; return on.every((k) => t.includes(k)); };
    const groups = newsGroups(ds).map((g) => on.length ? { ...g, items: g.items.filter(match) } : g).filter((g) => g.items.length);
    const total = groups.reduce((a, g) => a + g.items.length, 0);
    const cntOf = (k) => newsGroups(ds).reduce((a, g) => a + g.items.filter((n) => (S.get(n)?.tags || []).includes(k)).length, 0);
    const filterRow = S.size ? `<div class="pm-filter" role="group" aria-label="재료 성격으로 거르기 (여러 개 고르면 모두 달린 기사만)"><span class="lbl">재료 성격<span class="snp-inf" role="button" tabindex="0" data-snphelp aria-expanded="${snpHelp}" aria-label="재료 성격 뜻 보기">i</span></span>${["f", "c", "p"].map((k) => `<button type="button" class="snp-${k}" data-snpf="${k}" aria-pressed="${snpFilter.has(k)}">${SNP.NAMES[k]}<small>${cntOf(k)}</small></button>`).join("")}${on.length ? `<button type="button" class="clr" data-snpf="" aria-label="재료 성격 거르기 해제" title="해제"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` : ""}</div>${snpHelp ? `<p class="pm-help"><span><b class="snp-f">신선</b> 기존에 없던 신선한 재료</span><span><b class="snp-c">연속</b> 연속적으로 회자될 재료</span><span><b class="snp-p">확장</b> 추가 뉴스나 테마로 이어질 재료</span></p>` : ""}${on.length ? `<p class="pm-filter-on">${on.map((k) => `<b class="snp-${k}">${SNP.NAMES[k]}</b>`).join(" + ")} ${on.length > 1 ? "모두 달린" : "달린"} 기사 ${total}건</p>` : ""}` : "";
    if (on.length && !total) return `${filterRow}<div class="card"><h3>테마별 뉴스</h3><p class="muted pm-empty">이날은 ${on.map((k) => SNP.NAMES[k]).join("·")} 라벨이 달린 기사가 없어요.</p></div>`;
    return `${filterRow}<div class="card pm-card"><h3>테마별 뉴스 <span class="badge">${groups.filter((g) => g.name !== UNCAT).length}개 테마 · ${total}건</span></h3>
      <div class="pm-jumpbox"><nav class="pm-jump" aria-label="테마 바로가기">${groups.map((g, i) => `<a href="#" data-jump="pm-g${i}" style="--c:${themeColor(g.name)}">${esc(g.name)} <b>${g.items.length}</b></a>`).join("")}</nav>
      <button class="pm-jump-more" data-jumpmore aria-expanded="false" hidden><span class="o">테마 전체 보기</span><span class="c">접기</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button></div>
      <div class="pm-groups${groups.length - THEME_FOLD < 2 || pmThemesOpen.has(ds) ? " all" : ""}">${groups.map((g, i) => `
        <section class="pm-group${i >= THEME_FOLD ? " pm-x" : ""}${g.items.length > NEWS_FOLD && !pmOpen.has(ds + "|" + g.name) ? " folded" : ""}" id="pm-g${i}" style="--c:${themeColor(g.name)}">
          <h4>${esc(g.name)}<span class="cnt">${g.items.length}건</span></h4>
          <ul class="pm-news">${g.items.map((n) => newsItem(n, S)).join("")}</ul>${g.items.length > NEWS_FOLD ? `
          <button type="button" class="pm-more" data-pmmore="${esc(ds + "|" + g.name)}" aria-expanded="${pmOpen.has(ds + "|" + g.name)}"><span class="o">+${g.items.length - NEWS_FOLD}개 더보기</span><span class="c">접기</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>` : ""}
        </section>`).join("")}${groups.length - THEME_FOLD >= 2 ? `
        <button type="button" class="pm-themes-more" data-pmthemes="${ds}" aria-expanded="${pmThemesOpen.has(ds)}"><span class="o">나머지 테마 ${groups.length - THEME_FOLD}개 더보기</span><span class="c">테마 접기</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>` : ""}</div>
      <p class="pm-note">기사 제목과 원문 링크만 모았고, 저작권은 각 언론사에 있습니다.</p></div>`;
  }

  // 일정이슈 탭: 달력 칸 대신 날짜별 목록 (SAVE 앱 캘린더처럼). 고른 날부터 2주, 별 = 중요도(★★★ 핵심 hot · ★★ 월간 주요 mark · ★ 나머지)
  const starOf = (e) => e.hot ? 3 : e.mark ? 2 : 1;
  const starHtml = (n) => `<span class="ag-st" aria-label="중요도 ${n}">${"★".repeat(n)}<i>${"★".repeat(3 - n)}</i></span>`;
  // 2주 달력(2026-12-06 사용자 "2주치만 달력 열어두는 게"): 고른 날이 있는 주 + 다음 주, 칸엔 날짜 + 색 점만. 아래 목록은 고른 날부터 이 2주 끝까지
  // 2주 시작 = 이번 주 월요일 (고른 날이 이 2주 밖이면 그 주 월요일). 2주 안에서 날짜를 눌러도 달력은 그대로
  // 펼치기(2026-12-06 사용자 "펼치기 버튼은?"): 2주 달력 아래 버튼 → 그 자리에서 고른 날의 한 달로 펼침 (‹ › 로 달 이동)
  let agFull = store.get("agFull", false);
  const stripRange = (ds) => {
    if (agFull) { const d = parse(ds), f = new Date(d.getFullYear(), d.getMonth(), 1), l = new Date(d.getFullYear(), d.getMonth() + 1, 0); return [mondayOf(f), addDays(mondayOf(l), 6)]; }
    const t = mondayOf(parse(todayStr)), e = ymd(addDays(t, 13)), s0 = ds >= ymd(t) && ds <= e ? t : mondayOf(parse(ds));
    return [s0, addDays(s0, 13)];
  };
  function agendaStrip(ds) {
    const [start, end] = stripRange(ds), cur = parse(ds);
    const mon = (k) => { const x = new Date(cur.getFullYear(), cur.getMonth() + k, 1); return ymd(x); };
    const head = agFull ? `<div class="as-mon"><button type="button" class="as-mv" data-agday="${mon(-1)}" aria-label="이전 달"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><b>${cur.getFullYear()}.${cur.getMonth() + 1}</b><button type="button" class="as-mv" data-agday="${mon(1)}" aria-label="다음 달"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button></div>` : "";
    let h = `<div class="ag-strip${agFull ? " full" : ""}" role="group" aria-label="${agFull ? "한 달" : "2주"} 달력">${head}<div class="as-dow">${["월", "화", "수", "목", "금", "토", "일"].map((x, i) => `<span${i > 4 ? ` class="we"` : ""}>${x}</span>`).join("")}</div><div class="as-grid">`;
    for (let i = 0, t = new Date(start); t <= end; i++, t = addDays(t, 1)) {
      const d = ymd(t);
      const evs = agEvs(d).filter((e) => starOf(e) >= state.star);
      const out = agFull && t.getMonth() !== cur.getMonth();
      const cls = ["as-d", d === ds ? "on" : "", d === todayStr ? "today" : "", d < todayStr ? "past" : "", i % 7 > 4 ? "we" : "", out ? "out" : ""].filter(Boolean).join(" ");
      h += `<button type="button" class="${cls}" data-agday="${d}" aria-pressed="${d === ds}" aria-label="${fmtLong(d)}${evs.length ? ` 일정 ${evs.length}건` : ""}"><b>${!agFull && (t.getDate() === 1 || i === 0) ? `${t.getMonth() + 1}.` : ""}${t.getDate()}</b><span class="as-dots">${out ? "" : evs.slice(0, 3).map((e) => `<i style="--c:${e.hot ? "var(--hot)" : catOf(e.cat).color}"></i>`).join("")}</span></button>`;
    }
    return h + `</div><button type="button" class="as-fold" data-agfull aria-expanded="${agFull}"><span>${agFull ? "2주만 보기" : "한 달 펼치기"}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button></div>`;
  }
  // 미장노트 일정이슈(12-10 사용자 "국장 일정처럼 별표 프레임 그대로"): 같은 틀에 美 일정만 → window.dsAgenda
  let agPick = null;
  const US_EV = (e) => /^美/.test(e.title || "") || e.cat === "us" || e.cat === "fed" || !!e.et || /^(?=.*미국).*(휴장|조기폐장)/.test(e.title || ""); // 美 휴장·조기폐장은 국장 표기라 cat이 index(12-23)
  window.dsAgenda = (ds) => { agPick = US_EV; try { return agendaCard(ds || todayStr); } finally { agPick = null; } };
  window.dsAgendaSet = (o) => { if (o.star) { state.star = o.star; store.set("star", state.star); } if (o.full) { agFull = !agFull; store.set("agFull", agFull); } };
  window.dsToday = () => todayStr;
  // 美 경제지표 실제·예상·이전(12-11 사용자 "세이브처럼 지표 같은 거"): market.json econ(tools/econcal.mjs, 포렉스팩토리 주간 캘린더)
  //  events.js에 같은 지표가 있으면 그 일정 아래에 값 줄을 붙이고, 없으면 같은 묶음(CPI·고용·PCE…)끼리 한 일정으로 더함
  const EC_KO = { "CPI m/m": "CPI 전월비", "CPI y/y": "CPI 전년비", "Core CPI m/m": "근원 CPI 전월비", "Core CPI y/y": "근원 CPI 전년비", "PPI m/m": "PPI 전월비", "PPI y/y": "PPI 전년비", "Core PPI m/m": "근원 PPI 전월비", "Core PPI y/y": "근원 PPI 전년비",
    "Non-Farm Employment Change": "비농업 고용", "Unemployment Rate": "실업률", "Average Hourly Earnings m/m": "시간당 임금 전월비", "Unemployment Claims": "신규 실업수당 청구", "ADP Non-Farm Employment Change": "ADP 민간고용", "JOLTS Job Openings": "JOLTS 구인건수",
    "Core PCE Price Index m/m": "근원 PCE 전월비", "Core PCE Price Index y/y": "근원 PCE 전년비", "PCE Price Index m/m": "PCE 전월비", "PCE Price Index y/y": "PCE 전년비", "Personal Income m/m": "개인소득", "Personal Spending m/m": "개인소비",
    "Retail Sales m/m": "소매판매", "Core Retail Sales m/m": "근원 소매판매", "Advance GDP q/q": "GDP 속보치", "Prelim GDP q/q": "GDP 잠정치", "Final GDP q/q": "GDP 확정치", "Advance GDP Price Index q/q": "GDP 물가 속보치",
    "ISM Manufacturing PMI": "ISM 제조업 PMI", "ISM Services PMI": "ISM 서비스업 PMI", "ISM Manufacturing Prices": "ISM 제조업 물가", "ISM Services Prices": "ISM 서비스업 물가", "Flash Manufacturing PMI": "S&P 제조업 PMI(예비)", "Flash Services PMI": "S&P 서비스업 PMI(예비)",
    "Federal Funds Rate": "기준금리", "FOMC Statement": "FOMC 성명", "FOMC Press Conference": "FOMC 기자회견", "FOMC Meeting Minutes": "FOMC 의사록", "FOMC Economic Projections": "FOMC 경제전망",
    "Prelim UoM Consumer Sentiment": "미시간대 소비자심리(예비)", "Revised UoM Consumer Sentiment": "미시간대 소비자심리(확정)", "Prelim UoM Inflation Expectations": "미시간대 기대인플레(예비)", "Revised UoM Inflation Expectations": "미시간대 기대인플레(확정)", "CB Consumer Confidence": "콘퍼런스보드 소비자신뢰",
    "Empire State Manufacturing Index": "뉴욕 연은 제조업", "Philly Fed Manufacturing Index": "필라델피아 연은 제조업", "Durable Goods Orders m/m": "내구재 주문", "Core Durable Goods Orders m/m": "근원 내구재 주문", "Industrial Production m/m": "산업생산",
    "Building Permits": "건축허가", "Housing Starts": "주택착공", "Existing Home Sales": "기존주택판매", "New Home Sales": "신규주택판매", "Pending Home Sales m/m": "주택 계약", "Crude Oil Inventories": "원유 재고", "Natural Gas Storage": "천연가스 재고",
    "Trade Balance": "무역수지", "Federal Budget Balance": "재정수지", "Import Prices m/m": "수입물가", "Employment Cost Index q/q": "고용비용지수", "Prelim Nonfarm Productivity q/q": "노동생산성(예비)", "Prelim Unit Labor Costs q/q": "단위노동비용(예비)" };
  const EC_FAM = [["CPI", /\bCPI\b/, /CPI|소비자물가/, 1], ["PPI", /\bPPI\b/, /PPI|생산자물가/], ["고용보고서", /Non-Farm Employment Change|^Unemployment Rate|Average Hourly/, /고용보고서|비농업|실업률/, 1], ["PCE", /PCE|Personal (Income|Spending)/, /PCE|개인소득|개인소비/, 1],
    ["신규 실업수당 청구", /Unemployment Claims/, /실업수당/], ["소매판매", /Retail Sales/, /소매판매/], ["GDP", /GDP/, /GDP|국내총생산/], ["ISM 제조업", /ISM Manufacturing/, /ISM.*제조업/], ["ISM 서비스업", /ISM Services/, /ISM.*(서비스|비제조)/],
    ["FOMC", /FOMC|Federal Funds Rate/, /FOMC|^美.*기준금리/, 1], ["JOLTS", /JOLTS/, /JOLTS|구인/], ["미시간대 소비자심리", /UoM/, /미시간/]];
  const ecNum = (s) => { const m = String(s || "").replace(/,/g, "").match(/-?\d+(\.\d+)?/); if (!m) return null; let v = +m[0]; if (/K$/i.test(s)) v *= 1e3; else if (/M$/i.test(s)) v *= 1e6; else if (/B$/i.test(s)) v *= 1e9; return v; };
  // 12-11 사용자 "근원 CPI 전월비, CPI 전월비 중복, 깔끔하게": 표 한 개(머리 실제·예상·이전 한 번), 줄 이름에서 일정 제목에 있는 지표 이름(CPI 등)은 뺌
  // 12-15 사용자 "PPI 아래에 구성 항목을 넣어줘, 근원이랑 등등 사람들이 좀 공부할 수 있게 i 해가지고": 표 아래 ⓘ 누르면 펼쳐지는 짧은 공부 노트
  const EC_INFO = {
    PPI: ["생산자물가지수(PPI)는 기업이 물건과 서비스를 팔 때 받는 가격입니다. 소비자 물가보다 한 단계 앞(생산 단계)의 물가예요.", [
      ["최종수요(헤드라인)", "PPI 전체. 상품이 약 3분의 1, 서비스가 약 3분의 2입니다."],
      ["근원 PPI", "식품과 에너지를 뺀 값. 날씨와 유가에 크게 흔들리는 걸 빼고 물가의 기본 흐름을 봅니다."],
      ["식품, 에너지", "달걀, 휘발유처럼 매달 크게 오르내리는 항목이라 따로 떼어 봅니다."],
      ["무역 서비스(유통 마진)", "도소매 업체가 남기는 마진. PPI만의 항목으로 출렁임이 커서 '식품, 에너지, 무역 제외' 값도 따로 봅니다."],
      ["왜 중요한가", "기업 원가가 오르면 몇 달 뒤 소비자 가격(CPI)으로 넘어가는 경우가 많고, 의료비, 항공료 같은 일부 항목은 연준이 보는 PCE 물가 계산에 그대로 들어갑니다."]]],
    CPI: ["소비자물가지수(CPI)는 가계가 사는 물건과 서비스 가격입니다. 시장이 가장 크게 반응하는 물가 지표예요.", [
      ["헤드라인 CPI", "모든 품목을 합친 값."],
      ["근원 CPI", "식품과 에너지를 뺀 값. 연준과 시장은 이쪽을 더 중요하게 봅니다."],
      ["주거비", "집세와 자가 주거비. CPI의 약 3분의 1로 가장 큰 덩어리이고 천천히 움직입니다."],
      ["서비스, 상품", "의료, 보험, 외식 같은 서비스는 임금과 함께 끈적하게 오르고, 중고차, 가전 같은 상품은 공급에 따라 빨리 바뀝니다."],
      ["전월비, 전년비", "전월비는 지난달 대비 최근 속도, 전년비는 1년 동안 오른 폭입니다."]]],
    PCE: ["개인소비지출(PCE) 물가는 연준이 2% 물가 목표를 잴 때 쓰는 공식 지표입니다.", [
      ["근원 PCE", "식품과 에너지를 뺀 값. 연준이 금리를 정할 때 가장 많이 보는 숫자입니다."],
      ["CPI와 차이", "주거비 비중이 더 작고 의료비 비중이 더 크며, 사람들이 소비를 바꾸면 품목 비중도 바뀝니다. 그래서 보통 CPI보다 조금 낮게 나옵니다."],
      ["개인소득, 개인소비", "같은 날 함께 나오는 가계 소득과 지출. 소비가 버티는지 봅니다."]]],
    고용보고서: ["매달 첫 금요일에 나오는 미국 일자리 성적표입니다.", [
      ["비농업 고용", "농업을 뺀 일자리가 한 달에 몇 개 늘었는지. 가장 크게 반응하는 숫자입니다."],
      ["실업률", "일할 의사가 있는 사람 중 일자리가 없는 비율."],
      ["시간당 임금", "임금이 빨리 오르면 서비스 물가도 따라 오를 수 있어 물가 지표처럼 봅니다."]]],
    소매판매: ["가게와 온라인에서 팔린 금액으로 미국 소비 경기를 봅니다.", [
      ["소매판매", "전체 판매액의 전월 대비 변화."],
      ["근원 소매판매", "자동차를 뺀 값. 값이 큰 자동차 판매에 휘둘리지 않고 소비 흐름을 봅니다."]]],
  };
  const ecInfo = (k) => { const I = EC_INFO[k]; return I ? `<details class="ec-info"><summary>ⓘ ${esc(k)} 구성 항목 알아보기</summary><p>${esc(I[0])}</p><dl>${I[1].map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join("")}</dl></details>` : ""; };
  function ecRows(L) {
    const fam = EC_FAM.find((f) => L.every((x) => f[1].test(x.n)));
    const lab = (x) => { const k = EC_KO[x.n] || x.n, t = fam ? k.replace(fam[0], "").replace(/\s+/g, " ").trim() : k; return t || k; };
    const cell = (v, cls = "") => `<span class="ec-c${cls}">${v ? esc(v) : "–"}</span>`;
    return `<span class="ag-ec"><span class="ec-h"><span></span><span>실제</span><span>예상</span><span>이전</span></span>${L.slice().sort((a, b) => /^Core/.test(a.n) - /^Core/.test(b.n)).map((x) => {
      const a = ecNum(x.a), f = ecNum(x.f), dir = a != null && f != null && a !== f ? (a > f ? " up" : " dn") : "";
      return `<span class="ec-r"><span class="ec-n">${esc(lab(x))}</span>${cell(x.a, ` ec-a${dir}`)}${cell(x.f)}${cell(x.p)}</span>`;
    }).join("")}${fam ? ecInfo(fam[0]) : ""}</span>`;
  }
  function ecMerge(d, base, hostOnly = false) { // hostOnly = 국장노트 일정이슈: 있는 일정에 값만 붙이고 새 일정은 안 더함
    const E = (window.MARKET_DATA?.econ?.list || []).filter((x) => x.d === d && !/Auction/.test(x.n) && (EC_KO[x.n] || x.i === "H"));
    if (!E.length) return base;
    const out = base.map((e) => ({ ...e })), extra = new Map();
    for (const x of E) {
      const fam = EC_FAM.find((f) => f[1].test(x.n));
      const host = fam && out.find((e) => !e._synth && fam[2].test(e.title || ""));
      if (host) { (host._ec ||= []).push(x); continue; }
      const claims = x.n === "Unemployment Claims"; // 매주 나와 손으로 넣는 일정에서 빠지기 쉬움 → 없으면 국장노트에도 더함(01-01 사용자 "이거중요한데")
      if (hostOnly && !claims) continue;
      const k = fam ? fam[0] : x.n;
      if (!extra.has(k)) extra.set(k, { date: d, title: claims ? "美) 주간 신규 실업수당 청구건수" : fam ? fam[0] : (EC_KO[x.n] || x.n), cat: "us", _synth: 1, _ec: [], _i: 9e4 + extra.size, et: x.t, hot: false, mark: false });
      const e = extra.get(k); e._ec.push(x);
      if (x.i === "H") { if (fam && fam[3]) e.hot = true; else e.mark = true; }
    }
    for (const e of extra.values()) {
      if (e.et) try { const k = etToKst(d, e.et); e._kst = `한국 ${k.md} ${k.hm}`; e._ksort = (k.date > d ? "24:" : "") + k.hm; } catch (_) {}
      out.push(e);
    }
    return out;
  }
  const agEvs = (d) => agPick ? ecMerge(d, (byDate[d] || []).filter(agPick)).sort((a, b) => (b.hot ? 1 : 0) - (a.hot ? 1 : 0) || (a._ksort || a.time || "").localeCompare(b._ksort || b.time || "") || a._i - b._i) : ecMerge(d, filtered(d), true); // 12-11 사용자 "국장노트 일정에도 CPI 같은 데이터 넣어줘"
  const agTitle = (e) => agPick ? (e.mark ? `<mark class="hl">${esc(String(e.title).replace(/^美\)?\s*/, ""))}</mark>` : esc(String(e.title).replace(/^美\)?\s*/, ""))) : tt(e);
  function agendaCard(ds) {
    const days = [];
    let n = 0;
    const endD = stripRange(ds)[1], span = Math.round((addDays(endD, 1) - parse(ds)) / 864e5);
    for (let i = 0, t = parse(ds); i < span; i++, t = addDays(t, 1)) {
      const d = ymd(t);
      const evs = agEvs(d).filter((e) => starOf(e) >= state.star && (e.date === d || i === 0));
      if (evs.length) { days.push([d, evs]); n += evs.length; }
    }
    const chip = (v, txt) => `<button type="button" data-star="${v}" aria-pressed="${state.star === v}">${txt}</button>`;
    const strip = agendaStrip(ds);
    const head = `<div class="ag-bar"><span class="lbl">중요도</span><div class="ag-stars" role="group" aria-label="중요도로 거르기">${chip(1, "전체")}${chip(3, "★★★ 핵심")}${chip(2, "★★ 이상")}</div>${ds !== todayStr ? `<button type="button" class="pill-btn ag-today" data-agtoday>오늘</button>` : ""}</div>`;
    if (!days.length) return `${head}${strip}<div class="card"><p class="muted">${agFull ? "이 달에" : "이 2주 동안"} 이 조건의 일정이 없어요.</p></div>`;
    const dl = (d) => { const x = parse(d); return `${x.getMonth() + 1}.${x.getDate()}(${DOW[x.getDay()]})${d === todayStr ? ` <em>오늘</em>` : ""}`; };
    return head + strip + `<div class="agenda">${days.map(([d, evs]) => `<section class="ag-day${d === todayStr ? " today" : ""}"><h4>${dl(d)}</h4><ul>${evs.map((e) => {
      const c = catOf(e.cat), st = starOf(e);
      return `<li class="ag-it${e.hot ? " hot" : ""}">${e.time ? `<span class="ag-tm">${esc(e.time)}</span>` : ""}<span class="ag-b">${starHtml(st)}<span class="ag-t">${agTitle(e)}</span>${e._kst ? `<span class="ag-kst">${esc(e._kst)}</span>` : ""}<span class="ag-c" style="--c:${c.color}">${esc(c.label)}</span>${e._ec ? ecRows(e._ec) : ""}</span></li>`;
    }).join("")}</ul></section>`).join("")}</div><p class="ag-note">${fmtLong(ds)}부터 ${fmtLong(ymd(endD))}까지 · 별은 중요도(★★★ 핵심 일정 · ★★ 월간 주요일정)</p>`;
  }

  // 주도테마 탭 '오늘 화면'(날짜 줄은 오늘, 내용은 마지막 장마감) — ‹ 누르면 먼저 그 장마감 날(12.7)로, 거기서 › 누르면 다시 오늘 화면 (12-08 사용자 "월요일 뛰고 넘어간다")
  const isLdToday = (ds) => state.section === "leaders" && !state.ldPast && ds < todayStr && ds === (datesOf("leaders") || []).filter((d) => d <= todayStr).pop() && parse(todayStr).getDay() % 6 !== 0;
  function dayNav() {
    return `<div class="d-nav"><button class="icon-btn" data-step="-1" aria-label="이전 날"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><button class="icon-btn" data-step="1" aria-label="다음 날"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button></div>`;
  }

  // 주도1·주도2…(테마별 대장 1개씩, 아래 12-09 규칙): rank 를 직접 넣은 종목이 먼저(사람 지정), 그다음 노란 표시 조건(거래대금·등락률)을 모두 채운 주도주가 먼저, 그다음은 거래대금 큰 순
  // 12-09 사용자 "거래대금 2000억 + 15%고가 충족 안된애는 주도로 넣지마 아예": 대금 2,000억↑ + 고가(high, 없으면 등락률) +15%↑ 못 채우면 사람 지정(rank)이어도 주도 번호 X
  const isLead = (x) => x.amount != null && x.amount >= AMT_HL_MIN && (x.high ?? x.rate ?? -99) >= RATE_HL_MIN;
  function leadOrder(L) {
    const pool = [...(L.features || []), ...(L.highs || [])];
    const info = (x) => { const f = pool.find((r) => r.name === x.name) || {}; return { ...x, amount: x.amount ?? f.amount, rate: x.rate ?? f.rate }; };
    const seen = new Set();
    const all = (L.sectors || []).flatMap((s) => (s.stocks || []).map((x) => ({ ...x, sector: s.name }))).filter((x) => !seen.has(x.name) && seen.add(x.name)).map(info).filter(isLead);
    // 12-09 사용자 "섹터 대장주가 주도주": 문턱 넘은 종목 중 테마마다 대장 1개만. 대장 = 대금 순위 + 등락률 순위 합이 가장 작은 종목(같으면 대금 큰 쪽)
    const bySec = new Map();
    all.forEach((x) => { if (!bySec.has(x.sector)) bySec.set(x.sector, []); bySec.get(x.sector).push(x); });
    const heads = [...bySec.values()].map((g) => {
      const rk = (k) => new Map([...g].sort((a, b) => (b[k] ?? -99) - (a[k] ?? -99)).map((x, i) => [x.name, i]));
      const ra = rk("amount"), rr = rk("rate");
      return g.sort((a, b) => (ra.get(a.name) + rr.get(a.name)) - (ra.get(b.name) + rr.get(b.name)) || ((b.amount ?? -1) - (a.amount ?? -1)))[0];
    });
    return heads.sort((a, b) => ((a.rank ?? 99) - (b.rank ?? 99)) || (isAmtHl(b) - isAmtHl(a)) || ((b.amount ?? -1) - (a.amount ?? -1)));
  }

  // 섹션 제목은 카드 밖 바탕 위로 (1분시황과 같은 규칙, 2026-12-06 사용자): 카드 첫 h3를 카드 앞으로 옮김
  // 테마 칩 눌러 이동할 때: 위에 붙어 있는 탭·필터 칩 줄 아래로 제목이 보이게 (2026-12-06 사용자 "로봇 제목이 가려짐")
function jumpTo(t) {
  if (!t) return;
  // 위에 붙는 것: PC 가로 탭(--tab-h) + 당일뉴스 필터·탭 줄. 붙었을 때 기준(top + 높이)으로 계산
  let cover = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--tab-h")) || 0;
  document.querySelectorAll("#detail .pm-filter, #detail .pm-tabs").forEach((f) => {
    const s = getComputedStyle(f); if (s.position === "sticky" && f.offsetHeight) cover = Math.max(cover, (parseFloat(s.top) || 0) + f.offsetHeight);
  });
  scrollTo({ top: t.getBoundingClientRect().top + scrollY - cover - 10, behavior: "smooth" });
}
// 주도테마 탭 긴 목록 접기 (2026-12-06 사용자): 특징테마 2개, 특징주·신고가 4개만 보이고 '+N개 더보기'
const FOLD_THEMES = 2, FOLD_ROWS = 4;
const foldOpen = new Set();
const foldBtn = (key, n) => n > 0 ? `<button type="button" class="pm-more fx-more" data-foldmore="${key}" aria-expanded="${foldOpen.has(key)}"><span class="o">+${n}개 더보기</span><span class="c">접기</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>` : "";
function liftTitles(root) {
    root.querySelectorAll(".card > h3:first-child").forEach((h) => { h.classList.add("sx-h"); h.parentElement.before(h); });
    // '이날 일정·이슈 / 당일뉴스 / 주도테마' 연결 칸도 이름을 카드 밖 제목으로 (카드 안 이름은 숨김)
    root.querySelectorAll(".xlink > .xl-k:not([hidden])").forEach((k) => { const h = document.createElement("h3"); h.className = "sx-h"; h.textContent = k.textContent; k.parentElement.before(h); k.hidden = true; });
  }
  // 날짜 줄은 세 탭 모두 같은 자리(헤더 바로 아래) (2026-12-06 사용자 "12.4(금)이 여기저기 위치가 달라 통일감이 없어")
  // → 당일뉴스 '뉴스 급증' 띠는 날짜 줄 아래로 옮김 (상세를 다시 그릴 때마다 잠깐 밖에 빼 뒀다 다시 넣음)
  let rdDayP = null;
  function renderDetail() {
    const nh = document.getElementById("newsHot");
    if (nh && !el.detail.parentElement.isSameNode(nh.parentElement)) el.detail.before(nh);
    renderDetailBody();
    // 2026-12-06 사용자: 뉴스 급증 줄은 1분시황 '거래대금' 줄과 같은 자리(헤더 안, 날짜 줄 위)로 — 일관성
    if (nh && state.section === "news") document.getElementById("ticker")?.after(nh);
    // 주도테마: '주도테마·주도주' 카드를 빨강 틀에 담아 날짜 줄 위로 — 세 탭 모두 '빨강 포인트 → 날짜' 같은 틀 (2026-12-06 사용자 ㅇㅋ)
    if (state.section === "leaders") {
      const dh = el.detail.querySelector(".d-head"), card = el.detail.querySelector(".card.leads2"), h = card?.previousElementSibling;
      if (dh && card && h?.matches("h3.sx-h")) {
        const box = document.createElement("section"); box.className = "ld-red"; box.setAttribute("aria-label", "주도테마·주도주");
        // 윗줄만 빨강 (2026-12-06 사용자 "너무 과해, 윗라인만 레드로"): 빨강 띠 = 제목만, 아래 카드는 원래 흰 카드
        const t = document.createElement("div"); t.className = "ld-red-h";
        t.innerHTML = `<span class="lbl">${esc(h.textContent)}</span><span class="sb">${h.dataset.past ? `${esc(h.dataset.past)} · ` : ""}거래대금(돈) 기준</span>`; // 1·2 테마 칩은 아래 카드와 겹쳐 뺌 (사용자 "아래 뻔히 있는데")
        const note = card.nextElementSibling?.matches(".krx-note") ? card.nextElementSibling : null;
        box.append(t, card); if (note) box.append(note);
        h.remove(); dh.after(box);
        // 날짜 줄은 맨 위 그대로 (2026-12-06 사용자 "그날의 주도테마니까 날짜가 아래면 말이 안 됨")
      }
      // 실시간 조회순위(12-07 사용자): 탭 맨 위, 날짜와 상관없는 '지금' 칸이라 날짜 줄보다 위
      const vr = document.createElement("section"); vr.className = "vr"; vr.id = "viewRank"; vr.hidden = true; vr.setAttribute("aria-label", "테마별 실시간 조회순위");
      el.detail.prepend(vr);
      if (typeof window.renderViewRank === "function") window.renderViewRank();
      // 실시간 주도테마 BETA(12-08 사용자 "장중만 탭 맨 위에 베타로"): 늘 보임(12-08 사용자 "장 끝나도 그대로", 장 밖엔 마지막 거래일 화면)
      const rl = document.createElement("section"); rl.className = "rd-live"; rl.id = "rdLive"; rl.hidden = true; rl.setAttribute("aria-label", "실시간 주도테마 베타");
      el.detail.prepend(rl);
      // 12-20 화면 밀림: 자료가 오기 전에 지난번 높이만큼 자리를 잡아 둠(radar-live.js paint가 그린 뒤 풀고 새 높이 기억)
      try { const h = +localStorage.getItem(`sc:rdH:${innerWidth > 900 ? "pc" : "m"}`) || 0; if (h > 0 && h < 3000) { rl.hidden = false; rl.style.minHeight = h + "px"; } } catch (e) {}
      if (typeof window.renderRadarLive === "function") window.renderRadarLive();
      // 실시간 주도주 BETA(12-19 사용자 "오픈되게 해서 넣자"): 실시간 주도테마 바로 밑, 1등 vs 2등 돈의 흐름 중계(전체는 race.html)
      const rc = document.createElement("section"); rc.className = "rd-live rc-live"; rc.id = "rcLive"; rc.hidden = true; rc.setAttribute("aria-label", "실시간 주도주 베타");
      rl.after(rc);
      if (typeof window.renderRaceLive === "function") window.renderRaceLive();
      rdDayP = typeof window.setRadarDay === "function" ? window.setRadarDay(state.selected, isLdToday(state.selected)).catch(() => {}) : null;
    }
    // 당일뉴스: 재료 성격(빨강) 줄을 날짜 줄 위로 — 1분시황처럼 '롤링 줄 → 빨강 포인트' 바로 이어지게 (2026-12-06 사용자 "레드가 딱 맞게")
    if (state.section === "news") {
      const dh = el.detail.querySelector(".d-head"), f = el.detail.querySelector(".pm-filter");
      if (dh && f) { const extra = []; for (let n = f.nextElementSibling; n && /\bpm-(help|filter-on)\b/.test(n.className); n = n.nextElementSibling) extra.push(n); dh.before(f, ...extra); }
    }
    // 날짜 줄은 세 탭 모두 맨 위(헤더 바로 아래) 같은 자리 (2026-12-07 사용자 "날짜 위치나 크기 어떻게 안 될까" — B안)
    const dh0 = el.detail.querySelector(".d-head");
    if (dh0 && el.detail.firstElementChild !== dh0) el.detail.prepend(dh0);
    // 실시간 주도테마 BETA는 날짜 줄보다도 위(12-08 사용자 "실시간이 위로 가야 돼" — 날짜와 상관없는 '지금' 칸)
    const rl0 = el.detail.querySelector(":scope > #rdLive");
    if (rl0) el.detail.prepend(rl0);
    const rc0 = el.detail.querySelector(":scope > #rcLive");
    if (rl0 && rc0) rl0.after(rc0);
    // 테마별 실시간 조회순위는 그보다도 위, 탭 맨 위(12-08 사용자 "이거 맨 위로")
    const vr0 = el.detail.querySelector(":scope > #viewRank");
    if (vr0) el.detail.prepend(vr0);
    // 테마사전으로 가는 칩: 조회순위 바로 위(12-23 사용자 "주도테마쪽이 낫지 않나?")
    if (state.section === "leaders") {
      const td = document.createElement("a"); td.className = "qk td-chip"; td.href = "themes.html"; td.dataset.goatcounterClick = "leaders-themes";
      td.innerHTML = `<svg class="qk-ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M8.8 9.4L3.5 5M15.2 9.4L20.5 5M8.8 14.6L3.5 19M15.2 14.6L20.5 19"/></svg><span class="qk-t">테마사전</span><span class="qk-n">52개 테마, 관련주를 한눈에</span><svg class="qk-go" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>`;
      el.detail.prepend(td);
      issueChip();
    }
    // 뉴스 급증 줄은 재료 성격(빨강) 아래로 — 맨 위에 두면 당일뉴스만 날짜·빨간 바가 한 줄 밀려 탭 넘길 때 덜컥 움직임 (12-07 밤 사용자)
    if (nh && state.section === "news") { const t = el.detail.querySelector(".pm-filter ~ h3.sx-h"); if (t) t.before(nh); }
  }
  function renderDetailBody() {
    const ds = state.selected;
    const L = LEADERS[ds];
    // 주도테마 탭: 평일에 아직 오늘 장마감 기록이 없으면 날짜 줄은 오늘(실시간 조회순위가 오늘 것이라), 주도테마·주도주 제목 옆에 전일 날짜 (12-08 사용자 "거래일 날짜 최신으로")
    const ldToday = isLdToday(ds);
    let html = `<div class="d-head"><div><span class="eyebrow">${{ leaders: "Daily Leaders", events: "Schedule", news: "Pre-market News" }[state.section]}</span><h2>${ldToday ? fmtLong(todayStr) : fmtLong(ds)}${!ldToday && state.section !== "events" && ds < todayStr && ds === (datesOf(state.section) || []).filter((d) => d <= todayStr).pop() ? `<span class="d-past">${KR_OFF.has(ds) ? "휴장일" : "지난 거래일"}</span>` : ""} <span class="sub">${{ leaders: "주도섹터 · 주도주", events: "주요일정", news: "당일뉴스" }[state.section]}</span></h2></div><div class="d-tools"><button class="pill-btn cal-btn" data-calbtn aria-label="달력에서 날짜 고르기" aria-pressed="${state.section === "events" ? agFull : document.body.classList.contains("cal-open")}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg></button><button class="pill-btn share-btn" data-share aria-label="이 날짜 링크 복사"><svg viewBox="0 0 24 24"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4L12 5.6"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/></svg>링크 복사</button>${dayNav()}</div></div>`;

    if (state.section === "news") {
      html += PREMARKET[ds] ? newsDetail(ds)
        : `<div class="empty"><strong>이날 당일뉴스가 없어요</strong>${newsDates.length ? `가장 최근 당일뉴스는 ${fmtLong(latestNews)}입니다. <button class="pill-btn" data-latest>최근 당일뉴스 보기</button>` : ""}</div>`;
      el.detail.innerHTML = html; liftTitles(el.detail);
      return;
    }

    if (state.section !== "leaders") {
      html += agendaCard(ds); // 아래 '이날 주도테마·당일뉴스' 칸은 뺌 (2026-12-06 사용자 "꼭 있어야 하나?": 목록이 2주라 '이날'이 안 맞고 스크롤만 늘어남)
      el.detail.innerHTML = html; liftTitles(el.detail);
      return;
    }

    if (!L) {
      html += `<div class="empty"><strong>${KR_OFF.has(ds) || parse(ds).getDay() % 6 === 0 ? "장이 쉬는 날이에요" : "아직 기록이 없는 날이에요"}</strong>${leaderDates.length ? `가장 최근 장마감 기록은 ${fmtLong(latestLeader)}입니다. <button class="pill-btn" data-latest>최근 기록 보기</button>` : ""}</div>`;
      el.detail.innerHTML = html; liftTitles(el.detail);
      return;
    }

    const leadNames = new Map();
    L.sectors.forEach((s) => s.stocks.forEach((x) => leadNames.set(x.name, s.name)));
    // 번호는 주도1·2만(카드·1분시황과 같게). 주도 테마의 나머지 종목엔 배지 없음(12-09 사용자)
    const leadRank = new Map(leadOrder(L).slice(0, 2).map((x, i) => [x.name, i + 1]));

    // 주도섹터 카드
    // 2026-12-06 사용자 "1·2가 화면을 다 잡아먹는다" → 큰 번호·큰 이름·종목 박스 대신 한 카드 안에 테마마다 짧게 (1분시황 주도테마와 같은 문법)
    html += `<h3 class="sx-h"${isLdToday(ds) ? ` data-past="${fmtLong(ds)} 장마감"` : ""}>주도테마·주도주</h3><div class="card leads2">${L.sectors.map((s, i) => `
      <section class="ld2" style="--c:${sectorColor(s.name)}">
        <div class="ld2-h"><span class="ld2-th"><i></i>${esc(s.name)}</span><span class="ld2-tag">주도${i + 1}</span></div>
        <ul class="ld2-st">${s.stocks.map((x) => `<li>${stockA(x, "nm")}${x.rate != null ? rateHtml(x.rate) : `<span class="na">특징주 표 외</span>`}${x.amount != null ? `<span class="amt">${x.amount.toLocaleString()}억</span>` : ""}</li>`).join("")}</ul>
        ${s.reason ? `<p class="ld2-r">${esc(s.reason)}</p>` : ""}
      </section>`).join("")}</div><p class="krx-note">주도주는 등락률이 아니라 거래대금(돈) 기준 · 등락률은 KRX 정규장 종가 · 대금은 KRX+NXT 통합</p>`;

    // 코멘트 안의 '---' 한 줄 = 여기까지 보이고 나머지는 '더 보기'로 접기
    if (L.comment) {
      const [head, ...rest] = L.comment.split(/\n-{3,}\n/);
      const tail = rest.join("\n\n");
      html += `<div class="card"><h3>${ds === todayStr ? "오늘의 한마디" : "장 마감 한마디"}</h3><div class="comment">${esc(head.trim())}${tail ? `<details class="comment-more"><summary></summary><div>${esc(tail.trim())}</div></details>` : ""}</div></div>`;
    }

    // 1초 종목압축 (2026-12-06 사용자): 오늘의 한마디 아래, 종목압축 자료가 있는 날짜일 때만 (syncFlowCopy가 채움)
    html += `<section class="flow fl-copy open" id="flowCopy" data-day="${ds}" hidden></section>`;

    // 특징테마
    if (L.themes?.length) {
      const leadSectorOfTheme = (t) => t.stocks.map((x) => leadNames.get(x.name)).find(Boolean);
      html += `<div class="card fold${foldOpen.has(ds + "|th") ? " open" : ""}" data-fold="${ds}|th"><h3>${ds === todayStr ? "오늘의 " : ""}핫한 특징테마 <span class="badge">KRX 장마감 · NXT 미반영</span></h3><div class="themes">${L.themes.map((t, ti) => {
        const ls = leadSectorOfTheme(t);
        const c = ls ? sectorColor(ls) : "var(--accent)";
        return `<div class="theme ${ls ? "is-lead" : ""}${ti >= FOLD_THEMES ? " fx" : ""}" style="--c:${c}">
          <div class="theme-h"><strong>${esc(t.name)}${ls ? `<span class="lead-flag">주도</span>` : ""}</strong>${t.reason ? `<p>${esc(t.reason)}</p>` : ""}</div>
          <ul>${t.stocks.map((x) => `<li class="${leadRank.has(x.name) ? "lead-stock" : ""}">${stockA(x, "nm")}${rateHtml(x.rate)}</li>`).join("")}</ul>
        </div>`;
      }).join("")}</div>${foldBtn(ds + "|th", L.themes.length - FOLD_THEMES)}</div>`;
    }

    const table = (rows, numbered, hlAmt) => `<div class="tbl-wrap"><table><thead><tr>${numbered ? "<th></th>" : ""}<th>종목</th><th class="num">등락률</th><th class="num">거래대금</th><th>상승 재료</th></tr></thead><tbody>${rows.map((r, i) => {
      // 12-09 사용자 "주도 너무 많은데? 섹터 대장주가 주도주지": 주도 테마의 나머지 종목엔 배지 X, 기준(대금 2,000억↑+고가 15%↑) 통과한 주도1·2만
      const lr = leadRank.get(r.name);
      return `<tr${i >= FOLD_ROWS ? ' class="fx"' : ""}>${numbered ? `<td class="rk">${i + 1}</td>` : ""}<td class="nm">${stockA(r)}${lr ? `<span class="tag lead">주도${lr}</span>` : ""}${r.ath ? `<span class="tag" style="--c:var(--hot)">사상최고</span>` : ""}</td>
        <td class="num">${rateHtml(r.rate)}</td><td class="num">${amtHtml(r.amount, hlAmt && isAmtHl(r))}</td><td class="rs">${esc(r.reason)}</td></tr>`;
    }).join("")}</tbody></table></div>`;

    if (L.features?.length) html += `<div class="card fold${foldOpen.has(ds + "|ft") ? " open" : ""}"><h3>${ds === todayStr ? "오늘의 " : ""}특징주 <span class="badge">${L.features.length}종목</span></h3>${table(L.features, true, true)}${foldBtn(ds + "|ft", L.features.length - FOLD_ROWS)}<p class="tbl-note">KRX 정규장 종가 기준(NXT 미반영). 거래대금 ${AMT_HL_MIN.toLocaleString()}억 이상이면서 +${RATE_HL_MIN}% 이상은 <span class="amt-hl">노란 표시</span></p></div>`;

    html += L.highs?.length
      ? `<div class="card fold${foldOpen.has(ds + "|hi") ? " open" : ""}"><h3>${ds === todayStr ? "오늘의 " : ""}신고가 <span class="badge">거래대금 500억 & +3% 이상</span></h3>${table(L.highs, false)}${foldBtn(ds + "|hi", L.highs.length - FOLD_ROWS)}</div>`
      : `<div class="card"><h3>${ds === todayStr ? "오늘의 " : ""}신고가</h3><p class="muted">기록 없음</p></div>`;
    // 맨 아래 '이날 일정·이슈 / 당일뉴스 / 주도테마' 연결 칸은 세 탭 모두 뺌 (UI/UX 점검 8, 2026-12-06: 아래 탭으로 충분, 다른 곳 찾아보게 하는 칸 X)

    el.detail.innerHTML = html; liftTitles(el.detail);
    window.syncFlowCopy?.();
  }

  // ── 팝오버 ──
  function openPopover(ds, anchorEl) {
    const evs = filtered(ds);
    el.popTitle.textContent = `${fmtLong(ds)} · ${evs.length}개`;
    el.popList.innerHTML = evs.map((e) => `<li class="${e.hot ? "hot" : ""}" style="--c:${e.hot ? "var(--hot)" : catOf(e.cat).color}"><span class="dot"></span><span class="t">${tt(e)}</span></li>`).join("");
    el.pop.hidden = false;
    const card = el.pop.firstElementChild;
    if (window.innerWidth > 720 && anchorEl) {
      const r = anchorEl.closest(".cell").getBoundingClientRect();
      const w = 320;
      let left = r.left + r.width / 2 - w / 2;
      left = Math.max(12, Math.min(left, window.innerWidth - w - 12));
      let top = r.top;
      card.style.left = left + "px";
      card.style.top = Math.max(12, Math.min(top, window.innerHeight - card.offsetHeight - 12)) + "px";
    }
    $("popClose").focus();
  }
  const closePopover = () => { el.pop.hidden = true; };

  // ── 이벤트 ──
  // 탭 바꾸기 (요약 카드·고정 탭 공통)
  const goSection = (sec) => {
    state.section = sec; store.set("section", state.section);
    if (state.section === "news" && !PREMARKET[state.selected]) state.selected = latestNews;
    resetAnchor(); render();
  };
  document.querySelector(".tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-section]");
    if (b) setTab(b.dataset.section);
  });

  // 탭이 맨 위에 붙으면 .stuck (배경 블러·그림자), 탭 높이를 --nav-h로
  (() => {
    const nav = document.querySelector(".topnav");
    let ticking = false;
    const sync = () => {
      ticking = false;
      nav.classList.toggle("stuck", nav.getBoundingClientRect().top <= 0 && window.scrollY > 0);
      document.documentElement.style.setProperty("--nav-h", nav.firstElementChild.offsetHeight + "px");
    };
    const req = () => { if (!ticking) { ticking = true; requestAnimationFrame(sync); } };
    window.addEventListener("scroll", req, { passive: true });
    window.addEventListener("resize", req);
    sync();
  })();

  // 탭 배지: 일정 = 오늘부터 7일간 일정 수 (날짜는 상단 배지 한 곳에만)
  (() => {
    let n = 0; const seen = new Set();
    for (let i = 0; i < 7; i++) (byDate[ymd(addDays(parse(todayStr), i))] || []).forEach((e) => { if (!seen.has(e._i)) { seen.add(e._i); n++; } });
    if (n) { $("badgeEvents").textContent = n; $("badgeEvents").title = "앞으로 7일간 일정 수"; }
  })();
  $("modeSeg").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-mode]");
    if (!b) return;
    state.mode = b.dataset.mode; store.set("mode", state.mode);
    resetAnchor(); render();
  });

  const shift = (dir) => {
    if (state.mode === "week") {
      state.anchor = addDays(state.anchor, 7 * dir);
      state.selected = ymd(state.anchor);
    } else {
      state.anchor = new Date(state.anchor.getFullYear(), state.anchor.getMonth() + dir, 1);
      const inMonth = (datesOf(state.section) || []).filter((d) => d.startsWith(ymd(state.anchor).slice(0, 7)));
      state.selected = inMonth.length ? inMonth[inMonth.length - 1] : ymd(state.anchor);
      if (ymd(state.anchor).slice(0, 7) === todayStr.slice(0, 7) && state.section === "events") state.selected = todayStr;
    }
    render();
  };
  $("prev").onclick = () => shift(-1);
  $("next").onclick = () => shift(1);
  $("today").onclick = () => { state.selected = hasData(state.section, todayStr) ? todayStr : latestOf(state.section); resetAnchor(); render(); };

  el.chips.addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    const k = b.dataset.cat;
    state.off.has(k) ? state.off.delete(k) : state.off.add(k);
    store.set("off", [...state.off]); render();
  });
  el.chips.addEventListener("dblclick", (e) => {
    // 더블클릭: 이 카테고리만 보기
    const b = e.target.closest(".chip");
    if (!b) return;
    state.off = new Set(Object.keys(CATS).filter((k) => k !== b.dataset.cat));
    store.set("off", [...state.off]); render();
  });
  // 모바일: 달력은 접어두고 그날 상세를 먼저 (버튼으로 펼치기)
  const syncCal = () => {
    const open = document.body.classList.contains("cal-open");
    $("calToggle").setAttribute("aria-expanded", String(open));
    $("calToggle").querySelector(".ct-label").textContent = open ? "달력 접기" : "날짜 고르기";
  };
  // 달력은 늘 접힌 채로 시작 (2026-12-06 사용자 "당일뉴스·주도테마 달력이 왜 펼쳐져 있어?": 예전엔 한 번 연 상태를 기억해 모든 탭에 이어졌음)
  document.body.classList.remove("cal-open");
  $("calToggle").addEventListener("click", () => {
    document.body.classList.toggle("cal-open"); syncCal();
  });
  syncCal();

  el.hot.addEventListener("change", () => { state.hotOnly = el.hot.checked; store.set("hotOnly", state.hotOnly); render(); });

  const selectDate = (ds, scroll) => {
    state.selected = ds;
    const d = parse(ds);
    if (state.mode !== "week" && (d.getMonth() !== state.anchor.getMonth() || d.getFullYear() !== state.anchor.getFullYear())) resetAnchor();
    render();
    // 주도테마 탭은 날짜 줄 위에 '지금' 칸(조회순위·실시간 주도테마)이 있어 상세 맨 위로 가면 바뀐 게 안 보임 → 날짜 줄로 (12-12 사용자 "날짜를 눌러도 안 바뀜")
    const toHead = (behavior) => (el.detail.querySelector(":scope > .d-head") || el.detail).scrollIntoView({ behavior, block: "start" });
    if (scroll) { toHead("smooth"); if (rdDayP) rdDayP.then(() => toHead("auto")); } // 실시간 주도테마가 그날로 바뀌며 높이가 달라지면 다시 맞춤
  };

  el.cal.addEventListener("click", (e) => {
    if (e.target.closest("a")) return;
    hashOn = true;
    if (e.target.closest("[data-calfull]")) { e.stopPropagation(); calFull = !calFull; render(); return; }
    const more = e.target.closest("[data-more]");
    if (more) { e.stopPropagation(); openPopover(more.dataset.more, more); return; }
    const c = e.target.closest("[data-date]");
    if (c) selectDate(c.dataset.date, window.innerWidth <= 720 || state.mode === "week");
  });
  el.cal.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.dataset.date) { e.preventDefault(); selectDate(e.target.dataset.date, true); }
  });
  el.detail.addEventListener("click", (e) => {
    if (e.target.closest("[data-share]")) { copyLink(); return; }
    const s = e.target.closest("[data-step]");
    if (s) hashOn = true;
    if (s) {
      if (state.section === "leaders") {
        const dir = +s.dataset.step, last = (datesOf("leaders") || []).filter((d) => d <= todayStr).pop();
        if (dir < 0 && isLdToday(state.selected)) { state.ldPast = true; renderDetail(); return; }
        if (dir > 0 && state.ldPast && state.selected === last) { state.ldPast = false; renderDetail(); return; }
      }
      let ds = ymd(addDays(parse(state.selected), +s.dataset.step));
      const dl = datesOf(state.section);
      if (dl && dl.length) {
        // 기록 있는 날 사이를 이동
        const dir = +s.dataset.step;
        const next = dir > 0 ? dl.find((d) => d > state.selected) : [...dl].reverse().find((d) => d < state.selected);
        if (next) ds = next;
      }
      if (state.mode === "week") { state.selected = ds; state.anchor = mondayOf(parse(ds)); render(); } else selectDate(ds);
      return;
    }
    const nm = e.target.closest("[data-nsmore]");
    if (nm) { e.preventDefault(); e.stopPropagation(); const box = nm.parentElement, open = box.classList.toggle("open"); nm.setAttribute("aria-expanded", open); return; }
    // 날짜 줄 달력 아이콘(모바일, 2026-12-06 사용자 "바가 3개라 답답, 세이브처럼"): 맨 위 '달력' 줄 대신
    const cb = e.target.closest("[data-calbtn]");
    if (cb) {
      // 일정이슈: 날짜 줄 달력 아이콘 = 2주 ↔ 한 달 (버튼 수를 다른 탭과 같게)
      if (state.section === "events") { agFull = !agFull; store.set("agFull", agFull); renderDetail(); return; }
      $("calToggle").click();
      const open = document.body.classList.contains("cal-open");
      cb.setAttribute("aria-pressed", open);
      if (open) document.querySelector(".cal-nav")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const fm = e.target.closest("[data-foldmore]");
    if (fm) {
      const key = fm.dataset.foldmore, box = fm.closest(".fold"), open = !foldOpen.has(key);
      if (open) foldOpen.add(key); else foldOpen.delete(key);
      box.classList.toggle("open", open); fm.setAttribute("aria-expanded", open);
      if (!open && box.getBoundingClientRect().top < 60) jumpTo(box);
      return;
    }
    const pm = e.target.closest("[data-pmmore]");
    if (pm) {
      const key = pm.dataset.pmmore, sec = pm.closest(".pm-group"), open = !pmOpen.has(key);
      if (open) pmOpen.add(key); else pmOpen.delete(key);
      sec.classList.toggle("folded", !open); pm.setAttribute("aria-expanded", open);
      if (!open && sec.getBoundingClientRect().top < 60) jumpTo(sec);
      return;
    }
    if (e.target.closest("[data-snphelp]")) { snpHelp = !snpHelp; renderDetail(); return; }
    const sf = e.target.closest("[data-snpf]");
    if (sf) { const k = sf.dataset.snpf; if (!k) snpFilter.clear(); else if (snpFilter.has(k)) snpFilter.delete(k); else snpFilter.add(k); renderDetail(); return; }
    const jm = e.target.closest("[data-jumpmore]");
    if (jm) { const nav = jm.previousElementSibling, open = nav.classList.toggle("open"); jm.setAttribute("aria-expanded", open); fitJump(); return; }
    const pt = e.target.closest("[data-pmthemes]");
    if (pt) {
      const key = pt.dataset.pmthemes, box = pt.closest(".pm-groups"), open = !pmThemesOpen.has(key);
      if (open) pmThemesOpen.add(key); else pmThemesOpen.delete(key);
      box.classList.toggle("all", open); pt.setAttribute("aria-expanded", open);
      if (!open && pt.getBoundingClientRect().top < 60) jumpTo(pt);
      return;
    }
    const jp = e.target.closest("[data-jump]");
    if (jp) {
      e.preventDefault();
      const t = document.getElementById(jp.dataset.jump);
      if (t?.classList.contains("pm-x")) { const box = t.closest(".pm-groups"), b = box.querySelector("[data-pmthemes]"); if (b && !box.classList.contains("all")) { pmThemesOpen.add(b.dataset.pmthemes); box.classList.add("all"); b.setAttribute("aria-expanded", true); } }
      jumpTo(t); return;
    }
    if (e.target.closest("[data-latest]")) { hashOn = true; selectDate(latestOf(state.section)); return; }
    const sr = e.target.closest("[data-star]");
    if (sr) { state.star = +sr.dataset.star; store.set("star", state.star); renderDetail(); return; }
    if (e.target.closest("[data-agtoday]")) { selectDate(todayStr); return; }
    if (e.target.closest("[data-agfull]")) { agFull = !agFull; store.set("agFull", agFull); renderDetail(); return; }
    const ag = e.target.closest("[data-agday]");
    if (ag) { hashOn = true; selectDate(ag.dataset.agday); return; }
    const g = e.target.closest("[data-goto]");
    if (g) setTab(g.dataset.goto, { day: state.selected, top: true });
  });

  el.pop.addEventListener("click", (e) => { if (e.target === el.pop || e.target.closest("#popClose")) closePopover(); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closePopover();
    if (e.target.matches("input, textarea")) return;
    if (e.key === "ArrowLeft" && e.altKey) shift(-1);
    if (e.key === "ArrowRight" && e.altKey) shift(1);
  });
  window.addEventListener("hashchange", () => { readHash(); resetAnchor(); render(); setTab(state.section, { top: true }); });

  // ── 테마 (라이트/다크) ──
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const isDark = () => (document.documentElement.dataset.theme || (mq.matches ? "dark" : "light")) === "dark";
  const syncThemeBtn = () => {
    const dark = isDark();
    $("themeBtn").setAttribute("aria-label", dark ? "라이트 모드로 전환" : "다크 모드로 전환");
    document.querySelector('meta[name="theme-color"]').setAttribute("content", dark ? "#07100d" : "#f3f4f1");
  };
  $("themeBtn").addEventListener("click", () => {
    const next = isDark() ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    store.set(document.documentElement.dataset.note === "us" ? "themeUs" : "theme", next); // 미장노트는 밝기를 따로 기억(기본 다크)
    syncThemeBtn();
  });
  window.addEventListener("note-change", () => { window.dsTheme?.(); syncThemeBtn(); });
  mq.addEventListener?.("change", syncThemeBtn);
  syncThemeBtn();

  // ── 요약 카드 = 탭: 장전뉴스 · 장마감 주도테마 · 일정·이슈 ──
  const ICO = {
    news: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h11v14H6.5A1.5 1.5 0 0 1 5 17.5z"/><path d="M16 9h3v8.5a1.5 1.5 0 0 1-3 0M8 9h5M8 12.5h5M8 16h3"/></svg>',
    leaders: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17l5-5 4 4 7-8"/><path d="M15 8h5v5"/></svg>',
    events: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  };
  const mdd = (ds) => { const x = parse(ds); return `${x.getMonth() + 1}.${pad(x.getDate())}`; };
  function renderHero() {
    const L = LEADERS[latestLeader];
    const d = parse(latestLeader);
    $("updated").innerHTML = L ? `<i></i>${d.getMonth() + 1}.${d.getDate()}(${DOW[d.getDay()]})<span class="u-long"> 장마감 반영</span>` : "";
    const door = (k, title, short, kick, meta, body, big, small) => `<div class="door" role="tab" tabindex="-1" data-section="${k}" aria-selected="false">
        <span class="door-k">${kick}</span>
        <span class="door-h"><span class="door-i">${ICO[k]}</span><b class="door-t"><span class="t-long">${title}</span><span class="t-short">${short}</span></b><em class="door-m">${meta}</em></span>
        <span class="door-b">${body}</span>
        <span class="door-s"><strong>${big}</strong><small>${small}</small></span>
      </div>`;
    // 장전뉴스
    const P = PREMARKET[latestNews];
    const groups = P ? newsGroups(latestNews).filter((g) => g.name !== UNCAT) : [];
    const nCnt = P ? (P.news || []).length : 0;
    const newsBody = groups.length
      ? groups.slice(0, 3).map((g) => `<span class="dl"><i style="--c:${themeColor(g.name)}"></i><u>${esc(g.name)}</u><span class="dl-x">${esc(g.items[0].title)}</span></span>`).join("")
        + (groups.length > 3 ? `<span class="dl-more">외 ${groups.length - 3}개 테마</span>` : "")
      : `<span class="dl-empty">아직 정리된 당일뉴스가 없어요</span>`;
    // 주도테마·주도주
    const secs = L ? L.sectors : [];
    const leadBody = secs.length
      ? secs.map((s) => `<span class="dl dl-sec"><i style="--c:${sectorColor(s.name)}"></i><span class="dl-n">${esc(s.name)}</span><span class="dl-stks">${s.stocks.map((x) => `<a class="stk" href="${stockUrl(x).replace(/&/g, "&amp;")}" target="_blank" rel="noopener">${esc(x.name)}${x.rate != null ? `<em>${isUL(x.rate) ? "상한가" : (x.rate > 0 ? "+" : "") + x.rate.toFixed(1) + "%"}</em>` : ""}</a>`).join("")}</span></span>`).join("")
      : `<span class="dl-empty">아직 기록이 없어요</span>`;
    // 다가오는 핵심 일정
    const upcoming = [];
    for (let i = 0, t = parse(todayStr); i < 10 && upcoming.length < 4; i++, t = addDays(t, 1)) {
      const ds = ymd(t);
      (byDate[ds] || []).filter((e) => e.hot && (e.date === ds || i === 0)).forEach((e) => upcoming.length < 4 && upcoming.push({ ...e, _d: ds }));
    }
    const todayHot = upcoming.filter((e) => e._d === todayStr).length;
    const evBody = upcoming.length
      ? upcoming.slice(0, 3).map((e) => { const x = parse(e._d); return `<span class="dl"><span class="dl-d">${x.getMonth() + 1}.${x.getDate()}</span><span class="dl-x">${tt(e)}</span></span>`; }).join("")
      : `<span class="dl-empty">열흘 안에 핵심 일정이 없어요</span>`;
    const evBig = todayHot ? `오늘 핵심 ${todayHot}건` : upcoming.length ? `핵심 ${upcoming.length}건` : "일정 보기";
    const evSmall = upcoming.length ? (() => { const x = parse(upcoming[0]._d); return `${x.getMonth() + 1}.${x.getDate()} ${upcoming[0].title}`; })() : "";
    $("doors").innerHTML =
      door("news", "개장 전 당일뉴스", "당일뉴스", "개장 전", P ? `${mdd(latestNews)} · ${nCnt}건` : "", newsBody, P ? `${nCnt}건` : "-", groups.length ? `${groups[0].name}${groups.length > 1 ? ` 외 ${groups.length - 1}` : ""}` : "")
      + door("leaders", "장마감 주도테마·주도주", "주도테마", "장마감", L ? mdd(latestLeader) : "", leadBody, secs.length ? `${secs.length}개 테마` : "-", secs.length ? secs[0].name : "")
      + door("events", "일정·이슈", "일정·이슈", "다가오는", "다가오는 핵심", evBody, evBig, evSmall);
    document.querySelectorAll("#doors [data-section]").forEach((x) => { const on = x.dataset.section === state.section; x.setAttribute("aria-selected", String(on)); x.tabIndex = on ? 0 : -1; });
  }
  $("doors").addEventListener("click", (e) => {
    if (e.target.closest("a")) return;
    const t = e.target.closest("[data-section]");
    if (t) goSection(t.dataset.section);
  });
  $("doors").addEventListener("keydown", (e) => {
    const t = e.target.closest("[data-section]");
    if (!t) return;
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); goSection(t.dataset.section); return; }
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      const all = [...document.querySelectorAll("#doors [data-section]")];
      const n = all[(all.indexOf(t) + (e.key === "ArrowRight" ? 1 : all.length - 1)) % all.length];
      n.focus(); goSection(n.dataset.section);
    }
  });
  renderHero();

  // 시장이 반응한 재료 — 테마/섹터·주도주 영향력 기준 (1분 요약)
  // 재료 문장은 장 마감 기록(주도섹터·특징테마)에 적힌 상승 이유를 그대로 씀. 기사 제목 매칭으로 재료를 추정하지 않음.
  // 기사는 그 이유와 핵심 단어가 2개 이상 겹칠 때만 ↗ 링크로 붙임.
  const LINK_AMT_MIN = 500; // 선행 기사로 잇는 종목의 최소 거래대금(억)
  const RX_STOP = new Set(["소식에", "소식", "상승", "강세", "급등", "상한가", "기대감", "기대", "지속", "관련", "관련주", "일제히", "개별", "이슈로", "이슈", "추진", "통과", "공개", "확대", "따른", "영향", "등"]);
  const rxWords = (s) => [...new Set(String(s || "").replace(/[()·,'"“”‘’…]/g, " ").split(/\s+/).map((w) => w.replace(/(에|으로|로|의|과|와|및|에서)$/, "")).filter((w) => w.length >= 2 && !RX_STOP.has(w)))];
  // 기사·테마의 성격(여러 개일 수 있음): 테마에 기사를 붙일 때 서로 맞는지 봄 (12-23 사용자 "뉴스 안 맞는다": 세종시/건설에 SMR 기사)
  const RX_FAM = [
    ["보안", /양자|보안|해킹|인증|암호|시큐/], ["전력", /전선|전력|변압기|송전|배전|케이블|전기설비/], ["원전", /원전|원자력|SMR/i],
    ["핵융합", /핵융합/], ["초전도", /초전도/], ["로봇", /로봇|휴머노이드|액추에이터/], ["반도체", /반도체|HBM|파운드리|웨이퍼|D램|낸드|기판|MLCC/i],
    ["2차전지", /2차전지|이차전지|배터리|리튬|양극재|음극재|전고체|ESS/], ["조선", /조선(?!일보)|선박|해운|잠수함/], ["방산", /방산|방위|미사일|탄약|잠수함/],
    ["우주", /우주|위성|발사체|스페이스X|스타십/i], ["항공", /항공(?!우주)|LCC/], ["바이오", /바이오|제약|신약|임상|치료제|비만|의료|헬스케어/],
    ["코인", /스테이블|지역화폐|결제|핀테크|가상자산|비트코인|코인|블록체인|STO/], ["자동차", /자율주행|전기차|자동차|완성차/],
    ["화장품", /화장품|뷰티/], ["건설", /건설|시멘트|재건|세종시|지방\s?이전|공공기관.{0,8}이전|SOC/], ["희토류", /희토류|광물|게르마늄|영구자석/],
    ["남북", /남북|대북|북한/], ["수소", /수소|연료전지|SOFC|블룸에너지/i], ["신재생", /태양광|풍력|신재생/], ["가스", /LNG|강관|가스전/],
    ["통신", /통신장비|광통신|5G|6G|주파수/], ["AI", /AI(?!DC)|인공지능|챗봇|데이터센터/], ["지주", /지주|주주환원|밸류업|자사주/],
    ["금융", /증권|은행|보험/], ["철강", /철강|석유화학/], ["중국소비", /한한령|중국 소비|면세|카지노/], ["SI", /시스템통합|\bSI\b/],
  ];
  const rxFam = (t) => RX_FAM.filter(([, re]) => re.test(t || "")).map(([k]) => k);
  // ── 화면에 나가기 전 마지막 점검 (12-23 사용자 "다음부터 그런 실수 안 하게 해라") ──
  //  위 묶기·붙이기 규칙과 따로 결과만 다시 봄. 걸린 것은 빼고 skip 에 적음 → 하루 한 번 컨트롤타워 '주도테마 묶음·기사 점검'에 뜸
  // ① 끌어온 종목: 사람이 정해 둔 테마(SECTOR_FIX)도, 그 종목의 상승 이유도 이 테마와 다르면 남의 종목
  const rxForeign = (x, fam, fix) => {
    const hit = (t) => rxFam(t).some((k) => fam.includes(k));
    return !!fam.length && rxFam(fix?.[x.name]).length > 0 && !hit(fix[x.name]) && !hit(x.reason);
  };
  // ② 붙은 기사: 성격이 테마와 다르거나, 같은 기사(주소·제목)가 이미 다른 자리에 있으면 뺌
  function rxGuard(top, famOf, skip) {
    const seen = new Set(), key = (n) => [n.url, String(n.title || "").replace(/[^0-9A-Za-z가-힣]/g, "")].filter(Boolean);
    for (const k of ["n", "also"]) for (const r of top) {
      const n = r[k];
      if (!n) continue;
      const f = famOf(n), bad = f.length && !f.some((x) => r.fam.includes(x)) ? "성격 다름" : key(n).some((x) => seen.has(x)) ? "같은 기사 겹침" : "";
      if (bad) { skip.push(`${r.theme}: 기사 ${bad} (${n.title})`); r[k] = null; } else key(n).forEach((x) => seen.add(x));
    }
    return top;
  }
  //  opt.today = 그날 사람이 정한 종목 테마(SECTOR_TODAY), opt.amt = 특징테마 표 종목의 마감 대금(LEADERS_AMT, KRX+NXT 통합)
  function themeReacts(L, scored, fix = {}, opt = {}) {
    const skip = []; // 마지막 점검에서 뺀 것
    const core = (r) => String(r || "").replace(/\s*(에|으로|로)?\s*(상한가|강세|급등|상승)[^]*$/, "").trim();
    const pool = [...(L.features || []), ...(L.highs || [])];
    const info = new Map();
    for (const x of [...pool, ...(L.themes || []).flatMap((t) => t.stocks || []), ...(L.sectors || []).flatMap((t) => t.stocks || [])]) {
      if (!x?.name) continue;
      const o = info.get(x.name) || { name: x.name };
      for (const k of ["rate", "amount", "reason"]) if (o[k] == null && x[k] != null) o[k] = x[k];
      if (x.amount > o.amount) o.amount = x.amount; // 표마다 대금이 다르면 큰 쪽 = KRX+NXT 통합 (12-17 안랩: 주도 기록 3,806억은 KRX만, 특징주 7,626억이 통합)
      info.set(x.name, o);
    }
    // 특징테마 표엔 대금이 없어, 특징주에 안 든 종목은 0억으로 셌음(12-29 삼성SDI 6,385억이 빠져 2차전지가 돈의 방향에서 사라짐)
    for (const x of info.values()) if (x.amount == null && opt.amt?.[x.name] > 0) x.amount = opt.amt[x.name];
    const leadRank = new Map(leadOrder(L).slice(0, 2).map((x, i) => [x.name, i + 1]));
    const groups = new Map();
    for (const t of [...(L.sectors || []), ...(L.themes || [])]) {
      const g = groups.get(t.name) || { name: t.name, members: new Set(), reason: "" };
      if (!g.reason && t.reason) g.reason = t.reason; // 주도섹터(직접 쓴 이유) 먼저, 없으면 특징테마 이유
      (t.stocks || []).forEach((x) => g.members.add(x.name));
      groups.set(t.name, g);
    }
    // 그날 사람이 정한 테마가 표에 따로 있으면 그쪽 종목으로만 셈(12-29 인터엑스: 특징테마 표는 로봇, 그날 지정은 신규주)
    for (const x of info.values()) {
      const own = groups.get(opt.today?.[x.name]);
      if (!own) continue;
      for (const g of groups.values()) if (g !== own && !rxFam(g.name).some((k) => rxFam(own.name).includes(k))) g.members.delete(x.name);
      own.members.add(x.name);
    }
    // 상승 이유마다 주인 테마 하나: 그 이유로 오른 종목이 가장 많은 테마(같으면 그 종목들 대금이 큰 쪽)
    //  12-23: 현대건설(세종시/건설 표)의 이유가 '체코 원전'이라 두산에너빌리티 등 원전주가 건설로 딸려 와 건설 대금이 1조로 부풀었음
    const owner = new Map();
    for (const g of groups.values()) {
      if (!g.reason) continue;
      const by = new Map();
      for (const m of g.members) { const x = info.get(m), r = core(x?.reason); if (r.length < 6) continue; const o = by.get(r) || { g, cnt: 0, amt: 0 }; o.cnt++; o.amt += x.amount || 0; by.set(r, o); }
      for (const [r, o] of by) { const p = owner.get(r); if (!p || o.cnt > p.cnt || (o.cnt === p.cnt && o.amt > p.amt)) owner.set(r, o); }
    }
    const out = [];
    for (const g of groups.values()) {
      if (!g.reason) continue;
      // 같은 상승 이유로 함께 오른 특징주·신고가도 그 테마 종목으로 (그 이유의 주인 테마이거나 이름만 다른 같은 계열일 때만)
      const why = new Set([...owner].filter(([r, o]) => o.g === g || ([...g.members].some((m) => core(info.get(m)?.reason) === r) && rxFam(o.g.name).some((k) => rxFam(g.name).includes(k)))).map(([r]) => r));
      const gf = rxFam(g.name).length ? rxFam(g.name) : rxFam(g.reason);
      for (const x of pool) if (why.has(core(x.reason)) && !g.members.has(x.name)) {
        if (rxForeign(x, gf, fix)) skip.push(`${g.name}: ${x.name} 종목 뺌(${fix[x.name]})`); else g.members.add(x.name);
      }
      const ms = [...g.members].map((m) => info.get(m) || { name: m });
      const amt = ms.reduce((a, x) => a + (x.amount || 0), 0);
      const up = ms.filter((x) => (x.rate || 0) > 0).length;
      const lead = Math.min(...ms.map((x) => leadRank.get(x.name) || 9));
      // 영향력 = 돈: 테마 종목 거래대금 합이 1순위, 같으면 주도1·2 포함 → 오른 종목 수 (등락률은 안 봄)
      const impact = amt * 10 + (lead < 9 ? 3 - lead : 0) * 5 + up;
      const leadM = ms.filter((x) => leadRank.has(x.name)).sort((a, b) => leadRank.get(a.name) - leadRank.get(b.name))[0];
      const rep = leadM || ms.slice().sort((a, b) => (b.amount || 0) - (a.amount || 0))[0];
      out.push({ n: null, also: null, why: g.reason, theme: g.name, rep, lead: leadM ? leadRank.get(leadM.name) : 0, members: [...g.members], impact, amt, cnt: ms.filter((x) => x.amount != null).length, ms });
    }
    const top = [];
    for (const r of out.sort((a, b) => b.impact - a.impact)) {
      if (top.length >= 2) break;
      // 이름만 다른 같은 테마(양자암호/보안 · 정보보안/양자암호)가 두 자리를 다 차지하지 않게: 같은 계열이고 종목 대금이 절반 넘게 겹치면 건너뜀
      const dup = top.some((t) => rxFam(t.theme).some((k) => rxFam(r.theme).includes(k)) && r.ms.filter((x) => t.members.includes(x.name)).reduce((s, x) => s + (x.amount || 0), 0) * 2 > r.amt);
      if (!dup) top.push(r);
    }
    // 근거 기사는 당일뉴스(장 시작 전에 모은 기사 = 주가보다 먼저 나온 기사)에서만 찾음. 장중·장후에 나온 후행 기사는 안 붙임
    //  12-23 사용자 "뉴스 안 맞는다": 기사 성격이 그 테마와 맞을 때만, 한 기사는 한 테마에만. 맞는 기사가 없으면 비워 둠
    const stocks = [...info.keys()].filter((x) => x.length >= 3).sort((a, b) => b.length - a.length);
    const famOf = new Map(scored.map((x) => {
      const t = stocks.reduce((s, nm) => s.split(nm).join(" "), x.n.title || ""); // 회사 이름 속 낱말(현대'건설')은 기사 성격으로 안 침
      const f = rxFam(t);
      return [x.n, f.length ? f : rxFam(x.n.theme)];
    }));
    const used = new Set();
    for (const r of top) r.fam = rxFam(r.theme).length ? rxFam(r.theme) : rxFam(r.why);
    // ① ↗: 상승 이유와 핵심 단어 2개 이상 겹치는 기사 (성격을 알 수 없는 기사는 단어 겹침만으로 인정)
    for (const r of top) {
      const ws = rxWords(r.why);
      let best = null;
      for (const x of scored) {
        const f = famOf.get(x.n);
        if (used.has(x.n) || (f.length && !f.some((k) => r.fam.includes(k)))) continue;
        const hit = ws.filter((w) => (x.n.title || "").includes(w)).length;
        if (hit < 2) continue;
        const sc = hit * 100 + x.s.tags.length * 10 + (x.n.auto ? 0 : 5);
        if (!best || sc > best.sc) best = { n: x.n, sc };
      }
      if (best) { r.n = best.n; used.add(best.n); }
    }
    // ② 함께 붙는 선행 기사: 그 테마에서 돈이 몰린 종목(거래대금 500억↑ 또는 주도1·2)이 제목에 나오는 기사 (예: 법안 통과 + 가온전선 수주)
    for (const r of top) {
      const names = r.ms.filter((x) => (x.amount || 0) >= LINK_AMT_MIN || leadRank.has(x.name)).map((x) => x.name).filter((x) => x.length >= 3).sort((a, b) => b.length - a.length);
      let also = null;
      for (const x of scored) {
        if (used.has(x.n) || !famOf.get(x.n).some((k) => r.fam.includes(k))) continue;
        const nm = names.find((v) => (x.n.title || "").includes(v));
        if (!nm) continue;
        const sc = (leadRank.has(nm) ? 300 : 200) + (info.get(nm)?.amount || 0) / 100 + x.s.tags.length * 10 + (x.n.auto ? 0 : 5);
        if (!also || sc > also.sc) also = { n: x.n, sc };
      }
      if (also) { r.also = also.n; used.add(also.n); }
    }
    rxGuard(top, (n) => famOf.get(n) || [], skip);
    top.skip = [...new Set(skip)];
    return top;
  }
  // 하루 한 번 실제 화면 시험(tools/perf/scenarios.mjs)이 부름: 마지막 장마감 날의 카드를 그대로 만들어 점검 결과를 돌려줌
  const rxOpt = (d) => ({ today: window.SECTOR_TODAY?.[d], amt: window.LEADERS_AMT?.[d] });
  window.rxCheck = () => {
    const day = leaderDates.filter((d) => LEADERS[d]).pop();
    if (!day) return null;
    const S = snpOf(day), scored = (PREMARKET[day]?.news || []).map((n, i) => ({ n, s: S.get(n), i })).filter((x) => x.s && !x.s.market);
    const top = themeReacts(LEADERS[day], scored, window.SECTOR_FIX, rxOpt(day));
    return { day, skip: top.skip, themes: top.map((r) => ({ theme: r.theme, amt: r.amt, arts: [r.n, r.also].filter(Boolean).map((n) => n.title) })) };
  };

  // ── 1분 요약 (요약 카드 아래 접힌 한 줄 → 누르면 펼침) ──
  // 장 전엔 '오늘의 재료'·'다가오는 일정' 위주, 장 마감 기록이 올라오면 '시장이 반응한 재료'·'주도섹터·주도주'·'장 마감 코멘트'가 채워짐.
  // 점수·등급·판단 표현 없이 신선·연속·확장 라벨만. 기사는 제목·출처·원문 링크만.
  const BRIEF_NEWS_MAX = 5;   // 오늘의 재료: 라벨 2개 이상 기사 최대 건수
  const BRIEF_REACT_MIN = 10; // 시장이 반응한 재료: 관련 종목 등락률(%) 이상
  const BRIEF_EVENT_DAYS = 3; // 다가오는 일정: 오늘부터 며칠 뒤까지
  const briefDay = krLast(latestNews); // 휴장일, 주말에도 당일뉴스는 올라옴 → '시황 디테일'은 직전 거래일(12-26: 성탄절이 '지난 거래일'로 나오고 거래대금, 주도테마 칸이 비었음. 토요일 당일뉴스가 올라온 뒤엔 12.26(토) 로 또 비어서 주말도 같게)
  let briefMode = null; // null = 시간 기준 자동, "before" | "after" = 버튼으로 고른 쪽
  let briefOpen = true; // 1분요약 탭(2026-12-05 앱 구조)에서는 늘 펼친 채로
  // ── 1분 요약 맨 위: 시황 = 돈의 양 · 돈의 방향 · 돈의 심리 (2026-12-05 사용자와 정한 정의) ──
  //  양: 코스피·코스닥 당일 전체 거래대금(한투 kis-market_amt.json, 없으면 키움 market_amt.json)을 각각 최근 60거래일 평균과 비교 → 합계 기준 많음·보통·적음, 5000억↑ 종목 수
  //  방향: 그날 장 마감 기록에서 돈(테마 종목 거래대금 합)이 몰린 테마 1·2위와 대장주(주도1·2 지정 우선)
  //  심리: 사람이 쓴 한 줄(leaders.js 장후 / premarket.js 장전 의 mood)이 우선, 없으면 텔레 채널에 나간 시장·시장 이슈 기사 제목(자동) + CNN 공포탐욕
  const MONEY_RICH = 1.2, MONEY_DRY = 0.8; // 평소 대비 배수 기준 (많음 ≥1.2배, 적음 ≤0.8배). 2021.10~2026.12 5년치로 보면 위 20%·아래 17%
  const MONEY_BASE_DAYS = 60; // 평소 = 최근 60거래일 평균 (2026-12-05 사용자와 정함. 120일은 5~6월 과열장이 기준을 끌어올려 거의 매일 '적음')
  const TG_SRC = "https://raw.githubusercontent.com/donsan-4/stock-calendar/disclosure-data/tgnews.json";
  let TG = null;
  // 12-08 최적화: 텔레 기록 전체(tgnews.json 약 1.1MB) 대신 심리 줄에 쓰는 칸만 담은 tgmood.json(수 KB). 아직 없으면 전체
  const tgGet = (u) => fetch(`${u}?t=${Math.floor(Date.now() / 300000)}`, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : Promise.reject(r.status)));
  tgGet(TG_SRC.replace("tgnews.json", "tgmood.json")).catch(() => tgGet(TG_SRC))
    .then((j) => { if (j) { TG = j; renderBrief(); } }).catch(() => {});
  window.addEventListener("market-data", () => renderBrief());
  let FLOW = null; // 장중 대금 상위(장중·장후 화면 공용)
  const TK_BAD = /(KODEX|TIGER|KBSTAR|RISE|ACE|SOL|HANARO|KOSEF|ARIRANG|PLUS|TIMEFOLIO|KIWOOM|1Q|ETN|스팩|리츠|인버스|레버리지|선물)/;
  // 5000억↑ 종목 수: 바로 위 '거래대금 TOP10' 띠와 같은 자료(KRX+NXT 통합)로 셈. 그 날짜 자료가 없으면 줄을 뺌
  //  (12-23 종합점검: KRX만 센 '5개' 바로 위 띠에는 5000억 넘는 종목이 8개)
  function big5k(d) {
    if (FLOW?.date !== d) return null;
    const s = FLOW.snaps?.[FLOW.snaps.length - 1]?.s || [];
    return s.length ? s.filter((r) => r[1] && !TK_BAD.test(r[1]) && r[3] >= 5000).length : null;
  }
  function moneyOf(d) {
    // 코스피·코스닥 각각 당일 전체 거래대금 vs 최근 60거래일 평균 (상위 40종목 합은 안 씀, 2026-12-05 사용자)
    const M = window.MARKET_DATA?.money || {};
    const mkt = M.mkt || [];
    const k = mkt.findIndex((x) => x.d === d);
    const mk = MOVERS[d]?.market_amt_eok;
    const cur = k >= 0 ? mkt[k] : mk?.KOSPI ? { d, kospi: mk.KOSPI, kosdaq: mk.KOSDAQ } : null;
    if (!cur) return null;
    const base = (k >= 0 ? mkt.slice(Math.max(0, k - MONEY_BASE_DAYS), k) : mkt.filter((x) => x.d < d).slice(-MONEY_BASE_DAYS));
    const avg = (f) => base.length >= 20 ? base.reduce((a, x) => a + f(x), 0) / base.length : null;
    const r = (v, a) => a ? v / a : null;
    const n5k = big5k(d);
    const sum = cur.kospi + (cur.kosdaq || 0);
    const ratio = r(sum, avg((x) => x.kospi + (x.kosdaq || 0)));
    const lv = ratio == null ? "" : ratio >= MONEY_RICH ? "rich" : ratio <= MONEY_DRY ? "dry" : "mid";
    return { d, sum, kospi: cur.kospi, kosdaq: cur.kosdaq, rKospi: r(cur.kospi, avg((x) => x.kospi)), rKosdaq: r(cur.kosdaq, avg((x) => x.kosdaq || 0)), n5k, ratio, lv };
  }
  const COIN = /비트코인|이더리움|알트코인|가상자산|암호화폐|코인베이스/;
  function autoMood(d, until = "24:00") { // until: 장전이면 "09:00" 전에 나간 소식만
    if (!TG) return null;
    const pool = [...(TG.moods?.[d] || []), ...(TG.date === d ? TG.sent || [] : []), ...(TG.prevDate === d ? TG.prevSent || [] : [])]
      .filter((x) => !x.dry && (x.lane === "시장" || x.lane === "내러티브") && x.title && String(x.t) < until);
    if (!pool.length) return null;
    // 시장 이슈(내러티브) 중 가장 최근 것 → 없으면 시장 알림 중 가장 최근 것
    const pickL = (ln) => pool.filter((x) => x.lane === ln).sort((a, b) => COIN.test(a.title) - COIN.test(b.title) || String(b.t).localeCompare(String(a.t)))[0]; // 코인 기사는 국장 심리가 아니라 맨 뒤로(12-23)
    const x = pickL("내러티브") || pickL("시장");
    return { text: x.title.replace(/^\[[^\]]{1,12}\]\s*/, ""), url: x.url, auto: true };
  }
  let mxMore = false, rxMore = false; // 1분시황 압축(12-23 사용자): 돈의 흐름 자세히·주도테마 관련 기사는 누르면 펼침
  const moreBtn = (k, on, label) => `<button type="button" class="v-more" data-fold="${k}" aria-expanded="${on}">${on ? "접기" : label}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>`;
  function renderBrief() {
    const box = $("brief");
    const ds = briefDay;
    const P = PREMARKET[ds];
    const L = LEADERS[ds];
    if (P) loadMovers(ds);
    const S = P ? snpOf(ds) : new Map();
    const news = P ? P.news || [] : [];
    const scored = news.map((n, i) => ({ n, s: S.get(n), i })).filter((x) => x.s && !x.s.market);
    // 1) 오늘의 재료: 라벨 2개 이상 (라벨 많은 순 → 사람이 고른 기사 먼저 → 원래 순서)
    const picks = scored.filter((x) => x.s.tags.length >= 2)
      .sort((a, b) => b.s.tags.length - a.s.tags.length || !!a.n.auto - !!b.n.auto || b.s.total - a.s.total || a.i - b.i)
      .slice(0, BRIEF_NEWS_MAX);
    // 2) 시장이 반응한 재료: 그 뉴스가 테마/섹터와 주도주에 미친 영향력 순
    //    ① 그날 특징테마·주도섹터별로 반응 크기 = 돈(테마 종목 거래대금 합) 1순위, 주도1·2 포함·오른 종목 수는 보조 (등락률은 안 봄)
    //    ② 기사 제목에 그 테마에서 돈이 몰린 종목(거래대금 500억↑ 또는 주도1·2, 같은 상승 이유로 함께 오른 특징주 포함)이 나오면 그 테마의 재료로 연결
    //    ③ 테마별 대표 기사 1건씩, 영향력 큰 테마부터. 남는 자리는 제목 속 종목 단독 급등(+10%↑) 기사
    const reacts = L ? themeReacts(L, scored, window.SECTOR_FIX, rxOpt(ds)) : [];
    {
      const used = new Set(reacts.flatMap((r) => r.members));
      const seen = new Set(reacts.flatMap((r) => [r.n, r.also]).filter(Boolean));
      const amtOf = (nm) => { const M = MOVERS[ds]; const m = M && [...(M.top_amount || []), ...(M.top_rate || [])].find((r) => r.name === nm); if (m?.amt_eok != null) return Math.round(m.amt_eok); const f = L && [...(L.features || []), ...(L.highs || [])].find((r) => r.name === nm); return f?.amount ?? null; };
      scored.filter((x) => x.s.react && x.s.react.rate >= BRIEF_REACT_MIN && !used.has(x.s.react.name) && !seen.has(x.n))
        .map((x) => ({ x, amount: amtOf(x.s.react.name) }))
        .sort((a, b) => (b.amount ?? -1) - (a.amount ?? -1) || b.x.s.react.rate - a.x.s.react.rate)
        .forEach(({ x, amount }) => { if (reacts.length < 2 && !used.has(x.s.react.name)) { used.add(x.s.react.name); reacts.push({ n: x.n, rep: { name: x.s.react.name, rate: x.s.react.rate, amount } }); } });
    }
    // 3) 주도섹터·주도주 (그날 장 마감 기록이 있을 때)
    const leads = L ? leadOrder(L).slice(0, 2) : [];
    // 장전용: 전일(이 날 이전 가장 최근 장 마감 기록) 주도섹터·주도주
    const prevDay = leaderDates.filter((d) => d < ds).pop();
    const PL = prevDay ? LEADERS[prevDay] : null;
    const prevLeads = PL ? leadOrder(PL).slice(0, 2) : [];
    // 4) 다가오는 일정: 오늘~3일 뒤, 형광펜(mark)·핵심(hot) 일정
    const evs = [];
    for (let i = 0, t = parse(todayStr); i <= BRIEF_EVENT_DAYS; i++, t = addDays(t, 1)) {
      const d = ymd(t);
      (byDate[d] || []).filter((e) => (e.mark || e.hot) && (e.date === d || i === 0)).forEach((e) => evs.push({ ...e, _d: d, _k: (e.mark ? 2 : 0) + (e.hot ? 1 : 0) }));
    }
    const evPick = evs.sort((a, b) => b._k - a._k || a._d.localeCompare(b._d)).slice(0, 3).sort((a, b) => a._d.localeCompare(b._d) || b._k - a._k);
    // 5) 장 마감 코멘트: 앞 두 줄
    const cLines = L?.comment ? L.comment.split("\n").map((x) => x.trim()).filter((x) => x && !/^-{3,}$/.test(x)) : [];

    if (!picks.length && !reacts.length && !leads.length && !prevLeads.length && !evPick.length) { box.hidden = true; return; }
    const x = parse(ds);
    const more = (sec, d, label = "전체 보기") => `<button class="br-more" data-brief="${sec}" data-day="${d}">${label}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>`;
    const sec = (k, title, body, link = "") => `<section class="br-sec br-${k}"><h3><span>${title}</span>${link}</h3><div class="br-card">${body}</div></section>`;
    const label = (s) => `<span class="snp" title="${esc(snpTitle(s))}">${s.tags.map((k) => `<em class="snp-${k}">${SNP.NAMES[k]}</em>`).join("")}</span>`;
    const leadBody = (D, top) => `<ul class="br-leads br-leads2">${top.map((st, i) => `<li>${st.sector ? `<span class="br-sname" style="--c:${sectorColor(st.sector)}"><i></i>${esc(st.sector)}</span>` : "<span></span>"}<span class="tag lead">주도${i + 1}</span>${stockA(st, "br-stk")}<span class="br-lm">${st.rate != null ? `<span class="br-rate${isUL(st.rate) ? " limit" : ""}">${rateTxt(st.rate)}</span>` : ""}${st.amount != null ? `<span class="br-amt">${st.amount.toLocaleString()}억</span>` : ""}</span></li>`).join("")}</ul>`;
    const fmtMoney = (v) => v >= 10000 ? `${+(v / 10000).toFixed(1)}조` : `${Math.round(v).toLocaleString()}억`;
    const rateTxt = (r) => isUL(r) ? "상한가" : `${r > 0 ? "+" : ""}${(+r).toFixed(1)}%`;
    const fmtD = (d) => { const t = parse(d); return d === todayStr ? "오늘" : `${t.getMonth() + 1}.${t.getDate()}(${DOW[t.getDay()]})`; };
    // 기본: 장 마감(15:30, 한국 시각) 뒤이거나 그날 장 마감 기록이 있으면 '장후', 아니면 '장전'. 카드 안 버튼으로 바꿔 볼 수 있음
    const kst = new Date(Date.now() + 9 * 3600e3), kDay = kst.toISOString().slice(0, 10), kMin = kst.getUTCHours() * 60 + kst.getUTCMinutes();
    const autoAfter = !!L || ds < kDay || (ds === kDay && kMin >= 15 * 60 + 30);
    const after = briefMode ? briefMode === "after" : autoAfter;
    // 개장후: '시장이 반응한 재료'와 '주도테마·주도주'를 한 카드로 — 테마 줄 아래 그 테마 주도주 (2026-12-06 사용자 '7번')
    const sameTheme = (a, b) => !!a && !!b && (a === b || a.replace(/\s/g, "").includes(b.replace(/\s/g, "")) || b.replace(/\s/g, "").includes(a.replace(/\s/g, "")));
    const ldLine = (st, i) => `<span class="br-ld"><span class="tag lead">주도${i + 1}</span>${stockA(st, "br-stk")}${st.rate != null ? `<span class="br-rate${isUL(st.rate) ? " limit" : ""}">${rateTxt(st.rate)}</span>` : ""}${st.amount != null ? `<span class="br-amt">${st.amount.toLocaleString()}억</span>` : ""}</span>`;
    const rxItems = reacts.map((r) => ({ ...r }));
    if (after) leads.forEach((st, i) => {
      const hit = rxItems.find((r) => sameTheme(r.theme, st.sector));
      if (hit) hit.ld = (hit.ld || "") + ldLine(st, i);
      else rxItems.push({ ld: `<span class="br-rh">${st.sector ? `<span class="br-tm" style="--c:${sectorColor(st.sector)}"><i></i>${esc(st.sector)}</span>` : ""}</span>${ldLine(st, i)}` });
    });
    const parts = {
      news: picks.length ? sec("news", ds < todayStr ? "장전 재료" : "오늘의 재료", `<ul class="br-list">${picks.map(({ n, s }) => `<li><a href="${safeUrl(n.url)}" target="_blank" rel="noopener noreferrer"><span class="br-t">${esc(n.title)}</span><span class="br-m">${label(s)}<span class="br-src">${esc(newsSrc(n))}</span></span></a></li>`).join("")}</ul>`, more("news", ds)) : "",
      react: reacts.length || (after && leads.length) ? sec("react", after && leads.length ? "주도테마·재료" : "시장이 반응한 재료", `<ul class="br-list br-rxs${rxMore ? " fx" : ""}">${rxItems.map(({ n, also, why, theme, rep, lead, amt, cnt, ld }) => !n && !why && !rep ? `<li class="br-rx2">${ld}</li>` : `<li class="br-rx2"><span class="br-rh">${theme ? `<span class="br-tm" style="--c:${sectorColor(theme)}"><i></i>${esc(theme)}</span>${amt ? `<span class="br-money" title="테마 종목 거래대금 합 (${cnt}종목)">${fmtMoney(amt)}</span>` : ""}` : `${stockA({ name: rep.name }, "br-stk")}${rep.amount != null ? `<span class="br-money">${fmtMoney(rep.amount)}</span>` : ""}`}</span>${why ? `<span class="br-rt">${n ? `<a class="br-rw" href="${safeUrl(n.url)}" target="_blank" rel="noopener noreferrer" title="${esc(n.title)}">${esc(why)}</a>` : `<a class="br-rw" href="https://search.naver.com/search.naver?where=news&query=${encodeURIComponent(why.replace(/\s*(소식에|소식|에)?\s*(상한가|강세|급등|상승)[^]*$/, "").replace(/\([^)]*\)/g, "").trim().slice(0, 40))}" target="_blank" rel="noopener noreferrer" title="관련 기사 찾기 (네이버 뉴스, 새 창)">${esc(why)}</a>`}</span>${also ? `<a class="br-ra" href="${safeUrl(also.url)}" target="_blank" rel="noopener noreferrer"><b>+</b>${esc(also.title)}</a>` : ""}` : `<a class="br-rt" href="${safeUrl(n.url)}" target="_blank" rel="noopener noreferrer">${esc(n.title)}</a>`}${ld || ""}</li>`).join("")}</ul>${rxItems.some((r) => r.also && (r.why || r.rep)) ? moreBtn("rx", rxMore, "관련 기사 보기") : ""}`, after && leads.length ? more("leaders", ds) : "") : "",
      lead: leads.length && !after ? sec("lead", "주도테마·주도주", leadBody(L, leads), more("leaders", ds)) : "",
      prev: prevLeads.length ? sec("lead", `전일 주도테마·주도주 <small class="br-sub">${fmtD(prevDay)}</small>`, leadBody(PL, prevLeads), more("leaders", prevDay)) : "",
      ev: evPick.length ? sec("ev", "다가오는 일정", `<ul class="br-evs">${evPick.map((e) => `<li class="${e.hot ? "hot" : ""}"><span class="br-d">${fmtD(e._d)}</span><span class="br-et">${tt(e)}</span></li>`).join("")}</ul>`, more("events", todayStr)) : "",
      cm: cLines.length ? sec("cm", "장 마감 코멘트", `<p class="br-cm">${cLines.slice(0, 2).map(esc).join("<br>")}${cLines.length > 2 ? "…" : ""}</p>`, more("leaders", ds, "전체 보기")) : "",
    };
    // 장 마감 코멘트는 주도테마 탭 '장 마감 한마디'에만 (2026-12-06 사용자: 1분시황에선 뺌)
    // 장전: 오늘의 재료 | 다가오는 일정   ·   장후: 시장이 반응한 재료·주도섹터/주도주·코멘트 먼저, 재료·일정은 뒤로
    const cols = after ? [["react", "lead"], ["ev"]] : [["news"], ["prev", "ev"]]; // 개장후엔 '오늘의 재료'(장전 후보) 빼고 '시장이 반응한 재료'(결과)만 (2026-12-06 사용자)
    if (after && !parts.react && !parts.lead && !parts.cm) parts.react = sec("react", "장 마감 정리", `<p class="br-empty">장 마감 기록이 올라오면 시장이 반응한 재료·주도섹터·주도주가 여기에 채워져요.</p>`);
    // 돈의 양·방향·심리 (장전은 전일 장 기준 양·방향, 심리는 오늘 아침)
    const mDay = after ? ds : prevDay;
    const MD = after ? L : PL;
    if (mDay) loadMovers(mDay);
    const mo = mDay ? moneyOf(mDay) : null;
    const dir = MD ? themeReacts(MD, [], window.SECTOR_FIX, rxOpt(mDay)).filter((r) => r.theme) : [];
    const hm = (after ? L?.mood : P?.mood);
    const mood = hm ? { text: hm } : autoMood(ds, after ? "24:00" : "09:00");
    const fng = window.MARKET_DATA?.fng;
    const LV = { rich: "많음", mid: "보통", dry: "적음" };
    // 시장 필터(하락장 리스크 경보, 12-07 사용자): 20일선 아래 + 전고점 못 넘음 → 경보. 문구는 상태 표시 + '돈산 원칙'(권유 X, 사용자 OK)
    const risk = (() => {
      const F = window.MARKET_DATA?.filter, N = F?.now;
      if (!N) return "";
      // 12-07 사용자: "20일선으로 묶어서 코스피 %, 코스닥 % / 나스닥 %" → 20일선 대비 거리만 국장·미장 두 줄, 아래(-)는 빨강
      //  경보(20일선 아래 + 전고점 10거래일 넘게 못 넘음)일 때만 ⚠ 줄(고점 대비 %) + 돈산 원칙
      const NM = { kospi: "코스피", kosdaq: "코스닥", ixic: "나스닥", spx: "S&P500" };
      const pc = (v) => `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;
      const it = (k) => N[k]?.gap != null ? `<span class="rk-i${N[k].gap < 0 ? " neg" : ""}">${NM[k]} <b>${pc(N[k].gap)}</b></span>` : "";
      const line = (ks) => { const h = ks.map(it).filter(Boolean).join(`<i class="rk-c">,</i> `); return h ? `<span class="rk-l">${h}</span>` : ""; };
      const all = ["kospi", "kosdaq", "ixic", "spx"].filter((k) => N[k]);
      const down = all.filter((k) => N[k].state === "down");
      const dname = (k) => NM[k];
            const dk = down;
      const bt = F.bt?.m?.[down[0] || "kospi"], tb = (st) => bt?.table?.find((t) => t.state === st);
      const tip = tb("down") && tb("up") ? `지난 ${new Date().getFullYear() - +bt.from.slice(0, 4)}년 ${dname(down[0] || "kospi")}: 이 경보가 켜진 날 뒤 20거래일 안에 -7% 넘게 빠진 경우 ${tb("down").dd7}% (20일선 위일 땐 ${tb("up").dd7}%) · 일봉 종가 기준 참고용 통계` : "20일선 대비 거리 · 일봉 종가 기준 · 참고용";
      // 12-08 사용자: 원칙 문구 '하락 구간' → '이평선 역배열 구간', '(시드의 1/5)' 뺌. 미장(나스닥·S&P)은 원칙 없이 '20일선 이탈 주의'만
      const ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 20h20L12 3Zm0 6v5m0 3v.5"/></svg>`;
      const kr = dk.filter((k) => k === "kospi" || k === "kosdaq"), us = dk.filter((k) => k === "ixic" || k === "spx");
      const alert = (kr.length ? `<b class="rk-h">${ICON}${kr.map(dname).join("·")} 20일선 이탈</b><span class="rk-l rk-p">⭐돈산 원칙: 이평선 역배열 구간 소극 매매 + 비중 조절</span>` : "")
        + (us.length ? `<b class="rk-h">${ICON}${us.map(dname).join("·")} 20일선 이탈 주의</b>` : "");
      return `<span class="rk${dk.length ? " rk-on" : ""}" title="${esc(tip)}">${line(["kospi", "kosdaq"])}${line(["ixic", "spx"])}${alert}</span>`;
    })();
    // 시장 체력(마켓 브레드스, 이름은 12-27 사용자 "시장 체력 (20일선 위 종목 비율) 이렇게", 앞서 12-27 사용자 "시장 폭은 와닿지 않네", 12-26 사용자 "전체 종목이 20일선 위에 있는 게 몇 개인지"): 시장 필터 바로 아래 줄. 종가 기준 하루 한 번(tools/breadth.mjs), 절반 아래면 시장 필터의 20일선 아래와 같은 빨강
    const wide = (() => {
      const B = window.MARKET_DATA?.breadth;
      if (B?.kospi?.p == null || B?.kosdaq?.p == null) return "";
      const it = (k, nm) => { const b = B[k], c = Math.round(b.chg ?? 0); return `<span class="rk-i${b.p < 50 ? " neg" : ""}" title="${nm} 보통주 ${b.n.toLocaleString()}종목 중 ${b.up.toLocaleString()}종목이 20일선 위${b.chg != null ? ` · 전 거래일보다 ${b.chg > 0 ? "+" : ""}${b.chg}%p` : ""}">${nm} <b>${Math.round(b.p)}%</b>${c ? `<small class="rk-d">${c > 0 ? "▲" : "▼"}${Math.abs(c)}</small>` : ""}<small class="rk-d rk-n">${b.up.toLocaleString()}개</small></span>`; };
      return `<span class="rk">${it("kospi", "코스피")}${it("kosdaq", "코스닥")}<small class="rk-dt">${fmtD(B.d)} ${B.nx ? "넥장 " : ""}종가, 전일 대비</small></span>`;
    })();
    let money = "";
    if (mo || dir.length || mood || fng || risk || wide) {
      const tag = ""; // 날짜는 '돈의 흐름' 제목 오른쪽에 한 번만 (2026-12-06 사용자)
      const hdDay = mDay || ds;
      const row = (k, name, body) => `<div class="mx-row mx-${k}"><span class="mx-k">${name}</span><span class="mx-v">${body}</span></div>`;
      const rx = (v) => v ? `<small class="mx-r${v >= MONEY_RICH ? " rich" : v <= MONEY_DRY ? " dry" : ""}">평소 ${v.toFixed(1)}배</small>` : "";
      // 돈의 양: 코스피·코스닥 줄마다 오른쪽 끝에 각자 많음/보통/적음 (12-06 사용자: 하나만 왼쪽에 있으니 어느 쪽 건지 헷갈림)
      const lvOf = (v) => v ? (v >= MONEY_RICH ? "rich" : v <= MONEY_DRY ? "dry" : "mid") : null;
      const mkLn = (nm, amt, r) => { const lv = lvOf(r); return `<span class="mx-ln"><span class="mx-t">${nm} <b class="mx-n">${fmtMoney(amt)}</b> ${rx(r)}</span>${lv ? `<b class="mx-lv ${lv}" title="${nm} 거래대금이 최근 60거래일 평균의 ${r.toFixed(2)}배 (1.2배↑ 많음, 0.8배↓ 적음)">${LV[lv]}</b>` : ""}</span>`; };
      const qty = mo ? `<span class="mx-mk2" title="전 종목 거래대금 (ETF·ETN·스팩 제외, KRX 정규장) · 평소 = 최근 60거래일 평균">${mkLn("코스피", mo.kospi, mo.rKospi)}${mkLn("코스닥", mo.kosdaq, mo.rKosdaq)}${mo.n5k != null ? `<span class="mx-ln"><span class="mx-t mx-n5">5000억↑ 종목 ${mo.n5k}개</span></span>` : ""}</span>`
        : `<span class="mx-e">${after && mDay === kDay && kMin < 16 * 60 + 30 ? "장 마감 뒤(16:30쯤) 채워져요" : "거래대금 기록 준비 중"}</span>`;
      const way = dir.length ? dir.map((r) => `<span class="mx-th"><span class="br-tm" style="--c:${sectorColor(r.theme)}"><i></i>${esc(r.theme)}</span>${r.rep ? `<span class="mx-to"><span class="mx-ar">→</span>${stockA({ name: r.rep.name }, "br-stk")}</span>` : ""}</span>`).join("")
        : `<span class="mx-e">${after ? "장 마감 기록이 올라오면 채워져요" : "기록 없음"}</span>`;
      const fLv = fng && typeof fng.score === "number" ? (fng.score < 25 ? "xf" : fng.score < 45 ? "f" : fng.score <= 55 ? "n" : fng.score <= 75 ? "g" : "xg") : null;
      const fTxt = fLv ? `<a class="mx-fng" data-lv="${fLv}" href="https://edition.cnn.com/markets/fear-and-greed" target="_blank" rel="noopener" title="CNN 공포·탐욕 지수 (미국 증시 심리, 새 창)">공포탐욕 <b>${fng.score}</b> ${{ xf: "극단적 공포", f: "공포", n: "중립", g: "탐욕", xg: "극단적 탐욕" }[fLv]}</a>` : "";
      const krF = `<a class="mx-fng" href="https://feargreed.co.kr/" target="_blank" rel="noopener" data-goatcounter-click="out-kr-fng" title="한국 공포·탐욕 지수 (feargreed.co.kr, 새 창)">한국 공포탐욕 ↗</a>`;
      const feel = (mood ? `<span class="mx-nr${mood.auto ? " auto" : ""}">${mood.url ? `<a href="${safeUrl(mood.url)}" target="_blank" rel="noopener noreferrer">${esc(mood.text)}</a>` : esc(mood.text)}${mood.auto ? `<small class="mx-au" title="텔레 채널에 나간 시장 소식 제목으로 자동으로 채운 초안이에요">자동</small>` : ""}</span>` : "") + (fTxt ? fTxt.replace("공포탐욕 <b>", "미국 공포탐욕 <b>") : "") + krF;
      money = `<div class="mx">${sec("mxs", "돈의 흐름", `<div class="mx-rows${mxMore ? " fx" : ""}" aria-label="돈의 양·방향·심리">${risk ? row(risk.includes("rk-on") ? "rf on" : "rf", "시장 필터 <small class=\"rk-k\">20일선 대비</small>", risk) : ""}${wide ? row(risk.includes("rk-on") ? "rf mx-wd on" : "rf mx-wd", "시장 체력 <small class=\"rk-k\">(20일선 위<br>종목 비율)</small>", wide) : ""}${row("q", `돈의 양${tag}`, qty)}${row("w", `돈의 방향${tag}`, way)}${feel ? row("f", "돈의 심리", feel) : ""}</div>${moreBtn("mx", mxMore, "자세히")}`, hdDay !== ds ? `<span class="mx-hd">${fmtD(hdDay)}</span>` : "")}</div>`; // 같은 날이면 위 '시황 디테일' 날짜와 겹쳐서 뺌 (2026-12-06 사용자), 장전(전일 기준)일 때만 표시
    }
    let h = `<div class="br-head"><button class="br-toggle" data-btoggle aria-expanded="${briefOpen}" aria-controls="briefBody"><svg class="br-ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M10 2.5h4"/></svg><h2>시황 디테일</h2><span class="br-date">${ds < todayStr ? "지난 거래일 " : ""}${x.getMonth() + 1}.${x.getDate()}(${DOW[x.getDay()]})${after && L ? `<span class="br-dx"> 장 마감 반영</span>` : ""}</span>${mo?.lv ? `<span class="br-mq ${mo.lv}" title="${after ? "오늘" : "전일"} 돈의 양">${after ? "" : "전일 "}돈 ${LV[mo.lv]}</span>` : ""}<span class="br-chev"><span class="br-hint">${briefOpen ? "접기" : "펼치기"}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></span></button>
      <span class="br-seg" role="group" aria-label="개장전·개장후 보기"><button data-bmode="before" aria-pressed="${!after}">개장전</button><button data-bmode="after" aria-pressed="${after}">개장후</button></span></div><div class="br-body" id="briefBody">${money}<div class="br-grid${after ? " after" : ""}">`;
    h += cols.map((c) => `<div class="br-col">${c.map((k) => parts[k]).join("")}</div>`).join("");
    h += `</div><p class="br-note">라벨은 제목·이전 기사·주가 반응으로 자동으로 붙인 참고용 표시이며, 투자 권유가 아닙니다.</p></div>`;
    { const fl = $("flow"); if (fl && box.contains(fl)) box.after(fl); } // 다시 그리기 전에 종목압축 칸을 밖으로 빼 둠 (안 그러면 같이 지워짐)
    box.innerHTML = h;
    box.classList.toggle("open", briefOpen);
    box.classList.toggle("after", after); // 장후엔 아래 '전일 미장' 특징 종목을 접음(styles.css)
    box.hidden = false;
    placeFlow();
  }
  // 1초 종목압축 자리 (2026-12-05 사용자): 장중·프리마켓엔 1분시황 탭 맨 위, 장 마감 뒤엔 1분 요약 안 '다가오는 일정' 바로 위
  // 주도테마 탭 '오늘의 한마디' 아래 사본: 같은 날짜일 때만, 늘 펼친 채로 (접기 버튼 없음)
  window.syncFlowCopy = () => {
    const c = document.getElementById("flowCopy"), f = $("flow");
    if (!c) return;
    if (!f || f.hidden || !f.dataset.date || f.dataset.date !== c.dataset.day) { c.hidden = true; c.innerHTML = ""; return; }
    c.innerHTML = f.innerHTML.replace(/<button class="fl-head" data-ftoggle[^>]*>/, '<div class="fl-head">').replace(/<svg class="fl-chev"[^]*?<\/svg><\/button>/, "</div>").replace(/<button[^>]*data-flmore[^]*?<\/button>/, "");
    c.hidden = false;
  };
  function placeFlow() {
    window.syncFlowCopy();
    // 개장후: '주도테마·주도주' 바로 아래 / 개장전: '다가오는 일정' 바로 위 (2026-12-06 사용자)
    const f = $("flow"), b = $("brief");
    if (!f || !b) return;
    const lead = b.querySelector(".br-grid.after .br-lead"), ev = b.querySelector(".br-ev");
    if (f.classList.contains("live") || (!lead && !ev)) { if (f.parentElement !== b.parentElement) b.after(f); f.classList.remove("in-brief"); return; }
    if (lead) { if (lead.nextElementSibling !== f) lead.after(f); }
    else if (f.nextElementSibling !== ev) ev.before(f);
    f.classList.add("in-brief");
  }
  $("brief").addEventListener("click", (e) => {
    if (e.target.closest("[data-btoggle]")) return; // 1분요약 탭에선 접지 않음
    const m = e.target.closest("[data-bmode]");
    if (m) { briefMode = m.dataset.bmode; renderBrief(); return; }
    const fd = e.target.closest("[data-fold]");
    if (fd) { if (fd.dataset.fold === "mx") mxMore = !mxMore; else rxMore = !rxMore; renderBrief(); return; }
    const b = e.target.closest("[data-brief]");
    if (!b) return;
    hashOn = true;
    setTab(b.dataset.brief, { day: b.dataset.day, top: true });
  });
  renderBrief();

  // ── 장중 '지금 돈 몰리는 테마' (키움 거래대금 상위 60, 노트북이 평일 장중 5분마다 movers-data/intraday/latest.json 에 올림) ──
  //    테마 = 사람 정정(SECTOR_FIX) > 최근 30일 장 마감 기록(leaders.js) > 과거 전체 표(themes-hist.js) > 기본 업종 사전(sectormap.js) > 뉴스 자동(themes-auto) > 이름 단서 → 없으면 '미분류'
  //    순위 = 테마 종목 거래대금 합(돈 기준). '최근 30분'으로 바꾸면 30분 동안 새로 들어온 거래대금 순
  const FLOW_API = "https://api.github.com/repos/donsan-4/stock-calendar/contents/intraday/latest.json?ref=movers-data";
  const FLOW_RAW = "https://raw.githubusercontent.com/donsan-4/stock-calendar/movers-data/intraday/latest.json";
  const FLOW_TOP = 5, FLOW_WIN = 30;
  let flowMore = false; // flowMore = 고가 %·안내문 펼침(12-23 압축)
  const flMoreBtn = () => `<button type="button" class="fl-more" data-flmore aria-expanded="${flowMore}">${flowMore ? "접기" : "자세히"}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>`;
  // 테마 우선순위(12-08 사용자 "업종 말고 시장의 테마대로", "그래 이대로하자"):
  //  사람 정정 > 오늘 특징주 뉴스 테마 > 최근 30일 장마감 기록 > 과거 테마 표(5년) > 뉴스 자동(미분류) > 업종 표(예비) > 이름 단서
  const flowMap = (() => { // 장마감 기록·과거 표 (업종 표·사람 정정은 따로)
    const m = new Map();
    for (const [n, v] of Object.entries(window.THEME_HIST || {})) m.set(n, Array.isArray(v) ? v[0] : v);
    const since = ymd(addDays(parse(todayStr), -30));
    for (const d of leaderDates.filter((x) => x >= since)) { // 오래된 날 → 최근 날 순으로 덮어씀
      const D = LEADERS[d];
      for (const t of D.themes || []) for (const s of t.stocks || []) if (s?.name) m.set(s.name, t.name);
      for (const t of D.sectors || []) for (const s of t.stocks || []) if (s?.name) m.set(s.name, t.name);
    }
    return m;
  })();
  const secMap = new Map();
  for (const [sec, names] of Object.entries(window.SECTOR_MAP || {})) for (const n of names) if (!secMap.has(n)) secMap.set(n, sec);
  // 오늘 특징주 뉴스 테마(tools/radarnews.mjs → intraday/radar-news-날짜.json, 장중 3분마다). '사이버 공격 충격 털고'처럼 피해·악재 제목은 테마로 안 씀
  let RD_NEWS = {}, rdNewsTxt = "";
  const NEWS_NEG = /공격|피해|유출|침해|털고|악재|우려/;
  const newsTheme = (nm) => { const x = RD_NEWS[nm]; return x?.th && (/특징주/.test(x.title || "") || x.hub || (x.ai && x.fit >= 2)) && !NEWS_NEG.test(x.title) ? x.th : null; }; // '왜 오르나'를 말하는 [특징주] 제목만(+12-14 'OO 관련주' 오늘 재료)
  // '반도체 관련주'·'반도체'처럼 같은 테마가 둘로 갈리지 않게 '관련주'·'테마' 꼬리는 떼고 묶음
  // 날마다 이름이 조금씩 다른 같은 테마(양자암호/보안·양자·보안·정보 보안/양자컴 등)는 하나로 묶고, 가장 최근 장마감 기록의 이름을 씀 (첫 방문 점검 B, 2026-12-05)
  const THEME_SAME = [/양자|보안/, /초전도/, /로봇/, /2차전지|이차전지/, /원전|원자력|SMR/i, /핵융합/];
  const themeCanon = (() => {
    const c = new Map();
    for (const d of leaderDates) { const D = LEADERS[d]; for (const t of [...(D.themes || []), ...(D.sectors || [])]) { const i = THEME_SAME.findIndex((re) => re.test(t.name || "")); if (i >= 0) c.set(i, t.name.replace(/\s*(관련주|테마|관련)$/, "").trim()); } }
    return c;
  })();
  // 표·장마감 기록 어디에도 없는 종목은 회사 이름 단서로 대략 분류(사람이 정한 표·기록이 늘 먼저, 12-07 사용자 "대원전선은 너도 알 수 있지 않냐")
  const NAME_THEME = [[/전선/, "전선/전력설비"], [/광통신/, "광통신"], [/로봇|로보틱스/, "로봇"], [/시큐|보안|양자/, "보안"], [/반도체/, "반도체"],
    [/바이오|제약|헬스케어|파마/, "바이오"], [/증권|금융지주|은행|캐피탈/, "증권·금융"], [/엔터|미디어/, "엔터·미디어"], [/게임/, "인터넷·게임"],
    [/에어로스페이스|항공우주|위성/, "우주항공"], [/화장품|코스메|뷰티|콜마/, "화장품·소비재"], [/건설/, "건설"], [/조선/, "조선"], [/지주$/, "지주·대형"]];
  // 12-09 사용자 "왜케 텀이 기냐"(12:15에 12:10): raw 브랜치 주소(…/movers-data/…)는 GitHub가 5분 단위로 묵혀 줌(?t= 붙여도 그대로, 12-09 확인)
  //  → 1분에 한 번 movers-data 최신 커밋 번호(sha)만 API로 받고(40자, 모든 파일 공용, 8초만 재사용 — 25초였을 땐 레이더가 :20초에 받은 번호를 :32초 갱신이 다시 써서 1분 늦음) 파일은 raw/<sha>/… 고정 주소로 받음 = 올라오자마자 최신
  //  API 한도(IP당 시간 60번)에 걸리면 풀릴 때까지 예전처럼 브랜치 raw
  const MD_RAW = "https://raw.githubusercontent.com/donsan-4/stock-calendar/movers-data/";
  // 12-09 중계 서버: 받는 순서는 relay.js(중계 서버 → GitHub API → 브랜치 raw). relay.js 가 안 불렸을 때만 아래 예전 방식
  if (!window.dsMovers) {
    let SHA = null, SHA_AT = 0, SHA_P = null, shaOff = 0;
    window.dsMoversSha = () => {
      if (SHA && Date.now() - SHA_AT < 8000) return Promise.resolve(SHA);
      if (Date.now() < shaOff) return Promise.resolve(null);
      return SHA_P || (SHA_P = fetch("https://api.github.com/repos/donsan-4/stock-calendar/commits/movers-data", { headers: { Accept: "application/vnd.github.sha" }, cache: "no-cache" })
        .then((r) => { if (r.status === 403 || r.status === 429) shaOff = (+r.headers.get("x-ratelimit-reset") || 0) * 1000 || Date.now() + 600000; return r.ok ? r.text() : null; })
        .then((t) => { t = (t || "").trim(); if (/^[0-9a-f]{40}$/.test(t)) { SHA = t; SHA_AT = Date.now(); return t; } return null; })
        .catch(() => null).finally(() => { SHA_P = null; }));
    };
    // movers-data 파일 받기(경로는 movers-data 안 경로): 최신 sha 고정 주소 → 안 되면 브랜치 raw
    window.dsMovers = (path, asText) => window.dsMoversSha().then((s) => (s ? fetch(`https://raw.githubusercontent.com/donsan-4/stock-calendar/${s}/${path}`) : Promise.reject(0)))
      .then((r) => (r.ok ? r : Promise.reject(r.status)))
      .catch(() => fetch(`${MD_RAW}${path}?t=${Math.floor(Date.now() / 60000)}`, { cache: "no-cache" }).then((r) => (r.ok ? r : Promise.reject(r.status))))
      .then((r) => (asText ? r.text() : r.json()));
  }
  // 뉴스 [특징주] 제목으로 찾은 자동 테마(tools/autotheme.mjs, movers-data themes-auto.json) — 표·기록 다음, 이름 단서 앞
  let AUTO_TH = {}, autoTxt = "";
  // 12-08 사용자 "조회순위는 계속 변하잖아, 라벨링은 머지 없이": 수집이 미분류를 매분 찾아 넣으니 화면도 조회순위 받을 때마다 다시 읽음(바뀐 때만 다시 그림)
  const loadAuto = () => window.dsMovers("themes-auto.json", true).then((t) => { if (!t || t === autoTxt) return; const j = JSON.parse(t); if (j && typeof j === "object") { autoTxt = t; AUTO_TH = j; window.AUTO_TH = j; if (FLOW) renderFlow(); renderViewRank(); } }).catch(() => {});
  const loadRdNews = () => window.dsMovers(`intraday/radar-news-${krLast(todayStr)}.json`, true).then((t) => { if (!t || t === rdNewsTxt) return; const j = JSON.parse(t); if (j && typeof j === "object") { rdNewsTxt = t; RD_NEWS = j; if (FLOW) renderFlow(); renderViewRank(); } }).catch(() => {});
  loadAuto(); loadRdNews();
  window.addEventListener("rd-th", () => renderViewRank()); // 레이더가 오늘 돈 흐름으로 굳힌 테마(radar-live.js)
  const nameTheme = (nm) => (NAME_THEME.find(([re]) => re.test(nm)) || [])[1] || null;
  const flowTheme = (nm) => {
    // 사람 고정표(SECTOR_FIX) > 사람이 머지 없이 넣은 테마(themes-auto.json fix:true, 12-08 사용자 "라벨링은 머지 없이") — 레이더(radar.js cands)와 같은 순서
    //  (12-14 사용자 "미래에셋벤처투자도 창투사": 12-10 themes-auto 우주항공 정정이 SECTOR_FIX 창투사를 덮었던 일)
    const b = nm.replace(/\d?우[B-C]?$/, ""), fx = window.SECTOR_FIX || {};
    const td = RD_NEWS[nm]; // 12-15: 인포스탁 오전장 특징주(is:1) 테마가 사람 고정표 종목 빼고 맨 먼저. 12-14: 오늘 자기 기사가 핵심 재료(Claude fit 3)면 사람 고정표보다 먼저(레이더 radar.js cands와 같은 규칙)
    // 12-14 사용자 "시장 상황에 맞춰서": Claude가 오늘 돈·재료로 묶은 그날 테마(레이더 radar-group)가 맨 먼저 — 레이더와 같은 순서
    let grp = (window.RADAR_GROUP?.groups || []).find((g) => g.stocks?.includes(nm) || g.stocks?.includes(b));
    // 12-29 제논 보안, SK이터닉스 전력: 사람 고정표가 있으면 자기 기사 테마가 그날 묶음과 같을 때만 묶음을 따름(radar.js cands0와 같은 규칙)
    const fx0 = fx[nm] || fx[b], cn = (x) => (x && window.Radar?.canon(x)) || x || "", own = td?.title ? cn(td.th) : "";
    if (grp && fx0) { const f = cn(fx0), g = cn(grp.name); if (own !== g && !f.includes(g) && !g.includes(f) && (own || window.RADAR_GROUP.groups.some((x) => cn(x.name) === f))) grp = null; }
    // 12-21 그날 사용자가 직접 정한 테마(data/sectormap.js SECTOR_TODAY)가 맨 먼저 — 레이더(radar.js cands0)와 같게(사용자 "인터엑스 신규주자나")
    const kstDay = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), sdy = (window.SECTOR_TODAY || {})[krLast(kstDay)] || {}; // 휴장일, 주말엔 직전 거래일 지정
    // 12-23 엠디에스코리아가 상장 첫날 조회순위에 미분류로 뜸 → 일정(data/events.js)에 오늘 '종목명 신규 상장'이 있으면 신규상장
    const ipo = (window.EVENTS || []).some((e) => e.cat === "ipo" && e.date === kstDay && e.title.startsWith(`${nm} 신규 상장`)) && "신규상장";
    let t = sdy[nm] || sdy[b] || ipo || (window.SECTOR_WITH?.[nm] && window.RD_TH?.[nm]) || (td?.is && td.th && !fx[nm] && !fx[b] && td.th) || grp?.name || (td?.ai && td.fit >= 3 && td.th && !td.via && !td.hub && (td.title || "").includes(b || nm) && !NEWS_NEG.test(td.title || "") && td.th) || fx[nm] || fx[b] || (AUTO_TH[nm]?.fix && AUTO_TH[nm].th) || window.RD_TH?.[nm] || newsTheme(nm) || newsTheme(b) || flowMap.get(nm) || flowMap.get(b) || AUTO_TH[nm]?.th || secMap.get(nm) || secMap.get(b) || nameTheme(nm);
    if (!t) return null;
    if (/^신규상장/.test(t)) t = "신규주"; // 이름은 12-28 사용자 "상장을 바로한건아니니까 신규주". 오늘 상장한 종목도 며칠 된 신규주와 한 묶음(12-23 사용자 "다 신규상장주로 묶어버려")
    t = t.replace(/\s*(관련주|테마|관련)$/, "").trim();
    if (/^(태양광|풍력|신재생)/.test(t)) return "태양광/신재생"; // 12-29 사용자 "태양광/신재생 으로 다 묶어"
    const i = THEME_SAME.findIndex((re) => re.test(t));
    return i >= 0 && themeCanon.has(i) ? themeCanon.get(i) : t;
  };
  function flowThemes(j) {
    const snaps = j.snaps || [], cur = snaps[snaps.length - 1];
    if (!cur) return null;
    const toMin = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
    const nowM = toMin(cur.t);
    const past = snaps.filter((s) => toMin(s.t) <= nowM - FLOW_WIN + 2).pop() || null; // 30분 전(없으면 null)
    const pm = past ? new Map(past.s.map((r) => [r[0], r[3]])) : null;
    const pmMin = past ? Math.min(...past.s.map((r) => r[3])) : 0;
    const groups = new Map(), other = [];
    // 거래대금 상위 60 + 등락률 상위(30억↑) 종목을 함께 테마로 묶음 → 대형주에 안 걸리는 새 테마도 잡힘
    const pool = [...cur.s], seen = new Set(cur.s.map((r) => r[0]));
    for (const r of cur.up || []) if (!seen.has(r[0])) { seen.add(r[0]); pool.push(r); }
    for (const [code, name, rate, amt, high] of pool) {
      // 30분 전 목록에 없던 종목은 그때 60위 대금 이하였으니, 그 값을 빼서 '적게' 잡음
      const inflow = pm ? Math.max(0, amt - (pm.has(code) ? pm.get(code) : Math.min(pmMin, amt))) : null;
      const st = { code, name, rate, amt, inflow, high: high ?? null };
      const th = flowTheme(name);
      if (!th) { other.push(st); continue; }
      if (!groups.has(th)) groups.set(th, { name: th, sum: 0, inflow: 0, stocks: [] });
      const g = groups.get(th); g.sum += amt; g.inflow += inflow || 0; g.stocks.push(st);
    }
    const mk = (r) => ({ code: r[0], name: r[1], rate: r[2], amt: r[3] });
    return { t: cur.t, past: past?.t || null, groups: [...groups.values()], other, up: (cur.up || []).map(mk), dn: (cur.dn || []).map(mk), view: (cur.view || []).map(mk) };
  }
  let flowOpen = null; // null = 펼친 채 시작(12-07 10:23 사용자 "1초종목압축 펼쳐놓자"), 누르면 접힘
  // 조건식(사용자 기준 2026-12-03 고정): 고가 등락률 +15%↑ & 거래대금 1,500억↑ (장중), 15:20부터는 종가 기준 2,000억↑
  //   기준은 시각 따라 안 바뀜 → 매일 같은 잣대로 '강한 종목'을 봄. 종목만 5분마다 갱신
  const FLOW_RATE = 15;
  const flowAmtMin = (t) => (+t.replace(":", "") >= 1520 ? 2000 : 1500);
  function renderFlow() {
    const box = $("flow");
    const kst = new Date(Date.now() + 9 * 3600e3), kDay = kst.toISOString().slice(0, 10);
    if (!FLOW || !FLOW.date) { box.hidden = true; box.dataset.date = ""; window.syncFlowCopy?.(); return; }
    box.dataset.date = FLOW.date;
    // 오늘 데이터가 아직 없으면(장 시작 전·주말) 칸은 두고 직전 거래일 장마감분을 보여 줌 (사용자 요청 2026-12-04)
    const prev = FLOW.date !== kDay;
    // 단, 오늘 08:00~08:55 NXT 프리마켓 순위가 있으면 그걸 먼저 (KRX 정규장 값과 섞지 않고 따로 표시, 2026-12-05 사용자 요청)
    // 12-07 사용자: 프리마켓 순위는 맨 위 거래대금 TOP10 줄과 겹침 → 순위는 TOP10 줄로 보내고, 여기선 직전 거래일 조건식 종목만 (renderPre 안 씀)
    const F = flowThemes(FLOW);
    if (!F) { box.hidden = true; return; }
    const off = KR_OFF.has(kDay), offFile = KR_OFF.has(FLOW.date), fDay = krLast(FLOW.date); // 휴장일 날짜로 쌓인 파일 = 직전 거래일 값
    const FLOW_AMT = offFile ? 2000 : flowAmtMin(F.t);
    const ok = (amt, rate, high, min = FLOW_AMT) => amt >= min && (high ?? rate) >= FLOW_RATE;
    // 12:00~15:20: 12시(그 전 마지막 수집) 때 조건을 넘은 종목으로 고정, 대금·등락률만 갱신 (사용자 결정 2026-12-03)
    // 2026-12-03만 12:30 기준: 12:00 수집엔 고가가 아직 없어서 (사용자 요청)
    const FIX_T = FLOW.date === "2026-12-03" ? "12:30" : "12:00";
    const fixed = F.t >= FIX_T && FLOW_AMT < 2000 ? (FLOW.snaps || []).filter((x) => x.t <= FIX_T).pop() : null;
    const fixedSet = fixed ? new Set(fixed.s.filter((r) => ok(r[3], r[2], r[4])).map((r) => r[0])) : null;
    // 15:20 이후(종가 2,000억): 오전(12시 이전 1,500억+15%)에도 조건을 채운 종목은 초록 형광펜 (사용자 요청 2026-12-03)
    const amSnap = FLOW_AMT >= 2000 && !offFile ? (FLOW.snaps || []).filter((x) => x.t <= FIX_T).pop() : null;
    const amSet = amSnap ? new Set(amSnap.s.filter((r) => ok(r[3], r[2], r[4], 1500)).map((r) => r[0])) : null;
    const pass = (st) => (fixedSet ? fixedSet.has(st.code) : ok(st.amt, st.rate, st.high));
    const groups = F.groups.map((g) => ({ name: g.name, stocks: g.stocks.filter(pass) })).filter((g) => g.stocks.length);
    const etc = F.other.filter(pass);
    if (etc.length) groups.push({ name: "미분류", stocks: etc, etc: true });
    groups.forEach((g) => { g.stocks.sort((a, b) => b.amt - a.amt); g.sum = g.stocks.reduce((t, x) => t + x.amt, 0); });
    groups.sort((a, b) => !!a.etc - !!b.etc || b.sum - a.sum);
    const n = groups.reduce((t, g) => t + g.stocks.length, 0);
    const money = (v) => v >= 10000 ? `${+(v / 10000).toFixed(1)}조` : `${Math.round(v).toLocaleString()}억`;
    const rt = (r) => `<span class="fl-r${r < 0 ? " neg" : ""}">${isUL(r) ? "상한가" : `${r > 0 ? "+" : ""}${r.toFixed(1)}%`}</span>`;
    const closed = prev || off || +F.t.replace(":", "") >= 1530;
    // 데이터 끊김 표시 (첫 방문 점검 2026-12-05): 장중인데 15분 넘게 새 자료가 없으면 '멈춤', 평일 9:20 이후에도 오늘 자료가 없으면 '지연'
    const nowM = kst.getUTCHours() * 60 + kst.getUTCMinutes(), lastM = +F.t.slice(0, 2) * 60 + +F.t.slice(3, 5);
    const stale = !closed && Math.min(nowM, 930) - lastM >= 15;
    const late = prev && !off && kst.getUTCDay() % 6 !== 0 && nowM >= 560;
    const staleNote = stale ? `${F.t} 이후 새 자료가 안 들어오고 있어요. 지금 시세와 다를 수 있어요.` : late ? "오늘 장중 자료가 아직 안 들어왔어요. 휴장일이면 정상이에요." : "";
    const rows = groups.map((g) => `<li><span class="fl-tm${g.etc ? " etc" : ""}">${esc(g.name)}</span><span class="fl-ss">${g.stocks.map((x) => `<span class="fl-s${amSet?.has(x.code) ? " am" : ""}">${stockA(x, "fl-stk")}${rt(x.rate)}<span class="fl-h">${x.high != null && x.high - x.rate >= 1 ? `고가 ${isUL(x.high) ? "상한가" : `+${x.high.toFixed(1)}%`}` : ""}</span><span class="fl-a">${money(x.amt)}</span></span>`).join("")}</span></li>`).join("");
    const amN = amSet ? groups.reduce((t, g) => t + g.stocks.filter((x) => amSet.has(x.code)).length, 0) : 0;
    const nt = groups.filter((g) => !g.etc).length;
    const peek = n ? `${n}종목${nt ? ` ${nt}테마` : ""}` : "아직 없음";
    const fo = flowOpen ?? true; // 펼친 채 시작(12-07 사용자)
    box.classList.toggle("live", !closed); // 장중엔 1분요약 탭 맨 위로
    box.innerHTML = `<button class="fl-head" data-ftoggle aria-expanded="${fo}"><svg class="fl-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l-6 7.5V19l-4 1.5v-8z"/></svg>`
      + `<h2>1초 종목압축</h2><span class="fl-st${closed ? "" : " on"}">${off ? "휴장" : closed ? "마감" : "장중"}</span>${closed || stale ? "" : `<span class="fl-live" title="장중 실시간 갱신 중"><i></i></span>`}<span class="fl-time">${fDay !== kDay ? `${+fDay.slice(5, 7)}.${+fDay.slice(8)}(${DOW[new Date(fDay + "T00:00:00").getDay()]}) ` : ""}${offFile ? "" : F.t}</span>${stale || late ? `<span class="fl-stale" title="${staleNote}">${stale ? "멈춤" : "지연"}</span>` : ""}`
      + `<span class="fl-peek">${peek}</span>`
      + `<svg class="fl-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>`
      + `<button class="fl-fold" data-ftoggle aria-expanded="${fo}"><span class="fl-fold-p">${peek}<small class="fl-fold-c">${FLOW_AMT >= 2000 ? "종가" : "12시 전"} ${FLOW_AMT.toLocaleString()}억↑ + 고가 ${FLOW_RATE}%↑ 종목</small></span><span class="fl-fold-k">펼쳐 보기</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>`
      + `<div class="fl-body${flowMore ? " fx" : ""}"><p class="fl-cond"><span class="amt-hl">${FLOW_AMT >= 2000 ? `종가<span class="fl-cw"> 기준</span>` : "12시 이전"}<span class="fl-cw"> 거래대금</span> ${FLOW_AMT.toLocaleString()}억↑ + 고가 +${FLOW_RATE}%↑</span>${flMoreBtn()}</p>`
      + (staleNote ? `<p class="fl-warn">${staleNote}</p>` : "")
      + (n ? `<ol class="fl-list">${rows}</ol>` : `<p class="fl-empty">아직 조건을 넘은 종목이 없어요.</p>`)
      + `<p class="fl-note"><span>${off ? "오늘은 휴장이라 직전 거래일 종목이에요 · " : prev && !late ? "9시 장 시작 후 오늘 종목으로 바뀝니다 · " : ""}5분마다 갱신 · 대금은 KRX+NXT 통합(장 끝난 뒤엔 NXT 애프터마켓 포함) · 참고용이며 투자 권유가 아닙니다</span><span class="fl-motto">“잡주 매매하지 맙시다”</span></p>${amN ? `<p class="fl-am-row"><span class="fl-am-key"><i></i>12시 이전 1,500억+15% 종목</span></p>` : ""}</div>`;
    box.classList.toggle("open", fo);
    box.hidden = false;
    placeFlow();
  }
  // 두 수집 파일 합치기: 같은 날이면 시각별로 섞되 a(우선) 수집 4분 안쪽의 b 것은 뺌. 날짜가 다르면 최근 날 것만
  function mergeFlow(a, b) {
    if (!a?.date) return b?.date ? b : null;
    if (!b?.date || b.date < a.date) return a;
    if (b.date > a.date) return b;
    const toMin = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
    const km = (a.snaps || []).map((x) => toMin(x.t));
    const extra = (b.snaps || []).filter((x) => !km.some((m) => Math.abs(m - toMin(x.t)) < 4));
    return { ...a, snaps: [...(a.snaps || []), ...extra].sort((x, y) => x.t.localeCompare(y.t)) };
  }
  // GitHub API(1분 단위 최신)는 IP당 시간 60번 한도 → 지금 화면에 꼭 필요한 파일만 API, 나머지는 raw(최대 5분 늦음) (12-08 사용자 "08:27인데 08:22")
  //  12-08 점검: 한도에 걸리면(403·429) 풀릴 때까지 API는 건너뛰고 바로 raw(실패 요청을 매분 두 번씩 보내던 것)
  //  12-09: 파일마다 API로 받던 것(분당 2~3번 → 30분이면 한도) → 최신 sha 한 번 + raw 고정 주소(window.dsMovers). api·viaApi 인자는 예전 호출 모양 유지용
  const flowGet = (api, raw) => window.dsMovers(raw.slice(MD_RAW.length)).catch(() => null);
  // NXT 프리마켓(08:00~08:50): 넥스트레이드 거래대금 상위 10(12-07 사용자) — 테마로 묶어 보여 주기만, 조건식(1,500억+15%)은 안 씀
  let PRE = null;
  const PRE_TOP = 10;
  function renderPre(box) {
    const cur = PRE.snaps[PRE.snaps.length - 1];
    const rows = (cur.s || []).slice(0, PRE_TOP).map(([code, name, rate, amt]) => ({ code, name, rate, amt }));
    const groups = new Map();
    for (const x of rows) { const th = flowTheme(x.name) || "미분류"; if (!groups.has(th)) groups.set(th, []); groups.get(th).push(x); }
    const list = [...groups.entries()].map(([name, stocks]) => ({ name, stocks, etc: name === "미분류", sum: stocks.reduce((t, x) => t + x.amt, 0) }))
      .sort((a, b) => a.etc - b.etc || b.sum - a.sum);
    const money = (v) => v >= 10000 ? `${+(v / 10000).toFixed(1)}조` : `${Math.round(v).toLocaleString()}억`;
    const rt = (r) => `<span class="fl-r${r < 0 ? " neg" : ""}">${r > 0 ? "+" : ""}${r.toFixed(1)}%</span>`;
    const top = rows[0];
    const fo = flowOpen ?? true; // 펼친 채 시작(12-07 사용자)
    box.classList.add("live");
    box.dataset.date = "";
    box.innerHTML = `<button class="fl-head" data-ftoggle aria-expanded="${fo}"><svg class="fl-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l-6 7.5V19l-4 1.5v-8z"/></svg>`
      + `<h2>1초 종목압축</h2><span class="fl-st on">NXT 프리마켓</span><span class="fl-live" title="프리마켓 갱신 중"><i></i></span><span class="fl-time">${cur.t}</span>`
      + `<span class="fl-peek">${top ? `대금 1위 ${esc(top.name)}` : "아직 없음"}</span>`
      + `<svg class="fl-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>`
      + `<button class="fl-fold" data-ftoggle aria-expanded="${fo}"><span class="fl-fold-p">${top ? `대금 1위 ${esc(top.name)}` : "아직 없음"}</span><span class="fl-fold-k">펼쳐 보기</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>`
      + `<div class="fl-body${flowMore ? " fx" : ""}"><p class="fl-cond"><span class="amt-hl">넥스트레이드 08:00~ 거래대금 상위 ${PRE_TOP}</span>${flMoreBtn()}</p>`
      + `<ol class="fl-list">${list.map((g) => `<li><span class="fl-tm${g.etc ? " etc" : ""}">${esc(g.name)}</span><span class="fl-ss">${g.stocks.map((x) => `<span class="fl-s">${stockA(x, "fl-stk")}${rt(x.rate)}<span class="fl-h"></span><span class="fl-a">${money(x.amt)}</span></span>`).join("")}</span></li>`).join("")}</ol>`
      + `<p class="fl-note"><span>NXT 프리마켓 값이라 KRX 정규장 기준과 따로 봅니다 · 9시 장 시작 후 KRX 기준으로 바뀝니다 · 참고용이며 투자 권유가 아닙니다</span><span class="fl-motto">“잡주 매매하지 맙시다”</span></p></div>`;
    box.classList.toggle("open", fo);
    box.hidden = false;
    placeFlow();
  }
  // ── 실시간 조회순위(12-07 사용자): 주도테마 탭 맨 위에 조회 상위 1~20위를 테마 색 음영으로 → '지금 돈(관심)이 어디로' 한눈에
  //    자료 = 키움 실시간 조회순위(서버 1분, latest·kw-view·kw-pre) 우선, 키움이 5분 넘게 멈추면 한투 HTS 조회 상위(kis-latest·kis-view). ETF·ETN은 뺌
  //    테마 = 1초 종목압축과 같은 분류(최근 30일 장마감 기록 → 기본 업종표), 못 찾으면 회색 '미분류'
  //    색 = 이번 화면에서 종목 수 많은 테마부터 고정 팔레트 순서 (탭 안에서는 같은 테마 = 같은 색)
  const VR_ETF = /^(KODEX|TIGER|ACE|RISE|SOL|PLUS|HANARO|KIWOOM|KOSEF|ARIRANG|TIMEFOLIO|TIME|1Q|BNK|WON|KCGI|UNICORN|TRUSTON|FOCUS|VITA|HK|마이다스|에셋플러스|파워|히어로즈)\b|ETN|레버리지|인버스/;
  let VR_SRC = [null, null, null, null, null, null]; // [4]=비움, [5]=키움 장전(kw-pre, 07:30~08:59 노트북, 12-08 사용자 "키움을 써야지") // [한투, 키움] 원본 — 합친 FLOW는 같은 시각대 키움 스냅샷을 빼서, 조회순위는 두 파일에서 직접 고름
  let vrPick = null; // 범례 칩 누르면 그 테마만 진하게
  let vrNum = (() => { try { return +localStorage.getItem("sc:vrAmt") || 0; } catch (e) { return 0; } })(); // 오른쪽 숫자: 0 등락률, 1 거래대금(12-07 사용자), 2 주가(12-23 사용자 "주가를 모르네")
  // 조회순위 주가: 스냅샷의 vpx [코드, 현재가, 등락률]·vexp [코드, 예상 등락률, 예상가]에서 코드+등락률이 똑같은 값만 씀
  //  → 화면의 등락률과 시각·시장(KRX·NXT)이 어긋난 주가는 안 나옴. 짝이 없으면 '–'
  function viewPx(snaps) {
    const m = new Map();
    for (const sn of snaps) {
      for (const [code, p, rate] of sn.vpx || []) if (p > 0) m.set(`${code}|${rate}`, p);
      for (const [code, rate, p] of sn.vexp || []) if (p > 0) m.set(`${code}|${rate}`, p);
    }
    return (x) => (x.rate == null ? null : m.get(`${x.code}|${x.rate}`) ?? null);
  }
  // 장전(08:00~) NXT에서 오늘 거래된 종목 코드: 대금이 있거나 등락률이 한 번이라도 0이 아니었으면 거래된 것
  //  키움 순위엔 대금이 없어 대금은 한투 자료에서만 옴 → 한투가 멈춰도 키움 등락률이 움직인 적 있으면 알아봄
  function nxtTraded(snaps) {
    const on = new Set();
    for (const sn of snaps) {
      for (const k of ["s", "view"]) for (const [code, , rate, amt] of sn[k] || []) if (rate || (rate === 0 && amt > 0)) on.add(code);
      for (const [code, amt] of sn.vamt || []) if (amt > 0) on.add(code);
    }
    return on;
  }
  // 장전 등락률 빈칸 채우기: 거래된 종목의 0은 그대로 → 최근 스냅샷 값 → KRX 예상체결(ex) → 없으면 null('–')
  function fillPreRates(rows, snaps, traded, ex) {
    const recent = new Map();
    [...snaps].sort((x, y) => y.t.localeCompare(x.t)).forEach((sn) => ["s", "up", "dn", "view"].forEach((k) => (sn[k] || []).forEach(([code, , rate]) => {
      if ((rate || (rate === 0 && traded.has(code))) && !recent.has(code)) recent.set(code, rate);
    })));
    for (const x of rows) {
      if (x.rate || (x.rate === 0 && !x.fill && traded.has(x.code))) continue; // 채움 종목(fill)의 0은 옛 순위 값일 수 있어 최근 값으로
      x.rate = recent.get(x.code) ?? null;
      if (x.rate == null && ex.has(x.code)) { x.rate = ex.get(x.code); x.est = 1; } // 예상 값: 아직 거래된 게 아니라 '예상'으로 따로 표시, 테마 카드엔 안 씀(12-28 사용자 "엔키 프리장 안되는데 왜 플러스1이냐")
    }
  }
  // 9시 직후 조회순위 등락률(12-24 09:01 사용자 "시세 왜빨리안되냐"): 키움 09:00 순위(9시 0~4초에 받음)는 NXT 미거래 종목이 아직 0.0이고, 9시 직후엔 키움이 1분씩 건너뛰기도 함
  //  ① 09:00~09:05의 0.0은 오늘 거래된 증거(대금, 움직인 적 있는 등락률)가 있을 때만 그대로, 아니면 다른 파일의 9시 뒤 값, 그것도 없으면 null('–')
  //  ② 순위보다 뒤 시각의 스냅샷에 주가까지 있으면 그 값(주가·등락률 짝이 맞게)
  function openRates(rows, t, snaps, traded) {
    const after = snaps.filter((x) => x.t >= "09:00").sort((x, y) => y.t.localeCompare(x.t));
    const on = new Map(), late = new Map();
    for (const sn of after) {
      for (const k of ["s", "vw", "view", "up", "dn"]) for (const [code, , rate, amt] of sn[k] || []) if (rate != null && (rate || amt > 0) && !on.has(code)) on.set(code, rate);
      if (sn.t > t) for (const [code, p, rate] of sn.vpx || []) if (p > 0 && rate != null && !late.has(code)) late.set(code, rate);
    }
    for (const x of rows) {
      if (late.has(x.code)) x.rate = late.get(x.code);
      else if (t <= "09:05" && !x.rate) x.rate = on.get(x.code) ?? (x.rate === 0 && traded.has(x.code) ? 0 : null);
    }
  }
  // 조회순위 대금표(종목코드 → 억). 같은 날 누적 대금이라 큰 값이 최신 — 장전엔 KRX 장전시간외(08:30~)의 몇억짜리가 NXT 프리마켓 대금을 가리던 것 막음(12-08 08:39 사용자 "거래대금 왜이래", 삼성전자 1억)
  //  키움 등락률 순위(up·dn) 대금은 '거래량×현재가' 추정이라 오른 종목일수록 부풀음 → 실제 대금이 어디에도 없을 때만 씀(12-23 삼표시멘트 1,460억이 1,492억으로 보임)
  function viewAmts(files) {
    const real = new Map(), est = new Map();
    const put = (m, c, a) => { if (a > 0 && !(m.get(c) >= a)) m.set(c, a); };
    for (const f of files) {
      const kw = /^kiwoom/.test(f.source || "");
      for (const sn of (f.snaps || []).slice(-3)) {
        for (const k of ["s", "up", "up2", "dn", "view", "vw", "nws"]) for (const r of sn[k] || []) put(kw && (k === "up" || k === "dn") ? est : real, r[0], r[3]);
        for (const [c, a] of sn.vamt || []) put(real, c, a);
      }
    }
    for (const [c, a] of est) if (!real.has(c)) real.set(c, a);
    return real;
  }
  function renderViewRank() {
    const box = document.getElementById("viewRank");
    if (!box) return;
    // 파일 = [한투 장중, 키움 장중, 한투 장후(kis-view), 키움 장후(kw-view)] 중 가장 최근 조회순위
    //  키움(노트북 ka00198)은 ETF 없이 20개가 꽉 차서 우선 — 가장 최근 것보다 3분 넘게 뒤처질 때만 한투(12-07 사용자 "키움 조회순위 넣자")
    const mins = (c) => +c.snap.t.slice(0, 2) * 60 + +c.snap.t.slice(3, 5);
    const cands = VR_SRC.map((f, i) => f && ({ date: f.date, kw: i % 2 === 1 && !/^kis/.test(f.source || ""), snap: (f.snaps || []).filter((x) => x.view?.length).pop() })).filter((c) => c && c.date && c.snap)
      .sort((a, b) => (b.date + b.snap.t).localeCompare(a.date + a.snap.t));
    if (!cands.length) { box.hidden = true; return; }
    const kw = cands.find((c) => c.kw);
    // 키움 칸 파일이라도 source가 kis…(한투 임시 기록)면 키움으로 안 침(12-08 08:22 사용자 "왜 한 번씩 비어" — 한투 NXT 임시 기록이 kw-view에 섞여 키움 순위와 번갈아 보임)
    // 12-20 사용자 "키움 메인으로 통일": 키움 서버가 1분 수집이라 5분 넘게 멈췄을 때만 한투(전엔 2분 — 키움이 1~2분 늦으면 한투 순위로 튀었다 돌아옴)
    const pick = kw && kw.date === cands[0].date && mins(cands[0]) - mins(kw) <= 5 ? kw : cands[0]; // 12-08 11:10 사용자 "11시5분, 너무 늦어" — 키움은 5분마다라 2분 넘게 뒤처지면 한투(1분)로 // 키움이 3분 넘게 멈추면 한투로(12-07 19:56 사용자 "왜 49분으로 돼 있어" — 노트북이 19:49에 멈춤)
    const { snap, date: vDate } = pick;
    // 거래대금: 키움 조회순위(ka00198)엔 대금이 없어서 같은 날 두 파일의 마지막 스냅샷(거래대금·등락률 순위, 한투 조회순위)에서 코드로 찾음
    const amtOf = viewAmts(VR_SRC.filter((f) => f && f.date === vDate));
    const rows = snap.view.map(([code, name, rate]) => ({ code, name, rate, amt: amtOf.get(code) })).filter((x) => !VR_ETF.test(x.name)).slice(0, 20);
    // 한투는 20개 중 ETF·ETN을 빼면 16~18개뿐 → 20개를 채움(12-07 사용자 "16위는 이상하잖아")
    //  같은 파일의 바로 전 스냅샷들(방금 순위에서 밀린 종목) → 같은 날 다른 파일의 마지막 순위 순서로
    if (rows.length < 20) {
      const seen = new Set(rows.map((x) => x.code));
      const same = VR_SRC.find((f) => f && f.date === vDate && (f.snaps || []).includes(snap));
      // 같은 파일 직전 스냅샷은 15분 안쪽만(12-09 16:04 사용자 "이거 왜 비어" — kis-view에 남은 아침 08시대 장전 순위(등락률 빈칸)가 오후에 채움으로 들어옴)
      // 지금 순위에 등락률이 있으면 등락률이 전부 0인 순위(NXT 개장 전 08:00 이전)로는 안 채움(12-18 08:01 사용자 "왜 안 나오냐" — 13~20위가 07:59 옛 순위·빈칸)
      const hasRate = (x) => (x.view || []).some((r) => r[2]);
      const near = (x) => mins({ snap }) - mins({ snap: x }) <= 15 && (!hasRate(snap) || hasRate(x));
      const pools = [...(same ? same.snaps.filter((x) => x !== snap && x.view?.length && x.t <= snap.t && near(x)).reverse().map((x) => x.view) : []),
        ...cands.filter((c) => c.date === vDate && c.snap !== snap && (!hasRate(snap) || hasRate(c.snap))).map((c) => c.snap.view)];
      for (const v of pools) for (const [code, name, rate, a] of v) {
        if (rows.length >= 20) break;
        if (seen.has(code) || VR_ETF.test(name)) continue;
        seen.add(code); rows.push({ code, name, rate, fill: 1, amt: amtOf.get(code) ?? (a > 0 ? a : undefined) });
      }
    }
    // 등락률이 빈 종목(채움으로 들어온 종목 등)은 같은 날 가장 최근 스냅샷(거래대금·등락률 순위, 조회순위)의 등락률로 — 장전은 아래 예상체결 규칙을 따름
    if (snap.t >= "09:00") {
      const rateOf = new Map();
      VR_SRC.filter((f) => f && f.date === vDate).flatMap((f) => (f.snaps || []).filter((x) => x.t <= snap.t && x.t >= "09:00").slice(-3)).sort((x, y) => y.t.localeCompare(x.t))
        .forEach((sn) => ["s", "up", "dn", "view"].forEach((k) => (sn[k] || []).forEach((r) => { if (r[2] != null && !rateOf.has(r[0])) rateOf.set(r[0], r[2]); })));
      rows.forEach((x) => { if ((x.rate == null || x.fill) && rateOf.has(x.code)) x.rate = rateOf.get(x.code); }); // 채움 종목은 옛 순위의 등락률보다 최신 값
      const day = VR_SRC.filter((f) => f && f.date === vDate).flatMap((f) => (f.snaps || []).slice(-6));
      openRates(rows, snap.t, day, nxtTraded([VR_SRC[2], VR_SRC[5], PRE].filter((f) => f && f.date === vDate).flatMap((f) => (f.snaps || []).filter((x) => x.t >= "08:00" && x.t < "09:00"))));
    }
    // 장전(09:00 전): 키움이 0.0, 한투 NXT가 빈칸인 종목(NXT 미거래)은 KRX 예상체결 등락률(vexp, 08:30~)로, 그것도 없으면 '–' (12-08 사용자 "왜 0.0%")
    //  단, NXT에서 오늘 실제로 거래된 종목의 0.0은 진짜 보합이라 0.0%로 보임(12-23 사용자, 두산에너빌리티)
    if (snap.t < "09:00") {
      const day = VR_SRC.filter((f) => f && f.date === vDate).map((f) => f.snaps || []);
      const ex = new Map(day.flatMap((sn) => sn.slice(-3)).flatMap((x) => x.vexp || []));
      const upto = (sn) => sn.filter((x) => x.t >= "08:00" && x.t <= snap.t);
      const traded = nxtTraded([VR_SRC[2], VR_SRC[5], PRE].filter((f) => f && f.date === vDate).flatMap((f) => upto(f.snaps || [])));
      fillPreRates(rows, snap.t >= "08:00" ? day.flatMap((sn) => upto(sn).slice(-3)) : [], traded, ex);
    }
    const pxOf = viewPx(VR_SRC.filter((f) => f && f.date === vDate).flatMap((f) => f.snaps || []));
    rows.forEach((x) => { x.px = pxOf(x); });
    // 08:00 전(NXT 개장 전)엔 오늘 등락률·주가가 없음 → 순위와 같이 온 전일 종가를 회색으로, 시각 위에 '전일종가' 표시
    //  (12-24 07:46 사용자 "가격버튼은 없으니까 점검해라" — 주가가 없다고 버튼을 숨기니 고장으로 보임 → 버튼은 늘 보이게)
    const early = snap.t < "08:00", prevPx = new Map(early ? (snap.vpx || []).map(([c, p]) => [c, p]) : []);
    if (early) rows.forEach((x) => { x.px = prevPx.get(x.code) ?? null; });
    const num = vrNum;
    const cnt = new Map();
    rows.forEach((x) => { x.th = flowTheme(x.name); if (x.th) cnt.set(x.th, (cnt.get(x.th) || 0) + 1); });
    const order = [...cnt.entries()].sort((a, b) => b[1] - a[1]);
    // 테마마다 색(1종목 테마도, 12-07 사용자). 아래 실시간 주도테마 카드와 늘 같은 색 → theme-color.js가 한 곳에서 정함(12-24 사용자 "위아래 색깔 통일"), 자리가 모자라면 종목 적은 테마부터 회색
    window.ThemeColor.show({ view: order.map(([t]) => t) });
    const color = new Map(order.filter(([t]) => window.ThemeColor.has(t)).map(([t]) => [t, window.ThemeColor.soft(t)]));
    const none = rows.filter((x) => !x.th).length;
    const today = vDate === todayStr;
    const offFile = KR_OFF.has(vDate), offDay = krLast(vDate); // 휴장일: 시각 대신 직전 거래일 날짜
    const live = today && !offFile && (flowLive() || viewLive());
    const d = parse(vDate);
    if (vrPick && !color.has(vrPick)) vrPick = null;
    const est = (t) => `<span class="vr-r amt est"><i>예상</i>${t}</span>`; // 9시 동시호가 예상체결: 회색 + '예상'
    const rt = (r, e) => e ? est(`${r > 0 ? "+" : ""}${(+r).toFixed(1)}%`) : r == null ? `<span class="vr-r amt">–</span>` : `<span class="vr-r${r < 0 ? " neg" : ""}">${r > 0 ? "+" : ""}${(+r).toFixed(1)}%</span>`;
    const am = (a) => `<span class="vr-r amt">${a == null ? "–" : a >= 10000 ? `${(a / 10000).toFixed(1)}조` : `${Math.round(a).toLocaleString()}억`}</span>`;
    const pr = (x) => x.est && x.px != null ? est(x.px.toLocaleString()) : x.px == null ? `<span class="vr-r amt">–</span>` : `<span class="vr-r px${early ? " amt" : x.rate < 0 ? " neg" : ""}">${x.px.toLocaleString()}</span>`;
    const cell = (x, i) => {
      const c = color.get(x.th);
      return `<li class="${c ? "on" : ""}${vrPick && x.th !== vrPick ? " dim" : ""}${num === 2 && ((x.px >= 1e6 && x.name.length >= 7) || (x.est && x.name.length >= 6)) ? " lp" : ""}"${c ? ` style="--vc:${c}"` : ""} title="${esc(x.th || "미분류")}"${x.name.length >= 6 ? ` data-long="${x.name.length >= 9 ? 3 : x.name.length >= 7 ? 2 : 1}"` : ""}><span class="vr-n">${i + 1}</span>${stockA(x, "vr-stk")}${num === 2 ? pr(x) : num === 1 ? am(x.amt) : rt(x.rate, x.est)}</li>`;
    };
    const etcN = rows.length - [...color.keys()].reduce((a, t) => a + cnt.get(t), 0);
    // 막대 아래 범례 = 테두리 없는 글자 한 줄(누르면 그 테마만 진하게)
    const legend = order.filter(([t]) => color.has(t)).map(([t, n]) => `<button type="button" data-vrpick="${esc(t)}" aria-pressed="${vrPick === t}" style="--vc:${color.get(t)}"><i></i>${esc(t)} ${n}</button>`).join("");
    const bar = order.filter(([t]) => color.has(t)).map(([t, n]) => `<i style="flex:${n};background:${color.get(t)}"></i>`).join("") + (etcN ? `<i class="etc" style="flex:${etcN}"></i>` : "");
    // 시각 위 작은 글씨: 지난 날짜면 날짜, NXT 시간이면 'NXT' (12-23 버튼이 셋이라 날짜를 옆에 두면 폰에서 버튼이 잘림)
    const tag = offFile ? (today ? "휴장" : "") : [today ? "" : `${d.getMonth() + 1}.${d.getDate()}`, (snap.t >= "08:00" && snap.t < "09:00") || (snap.t > "15:30" && snap.t <= "20:00") ? "NXT" : "", early && num === 2 && prevPx.size ? "전일종가" : ""].filter(Boolean).join(" ");
    box.innerHTML = `<div class="vr-h"><h3>테마별 실시간 조회순위</h3><span class="vr-t">${tag ? `<b>${tag}</b>` : ""}${offFile ? `${+offDay.slice(5, 7)}.${+offDay.slice(8)}` : snap.t}</span>${live ? `<span class="fl-live" title="1분마다 갱신"><i></i></span>` : ""}`
      + `<div class="ix-seg sm vr-seg" role="group" aria-label="숫자 선택">${[[0, "등락률", "등락률"], [2, "주가", "주가"], [1, "거래대금", "<i>거래</i>대금"]].map(([v, t, h]) => `<button type="button" data-vramt="${v}" aria-label="${t}" aria-pressed="${num === v}">${h}</button>`).join("")}</div></div>`
      + `<div class="card vr-c"><ol class="vr-list" style="--vr-rows:${Math.ceil(rows.length / 2)}">${rows.map(cell).join("")}</ol>`
      + `<div class="vr-foot"><div class="vr-bar" aria-hidden="true">${bar}</div><div class="vr-lg">${legend}</div></div></div>`; // 12-07 사용자: 색 막대·범례는 목록 아래로, 범례는 잘리지 않게 줄바꿈 // 제목은 카드 밖(12-07 사용자 "카드 밖으로 제목 빼야지")
    box.hidden = false;
    // 실시간 주도테마의 '관심은 많은데 돈은 작은 테마' 줄이 같은 순위·테마를 씀(12-08 사용자 "조회순위엔 화장품 5개인데 레이더엔 없다")
    window.VR_NOW = { date: vDate, t: snap.t, rows: rows.map((x) => ({ code: x.code, name: x.name, rate: x.est ? null : x.rate, amt: x.amt, th: x.th })) }; // 예상체결 등락률은 카드로 안 넘김(거래 없음 = null)
    window.dispatchEvent(new Event("vr-data"));
  }
  window.renderViewRank = renderViewRank;
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-vramt]");
    if (a) { vrNum = +a.dataset.vramt; try { localStorage.setItem("sc:vrAmt", String(vrNum)); } catch (err) {} renderViewRank(); return; }
    const b = e.target.closest("[data-vrpick]");
    if (!b) return;
    vrPick = vrPick === b.dataset.vrpick ? null : b.dataset.vrpick;
    renderViewRank();
  });
  // 12-08 앱 최적화(사용자 "앱 구동 최적화 체크"): 한투 장중 파일(kis-latest, 약 800KB)을 매분 통째로 받던 것 →
  //  처음·15분마다·끊겼을 때만 전체, 나머지는 최근 3분만 담은 kis-tail.json(수십 KB)을 받아 이어 붙임. 꼬리가 없거나 이어지지 않으면 전체
  // 12-16 사용자 "키움 파일만 꼬리 방식으로": 키움 장중 latest.json(약 1MB, gzip 130KB)도 같은 방식 — 서버(donsan_intraday.py)가 kw-tail.json(최근 3분)을 같이 올림
  //  꼬리 파일이 아직 없으면(서버 반영 전 등) 예전처럼 매분 전체
  const tailGetter = (fullName, tailName) => {
    let F = null, AT = 0;
    const last = (f) => f?.snaps?.[f.snaps.length - 1]?.t || "";
    return async (viaApi) => {
      const full = () => flowGet(FLOW_API.replace("latest.json", fullName), FLOW_RAW.replace("latest.json", fullName), viaApi)
        .then((f) => { if (f?.snaps && (!F || f.date + last(f) >= F.date + last(F))) { F = f; AT = Date.now(); } return F; }); // 12-22: 못 받았거나 더 옛것이면 갖고 있던 것 그대로
      if (!F || Date.now() - AT > 15 * 60000) return full();
      const t = await flowGet(FLOW_API.replace("latest.json", tailName), FLOW_RAW.replace("latest.json", tailName), viaApi);
      if (!t?.snaps?.length || t.date !== F.date) return t?.date && t.date < F.date ? F : full();
      if (last(t) <= last(F)) return F; // 새 것 없음 → 같은 객체(다시 계산 안 하게)
      if (t.snaps[0].t > last(F)) return full(); // 사이가 비었음(잠깐 껐다 켬 등)
      const m = new Map(F.snaps.map((x) => [x.t, x]));
      for (const x of t.snaps) m.set(x.t, x);
      F = { ...t, snaps: [...m.values()].sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0)) };
      return F;
    };
  };
  const kisGet = tailGetter("kis-latest.json", "kis-tail.json");
  const kwGet = tailGetter("latest.json", "kw-tail.json");
  const usOn = () => document.documentElement.dataset.note === "us"; // 12-31 속도: 미장노트를 보는 동안엔 안 보이는 국장 시세를 안 받음
  function loadFlow() {
    if (usOn()) return;
    const pre0 = (() => { const k = new Date(Date.now() + 9 * 3600e3), m = k.getUTCHours() * 60 + k.getUTCMinutes(); return m < 540; })(); // 09:00 전엔 장중 파일이 어제 것이라 raw로
    Promise.all([kwGet(!pre0), kisGet(!pre0)])
      .then(([k, h]) => { if (h) window.dispatchEvent(new CustomEvent("kis-data", { detail: h })); VR_SRC[0] = h; VR_SRC[1] = k; const j = mergeFlow(h, k); if (j) { const was = FLOW && big5k(FLOW.date); FLOW = j; if (big5k(j.date) !== was && moneyOf(j.date)) renderBrief(); renderFlow(); renderViewRank(); if (typeof renderTicker === "function") renderTicker(); } }); // 한투 파일이 앞(12-20부터 수집 때 키움 통합 값으로 맞춰 옴 = 키움 메인), 한투가 빈 시간대는 키움 파일 그대로
    // 장 시작 전(08:00~09:10)엔 NXT 프리마켓 파일도 읽음
    const k = new Date(Date.now() + 9 * 3600e3), m = k.getUTCHours() * 60 + k.getUTCMinutes();
    if (m >= 475 && m <= 550) flowGet(FLOW_API.replace("latest.json", "kis-pre.json"), FLOW_RAW.replace("latest.json", "kis-pre.json"), false)
      .then((j) => { if (j?.snaps?.length) { PRE = j; if (typeof renderTicker === "function") renderTicker(); } });
  }
  $("flow").addEventListener("click", (e) => {
    if (e.target.closest("[data-flmore]")) { flowMore = !flowMore; renderFlow(); return; }
    if (e.target.closest("[data-ftoggle]")) { flowOpen = !$("flow").classList.contains("open"); renderFlow(); }
  });
  loadFlow();
  // 장중(평일 08:55~15:45, 한국 시각)에만 2분마다 다시 읽음
  const flowLive = () => { const k = new Date(Date.now() + 9 * 3600e3), m = k.getUTCHours() * 60 + k.getUTCMinutes(), w = k.getUTCDay(); return w > 0 && w < 6 && m >= 475 && m <= 945; };
  // 12-08 사용자 "폰에서 시간 갱신이 느림": 1분 주기를 아무 때나 돌리면 최대 1~2분 밀림 → 자료가 올라오는 시각(키움 :15초·한투 :26초 무렵) 직후인 매분 :32초에 맞춰 받음
  const atSec = (sec, fn) => { const go = () => { let ms = ((sec * 1000 - (Date.now() % 60000)) + 60000) % 60000; if (ms < 1000) ms += 60000; setTimeout(() => { fn(); go(); }, ms); }; go(); };
  atSec(32, () => { if (document.visibilityState === "visible" && flowLive()) { loadFlow(); if (FLOW) renderFlow(); } }); // 1분(12-07 사용자, 수집도 1분) // 자료가 안 와도 '멈춤' 표시는 갱신
  // 9시 첫 10분은 한 번 더(:55초): 한투 새 값은 매분 :36~:40초에 올라와 :32초 한 번으로는 1분 늦게 보임(12-24 사용자 "시세 왜빨리안되냐")
  const openMin = () => { const k = new Date(Date.now() + 9 * 3600e3), m = k.getUTCHours() * 60 + k.getUTCMinutes(); return m >= 540 && m < 550; };
  atSec(55, () => { if (document.visibilityState === "visible" && flowLive() && openMin()) loadFlow(); });
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && flowLive() && loadFlow());
  // 장 끝난 뒤(15:30~20:00)에도 조회순위는 1분마다 (12-07 사용자 "종가베팅하려고 한참 쪼고 있는데 안 돌면 어쩌냐")
  //   한투 kis-view.json(1분) · 키움 kw-view.json(노트북, 5분) — 장중 파일은 그대로 두고 조회순위만 따로 받음
  const viewLive = () => { const k = new Date(Date.now() + 9 * 3600e3), m = k.getUTCHours() * 60 + k.getUTCMinutes(), w = k.getUTCDay(); return w > 0 && w < 6 && ((m >= 445 && m <= 545) || (m >= 930 && m <= 1445)); }; // 장전 07:55~09:05(NXT 프리마켓, 12-08 사용자)도 // 키움 조회순위는 밤에도 바뀌어서 자정까지(12-07 밤 사용자)
  function loadView() {
    if (usOn()) return;
    const k = new Date(Date.now() + 9 * 3600e3), m = k.getUTCHours() * 60 + k.getUTCMinutes();
    const main = m < 540 ? "kw-pre.json" : m >= 930 ? "kw-view.json" : ""; // 장전 = 키움 장전, 장후 = 키움 장후만 API(1분 최신)
    Promise.all(["kis-view.json", "kw-view.json", "kw-pre.json"].map((f) => flowGet(FLOW_API.replace("latest.json", f), FLOW_RAW.replace("latest.json", f), f === main)))
      .then(([h, k, p]) => { VR_SRC[2] = h || VR_SRC[2]; VR_SRC[3] = k || VR_SRC[3]; VR_SRC[5] = p || VR_SRC[5]; renderViewRank(); });
  }
  loadView();
  // 국장으로 바꾸면 미뤄 둔 국장 자료를 바로 받고 실시간 칸을 그림
  window.addEventListener("note-change", (e) => {
    if (e.detail === "us") return;
    loadFlow(); loadView();
    window.renderRadarLive?.(); window.renderRaceLive?.();
    if (state.section === "leaders" && document.getElementById("rdLive") && typeof window.setRadarDay === "function") rdDayP = window.setRadarDay(state.selected, isLdToday(state.selected)).catch(() => {});
  });
  window.addEventListener("ds-back", () => { if (document.visibilityState !== "visible") return; loadFlow(); loadView(); loadAuto(); loadRdNews(); }); // 끊겼던 중계가 다시 이어짐(relay.js, 12-22)
  atSec(33, () => { if (document.visibilityState === "visible" && viewLive()) { loadView(); loadAuto(); loadRdNews(); } });
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && viewLive() && loadView());


  // ── 앱 구조 (2026-12-05, SAVE 앱 벤치마킹): 아래 탭 4개로 화면 나누기 ──
  //   1분요약(지표·장 상태·장중 종목압축·시황 요약·매크로) · 당일뉴스 · 주도테마 · 일정이슈
  //   탭마다 보던 위치를 기억하고, 같은 탭을 다시 누르면 맨 위로. 주소 #news/날짜 같은 공유 링크는 그 탭으로 열림
  const TABS = ["brief", "index", "news", "leaders", "events"]; // index = 지수·수급(12-07, invest.js)
  // 새 글 표시: 마지막으로 본 뒤 새 1분 시황·당일뉴스·주도테마가 올라오면 아래 탭 아이콘에 작은 빨간 점
  // (처음 온 사람은 기준만 저장하고 점 없음, 그 탭을 열면 사라짐)
  const tabLatest = (() => {
    const C = (window.CONTENT || []).map((c) => c.date).filter((d) => d <= todayStr).sort().pop() || "";
    return { brief: C, news: PREMARKET[latestNews] ? latestNews : "", leaders: LEADERS[latestLeader] ? latestLeader : "" };
  })();
  const tabSeen = store.get("tabSeen", null) || (store.set("tabSeen", tabLatest), { ...tabLatest });
  function markTabSeen(t) {
    if (tabLatest[t] && tabSeen[t] !== tabLatest[t]) { tabSeen[t] = tabLatest[t]; store.set("tabSeen", tabSeen); }
    document.querySelectorAll("#tabbar [data-tab]").forEach((b) => {
      const k = b.dataset.tab;
      b.classList.toggle("has-new", !!tabLatest[k] && (tabSeen[k] || "") < tabLatest[k] && k !== document.body.dataset.tab);
    });
  }
  const tabScroll = {};
  function setTab(t, o = {}) {
    if (!TABS.includes(t)) t = "brief";
    const prev = document.body.dataset.tab;
    if (prev) tabScroll[prev] = window.scrollY;
    const same = prev === t;
    if (!same && document.body.classList.contains("cal-open")) $("calToggle").click(); // 탭을 바꾸면 달력은 다시 접기
    document.body.dataset.tab = t;
    store.set("tab", t); store.set("tabAt", Date.now());
    document.querySelectorAll("#tabbar [data-tab]").forEach((b) => b.setAttribute("aria-current", b.dataset.tab === t ? "page" : "false"));
    if ((t === "brief" || t === "index") && location.hash) { hashOn = false; history.replaceState(null, "", location.pathname + location.search); }
    if (t !== "brief" && t !== "index") {
      if (o.day) state.selected = o.day;
      // 일정은 앞으로 볼 것 → 일정이슈 탭은 지난 날짜 말고 오늘부터 (링크로 날짜를 정해 들어온 때는 그대로)
      if (t === "events" && !o.day && !hashOn && state.selected < todayStr) { state.selected = todayStr; goSection(t); }
      // 당일뉴스 탭은 늘 가장 최근 뉴스 날짜로 (주도테마 날짜(어제 장마감)가 남아 어제 뉴스가 뜨던 문제, 12-10)
      else if (t === "news" && !o.day && !hashOn && state.selected !== latestNews) { state.selected = latestNews; goSection(t); }
      else if (state.section !== t || o.day) {
        // 당일뉴스만 있는 날(휴장일, 장 마감 전)에서 주도테마로 오면 그 전 마지막 장마감으로 (12-26: 성탄절 뉴스를 보다 오면 '기록이 없는 날'이 떴음)
        if (t === "leaders" && !o.day && !LEADERS[state.selected]) state.selected = leaderDates.filter((d) => d <= state.selected).pop() || latestLeader;
        goSection(t);
      }
    }
    markTabSeen(t);
    window.dispatchEvent(new CustomEvent("tab-change", { detail: t }));
    window.scrollTo({ top: o.top || same ? 0 : (tabScroll[t] || 0), behavior: same ? "smooth" : "instant" });
    syncTop();
  }
  $("tabbar").addEventListener("click", (e) => {
    const b = e.target.closest("[data-tab]");
    if (b) setTab(b.dataset.tab);
  });

  // 맨 위로 버튼: 한 화면 넘게 내려가면 나타남
  const totop = $("totop");
  function syncTop() { totop.hidden = window.scrollY < window.innerHeight * 1.1; }
  window.addEventListener("scroll", () => requestAnimationFrame(syncTop), { passive: true });
  totop.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));

  // 한 줄 롤링(SAVE '인기 TOP' 자리): 국장 거래대금 TOP10 (개별 종목만, ETF·ETN·스팩·리츠 제외, 2026-12-05 사용자 요청)
  //   장중 = 1초 종목압축과 같은 수집(한투 우선·키움 백업) 최신값, 장 끝나면 종가, 장 전·주말엔 직전 거래일 마감값
  //   ▾ 누르면 TOP10 전체 + 아래에 최근 주도1·2 · 당일뉴스 많은 테마 · 다가오는 핵심 일정
  function tickerTop() {
    const kDay = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    // 장 전(08:00~09:00) 오늘 NXT 프리마켓 순위가 있으면 그걸로 (12-07 사용자: 종목압축 프리마켓 칸과 합침)
    const pc = FLOW?.date !== kDay && PRE?.date === kDay ? PRE.snaps?.[PRE.snaps.length - 1] : null;
    if (pc?.s?.length) {
      const rows = pc.s.filter((r) => r[1] && !TK_BAD.test(r[1])).sort((x, y) => y[3] - x[3]).slice(0, 10).map(([code, name, rate, amt]) => ({ code, name, rate, amt }));
      if (rows.length) return { rows, when: `${pc.t} NXT 프리마켓 기준` };
    }
    const cur = FLOW?.snaps?.[FLOW.snaps.length - 1];
    if (!cur) return null;
    const rows = (cur.s || []).filter((r) => r[1] && !TK_BAD.test(r[1])).sort((x, y) => y[3] - x[3]).slice(0, 10)
      .map(([code, name, rate, amt]) => ({ code, name, rate, amt }));
    if (!rows.length) return null;
    const close = FLOW.date !== kDay || KR_OFF.has(FLOW.date) || +cur.t.replace(":", "") >= 1530;
    const fDay = krLast(FLOW.date), d = `${+fDay.slice(5, 7)}.${+fDay.slice(8)}`;
    return { rows, when: close ? `${d} 종가 기준` : `${cur.t} 장중 기준` };
  }
  function renderTicker() {
    const items = [];
    const L = LEADERS[latestLeader];
    const md = (d) => { const x = parse(d); return `${x.getMonth() + 1}.${x.getDate()}`; };
    if (L) leadOrder(L).slice(0, 2).forEach((x, i) => items.push({ k: `${md(latestLeader)} 주도${i + 1}`, t: `${x.sector} · ${x.name}`, r: x.rate, tab: "leaders", day: latestLeader }));
    if (PREMARKET[latestNews]) newsGroups(latestNews).filter((g) => g.name !== UNCAT).slice(0, 2).forEach((g, i) => items.push({ k: `${md(latestNews)} 뉴스${i + 1}`, t: `${g.name} ${g.items.length}건`, tab: "news", day: latestNews }));
    for (let i = 0, t = parse(todayStr), n = 0; i < 10 && n < 2; i++, t = addDays(t, 1)) {
      const d = ymd(t);
      (byDate[d] || []).filter((e) => (e.hot || e.mark) && (e.date === d || i === 0)).forEach((e) => { if (n++ < 2) items.push({ k: md(d), t: e.title, tab: "events", day: d, ev: true }); });
    }
    const top = tickerTop();
    const box = $("ticker");
    if (!items.length && !top) { box.hidden = true; return; }
    const wasOpen = box.classList.contains("open");
    const rate = (r) => r == null ? "" : `<b class="tk-r${r < 0 ? " neg" : ""}">${isUL(r) ? "상한가" : `${r > 0 ? "+" : ""}${r.toFixed(1)}%`}</b>`;
    const money = (v) => v >= 10000 ? `${+(v / 10000).toFixed(1)}조` : `${Math.round(v).toLocaleString()}억`;
    const row = (x, i) => `<button type="button" class="tk-it" data-tki="${i}"><span class="tk-k">${esc(x.k)}</span><span class="tk-t">${esc(x.t)}</span>${rate(x.r)}</button>`;
    // 롤링 한 줄: TOP10이 있으면 '대금 1 SK하이닉스 7.6조 -6.3%', 없으면(자료 못 받음) 예전처럼 주도·뉴스·일정
    const roll = top
      ? top.rows.map((x, i) => `<button type="button" class="tk-it" data-tkmore><span class="tk-k tk-no1">${i + 1}</span><span class="tk-t">${esc(x.name)}</span><span class="tk-a">${money(x.amt)}</span>${rate(x.rate)}</button>`)
      : items.map(row);
    const topList = top ? `<div class="tk-top"><p class="tk-hd"><b>거래대금 TOP10</b><span>코스피+코스닥 · 종목만 · ${top.when}</span></p><ol>${top.rows.map((x, i) => `<li><span class="tk-no">${i + 1}</span>${stockA(x, "tk-nm")}<span class="tk-a">${money(x.amt)}</span>${rate(x.rate)}</li>`).join("")}</ol></div>` : "";
    // 12-07 사용자: 펼친 목록 아래 '주도·뉴스·일정'은 뺌(TOP10만). 자료 못 받은 날만 예전처럼 주도·뉴스·일정
    const rest = top ? "" : items.map(row).join("");
    box.innerHTML = `${top ? `<span class="tk-fix">거래대금</span>` : ""}<div class="tk-win" aria-live="off">${roll.map((h, i) => h.replace('class="tk-it"', `class="tk-it${i ? "" : " on"}"`)).join("")}</div>
      <a class="tk-ic" href="disclosure.html" aria-label="주요 공시" title="주요 공시"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h7l4 4V20.5H7z"/><path d="M14 3.5v4h4M9.5 12h6M9.5 15.5h6"/></svg></a>
      <a class="tk-ic" href="trend.html" aria-label="테마 뉴스 관심도" title="테마 뉴스 관심도"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19V11M9.5 19V6M15 19v-9M20.5 19V4"/></svg></a>
      <button type="button" class="tk-more" data-tkmore aria-expanded="${wasOpen}" aria-label="전체 보기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
      <div class="tk-all"${wasOpen ? "" : " hidden"}>${topList}${rest}</div>`; // '테마 뉴스 관심도 전체 보기' 링크도 뺌: 같은 줄 오른쪽 관심도 아이콘과 겹침
    box.hidden = false;
    let cur = 0;
    clearInterval(renderTicker.t);
    if (roll.length > 1 && !matchMedia("(prefers-reduced-motion: reduce)").matches) renderTicker.t = setInterval(() => {
      if (box.classList.contains("open") || document.visibilityState !== "visible") return;
      const its = box.querySelectorAll(".tk-win .tk-it");
      its[cur].classList.remove("on"); cur = (cur + 1) % its.length; its[cur].classList.add("on");
    }, 3500);
    box.onclick = (e) => {
      if (e.target.closest("[data-tkmore]")) { const open = box.classList.toggle("open"); box.querySelector(".tk-all").hidden = !open; box.querySelector(".tk-more").setAttribute("aria-expanded", open); return; }
      const it = e.target.closest("[data-tki]");
      if (!it) return;
      const x = items[+it.dataset.tki];
      box.classList.remove("open"); box.querySelector(".tk-all").hidden = true;
      hashOn = true;
      setTab(x.tab, { day: x.day, top: true });
    };
  }
  renderTicker();

  // ── 주요 공시·뉴스 관심도 다시 보이게 (2026-12-05 사용자: 앱 개편 뒤 아이콘만 남아 사실상 숨겨짐) ──
  //   ① 1분시황 탭 지표 아래 칩 한 줄: '주요 공시 N건' · '뉴스 급증 ▲키워드 배수' (누르면 각 페이지)
  //   ② 당일뉴스 탭 맨 위 띠: 관심도 급증 키워드(평소의 1.5배↑·24시간 10건↑, trend.html 과 같은 기준)
  const QK = { dc: null, tr: null };
  const DC_API = "https://api.github.com/repos/donsan-4/stock-calendar/contents/disclosure.json?ref=disclosure-data";
  const DC_RAW = "https://raw.githubusercontent.com/donsan-4/stock-calendar/disclosure-data/disclosure.json";
  const TR_RAW = "https://raw.githubusercontent.com/donsan-4/stock-calendar/trend-data/trend.json";
  function quickDc() {
    const items = QK.dc?.items || [];
    const day = items.reduce((m, x) => (x.d > m ? x.d : m), "");
    if (!day) return null;
    // disclosure.html 기본 화면과 같은 수: 매출 대비 10% 미만 수주는 뺌
    const n = items.filter((x) => x.d === day && (x.cat !== "수주" || x.ratio == null || x.ratio >= 10)).length;
    const kDay = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, "");
    return { n, when: day === kDay ? "오늘" : `${+day.slice(4, 6)}.${+day.slice(6)}` };
  }
  function quickHot() {
    const TS = window.TrendStats;
    if (!QK.tr || !TS) return null;
    const now = Date.now();
    return (QK.tr.keywords || []).map((k) => TS.stats(k, now))
      .filter((x) => x.ratio != null && x.ratio >= TS.HOT_RATIO && x.last24 >= TS.HOT_MIN)
      .sort((a, b) => b.ratio - a.ratio).slice(0, 10);
  }
  const hotTxt = (x) => `<span class="qk-kw"><span class="qk-kn"><span class="qk-tri">▲</span>${esc(x.k.name)}</span><b>${x.ratio.toFixed(1)}배</b></span>`;
  // '지금 이슈' 한 줄(테마사전 칩 바로 위 카드, 12-29 사용자 "카드있는게 낫네"): 이슈가 하나씩 넘어가고 누르면 전체 순위(issues.html)
  let issueD = null, issueI = 0, issueT = 0, issueAt = 0;
  function issueChip() {
    if (Date.now() - issueAt > 60e3) loadIssue();
    const td = el.detail.querySelector(":scope > .td-chip"), old = el.detail.querySelector(":scope > .is-chip");
    const its = issueD && Date.now() - issueD.at < 90 * 60e3 ? issueD.items.slice(0, 10) : [];
    clearInterval(issueT);
    if (!td || its.length < 3) { old?.remove(); return; }
    const a = document.createElement("a"), mv = (m) => (m === "new" ? `<b class="new">새로</b>` : m > 0 ? `<b class="up">▲${+m}</b>` : m < 0 ? `<b class="dn">▼${-m}</b>` : "");
    issueI %= its.length;
    a.className = "qk is-chip"; a.href = "issues.html"; a.dataset.goatcounterClick = "leaders-issues"; a.setAttribute("aria-label", "지금 이슈 전체 순위 보기");
    a.innerHTML = `<svg class="qk-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17l6-6 4 4 8-9M15 6h6v6"/></svg><span class="qk-t">지금 이슈</span><span class="is-roll">${its.map((x, i) => `<span class="is-it${i === issueI ? " on" : ""}"><i>${i + 1}</i><em>${esc(x.r)}</em>${mv(x.m)}</span>`).join("")}</span><svg class="qk-go" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>`;
    if (old) old.replaceWith(a); else td.before(a);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) issueT = setInterval(() => {
      if (document.visibilityState !== "visible" || !a.isConnected) return;
      const l = a.querySelectorAll(".is-it"); l[issueI].classList.remove("on"); issueI = (issueI + 1) % l.length; l[issueI].classList.add("on");
    }, 3200);
  }
  function loadIssue() {
    issueAt = Date.now();
    window.dsFile?.("issue-data", "issues.json").then((j) => { if (j?.items && j.t !== issueD?.t) { issueD = j; issueChip(); } }).catch(() => {});
  }
  loadIssue(); // 탭을 열기 전에 미리 받아 두어 줄이 뒤늦게 끼어들며 화면이 밀리지 않게
  setInterval(() => document.visibilityState === "visible" && state.section === "leaders" && loadIssue(), 60e3);

  const qkArrow = `<svg class="qk-go" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>`;
  function renderQuick() {
    const dc = quickDc(), hot = quickHot();
    const box = $("quick");
    if (box && (dc || hot)) {
      box.innerHTML = `<a class="qk" href="disclosure.html" data-goatcounter-click="quick-disclosure"><svg class="qk-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h7l4 4V20.5H7z"/><path d="M14 3.5v4h4M10 12h5M10 15.5h5"/></svg><span class="qk-t">주요 공시</span>${dc ? `<span class="qk-n qk-dc"><span class="qk-when">${dc.when}</span><span><b>${dc.n}</b>건</span></span>` : ""}${qkArrow}</a>`
        + `<a class="qk" href="trend.html" data-goatcounter-click="quick-trend"><svg class="qk-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19V11M9.5 19V6M15 19v-9M20.5 19V4"/></svg><span class="qk-t">뉴스 급증</span><span class="qk-n">${hot?.length ? hot.slice(0, 2).map(hotTxt).join("") : hot ? "평소 수준" : ""}</span>${qkArrow}</a>`;
      box.hidden = false;
    }
    const band = $("newsHot");
    if (band && hot) {
      band.innerHTML = `<a class="nh" href="trend.html" data-goatcounter-click="news-hot"><span class="nh-t"><span class="nh-long">뉴스 관심도 급증</span><span class="nh-short">뉴스 급증</span></span><span class="nh-kws">${hot.length ? hot.map((x, i) => `<span class="nh-it${i ? "" : " on"}">${hotTxt(x)}</span>`).join("") : `<span class="nh-it on"><span class="qk-kw">평소의 1.5배 넘는 키워드 없음</span></span>`}</span><span class="nh-more" aria-label="전체 보기">${qkArrow}</span></a>`;
      band.hidden = false;
      // 뉴스 급증 키워드도 거래대금 줄처럼 하나씩 돌아가며 (2026-12-06 사용자)
      let cur = 0;
      clearInterval(renderQuick.t);
      if (hot.length > 1 && !matchMedia("(prefers-reduced-motion: reduce)").matches) renderQuick.t = setInterval(() => {
        if (document.visibilityState !== "visible") return;
        const its = band.querySelectorAll(".nh-it");
        if (!its.length) return;
        its[cur % its.length].classList.remove("on"); cur = (cur + 1) % its.length; its[cur].classList.add("on");
      }, 3500);
    }
  }
  function loadQuick() {
    const raw = (u, m) => fetch(`${u}?t=${Math.floor(Date.now() / m)}`, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null));
    (window.dsFile ? window.dsFile("disclosure-data", "disclosure.json") : fetch(DC_API, { headers: { Accept: "application/vnd.github.raw" }, cache: "no-cache" }).then((r) => (r.ok ? r.json() : Promise.reject(r.status))))
      .catch(() => raw(DC_RAW, 60000)).then((j) => { if (j?.items) { QK.dc = j; renderQuick(); } }).catch(() => {});
    raw(TR_RAW, 300000).then((j) => { if (j?.keywords) { QK.tr = j; renderQuick(); } }).catch(() => {});
  }
  loadQuick();
  setInterval(() => document.visibilityState === "visible" && loadQuick(), 10 * 60 * 1000);

  // ── 토스트 ──
  let toastT;
  const toast = (msg) => {
    let t = $("toast");
    if (!t) { t = document.createElement("div"); t.id = "toast"; t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2200);
  };

  // ── 날짜 링크 복사 ──
  async function copyLink() {
    hashOn = true;
    const url = location.origin + location.pathname + shareHash();
    history.replaceState(null, "", shareHash());
    let ok = false;
    try { await navigator.clipboard.writeText(url); ok = true; } catch {
      const ta = document.createElement("textarea");
      ta.value = url; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
      document.body.appendChild(ta); ta.select();
      try { ok = document.execCommand("copy"); } catch {}
      ta.remove();
    }
    if (ok) toast(`${fmtLong(state.selected)}${state.section === "news" ? " 당일뉴스" : ""} 링크를 복사했어요`);
    else window.prompt("아래 링크를 복사하세요", url);
  }

  // ── 홈 화면에 추가 ──
  // 아이폰 앱(ios/, WKWebView) 안이면 window.DS_NATIVE 가 있음 → '앱 설치' 자리를 '알림'(앱 알림 설정 열기)으로
  const native = window.DS_NATIVE && typeof window.DS_NATIVE.settings === "function" ? window.DS_NATIVE : null;
  const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone || !!native;
  let installEvt = null;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; });
  window.addEventListener("appinstalled", () => { $("installBtn").hidden = true; toast("홈 화면에 추가했어요"); });
  // 앱 출시 알림·베타 신청(signup.js)이 켜져 있으면 같은 시트 아래에 붙인다. 홈 화면 앱으로 연 사람도 버튼이 남아 신청만 보임.
  const su = window.donsanSignup && window.donsanSignup.on ? window.donsanSignup : null;
  if (standalone && !su) $("installBtn").hidden = true;
  if (standalone && su) $("installBtn").querySelector(".ib-lbl").textContent = "앱 출시";
  const runInstall = async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; closePopover(); };
  const openAppSheet = async (anchor) => {
    if (installEvt && !su) return runInstall();
    const ua = navigator.userAgent;
    const inApp = /Barcelona|Instagram|FBAN|FBAV|KAKAOTALK|NAVER|Line\//i.test(ua);
    const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const steps = inApp
      ? ["지금은 스레드·인스타 같은 앱 안의 브라우저라 바로 추가가 안 돼요.", `오른쪽 위 <b>⋯</b> 메뉴 → <b>${ios ? "Safari로 열기" : "다른 브라우저로 열기"}</b>를 누르세요.`, ios ? "Safari 아래쪽 <b>공유 버튼(□↑)</b> → <b>홈 화면에 추가</b>" : "크롬 오른쪽 위 <b>⋮</b> → <b>홈 화면에 추가</b>"]
      : ios
        ? ["Safari 아래쪽(또는 위쪽) <b>공유 버튼(□↑)</b>을 누르세요.", "목록을 내려 <b>홈 화면에 추가</b>를 누르세요.", "오른쪽 위 <b>추가</b>를 누르면 끝!"]
        : ["브라우저 오른쪽 위 <b>⋮</b> 메뉴를 누르세요.", "<b>홈 화면에 추가</b> 또는 <b>앱 설치</b>를 누르세요.", "PC 크롬은 주소창 오른쪽의 <b>설치 아이콘</b>을 눌러도 돼요."];
    const stepsHtml = installEvt
      ? `<li class="su-inst"><button type="button" class="su-go" id="suInstall">지금 홈 화면에 추가</button></li>`
      : steps.map((t, i) => `<li class="step"><span class="no">${i + 1}</span><span class="t">${t}</span></li>`).join("");
    el.popTitle.textContent = su ? "돈산 앱" : "홈 화면에 앱처럼 추가하기";
    el.popList.innerHTML = su ? (standalone ? "" : `<li class="su-h">지금 바로 · 홈 화면에 추가</li>` + stepsHtml) + su.html() : stepsHtml;
    if (su) su.bind(el.popList);
    const ib = $("suInstall"); if (ib) ib.addEventListener("click", runInstall);
    el.pop.hidden = false;
    const card = el.pop.firstElementChild;
    if (window.innerWidth > 720) {
      const r = (anchor || $("installBtn")).getBoundingClientRect();
      card.style.left = Math.max(12, Math.min(r.right - 320, window.innerWidth - 332)) + "px";
      card.style.top = (r.top > window.innerHeight / 2 ? Math.max(12, r.top - card.offsetHeight - 8) : r.bottom + 8) + "px";
    }
  };
  if (native) {
    const ib = $("installBtn");
    ib.hidden = false;
    ib.setAttribute("aria-label", "알림 설정"); ib.title = "알림 설정";
    ib.querySelector("svg").innerHTML = '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>';
    ib.querySelector(".ib-lbl").textContent = "알림";
  }
  $("installBtn").addEventListener("click", () => (native ? native.settings() : openAppSheet()));
  const appLink = $("appSignupLink");
  if (appLink) { if (su && !su.done() && !native) appLink.hidden = false; appLink.addEventListener("click", (e) => { e.preventDefault(); openAppSheet(appLink); }); }
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }

  // ── 홈 화면 추가 안내(12-16 사용자 OK): 3일째 온 모바일 사람에게 한 번만, 20초 뒤 아래 탭 위에 작게 ──
  //  이유: 홍보 없는 날 남는 건 설치앱 사용자인데, 설치 버튼을 본 사람이 2%뿐이었음(12-14~16)
  const vdays = store.get("vdays", { d: "", n: 0 });
  if (vdays.d !== todayStr) { vdays.d = todayStr; vdays.n++; store.set("vdays", vdays); }
  if (!standalone && vdays.n >= 3 && !store.get("instNudge", false) && window.innerWidth <= 720 && !$("installBtn").hidden) {
    setTimeout(() => {
      if (store.get("instNudge", false) || (el.pop && !el.pop.hidden)) return;
      const n = document.createElement("div");
      n.className = "inst-nudge"; n.id = "instNudge";
      n.innerHTML = `<span>매일 오시네요! <b>홈 화면에 추가</b>하면 아침에 바로 열려요</span><button type="button" data-in="open">방법 보기</button><button type="button" data-in="x" aria-label="닫기">✕</button>`;
      document.body.appendChild(n);
      requestAnimationFrame(() => n.classList.add("on"));
      window.dispatchEvent(new CustomEvent("install-nudge"));
      n.addEventListener("click", (e) => {
        const b = e.target.closest("[data-in]"); if (!b) return;
        store.set("instNudge", true); n.remove();
        if (b.dataset.in === "open") openAppSheet($("installBtn"));
      });
    }, 20000);
  }

  render();
  // 첫 화면: 공유 링크(#news/날짜 등)로 들어오면 그 탭, 아니면 마지막에 본 탭(처음이면 1분요약)
  // 12-16 사용자 OK: 국장 정규장(평일 09:00~15:30)에 새로 열면 주도테마부터 (장중엔 사람들이 주도테마를 가장 많이 열고 오래 봄).
  //  30분 안에 다시 열면 보던 탭 그대로. 미장노트는 그대로
  const kNow = new Date(Date.now() + 9 * 3600e3), kMin = kNow.getUTCHours() * 60 + kNow.getUTCMinutes(), kDay = kNow.getUTCDay();
  const inKrSession = kDay >= 1 && kDay <= 5 && kMin >= 540 && kMin < 930 && document.documentElement.dataset.note !== "us";
  const recentTab = Date.now() - (store.get("tabAt", 0) || 0) < 30 * 60e3;
  setTab(hashOn ? state.section : (inKrSession && !recentTab ? "leaders" : store.get("tab", "brief")), { top: true });
  // 12-17 속도 점검(사용자 "앱이 버벅여"): 당일뉴스 탭을 처음 누를 때 재료 라벨(신연확) 계산이 폰에서 약 0.7~0.9초 걸려 멈칫함
  //  → 첫 화면이 다 그려진 뒤 폰이 쉬는 틈에 미리 계산해 둠(결과는 snpCache에 그대로, 화면은 안 바뀜)
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1500));
  //  달력 칸(기사 수·테마)도 날짜마다 같은 계산을 쓰므로 최근 40일치를 최신부터 하루씩 나눠서
  const warm = newsDates.filter((d) => d <= latestNews && d >= ymd(addDays(parse(latestNews), -40))).reverse();
  const warmNext = () => { const d = warm.shift(); if (!d) return; try { if (PREMARKET[d]) snpOf(d); } catch (e) {} idle(warmNext, { timeout: 4000 }); };
  setTimeout(() => idle(warmNext, { timeout: 8000 }), 2500);
})();
