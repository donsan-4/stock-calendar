(() => {
  "use strict";

  const EVENTS = window.EVENTS || [];
  const CATS = window.EVENT_CATEGORIES || {};
  const LEADERS = window.LEADERS || {};
  const DOW = ["일", "월", "화", "수", "목", "금", "토"];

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
  const todayStr = ymd(new Date());
  const fmtLong = (s) => { const d = parse(s); return `${d.getMonth() + 1}월 ${d.getDate()}일 (${DOW[d.getDay()]})`; };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ── 일정 인덱스 (여러 날 일정 펼치기) ──
  const byDate = {};
  EVENTS.forEach((e, i) => {
    const start = parse(e.date);
    const end = e.until ? parse(e.until) : start;
    for (let d = start; d <= end; d = addDays(d, 1)) {
      (byDate[ymd(d)] ||= []).push({ ...e, _i: i });
    }
  });
  const leaderDates = Object.keys(LEADERS).sort();
  const latestLeader = leaderDates.filter((d) => d <= todayStr).pop() || leaderDates[leaderDates.length - 1] || todayStr;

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
    hotOnly: store.get("hotOnly", false),
  };

  // URL 해시로 특정 날짜 공유: #2026-11-30 또는 #month/2026-12-01
  const readHash = () => {
    const h = decodeURIComponent(location.hash.slice(1));
    const m = h.match(/^(?:(leaders|events)(?:-(month|week))?\/)?(\d{4}-\d{2}-\d{2})?$/);
    if (!m) return;
    if (m[1]) state.section = m[1];
    if (m[2]) state.mode = m[2];
    if (m[3]) state.selected = m[3];
  };
  readHash();
  if (!["leaders", "events"].includes(state.section)) state.section = "leaders";
  if (!["month", "week"].includes(state.mode)) state.mode = "month";

  const resetAnchor = () => {
    const d = parse(state.selected);
    state.anchor = state.mode === "week" ? mondayOf(d) : new Date(d.getFullYear(), d.getMonth(), 1);
  };
  resetAnchor();

  const filtered = (ds) => (byDate[ds] || [])
    .filter((e) => !state.off.has(e.cat) && (!state.hotOnly || e.hot))
    .sort((a, b) => (b.hot ? 1 : 0) - (a.hot ? 1 : 0) || (a.time || "").localeCompare(b.time || "") || a._i - b._i);
  const allOn = (ds) => (byDate[ds] || []).slice().sort((a, b) => (b.hot ? 1 : 0) - (a.hot ? 1 : 0) || a._i - b._i);

  // ── DOM ──
  const $ = (id) => document.getElementById(id);
  const el = { cal: $("calendar"), detail: $("detail"), chips: $("chips"), filters: $("filters"), summary: $("sectorSummary"),
    label: $("periodLabel"), hot: $("hotOnly"), pop: $("popover"), popTitle: $("popTitle"), popList: $("popList") };

  const rateHtml = (r) => {
    if (r == null) return "";
    const cls = r >= 29.5 ? "rate limit" : r < 0 ? "rate neg" : "rate";
    return `<span class="${cls}">${r > 0 ? "+" : ""}${r.toFixed(2)}%</span>`;
  };
  const amtHtml = (a) => a == null ? "" : `<span class="${a >= 1000 ? "amt-big" : "amt-small"}">${a.toLocaleString()}억</span>`;
  const tt = (e) => e.mark ? `<mark class="hl">${esc(e.title)}</mark>` : esc(e.title);
  const catOf = (c) => CATS[c] || { label: c, color: "#94a3b8" };

  // ── 렌더 ──
  let lastView = "";
  function render() {
    document.querySelectorAll(".tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.section === state.section)));
    document.querySelectorAll("#modeSeg button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === state.mode)));
    document.body.dataset.section = state.section;
    $("sectionDesc").textContent = state.section === "leaders"
      ? "특징테마에서 고른 그날의 주도섹터와 주도주"
      : "증시 일정과 재료 · 빨간색은 핵심 일정";
    el.filters.hidden = state.section === "leaders";
    el.hot.checked = state.hotOnly;
    renderLabel();
    renderChips();
    renderSummary();
    if (state.mode === "week") renderWeek(); else renderMonth();
    renderDetail();
    // 보는 화면(탭/월·주/기간)이 바뀔 때만 살짝 페이드인
    const vk = `${state.section}|${state.mode}|${ymd(state.anchor)}`;
    if (vk !== lastView) { lastView = vk; el.cal.classList.remove("enter"); void el.cal.offsetWidth; el.cal.classList.add("enter"); }
    const h = `#${state.section}-${state.mode}/${state.selected}`;
    if (location.hash !== h) history.replaceState(null, "", h);
  }

  function renderLabel() {
    const a = state.anchor;
    if (state.mode === "week") {
      const e = addDays(a, 6);
      el.label.textContent = a.getMonth() === e.getMonth()
        ? `${a.getMonth() + 1}월 ${a.getDate()}–${e.getDate()}일`
        : `${a.getMonth() + 1}/${a.getDate()} – ${e.getMonth() + 1}/${e.getDate()}`;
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
    if (state.section === "leaders") return;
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
      ? `<div class="summary-row"><span class="lbl">이번 달 주도섹터</span>${items.map(([n, c]) =>
          `<span class="s-tag" style="--c:${sectorColor(n)}">${esc(n)} <b>${c}회</b></span>`).join("")}</div>`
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
        `<span class="st"><span class="sn">${esc(x.name)}</span>${x.rate != null ? `<span class="sr">${x.rate >= 29.5 ? "상한가" : "+" + x.rate.toFixed(1) + "%"}</span>` : ""}</span>`).join("")}</div>`).join("");
  }

  function renderMonth() {
    const first = state.anchor;
    const L5 = state.section === "leaders"; // 주도테마는 평일(월~금)만
    let start = mondayOf(first);
    if (L5 && (first.getDay() === 0 || first.getDay() === 6)) start = addDays(start, 7);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    const end = addDays(mondayOf(last), 6);
    const MAX = 4;
    const days = L5 ? ["월", "화", "수", "목", "금"] : ["월", "화", "수", "목", "금", "토", "일"];
    let html = `<div class="dow ${L5 ? "five" : ""}">${days.map((x) => `<div>${x}</div>`).join("")}</div><div class="grid ${L5 ? "five" : ""}">`;
    for (let d = new Date(start); d <= end; d = addDays(d, 1)) {
      if (L5 && (d.getDay() === 0 || d.getDay() === 6)) continue;
      const ds = ymd(d);
      const inMonth = d.getMonth() === first.getMonth();
      let body = "";
      if (state.section === "leaders") {
        body = sectorBlocks(ds);
      } else {
        const evs = filtered(ds);
        body = evs.slice(0, MAX).map(evRow).join("");
        if (evs.length > MAX) body += `<button class="more" data-more="${ds}">+${evs.length - MAX}개 더보기</button>`;
        if (evs.length) body += `<span class="mdots">${evs.slice(0, 6).map((e) => `<i style="--c:${e.hot ? "var(--hot)" : catOf(e.cat).color}"></i>`).join("")}</span>`;
      }
      html += `<div class="${cellClasses(d, inMonth)}" data-date="${ds}" role="button" tabindex="0" aria-label="${fmtLong(ds)}">
        <span class="dnum">${d.getDate()}</span>${body}</div>`;
    }
    el.cal.innerHTML = html + "</div>";
  }

  const evRow = (e) => `<div class="ev ${e.hot ? "hot" : ""}" style="--c:${e.hot ? "var(--hot)" : catOf(e.cat).color}" title="${esc(e.title)}">
    <span class="dot"></span><span class="t">${e.time ? `<b>${esc(e.time)}</b> ` : ""}${tt(e)}</span></div>`;

  function renderWeek() {
    const nDays = state.section === "leaders" ? 5 : 7;
    let html = `<div class="week ${nDays === 5 ? "five" : ""}">`;
    for (let i = 0; i < nDays; i++) {
      const d = addDays(state.anchor, i);
      const ds = ymd(d);
      const isL = state.section === "leaders";
      const evs = isL ? [] : filtered(ds);
      const secs = isL ? weekSectors(ds) : "";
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
      <ul>${s.stocks.map((x) => `<li><span>${esc(x.name)}</span>${x.rate != null ? rateHtml(x.rate) : ""}</li>`).join("")}</ul>
    </div>`).join("");
  }

  function eventsCard(ds, title = "이날 주요일정") {
    const evs = allOn(ds);
    if (!evs.length) return `<div class="card"><h3>${title}</h3><p class="muted">등록된 일정이 없습니다.</p></div>`;
    return `<div class="card"><h3>${title} <span class="badge">${evs.length}건</span></h3><ul class="day-events">${evs.map((e) => {
      const c = catOf(e.cat);
      return `<li class="${e.hot ? "hot" : ""}" style="--c:${e.hot ? "var(--hot)" : c.color}"><span class="dot"></span><span><span class="t">${tt(e)}</span><span class="c" style="--c:${c.color}">${esc(c.label)}</span></span></li>`;
    }).join("")}</ul></div>`;
  }

  function crossLink(ds) {
    const evs = allOn(ds);
    if (!evs.length) return "";
    const hot = evs.filter((e) => e.hot);
    return `<button class="xlink" data-goto="events">
      <span class="xl-k">이날 일정·재료</span>
      <span class="xl-v">${hot.length ? hot.slice(0, 2).map((e) => `<b>${tt(e)}</b>`).join(" · ") + (evs.length > hot.slice(0, 2).length ? ` 외 ${evs.length - hot.slice(0, 2).length}건` : "") : `${evs.length}건`}</span>
      <span class="xl-a">일정·재료 캘린더에서 보기 →</span></button>`;
  }

  function dayNav() {
    return `<div class="d-nav"><button class="icon-btn" data-step="-1" aria-label="이전 날"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><button class="icon-btn" data-step="1" aria-label="다음 날"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button></div>`;
  }

  function renderDetail() {
    const ds = state.selected;
    const L = LEADERS[ds];
    let html = `<div class="d-head"><div><span class="eyebrow">${state.section === "leaders" ? "Daily Leaders" : "Schedule"}</span><h2>${fmtLong(ds)} <span class="sub">${state.section === "leaders" ? "주도섹터 · 주도주" : "주요일정"}</span></h2></div>${dayNav()}</div>`;

    if (state.section !== "leaders") {
      html += eventsCard(ds, "주요일정");
      if (L) html += `<button class="xlink" data-goto="leaders">
        <span class="xl-k">이날 주도테마</span>
        <span class="xl-v">${L.sectors.map((s) => `<span class="s-tag" style="--c:${sectorColor(s.name)}">${esc(s.name)} <b>${s.stocks.map((x) => esc(x.name)).join(", ")}</b></span>`).join("")}</span>
        <span class="xl-a">주도테마 캘린더에서 보기 →</span></button>`;
      el.detail.innerHTML = html;
      return;
    }

    if (!L) {
      html += `<div class="empty"><strong>아직 기록이 없는 날이에요</strong>data/leaders.js 에 이 날짜(${ds})를 추가하면 여기에 표시됩니다.</div>`;
      html += crossLink(ds);
      el.detail.innerHTML = html;
      return;
    }

    const leadNames = new Map();
    L.sectors.forEach((s) => s.stocks.forEach((x) => leadNames.set(x.name, s.name)));

    // 주도섹터 카드
    html += `<div class="leads">${L.sectors.map((s, i) => `
      <article class="lead" style="--c:${sectorColor(s.name)}">
        <span class="rank"><b>${pad(i + 1)}</b>주도섹터</span>
        <h4>${esc(s.name)}</h4>
        ${s.reason ? `<p>${esc(s.reason)}</p>` : ""}
        <ul>${s.stocks.map((x) => `<li><span class="nm">${esc(x.name)}</span>${x.rate != null ? rateHtml(x.rate) : `<span class="na">특징주 표 외</span>`}${x.amount != null ? `<span class="amt">${x.amount.toLocaleString()}억</span>` : ""}</li>`).join("")}</ul>
      </article>`).join("")}</div>`;

    if (L.comment) html += `<div class="card"><h3>오늘의 한마디</h3><div class="comment">${esc(L.comment)}</div></div>`;

    // 특징테마
    if (L.themes?.length) {
      const leadSectorOfTheme = (t) => t.stocks.map((x) => leadNames.get(x.name)).find(Boolean);
      html += `<div class="card"><h3>오늘의 핫한 특징테마 <span class="badge">KRX 장마감</span></h3><div class="themes">${L.themes.map((t) => {
        const ls = leadSectorOfTheme(t);
        const c = ls ? sectorColor(ls) : "var(--accent)";
        return `<div class="theme ${ls ? "is-lead" : ""}" style="--c:${c}">
          <div class="theme-h"><strong>${esc(t.name)}${ls ? `<span class="lead-flag">주도</span>` : ""}</strong>${t.reason ? `<p>${esc(t.reason)}</p>` : ""}</div>
          <ul>${t.stocks.map((x) => `<li class="${leadNames.has(x.name) ? "lead-stock" : ""}"><span class="nm">${esc(x.name)}</span>${rateHtml(x.rate)}</li>`).join("")}</ul>
        </div>`;
      }).join("")}</div></div>`;
    }

    const table = (rows, numbered) => `<div class="tbl-wrap"><table><thead><tr>${numbered ? "<th></th>" : ""}<th>종목</th><th class="num">등락률</th><th class="num">거래대금</th><th>사유</th></tr></thead><tbody>${rows.map((r, i) => {
      const ls = leadNames.get(r.name);
      return `<tr>${numbered ? `<td class="rk">${i + 1}</td>` : ""}<td class="nm">${esc(r.name)}${ls ? `<span class="tag" style="--c:${sectorColor(ls)}">주도</span>` : ""}${r.ath ? `<span class="tag" style="--c:var(--hot)">사상최고</span>` : ""}</td>
        <td class="num">${rateHtml(r.rate)}</td><td class="num">${amtHtml(r.amount)}</td><td class="rs">${esc(r.reason)}</td></tr>`;
    }).join("")}</tbody></table></div>`;

    if (L.features?.length) html += `<div class="card"><h3>오늘의 특징주 <span class="badge">${L.features.length}종목</span></h3>${table(L.features, true)}<p class="tbl-note">거래대금 1,000억 이상은 굵게 표시</p></div>`;

    html += L.highs?.length
      ? `<div class="card"><h3>오늘의 신고가 <span class="badge">거래대금 500억 & +3% 이상</span></h3>${table(L.highs, false)}</div>`
      : `<div class="card"><h3>오늘의 신고가</h3><p class="muted">기록 없음</p></div>`;
    html += crossLink(ds);

    el.detail.innerHTML = html;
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
  document.querySelector(".tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-section]");
    if (!b) return;
    state.section = b.dataset.section; store.set("section", state.section);
    resetAnchor(); render();
  });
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
      const inMonth = leaderDates.filter((d) => d.startsWith(ymd(state.anchor).slice(0, 7)));
      state.selected = state.section === "leaders" && inMonth.length ? inMonth[inMonth.length - 1] : ymd(state.anchor);
      if (ymd(state.anchor).slice(0, 7) === todayStr.slice(0, 7) && state.section !== "leaders") state.selected = todayStr;
    }
    render();
  };
  $("prev").onclick = () => shift(-1);
  $("next").onclick = () => shift(1);
  $("today").onclick = () => { state.selected = state.section === "leaders" && !LEADERS[todayStr] ? latestLeader : todayStr; resetAnchor(); render(); };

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
  el.hot.addEventListener("change", () => { state.hotOnly = el.hot.checked; store.set("hotOnly", state.hotOnly); render(); });

  const selectDate = (ds, scroll) => {
    state.selected = ds;
    const d = parse(ds);
    if (state.mode !== "week" && (d.getMonth() !== state.anchor.getMonth() || d.getFullYear() !== state.anchor.getFullYear())) resetAnchor();
    render();
    if (scroll) el.detail.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  el.cal.addEventListener("click", (e) => {
    const more = e.target.closest("[data-more]");
    if (more) { e.stopPropagation(); openPopover(more.dataset.more, more); return; }
    const c = e.target.closest("[data-date]");
    if (c) selectDate(c.dataset.date, window.innerWidth <= 720 || state.mode === "week");
  });
  el.cal.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.dataset.date) { e.preventDefault(); selectDate(e.target.dataset.date, true); }
  });
  el.detail.addEventListener("click", (e) => {
    const s = e.target.closest("[data-step]");
    if (s) {
      let ds = ymd(addDays(parse(state.selected), +s.dataset.step));
      if (state.section === "leaders" && leaderDates.length) {
        // 기록 있는 날 사이를 이동
        const dir = +s.dataset.step;
        const next = dir > 0 ? leaderDates.find((d) => d > state.selected) : [...leaderDates].reverse().find((d) => d < state.selected);
        if (next) ds = next;
      }
      if (state.mode === "week") { state.selected = ds; state.anchor = mondayOf(parse(ds)); render(); } else selectDate(ds);
      return;
    }
    const g = e.target.closest("[data-goto]");
    if (g) { state.section = g.dataset.goto; store.set("section", state.section); resetAnchor(); render(); window.scrollTo({ top: 0, behavior: "smooth" }); }
  });

  el.pop.addEventListener("click", (e) => { if (e.target === el.pop || e.target.closest("#popClose")) closePopover(); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closePopover();
    if (e.target.matches("input, textarea")) return;
    if (e.key === "ArrowLeft" && e.altKey) shift(-1);
    if (e.key === "ArrowRight" && e.altKey) shift(1);
  });
  window.addEventListener("hashchange", () => { readHash(); resetAnchor(); render(); });

  // ── 테마 (라이트/다크) ──
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const isDark = () => (document.documentElement.dataset.theme || (mq.matches ? "dark" : "light")) === "dark";
  const syncThemeBtn = () => {
    const dark = isDark();
    $("themeBtn").setAttribute("aria-label", dark ? "라이트 모드로 전환" : "다크 모드로 전환");
    document.querySelector('meta[name="theme-color"]').setAttribute("content", dark ? "#07100d" : "#0b1a15");
  };
  $("themeBtn").addEventListener("click", () => {
    const next = isDark() ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    store.set("theme", next);
    syncThemeBtn();
  });
  mq.addEventListener?.("change", syncThemeBtn);
  syncThemeBtn();

  // ── 상단 히어로: 최근 주도섹터 + 다가오는 핵심 일정 ──
  function renderHero() {
    const L = LEADERS[latestLeader];
    const d = parse(latestLeader);
    $("updated").innerHTML = L ? `<i></i>${d.getMonth() + 1}.${pad(d.getDate())} (${DOW[d.getDay()]})<span class="u-long"> 장마감 반영</span>` : "";
    let html = "";
    if (L) {
      html += `<div class="hero-head"><span class="eyebrow">Latest · ${fmtLong(latestLeader)}</span><h2>최근 주도섹터</h2></div>
        <div class="hero-tiles">${L.sectors.map((s, i) => {
          const top = s.stocks.find((x) => x.rate != null);
          return `<button class="hero-tile" data-hero="leaders" style="--c:${sectorColor(s.name)}">
            <span class="ht-top"><span class="ht-rank">${pad(i + 1)}</span>${top ? rateHtml(top.rate) : ""}</span>
            <strong>${esc(s.name)}</strong>
            ${s.reason ? `<span class="ht-reason">${esc(s.reason)}</span>` : ""}
            <span class="ht-stocks">${s.stocks.map((x) => `<span>${esc(x.name)}</span>`).join("")}</span>
          </button>`;
        }).join("")}`;
    }
    const upcoming = [];
    for (let i = 0, t = parse(todayStr); i < 10 && upcoming.length < 4; i++, t = addDays(t, 1)) {
      const ds = ymd(t);
      (byDate[ds] || []).filter((e) => e.hot && (e.date === ds || i === 0)).forEach((e) => upcoming.length < 4 && upcoming.push({ ...e, _d: ds }));
    }
    if (upcoming.length) {
      html += `${L ? "" : `<div class="hero-tiles">`}<button class="hero-tile ev-tile" data-hero="events">
        <span class="ht-top"><span class="ht-rank">UPCOMING</span><span class="ht-cnt">핵심 일정</span></span>
        <ul>${upcoming.map((e) => { const x = parse(e._d); return `<li><b>${x.getMonth() + 1}/${x.getDate()}</b><span>${tt(e)}</span></li>`; }).join("")}</ul>
      </button>`;
    }
    $("hero").innerHTML = html + (html ? "</div>" : "");
  }
  $("hero").addEventListener("click", (e) => {
    const t = e.target.closest("[data-hero]");
    if (!t) return;
    state.section = t.dataset.hero; store.set("section", state.section);
    state.selected = state.section === "leaders" ? latestLeader : todayStr;
    resetAnchor(); render();
    document.querySelector(".controls").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  renderHero();

  render();
})();
