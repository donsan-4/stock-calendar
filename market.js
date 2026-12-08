/* 상단 시장 지표 띠: market-data 브랜치의 market.json(장중 약 1분, 그 외 5분마다 자동 갱신)을 읽어 보여줍니다. */
(() => {
  "use strict";
  const SRC = "https://raw.githubusercontent.com/donsan-4/stock-calendar/market-data/market.json";
  const box = document.getElementById("market");
  if (!box) return;

  const nf = (n, d) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const kst = (t) => {
    const p = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(t));
    const g = (k) => p.find((x) => x.type === k)?.value;
    return { md: `${+g("month")}.${+g("day")}`, hm: `${g("hour")}:${g("minute")}` };
  };
  const priceTxt = (it) => {
    if (it.kind === "yield") return nf(it.price, 3) + "%";
    if (it.kind === "usd") return "$" + nf(it.price, it.price >= 10000 ? 0 : 2);
    return nf(it.price, 2);
  };
  const chgTxt = (it) => {
    if (it.chg == null) return "";
    const s = it.chg > 0 ? "+" : "";
    if (it.kind === "yield") return `${s}${(it.chg * 100).toFixed(1)}bp`;
    return s + nf(it.chg, Math.abs(it.chg) >= 1000 ? 0 : 2);
  };
  const spark = (it) => {
    const v = it.spark || [];
    if (v.length < 2) return "";
    const all = it.prev != null ? v.concat(it.prev) : v;
    const lo = Math.min(...all), hi = Math.max(...all), rng = hi - lo || 1;
    const W = 60, H = 22, y = (x) => (H - 2 - ((x - lo) / rng) * (H - 4)).toFixed(1);
    const pts = v.map((x, i) => `${((i / (v.length - 1)) * W).toFixed(1)},${y(x)}`).join(" ");
    const base = it.prev != null ? `<line x1="0" x2="${W}" y1="${y(it.prev)}" y2="${y(it.prev)}" class="mk-base"/>` : "";
    return `<svg class="mk-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${base}<polyline points="${pts}"/></svg>`;
  };

  // CNN 공포·탐욕 지수: 숫자+단계만 작게, 누르면 CNN 페이지(새 창)
  const FNG_KO = { "extreme fear": "극단적 공포", fear: "공포", neutral: "중립", greed: "탐욕", "extreme greed": "극단적 탐욕" };
  function fngChip(f) {
    const ico = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h9v9M18 6 6 18"/></svg>`;
    const attrs = `class="mk-map mk-fng" href="https://edition.cnn.com/markets/fear-and-greed" target="_blank" rel="noopener" data-goatcounter-click="out-cnn-fng"`;
    if (!f || typeof f.score !== "number") return `<a ${attrs} title="CNN 공포·탐욕 지수 (새 창)">공포탐욕${ico}</a>`;
    const key = String(f.rating || "").toLowerCase();
    const lv = f.score < 25 ? "xf" : f.score < 45 ? "f" : f.score <= 55 ? "n" : f.score <= 75 ? "g" : "xg";
    const ko = FNG_KO[key] || { xf: "극단적 공포", f: "공포", n: "중립", g: "탐욕", xg: "극단적 탐욕" }[lv];
    const prev = typeof f.prev === "number" ? ` · 전일 ${f.prev}` : "";
    return `<a ${attrs} data-lv="${lv}" title="CNN 공포·탐욕 지수 ${f.score} (${ko})${prev} · 출처 CNN, 새 창">미국<span class="mk-lg"> 공포탐욕</span> <b>${f.score}</b> <em>${ko}</em>${ico}</a>`;
  }

  // 1분요약 탭 맨 아래 '매크로 한눈에': 지표 띠와 같은 market.json에서 골라 한 번에
  const FNG_EN = { xf: "EXTREME FEAR", f: "FEAR", n: "NEUTRAL", g: "GREED", xg: "EXTREME GREED" };
  const fngLv = (sc) => sc < 25 ? "xf" : sc < 45 ? "f" : sc <= 55 ? "n" : sc <= 75 ? "g" : "xg";
  let lastData = null;
  let macroOpen = false;
  const BIG_MOVE = 3; // 매크로 한눈에: 이 % 이상 오르내리면 카드 색으로 표시
  function renderMacro() {
    const host = document.getElementById("macro");
    if (!host) return;
    const data = lastData;
    if (!data) { host.hidden = true; return; }
    const by = Object.fromEntries((data.items || []).map((it) => [it.id, it]));
    const ext = (href, k) => `href="${href}" target="_blank" rel="noopener" data-goatcounter-click="out-macro-${k}"`;
    const cell = (k, name, val, sub, cls, href, title) => `<a class="mc-item ${cls || ""}" ${ext(href, k)} title="${title || name}"><span class="mc-name">${name}</span><span class="mc-val">${val}</span><span class="mc-sub">${sub || ""}</span></a>`;
    const rows = [];
    const by2 = { ...by, ...Object.fromEntries((data.extra || []).map((it) => [it.id, it])) };
    const quote = (id, nm, digits) => {
      const it = by2[id];
      if (!it || it.price == null) return;
      const dir = it.pct > 0 ? "up" : it.pct < 0 ? "down" : "";
      const ar = dir === "up" ? "▲" : dir === "down" ? "▼" : "";
      const sub = it.kind === "yield" ? `${ar}${chgTxt(it).replace(/^[+-]/, "")}` : it.pct != null ? `${ar}${Math.abs(it.pct).toFixed(2)}%` : "";
      const val = digits != null ? nf(it.price, digits) : priceTxt(it);
      // ±3% 넘게 움직인 칸은 카드 바탕을 옅게 칠함(상승 빨강·하락 파랑). 금리(bp)·VIX(평소에도 크게 움직임)는 제외
      const big = it.kind !== "yield" && id !== "vix" && it.pct != null && Math.abs(it.pct) >= BIG_MOVE ? (it.pct > 0 ? " big-up" : " big-down") : "";
      rows.push(cell(id, nm, val, sub, dir + big, `https://kr.investing.com/${it.inv}`, `${it.name} · 인베스팅닷컴에서 보기${big ? ` · ${it.pct > 0 ? "+" : ""}${it.pct.toFixed(2)}% 큰 움직임` : ""}`));
    };
    // 1줄: 미국 지수 + 고점 대비(MDD)
    quote("ixic", "나스닥");
    quote("spx", "S&P500");
    quote("dji", "다우");
    quote("sox", "SOX 반도체");
    for (const [id, nm, inv] of [["ixic", "나스닥 MDD", "indices/nasdaq-composite"], ["spx", "S&P500 MDD", "indices/us-spx-500"]]) {
      const it = by[id];
      if (it?.mdd == null) continue;
      const hd = it.hiTime ? kst(it.hiTime).md : "";
      rows.push(cell(id + "mdd", nm, `${it.mdd <= 0 ? "" : "+"}${it.mdd.toFixed(2)}%`, `52주 고점 ${nf(it.hi, 2)}${hd ? ` (${hd})` : ""}`, it.mdd <= -10 ? "deep" : "", `https://kr.investing.com/${inv}`, `${it.name} 52주 고점 대비 하락률 (종가 기준)`));
    }
    // 2줄: 심리·유동성 (VIX 20↑, 하이일드 5%↑이면 숫자 파랑)
    const f = data.fng;
    if (f && typeof f.score === "number") {
      const lv = fngLv(f.score);
      rows.push(cell("fng", "공포탐욕지수", `${f.score}점<small>/100점</small>`, `<b class="fg-${lv}">${FNG_EN[lv]}</b>${typeof f.prev === "number" ? ` · 전일 ${f.prev}` : ""}`, "", "https://edition.cnn.com/markets/fear-and-greed", "CNN 공포·탐욕 지수 (출처 CNN)"));
    }
    // 미장 지도·한국 공탐은 시장 지표 제목 옆 칩에서 옮겨옴(12-06 사용자 "깔끔하게"). 링크만, 퍼오기 X
    rows.push(cell("finviz", "미장 지도", "S&amp;P500 지도", "finviz ↗", "", "https://finviz.com/map", "미국 S&amp;P500 종목 지도 (finviz, 새 창)"));
    rows.push(cell("krfng", "한국 공포탐욕", "보러 가기", "feargreed.co.kr ↗", "", "https://feargreed.co.kr/", "한국 공포·탐욕 지수 (feargreed.co.kr, 새 창)"));
    if (typeof f?.pc === "number") rows.push(cell("pc", "풋콜 비율", f.pc.toFixed(2), "CBOE 5일 평균 · CNN", f.pc >= 1 ? "down" : "", "https://edition.cnn.com/markets/fear-and-greed", "풋옵션 ÷ 콜옵션 거래량 (높을수록 겁먹은 장)"));
    quote("vix", "VIX 변동성", 2);
    if (rows.length && by2.vix?.price >= 20) rows[rows.length - 1] = rows[rows.length - 1].replace('class="mc-item ', 'class="mc-item deep ');
    const fr = data.fred || {};
    const fredUrl = (id) => `https://fred.stlouisfed.org/series/${id}`;
    const md = (d) => d ? `${+d.slice(5, 7)}.${+d.slice(8, 10)}` : "";
    if (fr.hy) {
      const c = fr.hy.chg;
      rows.push(cell("hy", "하이일드 스프레드", `${fr.hy.value.toFixed(2)}%`, `${c > 0 ? "▲" : c < 0 ? "▼" : ""}${Math.abs(c)}bp · ${md(fr.hy.date)}`, fr.hy.value >= 5 ? "deep" : "", fredUrl("BAMLH0A0HYM2"), "미국 하이일드 회사채 − 국채 금리차 (ICE BofA, FRED). 벌어질수록 신용 불안"));
    }
    if (fr.netliq) {
      const v = fr.netliq.value, c = fr.netliq.chg;
      rows.push(cell("netliq", "연준 순유동성", `$${(v / 1000).toFixed(2)}T`, `<span class="${c > 0 ? "up-t" : c < 0 ? "down-t" : ""}">${c > 0 ? "▲" : c < 0 ? "▼" : ""}$${Math.abs(c).toLocaleString("en-US")}B</span> 전주 대비 · ${md(fr.netliq.date)}`, "", fredUrl("WALCL"), "연준 총자산 − 재무부 계좌(TGA) − 역레포 (주간, FRED)"));
    }
    quote("ewy", "EWY 한국 ETF");
    // 3줄: 금리·달러·환율·코인·금 (야간선물은 맨 위 지표 띠로)
    quote("us10y", "미국채10년물");
    quote("dxy", "달러인덱스", 2);
    quote("usdkrw", "원/달러");
    quote("usdjpy", "엔/달러", 2);
    quote("btc", "비트코인");
    quote("gold", "금");
    quote("copper", "구리");
    // 4줄: 아시아 증시·유가
    quote("n225", "닛케이225");
    quote("hsi", "항셍");
    quote("sse", "상해종합");
    quote("twii", "대만가권");
    quote("wti", "WTI 유가");
    if (!rows.length) { host.hidden = true; return; }
    // 분류별 묶음 (12-06 사용자: 위험 지표·지수·환율·국채·유동성 …). 접힌 상태엔 묶음마다 핵심만, 나머지는 '더보기'
    const keyOf = (h) => (h.match(/out-macro-([\w]+)/) || [])[1];
    const byKey = Object.fromEntries(rows.map((h) => [keyOf(h), h]));
    const GROUPS = [
      ["위험 지표", ["fng", "vix", "krfng", "hy"], ["pc"]],
      ["지수", ["ixic", "spx", "sox", "ewy"], ["dji", "ixicmdd", "spxmdd", "n225", "hsi", "sse", "twii", "finviz"]],
      ["환율", ["usdkrw", "dxy"], ["usdjpy"]],
      ["국채", ["us10y"], []],
      ["유동성", ["netliq"], []],
      ["원자재·코인", [], ["gold", "copper", "wti", "btc"]],
    ];
    // 접힌 상태엔 위험 지표 4개만(12-06 사용자 "4개만 보이게 접자", 지수는 맨 위 지표 띠와 겹쳐 위험 지표 우선), 펼치면 분류별 묶음 전체
    const FOLD_KEYS = ["fng", "vix", "krfng", "hy"];
    const allN = GROUPS.reduce((a, [, m, x]) => a + m.concat(x).filter((k) => byKey[k]).length, 0);
    const fold = FOLD_KEYS.map((k) => byKey[k]).filter(Boolean);
    const hiddenN = allN - fold.length;
    const grps = !macroOpen ? `<section class="mc-grp mc-fold"><h4 class="mc-gh">위험 지표</h4><div class="mc-g">${fold.join("")}</div></section>` : GROUPS.map(([label, main, more]) => {
      const items = main.concat(more).map((k) => byKey[k]).filter(Boolean);
      const n = items.length;
      if (!n) return "";
      return `<section class="mc-grp" style="--s:${Math.min(n, 6)};--t:${Math.min(n, 3)};--m:${Math.min(n, 2)}"><h4 class="mc-gh">${label}</h4><div class="mc-g">${items.join("")}</div></section>`;
    }).join("");
    const now = kst(data.updated);
    host.innerHTML = `<div class="mc-head"><h3>매크로 한눈에</h3><span class="mc-time">${now.md} ${now.hm} 기준</span></div><div class="mc-body">${grps}${macroOpen ? `<p class="mc-legend"><i class="sw up"></i><i class="sw down"></i>하루 ±${BIG_MOVE}% 이상 움직인 항목은 색으로 표시</p>` : ""}${hiddenN ? `<button class="mc-morebtn" data-mcmore aria-expanded="${macroOpen}">${macroOpen ? "접기" : `${hiddenN}개 더보기`}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>` : ""}</div>`;
    host.classList.toggle("mc-open", macroOpen);
    host.hidden = false;
  }

  // 전일 미장 (매크로 한눈에 바로 위, 12-08 사용자·스레드 독자 요청): 강했던 섹터 3개 + 특징 종목 5개
  //   특징 종목 = 대형주 위주 X, +7%↑ 오르며 거래대금(돈)이 크게 몰린 종목 (tools/usmarket.mjs). 빨강은 등락률에만
  function renderUs() {
    const host = document.getElementById("usmk");
    if (!host) return;
    const u = lastData?.us;
    if (!u || (!u.sec?.length && !u.stk?.length)) { host.hidden = true; return; }
    const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const W = ["일", "월", "화", "수", "목", "금", "토"];
    const dt = u.d ? new Date(u.d + "T12:00:00Z") : null;
    const dLabel = dt ? `${dt.getUTCMonth() + 1}.${dt.getUTCDate()}(${W[dt.getUTCDay()]}) 마감` : "";
    const pct = (v) => `<b class="us-pct${v < 0 ? " dn" : ""}">${v > 0 ? "+" : ""}${v.toFixed(2)}%</b>`;
    const fx = (lastData.items || []).find((x) => x.id === "usdkrw")?.price;
    const amt = (m) => { // 백만달러 → 억원(환율 있으면), 없으면 달러
      if (!fx) return m >= 1000 ? `$${(m / 1000).toFixed(1)}B` : `$${m}M`;
      const eok = (m * 1e6 * fx) / 1e8;
      return eok >= 10000 ? `${(eok / 10000).toFixed(1)}조` : `${Math.round(eok).toLocaleString("en-US")}억`;
    };
    const yh = (s, k) => `href="https://finance.yahoo.com/quote/${encodeURIComponent(s)}" target="_blank" rel="noopener" data-goatcounter-click="out-us-${k}"`;
    const sec = (u.sec || []).map((x) => `<a class="us-row" ${yh(x.s, "sec")} title="${esc(x.n)} (${esc(x.s)}) · Yahoo Finance에서 보기"><span class="us-nm">${esc(x.n)}</span><span class="us-tk">${esc(x.s)}</span>${pct(x.pct)}</a>`).join("");
    const stk = (u.stk || []).map((x) => `<a class="us-row" ${yh(x.s, "stk")} title="${esc(x.n)}${x.ie ? ` (${esc(x.ie)})` : ""} · 거래대금 약 $${x.dv.toLocaleString("en-US")}M${x.vx ? ` · 평소 거래량의 ${x.vx}배` : ""} · Yahoo Finance에서 보기"><span class="us-nm"><b>${esc(x.s)}</b>${x.k ? ` <i class="us-ind">${esc(x.k)}</i>` : ""} <small>${esc(x.n)}</small></span><span class="us-amt">${amt(x.dv)}</span>${pct(x.pct)}</a>`).join("");
    host.innerHTML = `<div class="mc-head"><h3>전일 미장</h3><span class="mc-time">${dLabel}</span></div><div class="us-body">${sec ? `<section class="us-grp"><h4 class="mc-gh">강한 섹터</h4>${sec}</section>` : ""}${stk ? `<section class="us-grp"><h4 class="mc-gh">특징 종목 <small>+7%↑ · 거래대금순</small></h4>${stk}</section>` : ""}</div>`;
    host.hidden = false;
  }

  document.getElementById("macro")?.addEventListener("click", (e) => { if (e.target.closest("[data-mcmore]")) { macroOpen = !macroOpen; renderMacro(); } });
  window.renderMacro = renderMacro;

  // 야간선물: esignal 은 퍼오기 금지 → 사용자가 캡처로 준 값(data/nightfut.js)을 기준 시각과 함께 보여 주고, 칸을 누르면 esignal 로 (2026-12-05 사용자 요청)
  //   값이 없거나 4일 넘게 지났으면 예전처럼 '바로가기'만
  function nightCard() {
    const N = window.NIGHT_FUT, url = "https://esignal.co.kr/kospi200-futures-night/";
    const at = N?.at ? Date.parse(N.at + ":00+09:00") : NaN;
    const go = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h9v9M18 6 6 18"/></svg>';
    // 그 값 다음 첫 평일 09:00(정규장 시작)이 지나면 지난 값 → 바로가기만 (12-07 사용자 "지난 데이터니까 지워놔")
    let exp = NaN;
    if (!isNaN(at)) { const d = new Date(at + 9 * 36e5); d.setUTCHours(0, 0, 0, 0); do d.setUTCDate(d.getUTCDate() + 1); while (d.getUTCDay() === 0 || d.getUTCDay() === 6); exp = d.getTime(); } // d = 그 평일 0시(한국 시각 기준 값) = UTC 기준으론 그날 09:00 KST
    if (!N || N.price == null || !(Date.now() < exp)) return `<a class="mk-item mk-link" href="${url}" target="_blank" rel="noopener" data-goatcounter-click="out-night-futures" title="코스피200 야간선물 추정가 · esignal (새 창)">
          <span class="mk-name">야간선물</span>
          <span class="mk-price">바로가기${go}</span>
          <span class="mk-chg">코스피200 추정</span>
        </a>`;
    const dir = N.pct > 0 ? "up" : N.pct < 0 ? "down" : "flat";
    const arrow = dir === "up" ? "▲" : dir === "down" ? "▼" : "";
    const t = N.at.slice(11, 16), md = `${+N.at.slice(5, 7)}.${+N.at.slice(8, 10)}`;
    const sg = (v) => `${v > 0 ? "+" : ""}${v.toFixed(2)}`;
    return `<a class="mk-item mk-night ${dir}" href="${url}" target="_blank" rel="noopener" data-goatcounter-click="out-night-futures" title="코스피200 야간선물 추정가 ${md} ${t} 기준 · 시가 ${N.open ?? "-"} 고가 ${N.high ?? "-"} 저가 ${N.low ?? "-"} · esignal (새 창)">
          <span class="mk-name">야간선물<i class="mk-lg">${md} ${t}</i></span>
          <span class="mk-price">${N.price.toFixed(2)}</span>
          <span class="mk-chg">${N.pct != null ? `${arrow}${Math.abs(N.pct).toFixed(2)}%` : ""} <small>${N.chg != null ? sg(N.chg) : ""}</small></span>
          <span class="mk-src"><span class="mk-sm">${md} ${t}</span><span class="mk-lg">esignal 추정</span> ${go}</span>
        </a>`;
  }

  function render(data) {
    lastData = data;
    window.MARKET_DATA = data; // 1분 요약(돈의 양·심리)이 같이 씀
    window.dispatchEvent(new Event("market-data"));
    renderMacro();
    renderUs();
    // 맨 위 지표 띠는 코스피·코스닥·나스닥선물만. 나머지는 1분요약 탭 '매크로 한눈에'에서 (중복 없이)
    const TOP = ["kospi", "kosdaq", "nqf"];
    const items = TOP.map((id) => (data.items || []).find((it) => it.id === id)).filter((it) => it && it.price != null);
    if (!items.length) return;
    const now = kst(data.updated);
    // 데이터 끊김 표시 (2026-12-05): 3시간 넘게 안 바뀌면 '기준' 시각 옆에 몇 시간 전인지 색으로
    const K = new Date(Date.now() + 9 * 3600e3), kd = K.getUTCDay(), km = K.getUTCHours() * 60 + K.getUTCMinutes();
    const off = kd === 0 || (kd === 6 && km >= 420) || (kd === 1 && km < 420); // 미국·한국 둘 다 쉬는 주말엔 표시 안 함
    const staleH = Math.floor((Date.now() - data.updated) / 3600e3), stale = !off && staleH >= 3;
    box.innerHTML = `
      <div class="mk-head"><span class="mk-l"><span class="eyebrow">시장 지표</span></span><span class="mk-time${stale ? " stale" : ""}"${stale ? ` title="자료가 ${staleH}시간째 갱신되지 않았어요"` : ""}>${now.md} ${now.hm} 기준${stale ? ` · ${staleH}시간 전` : `<span class="mk-delay"> · 지연 시세</span>`}</span></div>
      <div class="mk-row">${items.map((it) => {
        const dir = it.pct > 0 ? "up" : it.pct < 0 ? "down" : "flat";
        const closed = it.stale || !it.time || data.updated - it.time > 40 * 60 * 1000;
        const arrow = dir === "up" ? "▲" : dir === "down" ? "▼" : "";
        return `<a class="mk-item ${dir}" href="https://kr.investing.com/${it.inv}" target="_blank" rel="noopener" title="${it.name} · 인베스팅닷컴에서 보기">
          <span class="mk-name">${it.name}${closed ? `<i>마감</i>` : ""}</span>
          <span class="mk-price">${priceTxt(it)}</span>
          <span class="mk-chg">${it.kind === "yield" ? `${arrow}${chgTxt(it).replace(/^[+-]/, "")}` : `${it.pct != null ? `${arrow}${Math.abs(it.pct).toFixed(2)}%` : ""} <small>${chgTxt(it)}</small>`}</span>
          ${spark(it)}
        </a>`;
      }).join("")}${nightCard()}</div>`;
    box.hidden = false;
  }

  let last = 0;
  async function load() {
    if (Date.now() - last < 50 * 1000) return;
    last = Date.now();
    try {
      const res = await fetch(`${SRC}?t=${Math.floor(Date.now() / 60000)}`, { cache: "no-cache" });
      if (res.ok) render(await res.json());
    } catch {}
  }
  load();
  setInterval(() => document.visibilityState === "visible" && load(), 60 * 1000);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && load());
})();
