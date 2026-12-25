/* 실시간 주도테마 레이더 화면 (radar.html) — 엔진은 radar.js(Radar.build·compare) */
(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const RAW = "https://raw.githubusercontent.com/donsan-4/stock-calendar/movers-data/";
  const kDay = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  // 12-09: 중계 서버(relay.js)가 있으면 최신 번호 고정 주소로(브랜치 raw는 5분 묵힘)
  const get = (p) => (window.dsMovers ? window.dsMovers(p) : fetch(`${RAW}${p}?t=${Math.floor(Date.now() / 60000)}`, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null))).catch(() => null);
  const money = (v) => (v >= 10000 ? `${(v / 10000).toFixed(1)}조` : `${Math.round(v).toLocaleString()}억`);
  const isUL = (r) => r >= 29.5 && r <= 30.5; // 상한가는 +29.5~30.5%만(신규상장 첫날 등은 등락률 그대로)
  const naver = (code) => `https://m.stock.naver.com/domestic/stock/${code}/total`;
  const stk = (x, cls = "") => `<a class="stk ${cls}" href="${naver(x.code)}" target="_blank" rel="noopener">${esc(x.name)}</a>`;
  const SHOW = 4;
  // 테마 색 = 앱 톤에 맞춘 진한 색(12-07 사용자: 파스텔은 밋밋, 네온 터미널은 앱과 동떨어짐 → 중간). 붉은 톤 X — 등락률 빨강과 안 겹치게
  const COLORS = ["#0EA5C6", "#5FA316", "#7C5CE0", "#E0A010", "#2F7FE0", "#C94FB0", "#13A383", "#E57A23"];
  // 국장 휴장일(app.js, race-page.js, lesson.js 와 같은 목록, 시험이 같은지 확인): 이날 파일은 직전 거래일 값이라 날짜 목록에서 뺌(12-25)
  const KR_OFF = new Set(["2026-12-25", "2026-12-31", "2027-01-01", "2027-02-08", "2027-02-09", "2027-03-01", "2027-05-05", "2027-05-13", "2027-08-16", "2027-09-14", "2027-09-15", "2027-09-16", "2027-10-04", "2027-10-11", "2027-12-27", "2027-12-31"]);
  let FILE = null, NEWS = null, R = null, atIdx = -1, sortBy = "sum";
  const open = new Set();

  // 다크 모드 버튼(다른 하위 페이지와 같음)
  $("themeBtn")?.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("sc:theme", JSON.stringify(next)); } catch {}
  });

  // 날짜: 오늘(한투 kis-latest) + movers-data intraday 폴더의 지난 날
  async function dates() {
    const out = new Set();
    try {
      for (const name of await (window.dsList ? window.dsList("intraday") : fetch("https://api.github.com/repos/donsan-4/stock-calendar/contents/intraday?ref=movers-data").then((r) => (r.ok ? r.json() : [])).then((a) => a.map((x) => x.name)))) { const m = name.match(/^(?:kis-)?(\d{4}-\d{2}-\d{2})\.json$/); if (m) out.add(m[1]); }
    } catch {}
    return [...out].sort().reverse();
  }
  async function loadDay(d) {
    const latest = await get("intraday/kis-latest.json");
    let f = latest?.date === d ? latest : (await get(`intraday/kis-${d}.json`)) || (await get(`intraday/${d}.json`));
    if (!f && d === kDay()) f = await get("intraday/latest.json"); // 한투가 비면 노트북 키움
    f = f?.date === d ? f : null;
    // 08:00~09:00 NXT 프리도 앞에 붙임(12-24 사용자 "8시부터 되게")
    let p = await get("intraday/kis-pre.json");
    if (p?.date !== d) p = d < kDay() ? await get(`intraday/kis-pre-${d}.json`) : null;
    FILE = Radar.withPre(f, p?.date === d ? p : null);
    NEWS = await get(`intraday/radar-news-${d}.json`); window.RADAR_THEME = (await get(`intraday/radar-theme-${d}.json`)) || {}; window.RADAR_GROUP = await get(`intraday/radar-group-${d}.json`);
  }

  // 종목 한 줄: 이름·등락률 / 아래 작게 상한가 시각·거래대금 (모바일 두 칸에서도 안 잘리게, 12-07 사용자 "두 줄로 한눈에")
  function rate(x) {
    return isUL(x.rate) ? `<span class="r ul">상한가</span>` : `<span class="r">+${x.rate.toFixed(1)}%</span>`;
  }
  // 종목 칸(12-08 사용자: 티마처럼 한눈에) = 1줄 이름·등락률 / 2줄 현재가·상한가 시각·대금 / 3줄 카드 폭 가득 가로 일봉 막대
  //   막대: 가운데 세로선 = 전일 종가, 굵은 몸통 = 시가→현재가(오르면 빨강, 시가보다 밀리면 파랑), 가는 선 = 저가~고가. 눈금 ±30%
  const pos = (v) => Math.max(0, Math.min(100, 50 + (v / 30) * 50));
  function dayBar(x) {
    const cur = x.rate, o = x.open ?? 0, h = Math.max(x.high ?? cur, cur, o), l = Math.min(x.low ?? Math.min(o, cur), cur, o);
    const a = pos(Math.min(o, cur)), b = pos(Math.max(o, cur));
    return `<span class="db${cur < o ? " dn" : ""}"><i class="w" style="left:${pos(l)}%;width:${pos(h) - pos(l)}%"></i><i class="bd" style="left:${a}%;width:${Math.max(1.2, b - a)}%"></i><i class="z"></i></span>`;
  }
  const won = (v) => (v ? Math.round(v).toLocaleString() : "");
  function row(x) {
    const ul = isUL(x.rate);
    return `<li class="${ul ? "ul" : ""}">${stk(x, `${x.am ? "am" : ""}${x.e930 ? " e930" : ""}`)}<span class="r${x.rate < 0 ? " dn" : ""}">${ul ? "↑" : x.rate > 0 ? "+" : ""}${x.rate.toFixed(2)}%</span>`
      + `<span class="p">${won(x.price)}${ul && x.upT ? `<em>${x.upT}</em>` : ""}${x.day1 ? "<em>신규상장</em>" : ""}</span><span class="a">${money(x.amt)}</span>${dayBar(x)}</li>`;
  }
  // 돈 유입 막대(12-09 사용자 "누적 선은 오른 애들만 보여줘서 의미 없음" → 15분 막대): 15분마다 새로 들어온 대금, 최근 30분(마지막 2개)만 진하게
  //  높이는 장 시작 첫 막대(시초 몰림)를 빼고 맞춤 — 첫 막대가 너무 커서 나머지가 다 납작해지는 것 막음(첫 막대는 꼭대기에서 잘림)
  function sparkSvg(v) {
    const d = v.slice(1).map((y, i) => Math.max(0, y - v[i])), n = d.length, W = 100, H = 22, bw = W / n;
    const mx = Math.max(...(n > 2 ? d.slice(1) : d)) || 1;
    return `<svg class="sp sb" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${d.map((y, i) => { const h = Math.min(H, Math.max(y > 0 ? 1.2 : 0.4, (y / mx) * (H - 1))); return `<rect x="${(i * bw + bw * 0.15).toFixed(2)}" y="${(H - h).toFixed(2)}" width="${(bw * 0.7).toFixed(2)}" height="${h.toFixed(2)}" fill="var(--tc)" opacity="${i >= n - 2 ? 1 : 0.38}"/>`; }).join("")}</svg>`;
  }
  function card(t, i, solo) {
    const xs = t.stocks, k = solo ? "_solo" : t.name, all = open.has(k);
    const max = Math.max(...xs.map((x) => x.amt));
    const c = solo ? "var(--line-strong)" : COLORS[i] || "var(--line-strong)";
    const head = solo ? `<b>개별이슈</b>` : `<span class="rk">${String(i + 1).padStart(2, "0")}</span><b>${esc(t.name)}</b><span class="sum">${sortBy === "in" && t.inflow != null ? `30분 +${money(t.inflow)}` : sortBy === "pm" && t.aft != null ? `14시~ +${money(t.aft)}` : money(t.sum)}</span>`;
    const spark = !solo && t.spark?.length > 2 ? sparkSvg(t.spark) + `<span class="sp-st${t.cooling ? " cool" : ""}">${t.streak >= 2 ? `<b class="stk-d">${t.streak}일째</b>` : ""}${t.cooling ? "돈 빠지는 중" : t.inflow != null && t.inflow > 0 ? `30분 +${money(t.inflow)}` : ""}</span>` : "";
    const why = t.why ? (t.why.link ? `<a class="rd-why" href="${/^https?:\/\//i.test(t.why.link) ? esc(t.why.link) : "#"}" target="_blank" rel="noopener" title="${esc(t.why.title)}">${esc(t.why.title)}</a>` : `<span class="rd-why">${esc(t.why.title)}</span>`) : "";
    const more = xs.length > SHOW ? `<button class="rd-more" data-more="${esc(k)}">${all ? "접기" : `+${xs.length - SHOW}종목`}</button>` : "";
    return `<article class="rd-card${solo ? " solo" : ""}${!solo && i === 0 ? " top" : ""}" style="--tc:${c}"><div class="rd-h">${head}</div>${spark ? `<div class="rd-sp">${spark}</div>` : ""}${why}<ol class="rd-ls">${(all ? xs : xs.slice(0, SHOW)).map((x) => row(x)).join("")}</ol>${more}</article>`;
  }

  // 함께 오른 테마(5%↑ 없는 2종목↑ 묶음, 12-08 사용자 "금융은 금융으로 묶어"): 테마 카드 모양, 회색 줄
  function minorCard(t) {
    const why = t.why ? (t.why.link ? `<a class="rd-why" href="${/^https?:\/\//i.test(t.why.link) ? esc(t.why.link) : "#"}" target="_blank" rel="noopener" title="${esc(t.why.title)}">${esc(t.why.title)}</a>` : `<span class="rd-why">${esc(t.why.title)}</span>`) : "";
    return `<article class="rd-card solo1 minor" style="--tc:var(--muted)"><div class="rd-h"><b>${esc(t.name)}</b><span class="sum">${money(t.sum)}</span></div>${why}<ol class="rd-ls">${t.stocks.map((x) => row(x)).join("")}</ol></article>`;
  }
  // 개별이슈(12-08 사용자 "카드로 해줘, 너무 휑하다"): 종목마다 흰 카드 한 장(머리 '개별이슈'+대금, 그 종목 재료 한 줄)
  function soloCard(x) {
    const t = x.news?.title ? Radar.clean(x.news.title) : "";
    const why = t ? (x.news.link ? `<a class="rd-why" href="${/^https?:\/\//i.test(x.news.link) ? esc(x.news.link) : "#"}" target="_blank" rel="noopener" title="${esc(t)}">${esc(t)}</a>` : `<span class="rd-why">${esc(t)}</span>`) : "";
    return `<article class="rd-card solo1" style="--tc:var(--muted)"><div class="rd-h"><b>${esc(x.th || "개별이슈")}</b><span class="sum">${money(x.amt)}</span></div>${why}<ol class="rd-ls">${row(x)}</ol></article>`;
  }
  function render() {
    if (!FILE) { $("rdGrid").innerHTML = ""; $("rdEmpty").hidden = false; $("rdEmpty").textContent = "이 날 장중 자료가 없어요."; $("rdBigSec").hidden = $("rdCmpSec").hidden = true; return; }
    const times = (FILE.snaps || []).filter((x) => x.s?.length).map((x) => x.t);
    const at = atIdx < 0 ? null : times[atIdx];
    R = Radar.build(FILE, window, NEWS, at);
    if (!R) return;
    const slider = $("rdAt");
    slider.max = times.length - 1; slider.value = atIdx < 0 ? times.length - 1 : atIdx;
    const live = FILE.date === kDay() && atIdx < 0 && R.t < "15:31";
    $("rdT").textContent = `${+FILE.date.slice(5, 7)}.${+FILE.date.slice(8)} ${R.t}${R.t >= "15:30" ? " 마감" : ""}`;
    $("rdLive").hidden = !live;
    const themes = sortBy === "in" && R.past ? R.themes.slice().sort((a, b) => (b.inflow || 0) - (a.inflow || 0))
      : sortBy === "pm" && R.isPm ? R.themes.slice().sort((a, b) => (b.aft || 0) - (a.aft || 0)) : R.themes;
    $("rdEmpty").hidden = !!(themes.length || R.solo.length);
    $("rdEmpty").textContent = "아직 같이 오르는 테마가 없어요.";
    // 맨 위 '오늘 돈이 어디로' 막대: 테마 대금 비중(카드와 같은 색), 개별이슈는 회색
    const val = (t) => (sortBy === "in" ? t.inflow || 0 : sortBy === "pm" ? t.aft || 0 : t.sum);
    const tot = themes.reduce((a, t) => a + val(t), 0) + (sortBy !== "sum" ? 0 : R.solo.reduce((a, x) => a + x.amt, 0));
    $("rdMix").hidden = !tot;
    if (tot) $("rdMix").innerHTML = `<div class="mx-bar">${themes.map((t, i) => val(t) > 0 ? `<i style="flex:${val(t)};--tc:${COLORS[i] || "var(--line-strong)"}"></i>` : "").join("")}${sortBy === "sum" && R.solo.length ? `<i class="etc" style="flex:${R.solo.reduce((a, x) => a + x.amt, 0)}"></i>` : ""}</div>`
      + `<div class="mx-lg">${themes.slice(0, 5).map((t, i) => `<span style="--tc:${COLORS[i]}"><i></i>${esc(t.name)} <b>${Math.round((val(t) / tot) * 100)}%</b></span>`).join("")}</div>`;
    $("rdGrid").innerHTML = themes.map((t, i) => card(t, i)).join("") + (R.minor || []).map(minorCard).join("") + (R.ipo?.length ? minorCard({ name: "신규상장주", sum: R.ipo.reduce((a, x) => a + x.amt, 0), stocks: R.ipo }) : "") + R.solo.filter((x) => !x.ipo).map(soloCard).join(""); // 신규상장주는 한 카드로(12-23)
    const BG = [...(R.mega?.stocks || []), ...R.bigs]; // 12-18 반도체 대형주(R.mega)도 이 칸에
    $("rdBigSec").hidden = !BG.length;
    $("rdBig").innerHTML = BG.map((x) => `<span>${stk(x)}<span class="r${x.rate < 0 ? " dn" : ""}">${x.rate > 0 ? "+" : ""}${x.rate.toFixed(1)}%</span> <span class="a">${money(x.amt)}</span></span>`).join("");
    // 종가 고가권(14:30부터): 주도 테마 안에서 고가 근처에 머무는 종목
    const NH = R.t >= "14:30" ? R.nearHigh : [];
    $("rdNhSec").hidden = !NH.length;
    $("rdNh").innerHTML = NH.map((x) => `<li>${stk(x)}<span class="th">${esc(x.th)}</span><span class="r">+${x.rate.toFixed(1)}%</span><span class="h">고가 +${x.high.toFixed(1)}%</span><span class="a">${money(x.amt)}</span></li>`).join("");
    // 14시 뒤 유입(12-07 사용자: 8시~20시 장의 반인 14시부터 '오후장 N억 유입')
    $("rdPmSec").hidden = !R.pmIn?.length;
    $("rdPm").innerHTML = (R.pmIn || []).map((x) => `<li>${stk(x)}<span class="th">${esc(x.th)}</span><span class="r">+${x.rate.toFixed(1)}%</span><span class="h">14시~ +${money(x.aft)}</span><span class="a">${money(x.amt)}</span></li>`).join("");
    // 테마 알림 기록(12-07 사용자: 기록만 먼저 → 며칠 보고 텔방). 보고 있는 시각까지, 최근 것 위로
    const AL = Radar.alerts(FILE, window, NEWS, at).reverse();
    $("rdAlSec").hidden = !AL.length;
    $("rdAl").innerHTML = AL.map((a) => `<li class="k-${a.kind}"><span class="t">${a.t}</span><span class="x">${esc(a.text)}</span></li>`).join("");
    // 하승훈 자료(장 마감 뒤 사람이 넣음)와 비교 — 마감 시각 기준일 때만
    const L = window.LEADERS?.[FILE.date], C = atIdx < 0 ? Radar.compare(R, L) : null;
    $("rdCmpSec").hidden = !C;
    if (C) {
      $("rdCmp").innerHTML = `<p>같은 테마로 묶은 짝 <b>${C.hit}/${C.pairs}</b> 맞음 · 하승훈 테마 종목 중 레이더에 뜬 것 <b>${C.seen}/${C.total}</b> (대금 상위 60 밖은 안 봄) · 주도 섹터 1위 <b>${esc(C.lead || "-")}</b> → ${esc(C.leadCard || "레이더에 없음")}${C.leadTop ? " (1위 카드 ✓)" : ""}</p>`
        + C.rows.map((r) => `<p class="rd-cr"><b>${esc(r.name)}</b> → ${esc(r.cards.join(", ") || "레이더에 없음")}${r.p ? ` · 짝 ${r.h}/${r.p}` : ""}${r.miss.length ? `<span class="miss"> · 안 뜸 ${esc(r.miss.join(", "))}</span>` : ""}</p>`).join("");
    }
  }

  document.addEventListener("click", (e) => {
    const m = e.target.closest("[data-more]");
    if (m) { const k = m.dataset.more; open.has(k) ? open.delete(k) : open.add(k); render(); return; }
    const s = e.target.closest("[data-rdsort]");
    if (s) { sortBy = s.dataset.rdsort; document.querySelectorAll("[data-rdsort]").forEach((b) => b.setAttribute("aria-pressed", b === s)); render(); }
  });
  $("rdAt").addEventListener("input", (e) => { const v = +e.target.value; atIdx = v >= +e.target.max ? -1 : v; render(); });
  $("rdDate").addEventListener("change", async (e) => { atIdx = -1; open.clear(); await loadDay(e.target.value); render(); });

  (async () => {
    const q = new URLSearchParams(location.search).get("d");
    const ds = (await dates()).filter((d) => !KR_OFF.has(d));
    const today = kDay();
    if (!ds.includes(today) && (!KR_OFF.has(today) || !ds.length)) ds.unshift(today);
    const d0 = q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : ds[0];
    if (!ds.includes(d0)) ds.push(d0);
    $("rdDate").innerHTML = ds.map((d) => `<option value="${d}"${d === d0 ? " selected" : ""}>${+d.slice(5, 7)}.${+d.slice(8)}</option>`).join("");
    // 뉴스로 찾은 자동 테마(미분류 종목)
    window.AUTO_TH = (await get("themes-auto.json")) || {};
    await loadDay(d0);
    // 오늘 자료가 아직 없으면(장 전·휴장) 가장 최근 날
    if (!FILE && !q && ds.length > 1) { $("rdDate").value = ds[1]; await loadDay(ds[1]); }
    render();
    // 장중 1분마다 (오늘·맨 끝 시각을 보고 있을 때만)
    setInterval(async () => {
      if (document.visibilityState !== "visible" || $("rdDate").value !== kDay() || atIdx >= 0) return;
      const h = new Date(Date.now() + 9 * 3600e3), m = h.getUTCHours() * 60 + h.getUTCMinutes();
      if (m < 480 || m > 940) return;
      await loadDay(kDay()); render();
    }, 60e3);
  })();
})();
