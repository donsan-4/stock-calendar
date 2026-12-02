/* 테마 뉴스 관심도: trend-data 브랜치의 trend.json(약 30분마다 자동 갱신)을 읽어 보여줍니다.
 * ?demo=1 을 붙이면 화면 확인용 예시 데이터(data/trend-demo.json)를 씁니다. */
(() => {
  "use strict";
  const DEMO = /[?&]demo=1/.test(location.search);
  const SRC = DEMO ? "data/trend-demo.json" : "https://raw.githubusercontent.com/donsan-4/stock-calendar/trend-data/trend.json";
  const HOT_RATIO = 1.5, HOT_MIN = 10;
  // 기사는 늘었는데 돈은 아직: 직전 거래일 주도섹터·특징테마(data/leaders.js) 중 이 키워드 테마 종목들의 거래대금 합이 이보다 작으면 표시
  const QUIET_AMT = 1000; // 억
  const MOVERS = "https://raw.githubusercontent.com/donsan-4/stock-calendar/movers-data/movers/latest.json";
  // 키워드 → 주도섹터·특징테마 이름에서 찾을 낱말 (없으면 키워드 이름·검색어)
  const THEME_TERMS = {
    aidc: ["데이터센터"], grid: ["전력", "전선", "변압기"], smr: ["원전", "SMR", "원자력"], battery: ["2차전지", "이차전지", "배터리"],
    drone: ["드론", "UAM"], quantum: ["양자"], security: ["보안", "해킹"], space: ["우주", "스페이스X"], ship: ["조선"],
    obesity: ["비만"], licensing: ["기술수출", "기술이전"], beauty: ["화장품", "뷰티"], nk: ["남북", "대북"], stable: ["스테이블"],
  };
  const HOUR = 3600e3, DAY = 24 * HOUR, KST = 9 * HOUR;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const kstHour = (t) => new Date(t + KST).toISOString().slice(0, 13);
  const kstDate = (t) => new Date(t + KST).toISOString().slice(0, 10);
  const nf = (n) => n.toLocaleString("ko-KR");
  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
  const WD = "일월화수목금토";
  const wd = (d) => WD[new Date(d + "T00:00:00Z").getUTCDay()];
  const ago = (t, now) => { const m = Math.max(0, Math.round((now - t) / 60e3)); return m < 60 ? `${m}분 전` : m < 1440 ? `${Math.floor(m / 60)}시간 전` : `${Math.floor(m / 1440)}일 전`; };

  // 테마 전환 (캘린더와 같은 저장값 공유)
  const mq = matchMedia("(prefers-color-scheme: dark)");
  const isDark = () => (document.documentElement.dataset.theme || (mq.matches ? "dark" : "light")) === "dark";
  const syncTheme = () => document.querySelector('meta[name="theme-color"]').setAttribute("content", isDark() ? "#07100d" : "#f3f4f1");
  $("themeBtn").addEventListener("click", () => {
    const next = isDark() ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("sc:theme", JSON.stringify(next)); } catch {}
    syncTheme();
  });
  syncTheme();

  // 키워드 하나의 지표 계산
  function stats(k, now) {
    const h = k.hours || {}, d = k.days || {};
    const sumHours = (from, to) => { let s = 0, n = 0; for (let t = from; t < to; t += HOUR) { const v = h[kstHour(t)]; if (v != null) { s += v; n++; } } return { s, n }; };
    const cur = Math.floor(now / HOUR) * HOUR + HOUR; // 지금 시각이 든 칸까지 포함
    const a = sumHours(cur - DAY, cur), b = sumHours(cur - 2 * DAY, cur - DAY);
    const last24 = a.n >= 12 ? a.s : null;
    const prev24 = b.n >= 20 ? b.s : null;
    const today = kstDate(now);
    const past = Object.keys(d).filter((x) => x < today).sort().slice(-7).map((x) => d[x]);
    const base = past.length >= 3 ? past.reduce((x, y) => x + y, 0) / past.length : null;
    const series = [];
    for (let i = 29; i >= 0; i--) { const ds = kstDate(now - i * DAY); series.push({ d: ds, n: d[ds] ?? null, today: i === 0 }); }
    return {
      k, last24, prev24, base,
      dod: last24 != null && prev24 ? (last24 - prev24) / prev24 : null,
      ratio: last24 != null && base ? last24 / base : null,
      series,
    };
  }

  const pctTxt = (v) => v == null ? "–" : `${v > 0 ? "+" : ""}${Math.round(v * 100)}%`;
  const ratioTxt = (v) => v == null ? "–" : `${v.toFixed(1)}배`;
  const ratioCls = (v) => v == null ? "" : v >= HOT_RATIO ? "hot" : v >= 1.15 ? "up" : v <= 0.7 ? "low" : "";

  // 30일 스파크라인(오늘은 진행 중이라 점선)
  function spark(s, W = 120, H = 30) {
    const pts = s.series.filter((p) => p.n != null && !p.today);
    if (pts.length < 2) return `<span class="tr-nospark">기록 쌓는 중</span>`;
    const max = Math.max(...pts.map((p) => p.n), 1);
    const x = (i) => (i / 29) * (W - 4) + 2, y = (n) => H - 3 - (n / max) * (H - 6);
    const idx = (p) => s.series.indexOf(p);
    const line = pts.map((p) => `${x(idx(p)).toFixed(1)},${y(p.n).toFixed(1)}`).join(" ");
    const last = pts[pts.length - 1];
    return `<svg class="tr-spark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline points="${line}"/><circle cx="${x(idx(last)).toFixed(1)}" cy="${y(last.n).toFixed(1)}" r="2.6"/></svg>`;
  }

  // 펼쳤을 때: 30일 막대 + 최신 기사
  function detail(s, now) {
    const ser = s.series, max = Math.max(...ser.map((p) => p.n || 0), 1);
    const W = 600, H = 140, pad = 2, bw = (W - 8) / 30;
    const y = (n) => H - pad - (n / max) * (H - pad - 10);
    const bars = ser.map((p, i) => {
      if (p.n == null) return "";
      const x = 4 + i * bw + 1, top = y(p.n), h = Math.max(1.5, H - pad - top);
      return `<rect class="${p.today ? "today" : ""}" x="${x.toFixed(1)}" y="${top.toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${h.toFixed(1)}" rx="2" data-tip="${md(p.d)}(${wd(p.d)})${p.today ? " 지금까지" : ""} · ${nf(p.n)}건"/>`;
    }).join("");
    const base = s.base ? `<line class="tr-base" x1="4" x2="${W - 4}" y1="${y(s.base).toFixed(1)}" y2="${y(s.base).toFixed(1)}"/>` : "";
    const lbl = [0, 7, 14, 21, 29].map((i) => `<span style="left:${(((4 + i * bw + bw / 2) / W) * 100).toFixed(2)}%">${i === 29 ? "오늘" : md(ser[i].d)}</span>`).join("");
    const news = (s.k.latest || []).map((n) => `<li><a href="${esc(n.link)}" target="_blank" rel="noopener nofollow">${esc(n.title)}</a><span>${ago(n.t, now)}</span></li>`).join("");
    const q = s.k.q || [s.k.name];
    return `<div class="tr-detail">
      <div class="tr-chart-h"><b>최근 30일 하루 기사 수</b><span>${s.base ? `점선 = 7일 평균 ${nf(Math.round(s.base))}건 · ` : ""}막대를 누르면 건수</span></div>
      <svg class="tr-bars" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(s.k.name)} 최근 30일 하루 기사 수">${base}${bars}</svg>
      <div class="tr-axis" aria-hidden="true">${lbl}</div>
      <p class="tr-q">세는 검색어: ${q.map((w) => `<a href="https://search.naver.com/search.naver?where=news&sort=1&query=${encodeURIComponent(w)}" target="_blank" rel="noopener">${esc(w)}</a>`).join(" · ")}</p>
      ${news ? `<ul class="tr-news">${news}</ul>` : ""}
    </div>`;
  }

  // 직전 거래일(오늘 기록이 있으면 오늘) 이 키워드 테마의 거래대금 합
  const MOVER_AMT = {};
  function money(k, now) {
    const L = window.LEADERS || {};
    const date = Object.keys(L).filter((d) => d <= kstDate(now)).sort().pop();
    if (!date) return null;
    const day = L[date], terms = (THEME_TERMS[k.id] || [k.name, ...(k.q || [])]).map((t) => t.toLowerCase());
    const hit = (name) => terms.some((t) => String(name || "").toLowerCase().includes(t));
    const amtOf = {};
    for (const x of [...(day.features || []), ...(day.highs || [])]) if (x.amount) amtOf[x.name] = x.amount;
    const stocks = new Map();
    for (const b of [...(day.sectors || []), ...(day.themes || [])]) {
      if (!hit(b.name)) continue;
      for (const x of b.stocks || []) stocks.set(x.name, x.amount ?? amtOf[x.name] ?? MOVER_AMT[x.name] ?? stocks.get(x.name) ?? 0);
    }
    let amt = 0; for (const v of stocks.values()) amt += v;
    return { date, amt: Math.round(amt), n: stocks.size };
  }
  const isQuiet = (s) => s.ratio != null && s.ratio >= HOT_RATIO && s.last24 >= HOT_MIN && s.money && s.money.amt < QUIET_AMT;
  const quietTag = (s) => isQuiet(s)
    ? `<i class="tr-quiet" title="${md(s.money.date)} 이 테마 주도·특징 종목 거래대금 합 ${s.money.n ? nf(s.money.amt) + "억" : "없음"} (1,000억 미만)">기사 증가·거래대금 조용</i>` : "";

  let DATA = null, sortBy = "ratio", open = new Set();
  try { sortBy = JSON.parse(localStorage.getItem("sc:trendSort")) || "ratio"; } catch {}

  function render() {
    const now = DATA.updated || Date.now();
    const all = (DATA.keywords || []).map((k) => ({ ...stats(k, now), money: money(k, now) }));
    $("trDemo").hidden = !DATA.demo;
    $("trTime").textContent = `${md(kstDate(now))} ${new Date(now + KST).toISOString().slice(11, 16)} 기준 · 키워드 ${all.length}개`;

    const hot = all.filter((s) => s.ratio != null && s.ratio >= HOT_RATIO && s.last24 >= HOT_MIN).sort((a, b) => b.ratio - a.ratio).slice(0, 6);
    $("trHot").hidden = !hot.length;
    $("trHotRow").innerHTML = hot.map((s) => `<button class="tr-hot-card" data-open="${s.k.id}">
        <span class="tr-hot-name">${esc(s.k.name)}${quietTag(s)}</span>
        <span class="tr-hot-ratio">평소의 <b>${s.ratio.toFixed(1)}배</b></span>
        <span class="tr-hot-n"><span>24시간 ${nf(s.last24)}건</span><i>·</i><span>7일 평균 ${nf(Math.round(s.base))}건</span></span>
        ${spark(s, 160, 34)}
      </button>`).join("");

    const sorted = [...all];
    const by = (f) => (a, b) => (f(b) ?? -1) - (f(a) ?? -1);
    if (sortBy === "count") sorted.sort(by((s) => s.last24));
    else if (sortBy === "ratio") sorted.sort(by((s) => s.ratio));
    document.querySelectorAll("#trSort button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.sort === sortBy)));

    let html = "", g = null;
    for (const s of sorted) {
      if (sortBy === "group" && s.k.group !== g) { g = s.k.group; html += `<div class="tr-group">${esc(g)}</div>`; }
      const on = open.has(s.k.id);
      html += `<div class="tr-row${on ? " open" : ""}" id="kw-${s.k.id}">
        <button class="tr-line" data-id="${s.k.id}" aria-expanded="${on}">
          <span class="tr-name">${esc(s.k.name)}${s.k.stale ? `<i>갱신 지연</i>` : ""}<small>${esc(s.k.group)}</small>${quietTag(s)}</span>
          <span class="num tr-n">${s.last24 == null ? "–" : nf(s.last24)}<small>건</small></span>
          <span class="num tr-dod ${s.dod > 0.15 ? "up" : s.dod < -0.15 ? "down" : ""}"><em>전날</em>${pctTxt(s.dod)}</span>
          <span class="num tr-ratio ${ratioCls(s.ratio)}"><em>평소</em>${ratioTxt(s.ratio)}</span>
          <span class="tr-col-spark">${spark(s)}</span>
        </button>
        ${on ? detail(s, now) : ""}
      </div>`;
    }
    $("trRows").innerHTML = html;
    $("trList").hidden = false;
  }

  $("trSort").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    sortBy = b.dataset.sort;
    try { localStorage.setItem("sc:trendSort", JSON.stringify(sortBy)); } catch {}
    render();
  });
  $("trRows").addEventListener("click", (e) => {
    const b = e.target.closest(".tr-line"); if (!b) return;
    const id = b.dataset.id; open.has(id) ? open.delete(id) : open.add(id);
    render();
  });
  $("trHotRow").addEventListener("click", (e) => {
    const b = e.target.closest("[data-open]"); if (!b) return;
    open.add(b.dataset.open); render();
    $("kw-" + b.dataset.open)?.scrollIntoView({ behavior: "smooth", block: "center" });
  });

  // 막대 툴팁 (마우스·터치)
  const tip = $("trTip");
  const showTip = (e) => {
    const r = e.target.closest("rect[data-tip]");
    if (!r) { tip.hidden = true; return; }
    tip.textContent = r.dataset.tip; tip.hidden = false;
    const bb = r.getBoundingClientRect();
    tip.style.left = `${Math.min(innerWidth - tip.offsetWidth - 8, Math.max(8, bb.left + bb.width / 2 - tip.offsetWidth / 2))}px`;
    tip.style.top = `${bb.top + scrollY - tip.offsetHeight - 8}px`;
  };
  document.addEventListener("pointerover", showTip);
  document.addEventListener("pointerdown", showTip);
  document.addEventListener("scroll", () => (tip.hidden = true), { passive: true });

  // 키움 거래대금 상위(평일 15:50) — 주도섹터 기록에 거래대금이 없는 종목 보충용. 못 받아도 그냥 진행
  const movers = fetch(`${MOVERS}?t=${Math.floor(Date.now() / 300000)}`, { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : {}))
    .then((j) => { for (const list of Object.values(j)) if (Array.isArray(list)) for (const x of list) if (x.name && x.amt_eok) MOVER_AMT[x.name] = Math.round(x.amt_eok); })
    .catch(() => {});
  Promise.all([fetch(`${SRC}?t=${Math.floor(Date.now() / 300000)}`, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : Promise.reject(r.status))), movers])
    .then(([j]) => { DATA = j; render(); })
    .catch(() => { $("trEmpty").hidden = false; });
})();
