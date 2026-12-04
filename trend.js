/* 테마 뉴스 관심도: trend-data 브랜치의 trend.json(약 30분마다 자동 갱신)을 읽어 보여줍니다.
 * ?demo=1 을 붙이면 화면 확인용 예시 데이터(data/trend-demo.json)를 씁니다. */
(() => {
  "use strict";
  const DEMO = /[?&]demo=1/.test(location.search);
  const SRC = DEMO ? "data/trend-demo.json" : "https://raw.githubusercontent.com/donsan-4/stock-calendar/trend-data/trend.json";
  const HOT_RATIO = 1.5, HOT_MIN = 10;
  const PRE_RATIO = 1.5, PRE_MIN = 3; // 장전 기사: 평소(최근 7거래일 장전 평균)의 1.5배·3건 이상이면 카드로
  const DOD_MIN = 5; // 전날 24시간 기사가 이보다 적으면 전날 대비를 %가 아니라 건수 차이(+20건)로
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

  const isWeekend = (ds) => { const w = new Date(ds + "T00:00:00Z").getUTCDay(); return w === 0 || w === 6; };

  // 키워드 하나의 지표 계산
  function stats(k, now) {
    const h = k.hours || {}, d = k.days || {};
    const sumHours = (from, to) => { let s = 0, n = 0; for (let t = from; t < to; t += HOUR) { const v = h[kstHour(t)]; if (v != null) { s += v; n++; } } return { s, n }; };
    const cur = Math.floor(now / HOUR) * HOUR + HOUR; // 지금 시각이 든 칸까지 포함
    const a = sumHours(cur - DAY, cur), b = sumHours(cur - 2 * DAY, cur - DAY);
    const last24 = a.n >= 12 ? a.s : null;
    const prev24 = b.n >= 20 ? b.s : null;
    const today = kstDate(now);
    // 평소: 평일·주말을 따로 평균(평일은 오늘 전 최근 평일 7일, 주말은 최근 주말 4일)낸 뒤,
    // 최근 24시간 창이 평일·주말에 걸친 시간 비율대로 섞어 '이 24시간에 평소라면 나왔을 기사 수'를 만든다.
    // (토요일 새벽의 24시간은 대부분 금요일이라 평일 기준, 월요일 아침은 대부분 일요일이라 주말 기준이 된다)
    const avgOf = (weekend, n, min) => {
      const v = Object.keys(d).filter((x) => x < today && isWeekend(x) === weekend).sort().slice(-n).map((x) => d[x]);
      return v.length >= min ? v.reduce((x, y) => x + y, 0) / v.length : null;
    };
    const wkAvg = avgOf(false, 7, 3), weAvg = avgOf(true, 4, 2);
    let wkHours = 0;
    for (let t = cur - DAY; t < cur; t += HOUR) if (!isWeekend(kstDate(t))) wkHours++;
    const weHours = 24 - wkHours;
    let base = null;
    if (wkAvg != null && (weHours === 0 || weAvg != null)) base = (wkAvg * wkHours + (weAvg ?? 0) * weHours) / 24;
    else if (wkHours === 0 && weAvg != null) base = weAvg;
    const baseLbl = weHours > wkHours ? "주말 평균" : wkHours === 24 ? "평일 평균" : "평소";
    const series = [];
    for (let i = 29; i >= 0; i--) { const ds = kstDate(now - i * DAY); series.push({ d: ds, n: d[ds] ?? null, today: i === 0 }); }
    return {
      k, last24, prev24, base, baseLbl,
      dod: last24 != null && prev24 >= DOD_MIN ? (last24 - prev24) / prev24 : null,
      diff: last24 != null && prev24 != null && prev24 < DOD_MIN ? last24 - prev24 : null, // 전날이 너무 적으면 %가 과장돼서 건수 차이로
      ratio: last24 != null && base != null ? last24 / Math.max(base, 3) : null, // 평소가 3건 미만이면 3건으로 보고 나눔(배수 과장 방지)
      series,
    };
  }

  const diffTxt = (n) => `${n > 0 ? "+" : ""}${n}건`;
  // 장전 기사(전날 16시~그날 9시): 지금 쌓이는 창이 있으면 그것, 아니면 가장 최근 창
  function preStats(k) {
    const p = k.pre || {}, keys = Object.keys(p).sort();
    if (!keys.length) return null;
    const cur = k.preLive && p[k.preLive] != null ? k.preLive : keys[keys.length - 1];
    const past = keys.filter((d) => d < cur).slice(-7).map((d) => p[d]);
    const base = past.length >= 3 ? past.reduce((a, b) => a + b, 0) / past.length : null;
    return { date: cur, n: p[cur], live: cur === k.preLive, base, ratio: base != null ? p[cur] / Math.max(base, 1) : null };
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

  // 관련 종목: 대표 종목(data/trend-stocks.js) + 내가 고른 최근 30일 주도주(data/leaders.js 섹터 중 키워드와 맞는 것, 거래대금 순)
  const CODES = window.STOCK_CODES || {};
  const isMobile = () => matchMedia("(max-width: 900px), (pointer: coarse)").matches;
  const stockUrl = (name) => {
    const code = CODES[name];
    if (code) return isMobile() ? `https://m.stock.naver.com/domestic/stock/${code}/total` : `https://finance.naver.com/item/main.naver?code=${code}`;
    return `https://search.naver.com/search.naver?query=${encodeURIComponent(name + " 주가")}`;
  };
  const stockA = (name, extra = "") => `<a class="tr-stk" href="${esc(stockUrl(name))}" target="_blank" rel="noopener" title="${esc(name)} 차트 보기 (네이버증권)">${esc(name)}${extra}</a>`;
  function recentLeaders(k, now) {
    const L = window.LEADERS || {}, words = [...(k.q || []), ...String(k.name).split("·")].map((w) => w.replace(/\s+/g, "").toLowerCase()).filter((w) => w.length >= 2);
    const since = kstDate(now - 30 * DAY), best = new Map();
    for (const [d, day] of Object.entries(L)) {
      if (d < since) continue;
      for (const sec of day.sectors || []) {
        const nm = String(sec.name).replace(/\s+/g, "").toLowerCase();
        if (!words.some((w) => nm.includes(w) || w.includes(nm))) continue;
        for (const st of sec.stocks || []) {
          const cur = best.get(st.name);
          if (!cur || (st.amount || 0) > cur.amount) best.set(st.name, { name: st.name, amount: st.amount || 0, d });
        }
      }
    }
    return [...best.values()].sort((a, b) => b.amount - a.amount).slice(0, 3);
  }
  function relatedStocks(k, now) {
    const picks = (window.TREND_STOCKS || {})[k.id] || [];
    const leads = recentLeaders(k, now);
    if (!picks.length && !leads.length) return "";
    const leadHtml = leads.map((x) => stockA(x.name, `<small>${md(x.d)}${x.amount ? ` · ${nf(x.amount)}억` : ""}</small>`)).join("");
    const pickHtml = picks.filter((n) => !leads.some((x) => x.name === n)).map((n) => stockA(n)).join("");
    return `<div class="tr-stocks">
      ${leads.length ? `<div class="tr-stk-row"><span class="tr-stk-lbl">최근 주도주</span>${leadHtml}</div>` : ""}
      ${pickHtml ? `<div class="tr-stk-row"><span class="tr-stk-lbl">대표 종목</span>${pickHtml}</div>` : ""}
    </div>`;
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
      <div class="tr-chart-h"><b>최근 30일 하루 기사 수</b><span>${s.base ? `점선 = ${s.baseLbl} ${nf(Math.round(s.base))}건 · ` : ""}막대를 누르면 건수</span></div>
      <svg class="tr-bars" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(s.k.name)} 최근 30일 하루 기사 수">${base}${bars}</svg>
      <div class="tr-axis" aria-hidden="true">${lbl}</div>
      <p class="tr-q">찾는 낱말: ${q.map((w) => `<a href="https://search.naver.com/search.naver?where=news&sort=1&query=${encodeURIComponent(w)}" target="_blank" rel="noopener">${esc(w)}</a>`).join(" · ")}</p>
      ${news ? `<ul class="tr-news">${news}</ul>` : ""}
      ${relatedStocks(s.k, now)}
    </div>`;
  }

  let DATA = null, sortBy = "ratio", open = new Set();
  try { sortBy = JSON.parse(localStorage.getItem("sc:trendSort")) || "ratio"; } catch {}

  function render() {
    const now = DATA.updated || Date.now();
    const all = (DATA.keywords || []).map((k) => stats(k, now));
    $("trDemo").hidden = !DATA.demo;
    $("trTime").textContent = `${md(kstDate(now))} ${new Date(now + KST).toISOString().slice(11, 16)} 기준 · 키워드 ${all.length}개`;

    const hot = all.filter((s) => s.ratio != null && s.ratio >= HOT_RATIO && s.last24 >= HOT_MIN).sort((a, b) => b.ratio - a.ratio).slice(0, 6);
    $("trHot").hidden = !hot.length;
    $("trHotRow").innerHTML = hot.map((s) => `<button class="tr-hot-card" data-open="${s.k.id}">
        <span class="tr-hot-name">${esc(s.k.name)}</span>
        <span class="tr-hot-ratio">평소의 <b>${s.ratio.toFixed(1)}배</b></span>
        <span class="tr-hot-n"><span>24시간 ${nf(s.last24)}건</span><i>·</i><span>${s.baseLbl} ${nf(Math.round(s.base))}건</span></span>
        ${spark(s, 160, 34)}
      </button>`).join("");

    // 장 시작 전에 기사가 몰린 테마
    const pres = all.map((s) => ({ s, p: preStats(s.k) })).filter((x) => x.p);
    const preDate = pres.map((x) => x.p.date).sort().pop();
    const preHot = pres.filter((x) => x.p.date === preDate && x.p.ratio != null && x.p.ratio >= PRE_RATIO && x.p.n >= PRE_MIN).sort((a, b) => b.p.ratio - a.p.ratio).slice(0, 6);
    $("trPre").hidden = !preHot.length;
    if (preDate) $("trPreWhen").textContent = `${md(preDate)}(${wd(preDate)}) 장 시작 전${pres.some((x) => x.p.live && x.p.date === preDate) ? " · 지금까지" : ""}`;
    $("trPreRow").innerHTML = preHot.map(({ s, p }) => `<button class="tr-hot-card" data-open="${s.k.id}">
        <span class="tr-hot-name">${esc(s.k.name)}</span>
        <span class="tr-hot-ratio">평소의 <b>${p.ratio.toFixed(1)}배</b></span>
        <span class="tr-hot-n"><span>장전 ${nf(p.n)}건</span><i>·</i><span>평소 ${nf(Math.round(p.base * 10) / 10)}건</span></span>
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
          <span class="tr-name">${esc(s.k.name)}${s.k.stale ? `<i>갱신 지연</i>` : ""}<small>${esc(s.k.group)}</small></span>
          <span class="num tr-n">${s.last24 == null ? "–" : nf(s.last24)}<small>건</small></span>
          <span class="num tr-dod ${s.dod > 0.15 || s.diff > 0 ? "up" : s.dod < -0.15 || s.diff < 0 ? "down" : ""}"><em>전날</em>${s.diff != null ? diffTxt(s.diff) : pctTxt(s.dod)}</span>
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
  $("trPreRow").addEventListener("click", (e) => {
    const b = e.target.closest("[data-open]"); if (!b) return;
    open.add(b.dataset.open); render();
    $("kw-" + b.dataset.open)?.scrollIntoView({ behavior: "smooth", block: "center" });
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

  fetch(`${SRC}?t=${Math.floor(Date.now() / 300000)}`, { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then((j) => { DATA = j; render(); })
    .catch(() => { $("trEmpty").hidden = false; });
})();
