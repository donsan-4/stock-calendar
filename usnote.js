/* 미장노트 하단탭 (12-10 사용자): 1분미장 · ETF투자 · 주요뉴스 · 주도섹터 · 일정이슈
 *  국장노트와 같은 자리, 같은 탭 id(brief/index/news/leaders/events). 1분미장은 market.js 의 renderUsNote.
 *  자료: market.json(us.hist·etf·all·mv·live, usnews) + data/events.js 의 미국 일정. 지연 시세, 참고용 */
(() => {
  "use strict";
  const root = document.documentElement;
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const W = ["일", "월", "화", "수", "목", "금", "토"];
  const dLb = (d) => { const x = new Date(d + "T12:00:00Z"); return `${x.getUTCMonth() + 1}.${x.getUTCDate()}(${W[x.getUTCDay()]})`; };
  const kHm = (t) => { const k = new Date(t + 9 * 36e5); return `${String(k.getUTCHours()).padStart(2, "0")}:${String(k.getUTCMinutes()).padStart(2, "0")}`; };
  const kDay = (t) => new Date(t + 9 * 36e5).toISOString().slice(0, 10);
  const sg = (v, d = 1) => `${v > 0 ? "+" : ""}${v.toFixed(d)}%`;
  const cls = (v) => (v > 0 ? "up" : v < 0 ? "dn" : "");
  const isLive = (U) => { const L = U?.live; return L?.at && Date.now() - L.at < 20 * 60e3 ? L : null; };
  const head = (title, right = "") => `<div class="mc-head"><h3>${title}</h3><span class="mc-time">${right}</span></div>`;

  // ── ETF투자: 지수 차트 4개 + 대표 ETF 고점 대비·1년 적립식 ──
  let ixRange = 126;
  function chart(c, n) {
    const v = c.slice(-n), ma = c.map((_, i) => (i >= 19 ? c.slice(i - 19, i + 1).reduce((a, b) => a + b, 0) / 20 : null)).slice(-n);
    const all = v.concat(ma.filter((x) => x != null)), lo = Math.min(...all), hi = Math.max(...all), rg = hi - lo || 1;
    const Wd = 300, H = 90, x = (i) => ((i / (v.length - 1)) * Wd).toFixed(1), y = (p) => (H - 4 - ((p - lo) / rg) * (H - 8)).toFixed(1);
    const line = v.map((p, i) => `${x(i)},${y(p)}`).join(" ");
    const mline = ma.map((p, i) => (p == null ? null : `${x(i)},${y(p)}`)).filter(Boolean).join(" ");
    const dir = v.at(-1) >= v[0] ? "up" : "dn";
    return `<svg class="usx-ch ${dir}" viewBox="0 0 ${Wd} ${H}" preserveAspectRatio="none" aria-hidden="true"><polyline class="ma" points="${mline}"/><polyline class="ln" points="${line}"/></svg>`;
  }
  function renderEtf(D) {
    const U = D.us || {}, H = U.hist || {}, items = [...(D.items || []), ...(D.extra || [])];
    const NM = { ixic: "나스닥", spx: "S&P500", sox: "SOX 반도체", dji: "다우" };
    const ix = Object.keys(NM).filter((k) => H[k]?.c?.length > 20).map((k) => {
      const c = H[k].c, it = items.find((x) => x.id === k), last = it?.price ?? c.at(-1), pct = it?.pct ?? (c.at(-1) / c.at(-2) - 1) * 100;
      const hi = Math.max(...c), dd = (last / hi - 1) * 100, ma20 = c.slice(-20).reduce((a, b) => a + b, 0) / 20, gap = (last / ma20 - 1) * 100;
      const n = Math.min(ixRange, c.length), chg = (last / c[c.length - n] - 1) * 100;
      return `<a class="usx-card" href="https://kr.investing.com/${esc(it?.inv || "")}" target="_blank" rel="noopener" data-goatcounter-click="out-usn-ix-${k}">
        <span class="usx-top"><b>${NM[k]}</b><span class="usx-p">${last.toLocaleString("en-US", { maximumFractionDigits: 2 })}</span><i class="${cls(pct)}">${sg(pct, 2)}</i></span>
        ${chart(c, n)}
        <span class="usx-sub"><span>기간 <b class="${cls(chg)}">${sg(chg)}</b></span><span>20일선 <b class="${cls(gap)}">${sg(gap)}</b></span><span>고점 대비 <b class="${dd <= -10 ? "dn" : ""}">${sg(dd)}</b></span></span>
      </a>`;
    }).join("");
    const rg = `<span class="usn-seg" role="group" aria-label="차트 기간">${[[21, "1개월"], [63, "3개월"], [126, "6개월"]].map(([n, l]) => `<button type="button" data-ixr="${n}" aria-pressed="${ixRange === n}">${l}</button>`).join("")}</span>`;
    const ixBox = ix ? `<section class="macro usn-box">${head("미국 지수", rg)}<div class="usx-grid">${ix}</div><p class="usn-note">일봉 종가, 점선은 20일선. 고점 대비는 최근 6개월 종가 고점 기준이에요.</p></section>` : "";
    const E = U.etf || [];
    const etf = E.length ? E.map((e) => `<a class="usx-etf" href="https://finance.yahoo.com/quote/${encodeURIComponent(e.s)}" target="_blank" rel="noopener" data-goatcounter-click="out-usn-etf-${esc(e.s)}">
        <span class="ue-l"><b>${esc(e.s)}</b><small>${esc(e.n)}</small></span>
        <span class="ue-m"><span>1년 <b class="${cls(e.y1)}">${sg(e.y1)}</b></span><span>고점 대비 <b class="${e.dd <= -10 ? "dn" : ""}">${sg(e.dd)}</b></span>${e.dca != null ? `<span class="ue-dca">매달 적립 <b class="${cls(e.dca)}">${sg(e.dca)}</b></span>` : ""}</span>
        <span class="ue-r"><span>$${e.p.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span><i class="${cls(e.pct)}">${sg(e.pct, 2)}</i></span>
      </a>`).join("") : `<p class="usn-empty">ETF 자료를 모으는 중이에요. 미국 장 마감 뒤에 채워져요.</p>`;
    const etfBox = `<section class="macro usn-box">${head("대표 ETF", E[0]?.d ? `${dLb(E[0].d)} 마감` : "")}<div class="usx-etfs">${etf}</div><p class="usn-note">매달 적립 = 최근 12개월 동안 매달 첫 거래일에 같은 금액을 샀다면 지금 수익률(분배금 재투자 가정). 지난 기록으로 계산한 참고용 통계이며 투자 권유가 아닙니다.</p></section>`;
    return ixBox + etfBox;
  }

  // ── 주요뉴스: 밤사이 미장 기사 (제목·출처·링크만) ──
  let newsG = "all";
  function renderNews(D) {
    const N = D.usnews, L = N?.list || [];
    const G = [["all", "전체"], ["mkt", "시장"], ["fed", "연준·금리"], ["stk", "종목·산업"]];
    const chips = `<div class="usn-chips">${G.map(([k, l]) => `<button type="button" data-ng="${k}" aria-pressed="${newsG === k}">${l}${k !== "all" ? ` <small>${L.filter((x) => x.g === k).length}</small>` : ""}</button>`).join("")}</div>`;
    const rows = L.filter((x) => newsG === "all" || x.g === newsG);
    let lastDay = "";
    const list = rows.map((x) => {
      const d = kDay(x.t), sep = d !== lastDay ? `<div class="un-day">${dLb(d)}</div>` : "";
      lastDay = d;
      return `${sep}<a class="un-row" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer" data-goatcounter-click="out-usn-news"><span class="un-t">${kHm(x.t)}</span><span class="un-h">${esc(x.title)}<small>${esc(x.src)}${x.k > 1 ? ` <b class="un-k">기사 ${x.k}건</b>` : ""}</small></span></a>`;
    }).join("");
    return `<section class="macro usn-box">${head("밤사이 미장 뉴스", N?.at ? `${kHm(N.at)} 기준` : "")}${chips}<div class="un-list">${list || `<p class="usn-empty">${L.length ? "이 칸엔 기사가 없어요." : "미장 뉴스를 모으는 중이에요. 15분마다 채워져요."}</p>`}</div><p class="usn-note">최근 20시간, 같은 소식은 하나로 묶었어요. 기사 수가 많을수록 많이 다룬 소식이에요.</p></section>`;
  }

  // ── 주도섹터: 섹터 ETF 24개 등락 + 돈 몰린 업종(+5% 이상 종목 거래대금 합) ──
  function renderSector(D) {
    const U = D.us || {}, L = isLive(U), V = L || U;
    const when = L ? `<span class="usn-live">장중</span> ${kHm(L.at)} 기준` : U.d ? `${dLb(U.d)} 마감` : "";
    const all = V.all || [];
    const mx = Math.max(1, ...all.map((x) => Math.abs(x.pct)));
    const bars = all.map((x, i) => `<a class="us-bar" href="https://finance.yahoo.com/quote/${encodeURIComponent(x.s)}" target="_blank" rel="noopener" data-goatcounter-click="out-usn-sec"><span class="ub-n">${i < 3 && x.pct > 0 ? `<i class="ub-top">${i + 1}</i>` : ""}${esc(x.n)} <small>${esc(x.s)}</small></span><span class="ub-t"><span class="ub-f ${cls(x.pct)}" style="width:${((Math.abs(x.pct) / mx) * 100).toFixed(1)}%"></span></span><b class="${cls(x.pct)}">${sg(x.pct, 2)}</b></a>`).join("");
    const secBox = `<section class="macro usn-box">${head("섹터 등락", when)}${bars ? `<div class="ub-list">${bars}</div>` : `<p class="usn-empty">섹터 자료를 모으는 중이에요.</p>`}<p class="usn-note">미국 섹터와 테마 ETF 24개 등락률 순서예요.</p></section>`;
    const fx = (D.items || []).find((x) => x.id === "usdkrw")?.price;
    const amt = (m) => { if (!fx) return m >= 1000 ? `$${(m / 1000).toFixed(1)}B` : `$${m}M`; const eok = (m * 1e6 * fx) / 1e8; return eok >= 10000 ? `${(eok / 10000).toFixed(1)}조` : `${Math.round(eok).toLocaleString("en-US")}억`; };
    const by = {};
    for (const [s, n, k, pct, dv] of V.mv || []) (by[k] ||= { k, dv: 0, st: [] }).dv += dv, by[k].st.push({ s, n, pct, dv });
    const grp = Object.values(by).sort((a, b) => b.dv - a.dv).slice(0, 8);
    const cards = grp.map((g, i) => `<div class="um-card"><div class="um-h"><b>${i + 1}. ${esc(g.k)}</b><span>${g.st.length}종목 <b>${amt(g.dv)}</b></span></div><div class="um-st">${g.st.slice(0, 5).map((x) => `<a href="https://finance.yahoo.com/quote/${encodeURIComponent(x.s)}" target="_blank" rel="noopener" title="${esc(x.n)}" data-goatcounter-click="out-usn-mv"><b>${esc(x.s)}</b> <i class="${cls(x.pct)}">${sg(x.pct)}</i></a>`).join("")}</div></div>`).join("");
    const mvBox = `<section class="macro usn-box">${head("돈 몰린 업종", when)}${cards ? `<div class="um-list">${cards}</div>` : `<p class="usn-empty">미국 장 마감 뒤에 채워져요.</p>`}<p class="usn-note">+5% 이상 오른 종목(주가 $5 이상, 시총 $3억 이상)의 거래대금을 업종별로 더한 순서예요.</p></section>`;
    // 등락률 순위 (12-10 사용자 "미장에서도 단타"): 등락률 큰 순 20 (나스닥 공개 스크리너, 장중 10분마다)
    const gn = V.gn || [];
    const gRows = gn.map(([s, n, k, pct, dvm, p], i) => `<a class="ug-row" href="https://finance.yahoo.com/quote/${encodeURIComponent(s)}" target="_blank" rel="noopener" title="${esc(n)}" data-goatcounter-click="out-usn-gain"><span class="uv-rk">${i + 1}</span><span class="ug-nm"><b>${esc(s)}</b>${k ? ` <em class="us-ind">${esc(k)}</em>` : ""} <small>${esc(n)}</small></span><span class="ug-p">$${p}</span><span class="ug-dv">${amt(dvm)}</span><i class="${cls(pct)}">${sg(pct)}</i></a>`).join("");
    const gnBox = gn.length ? `<section class="macro usn-box">${head("등락률 순위", when)}<div class="ug-list">${gRows}</div><p class="usn-note">많이 오른 순서예요(주가 $1 이상, 거래대금 $300만 이상). 작은 종목은 하루에도 크게 오르내려요. 참고용이며 매수 추천이 아닙니다.</p></section>` : "";
    return viewBox() + gnBox + mvBox + secBox;
  }

  // 미국 실시간 조회순위 (키움 usa01980, AWS 서버 1분마다 → movers-data intraday/us-view.json). 테마 분류 없이 순위만
  let VIEW = null, viewAt = 0;
  function loadView() {
    if (root.dataset.note !== "us" || document.body.dataset.tab !== "leaders" || Date.now() - viewAt < 55e3 || !window.dsMovers) return;
    viewAt = Date.now();
    window.dsMovers("intraday/us-view.json").then((j) => { if (j?.rows?.length) { VIEW = j; render(); } }).catch(() => {});
  }
  function viewBox() {
    const V = VIEW;
    if (!V) return "";
    const old = Date.now() - V.at > 30 * 60e3;
    const rows = V.rows.slice(0, 20).map(([rk, tk, nm, , rate]) => `<a class="uv-row" href="https://finance.yahoo.com/quote/${encodeURIComponent(tk)}" target="_blank" rel="noopener" data-goatcounter-click="out-usn-view"><span class="uv-rk">${rk}</span><span class="uv-nm"><b>${esc(tk)}</b> <small>${esc(nm)}</small></span>${rate != null ? `<i class="${cls(rate)}">${sg(rate)}</i>` : ""}</a>`).join("");
    return `<section class="macro usn-box">${head("실시간 조회순위", `${old ? "" : `<span class="usn-live">실시간</span> `}${kHm(V.at)} 기준`)}<div class="uv-grid">${rows}</div><p class="usn-note">키움증권 미국주식 실시간 조회 순위(1분)예요. 많이 찾아본 종목 순서이며 매수 추천이 아닙니다.</p></section>`;
  }

  // ── 일정이슈: 美 일정만 (한국 시각) ──
  // 같은 미국 날짜 안에선 실제 한국 시각 순서로 (장전 실적 23:30이 CPI 22:30보다 앞에 오지 않게)
  const kKey = (e) => { const m = /(\d{1,2})\.(\d{1,2})\([^)]\) (\d{2}:\d{2})/.exec(e._kst || ""); return m ? `${m[1].padStart(2, "0")}${m[2].padStart(2, "0")}${m[3]}` : "9999"; };
  function renderEvents() {
    const EV = (window.EVENTS || []).filter((e) => /^美/.test(e.title || "") || e.cat === "fed");
    const today = kDay(Date.now()), from = new Date(Date.parse(today) - 86400e3).toISOString().slice(0, 10), to = new Date(Date.parse(today) + 15 * 86400e3).toISOString().slice(0, 10);
    const rows = EV.filter((e) => (e.until || e.date) >= from && e.date <= to).sort((a, b) => (a.date + kKey(a)).localeCompare(b.date + kKey(b)));
    const cat = window.EVENT_CATEGORIES || {};
    let cur = "", h = "";
    for (const e of rows) {
      if (e.date !== cur) { cur = e.date; h += `<div class="ue-day${e.date === today ? " today" : ""}">${dLb(e.date)}${e.date === today ? " 오늘" : ""} <small>미국 날짜</small></div>`; }
      const star = e.hot ? "★★★" : e.mark ? "★★" : "";
      h += `<div class="ue-row"><i style="--c:${esc(cat[e.cat]?.color || "#999")}"></i><span class="ue-tt">${esc(String(e.title).replace(/^美\)?\s*/, ""))}${star ? ` <b class="ue-star">${star}</b>` : ""}${e._kst ? `<small>${esc(e._kst)}</small>` : ""}</span></div>`;
    }
    return `<section class="macro usn-box">${head("미국 일정", "어제부터 2주")}${h ? `<div class="ue-list">${h}</div>` : `<p class="usn-empty">다가오는 미국 일정이 없어요.</p>`}<p class="usn-note">시각이 있는 일정은 한국 시각으로 바꿔 보여 줘요(서머타임 자동).</p></section>`;
  }

  const PANELS = { index: renderEtf, news: renderNews, leaders: renderSector, events: renderEvents };
  function render() {
    if (root.dataset.note !== "us") return;
    const D = window.MARKET_DATA || {};
    for (const [k, fn] of Object.entries(PANELS)) {
      const el = document.querySelector(`#usnote [data-p="${k}"]`);
      if (el) el.innerHTML = fn(D);
    }
  }
  window.renderUsTabs = render;
  window.addEventListener("market-data", render);
  window.addEventListener("tab-change", () => { loadView(); render(); });
  setInterval(() => document.visibilityState === "visible" && loadView(), 60e3);
  window.addEventListener("note-change", () => { loadView(); render(); });
  $("usnote")?.addEventListener("click", (e) => {
    const r = e.target.closest("[data-ixr]"), g = e.target.closest("[data-ng]");
    if (r) { ixRange = +r.dataset.ixr; render(); }
    if (g) { newsG = g.dataset.ng; render(); }
  });
  render();
  loadView();
})();
