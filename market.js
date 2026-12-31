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
    // 접힌 상태엔 위험 지표만(12-06 사용자 "4개만 보이게 접자", 지수는 맨 위 지표 띠와 겹쳐 위험 지표 우선), 펼치면 분류별 묶음 전체
    const FOLD_KEYS = ["vix", "hy"]; // 12-23 압축: 공포탐욕은 바로 위 '돈의 심리'에 있어 더보기 안으로
    const allN = GROUPS.reduce((a, [, m, x]) => a + m.concat(x).filter((k) => byKey[k]).length, 0);
    const fold = FOLD_KEYS.map((k) => byKey[k]).filter(Boolean);
    const hiddenN = allN - fold.length;
    const grps = !macroOpen ? `<section class="mc-grp mc-fold"><div class="mc-g">${fold.join("")}</div></section>` : GROUPS.map(([label, main, more]) => {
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
  let usOpen = false; // 장후엔 특징 종목 접힘(12-23 압축), 장전엔 늘 보임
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
    host.innerHTML = `<div class="mc-head"><h3>전일 미장</h3><span class="mc-time">${dLabel}</span></div><div class="us-body">${sec ? `<section class="us-grp us-secs"><h4 class="mc-gh">강한 섹터</h4>${sec}</section>` : ""}${stk ? `<section class="us-grp"><h4 class="mc-gh">특징 종목 <small>+7%↑ · 거래대금순</small></h4>${stk}</section>` : ""}${stk ? `<button type="button" class="v-more us-more" data-usmore aria-expanded="${usOpen}">${usOpen ? "접기" : `특징 종목 ${u.stk.length}개 보기`}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>` : ""}</div><button type="button" class="usmk-go" data-note-to="us" data-goatcounter-click="go-usnote">미장노트에서 자세히 보기 <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>`; // 12-11 사용자 "전일 미장 밑에 미장노트로 가기"
    host.classList.toggle("us-open", usOpen);
    host.hidden = false;
  }

  // ── 미장노트 (12-10 사용자 "낮에는 트레이딩, 밤에는 인베스팅"): 국장 1분시황 틀 그대로 미국판 ──
  //   상태 줄(프리마켓/정규장/마감, 한국 시각) → 미장 지표 4칸(나스닥·S&P500·원달러·미국채10년) → 돈의 흐름(양 방향 심리) → 섹터와 특징 종목
  //   지연 시세(야후 공개 자료). 미국 정규장 중엔 10분마다 장중 섹터와 종목(us.live), 그 밖엔 전일 마감(us)
  const etNow = (t = Date.now()) => {
    const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(t));
    const g = (k) => p.find((x) => x.type === k)?.value;
    const h = +g("hour") % 24, m = +g("minute");
    const kh = new Date(t + 9 * 36e5).getUTCHours();
    return { wd: g("weekday"), min: h * 60 + m, off: ((kh - h + 24) % 24) }; // off = 한국이 뉴욕보다 몇 시간 빠른지(14 또는 13)
  };
  const usStatus = () => {
    const e = etNow(), wk = !["Sat", "Sun"].includes(e.wd);
    const k = (etMin) => { const m = (etMin + e.off * 60) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
    const left = (to) => { const d = to - e.min, h = Math.floor(d / 60), m = d % 60; return h ? `${h}시간 ${m}분` : `${m}분`; };
    if (wk && e.min >= 570 && e.min < 960) return { st: "live", lb: "정규장", txt: `한국 ${k(960)} 마감까지 ${left(960)}` };
    if (wk && e.min >= 240 && e.min < 570) return { st: "pre", lb: "프리마켓", txt: `한국 ${k(570)} 본장 개장, ${left(570)} 남음` };
    if (wk && e.min >= 960 && e.min < 1200) return { st: "post", lb: "애프터마켓", txt: `정규장은 한국 ${k(960)}에 마감` };
    return { st: "off", lb: wk || e.wd === "Sun" ? "장 마감" : "주말 휴장", txt: `다음 본장은 한국 ${k(570)} 개장` };
  };
  function renderUsNote() {
    const host = document.getElementById("usnBrief");
    if (!host || document.documentElement.dataset.note !== "us") return;
    const data = lastData;
    const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const W = ["일", "월", "화", "수", "목", "금", "토"];
    const dLb = (d) => { const x = new Date(d + "T12:00:00Z"); return `${x.getUTCMonth() + 1}.${x.getUTCDate()}(${W[x.getUTCDay()]})`; };
    const S = usStatus();
    const head = `<div class="usn-st ${S.st}"><span class="usn-dot" aria-hidden="true"></span><b>미국 ${S.lb}</b><span>${S.txt}</span></div>`;
    if (!data) { host.innerHTML = head + `<p class="usn-empty">미장 자료를 불러오는 중이에요.</p>`; return; }
    const all = [...(data.items || []), ...(data.extra || [])], by = (id) => all.find((x) => x.id === id && x.price != null);
    const now = kst(data.updated);
    // 1) 미장 지표 4칸 (국장 '시장 지표'와 같은 카드)
    // 12-10 사용자 "ETF투자 미국 지수랑 겹치지 않냐, 환율도 필요" → "나스닥 S&P500 환율 미국채10년"
    // 12-11 사용자 "여기 미선물 있어야 장전 프리장 예상이 되지": 정규장 밖엔 앞 두 칸을 선물(나스닥·S&P)로, 아래 작은 줄에 현물(전 거래일 마감 등락률). 정규장 중엔 현물이 큰 칸, 선물은 작은 줄
    const live = S.st === "live", PAIR = { ixic: "nqf", spx: "esf", nqf: "ixic", esf: "spx" };
    // 12-25 사용자 "유료전환 이후에도 유지 가능한 화면으로" + "qqq spy 다 오케이": 지수와 선물 대신 QQQ, SPY. 프리장엔 프리장 값이 큰 칸, 작은 줄에 전날 마감. 자료가 아직 없으면 예전 지수 칸
    const ETF = by("qqq") && by("spy"), ENM = { qqq: "나스닥100", spy: "S&amp;P500" };
    const etfCell = (id) => {
      const it = by(id), x = it.ext, pre = !live && x?.s === "pre", v = pre ? { price: x.p, pct: x.pct, chg: x.p - it.price } : it;
      const dr = (p) => (p > 0 ? "up" : p < 0 ? "down" : "flat"), ar = (p) => (p > 0 ? "▲" : p < 0 ? "▼" : "");
      const sb = pre ? ["마감", it.pct] : !live && x?.s === "post" ? ["장후", x.pct] : null;
      return `<a class="mk-item ${dr(v.pct)}" href="https://finance.yahoo.com/quote/${it.name}" target="_blank" rel="noopener" data-goatcounter-click="out-usn-${id}" title="${it.name}, ${ENM[id]}을 따라가는 ETF">
          <span class="mk-name">${it.name}<i>${pre ? "프리장" : live ? ENM[id] : "마감"}</i></span>
          <span class="mk-price">$${nf(v.price, 2)}</span>
          <span class="mk-chg">${v.pct != null ? `${ar(v.pct)}${Math.abs(v.pct).toFixed(2)}%` : ""} <small>${v.chg != null ? `${v.chg > 0 ? "+" : ""}${nf(v.chg, 2)}` : ""}</small></span>
          ${sb && sb[1] != null ? `<span class="mk-sub ${dr(sb[1])}">${sb[0]} <b>${ar(sb[1])}${Math.abs(sb[1]).toFixed(2)}%</b></span>` : ""}
          ${spark(it)}
        </a>`;
    };
    const sub = (id) => { const o = by(PAIR[id]); if (!o || o.pct == null) return ""; const d = o.pct > 0 ? "up" : o.pct < 0 ? "down" : "flat"; return `<span class="mk-sub ${d}">${["nqf", "esf"].includes(id) ? "현물" : "선물"} <b>${o.pct > 0 ? "▲" : o.pct < 0 ? "▼" : ""}${Math.abs(o.pct).toFixed(2)}%</b></span>`; };
    const cards = [...(ETF ? [["qqq"], ["spy"]] : [live || !by("nqf") ? ["ixic"] : ["nqf", "나스닥 선물"], live || !by("esf") ? ["spx"] : ["esf", "S&P 선물"]]), ["usdkrw", "원/달러"], ["us10y", "미국채 10년"]].map(([id, nm]) => {
      if (id === "qqq" || id === "spy") return etfCell(id);
      const it = by(id); if (!it) return "";
      const dir = it.pct > 0 ? "up" : it.pct < 0 ? "down" : "flat", ar = dir === "up" ? "▲" : dir === "down" ? "▼" : "";
      const closed = ["ixic", "spx", "sox"].includes(id) && (!it.time || data.updated - it.time > 40 * 60e3);
      return `<a class="mk-item ${dir}" href="https://kr.investing.com/${it.inv}" target="_blank" rel="noopener" data-goatcounter-click="out-usn-${id}" title="${esc(nm || it.name)} 인베스팅닷컴에서 보기">
          <span class="mk-name">${esc(nm || it.name)}${closed ? `<i>마감</i>` : ""}</span>
          <span class="mk-price">${priceTxt(it)}</span>
          <span class="mk-chg">${it.kind === "yield" ? `${ar}${chgTxt(it).replace(/^[+-]/, "")}` : `${it.pct != null ? `${ar}${Math.abs(it.pct).toFixed(2)}%` : ""} <small>${chgTxt(it)}</small>`}</span>
          ${PAIR[id] ? sub(id) : ""}
          ${spark(it)}
        </a>`;
    }).join("");
    const mk = `<div class="market usn-mk"><div class="mk-head"><span class="mk-l"><span class="eyebrow">미장 지표</span></span><span class="mk-time">${now.md} ${now.hm} 기준<span class="mk-delay"> 지연 시세</span></span></div><div class="mk-row">${cards}</div></div>`;
    // 2) 돈의 흐름: 정규장 중이고 장중 값이 20분 안이면 장중, 아니면 전일 마감
    const U = data.us || {};
    const L = S.st === "live" && U.live?.at && Date.now() - U.live.at < 20 * 60e3 ? U.live : null;
    const V = L || U;
    const pct = (v) => `<b class="us-pct${v < 0 ? " dn" : ""}">${v > 0 ? "+" : ""}${v.toFixed(2)}%</b>`;
    const row = (k, name, body) => `<div class="mx-row mx-${k}"><span class="mx-k">${name}</span><span class="mx-v">${body}</span></div>`;
    const LV = { rich: "많음", mid: "보통", dry: "적음" }, lvOf = (r) => (r = Math.round(r * 10) / 10) >= 1.2 ? "rich" : r <= 0.8 ? "dry" : "mid"; // 화면에 보이는 소수 한 자리로 판정(1.19배가 "1.2배 보통"으로 보이던 것)
    const vl = (id, nm) => { const v = U.vol?.[id]; if (!v) return ""; const lv = lvOf(v.r); return `<span class="mx-ln"><span class="mx-t">${nm} 거래량 <small class="mx-r${lv === "mid" ? "" : " " + lv}">평소 ${v.r.toFixed(1)}배</small></span><b class="mx-lv ${lv}" title="${nm} 거래량이 직전 60거래일 평균의 ${v.r.toFixed(2)}배 (1.2배 이상 많음, 0.8배 이하 적음)">${LV[lv]}</b></span>`; };
    const qty = U.vol ? `<span class="mx-mk2">${U.vol.qqq && U.vol.spy ? vl("qqq", "QQQ") + vl("spy", "SPY") : vl("ixic", "나스닥") + vl("spx", "S&amp;P500")}</span>${L && U.d ? `<small class="usn-k">${dLb(U.d)} 마감 기준</small>` : ""}` : `<span class="mx-e">거래량 기록 준비 중</span>`;
    const stkOf = (n) => (L ? [] : U.stk || []).find((x) => x.k && (x.k === n || n.includes(x.k) || x.k.includes(n)));
    const way = (V.sec || []).length ? V.sec.map((x) => { const st = stkOf(x.n); return `<span class="mx-th"><span class="br-tm usn-tm"><i></i>${esc(x.n)}</span>${pct(x.pct)}${st ? `<span class="mx-ar">→</span><b class="usn-tk">${esc(st.s)}</b>` : ""}</span>`; }).join("") : `<span class="mx-e">기록 없음</span>`;
    const f = data.fng, fLv = f && typeof f.score === "number" ? (f.score < 25 ? "xf" : f.score < 45 ? "f" : f.score <= 55 ? "n" : f.score <= 75 ? "g" : "xg") : null;
    const vix = by("vix");
    const feel = (fLv ? `<a class="mx-fng" data-lv="${fLv}" href="https://edition.cnn.com/markets/fear-and-greed" target="_blank" rel="noopener" data-goatcounter-click="out-usn-fng" title="CNN 공포탐욕 지수 (새 창)">공포탐욕 <b>${f.score}</b> ${{ xf: "극단적 공포", f: "공포", n: "중립", g: "탐욕", xg: "극단적 탐욕" }[fLv]}</a>` : "")
      + (vix ? `<span class="mx-fng" title="VIX 변동성 지수 (20 넘으면 불안 구간으로 봄)">VIX <b>${vix.price.toFixed(1)}</b>${vix.pct != null ? ` ${vix.pct > 0 ? "▲" : "▼"}${Math.abs(vix.pct).toFixed(1)}%` : ""}</span>` : "")
      + (f?.pc ? `<span class="mx-fng" title="CNN 풋콜 비율 (1 넘으면 하락 대비가 많음)">풋콜 <b>${f.pc.toFixed(2)}</b></span>` : "");
    const N = data.filter?.now, gp = (k, nm) => N?.[k]?.gap != null ? `<span class="rk-i${N[k].gap < 0 ? " neg" : ""}">${nm} <b>${N[k].gap > 0 ? "+" : ""}${N[k].gap.toFixed(1)}%</b></span>` : "";
    const FK = N?.qqq && N?.spy ? { qqq: "QQQ", spy: "SPY" } : { ixic: "나스닥", spx: "S&amp;P500" };
    const rk = N ? Object.entries(FK).map(([k, nm]) => gp(k, nm)).filter(Boolean).join(`<i class="rk-c">,</i> `) : "";
    const down = N && Object.keys(FK).filter((k) => N[k]?.state === "down");
    const risk = rk ? `<span class="rk${down.length ? " rk-on" : ""}"><span class="rk-l">${rk}</span>${down.length ? `<b class="rk-h"><span class="rk-nm">${down.map((k) => FK[k]).join(", ")}</span> 20일선 이탈 주의</b>` : ""}</span>` : "";
    // 레버리지 쏠림(12-10): 3배 롱·숏 ETF 거래대금 중 롱 비중, 평소(20일 평균)보다 8%p 넘게 벗어나면 쏠림 표시
    const LEV = U.lev || []; // 12-25 사용자 "유료전환 이후에도 유지 가능한 화면으로": 장중 대금 대신 늘 마감 자료
    // 12-10 사용자 "근거가 뭔지 이해가 안 가": 막대 아래에 실제 거래대금(원)과 쉬운 한 줄
    const lfx = by("usdkrw")?.price, lAmt = (m) => { if (!lfx) return m >= 1000 ? `$${(m / 1000).toFixed(1)}B` : `$${Math.round(m)}M`; const eok = (m * 1e6 * lfx) / 1e8; return eok >= 10000 ? `${(eok / 10000).toFixed(1)}조` : `${Math.round(eok).toLocaleString("en-US")}억`; };
    const levRow = LEV.length ? LEV.map((x) => { const g = x.r - x.avg, tag = g >= 8 ? `<b class="lv-tag up">롱 쏠림</b>` : g <= -8 ? `<b class="lv-tag dn">숏 쏠림</b>` : ""; return `<span class="lv-p"><span class="lv-k">${esc(x.k)}</span><span class="lv-bar"><i style="width:${x.r}%"></i><u style="left:${x.avg}%"></u></span><span class="lv-n">롱 <b>${x.r}%</b> <small>평소 ${x.avg}%</small></span>${tag}</span><span class="lv-d">${esc(x.l)}(상승 3배) ${lAmt(x.lv)} vs ${esc(x.s)}(하락 3배) ${lAmt(x.sv)} 거래</span>`; }).join("") + (L && U.d ? `<small class="usn-k">${dLb(U.d)} 마감 기준</small>` : "") : "";
    const when = L ? `<span class="usn-live">장중</span> ${kst(L.at).hm} 기준` : U.d ? `${dLb(U.d)} 마감` : "";
    // 12-10 사용자 "풋콜·20일선 위아래 잘 모르잖아, 박스 밑 우하단에 설명": 카드 밑 오른쪽 '용어 설명' 펼침
    const flow = `<section class="macro usn-box"><div class="mc-head"><h3>돈의 흐름</h3><span class="mc-time">${when}</span></div><div class="mx usn-mx"><div class="mx-rows">${risk ? row("rf", "시장 필터 <small class=\"rk-k\">20일선 대비</small>", risk) : ""}${row("q", "돈의 양", qty)}${row("w", "돈의 방향", way)}${feel ? row("f", "돈의 심리", feel) : ""}${levRow ? row("lev", "레버리지 <small class=\"rk-k\">3배 ETF 거래대금 중 상승 베팅 비중</small>", levRow) : ""}</div></div><details class="usn-after usn-help"><summary>용어 설명</summary><dl><dt>시장 필터</dt><dd>나스닥100 ETF(QQQ)와 S&amp;P500 ETF(SPY)가 20일선(최근 20거래일 평균 가격)보다 몇 % 위나 아래에 있는지예요. 20일선 아래로 내려가면 단기 흐름이 꺾였다는 신호라 조심하자는 뜻이에요.</dd><dt>돈의 양</dt><dd>오늘 거래량이 최근 60거래일 평균의 몇 배인지예요. 1.2배를 넘으면 많음, 0.8배보다 적으면 적음이에요.</dd><dt>돈의 방향</dt><dd>섹터 ETF 중 가장 많이 오른 곳과, 그 섹터에서 돈이 몰린 종목이에요.</dd><dt>공포탐욕</dt><dd>CNN이 만든 0에서 100 사이 투자 심리 점수예요. 낮을수록 겁먹은 장, 높을수록 들뜬 장이에요.</dd><dt>VIX</dt><dd>S&amp;P500 옵션 가격으로 본 앞으로 한 달 변동성 예상치예요. 20을 넘으면 불안한 구간으로 봐요.</dd><dt>풋콜</dt><dd>하락에 거는 옵션(풋)과 상승에 거는 옵션(콜)의 거래 비율이에요. 1을 넘으면 하락에 대비하는 사람이 더 많다는 뜻이에요.</dd><dt>레버리지</dt><dd>3배 상승 ETF(SOXL, TQQQ)와 3배 하락 ETF(SOXS, SQQQ)에 하루 동안 거래된 돈 중 상승 쪽 비중이에요. 예를 들어 반도체 롱 70%면 반도체 3배 ETF에 오간 돈 10원 중 7원이 상승 쪽이었다는 뜻이에요. 늘 상승 쪽이 더 많아서 평소(최근 20거래일 평균, 막대의 세로 눈금)와 비교해요. 평소보다 8%p 넘게 높으면 롱 쏠림, 낮으면 숏 쏠림으로 표시해요. 단타 자금 심리가 어느 쪽으로 기울었는지 보는 참고 지표예요.</dd></dl></details></section>`;
    // 3) 섹터 + 특징 종목 (국장 '전일 미장'과 같은 줄)
    const fx = by("usdkrw")?.price;
    const amt = (m) => { if (!fx) return m >= 1000 ? `$${(m / 1000).toFixed(1)}B` : `$${m}M`; const eok = (m * 1e6 * fx) / 1e8; return eok >= 10000 ? `${(eok / 10000).toFixed(1)}조` : `${Math.round(eok).toLocaleString("en-US")}억`; };
    const yh = (s, k) => `href="https://finance.yahoo.com/quote/${encodeURIComponent(s)}" target="_blank" rel="noopener" data-goatcounter-click="out-usn-${k}"`;
    const secRow = (x) => `<a class="us-row" ${yh(x.s, "sec")} title="${esc(x.n)} (${esc(x.s)}) Yahoo Finance에서 보기"><span class="us-nm">${esc(x.n)}</span><span class="us-tk">${esc(x.s)}</span>${pct(x.pct)}</a>`;
    const sec = (V.sec || []).map(secRow).join(""), wk = (V.wk || []).map(secRow).join("");
    const stk = (L ? [] : U.stk || []).map((x) => `<a class="us-row" ${yh(x.s, "stk")} data-usd="${esc(x.s)}" data-usn="${esc(x.n)}"><span class="us-nm"><b>${esc(x.s)}</b>${x.k ? ` <i class="us-ind">${esc(x.k)}</i>` : ""} <small>${esc(x.n)}</small></span><span class="us-amt">${amt(x.dv)}</span>${pct(x.pct)}</a>`).join("");
    const lists = sec || stk ? `<section class="macro usmk usn-box"><div class="mc-head"><h3>${stk ? "섹터, 종목 자세히" : "섹터 자세히"}</h3><span class="mc-time">${when}</span></div><details class="usb-fold"><summary>강한 섹터, 약한 섹터${stk ? ", 특징 종목" : ""}</summary><div class="us-body">${sec ? `<section class="us-grp"><h4 class="mc-gh">강한 섹터</h4>${sec}${wk ? `<h4 class="mc-gh usn-wk">약한 섹터</h4>${wk}` : ""}</section>` : ""}${stk ? `<section class="us-grp"><h4 class="mc-gh">특징 종목 <small>+7% 이상, 거래대금순</small></h4>${stk}</section>` : ""}</div></details></section>` : "";
    // 0) 맨 위 시황 카드(12-10 사용자 "1분시황처럼 시황 콘텐츠를 전면에"): market.json usbrief(tools/usbrief.mjs, 30분마다)
    //    시간대가 지금과 다르면(예: 장 열렸는데 아직 장전 카드) 숨기지 않고 그대로 두되 제목 시각으로 알 수 있게
    const B = data.usbrief;
    const md = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\*\*/g, "");
    const brief = B?.lines?.length ? `<section class="usn-box usb"><div class="mc-head"><h3>${esc(B.t)}</h3><span class="mc-time">${kst(B.at).hm} 정리</span></div><ol class="usb-l">${B.lines.map((x) => `<li>${md(x)}</li>`).join("")}</ol></section>` : "";
    const foot = `<p class="usn-foot">지연 시세이며 참고용이고 투자 권유가 아닙니다.</p><button type="button" class="usn-back" data-note-to="kr">국장노트로 가기</button>`;
    const foldOpen = host.querySelector(".usb-fold")?.open; // 1분마다 다시 그려도 펼친 상태 유지
    host.innerHTML = head + (window.usGuideLine?.() || "") + brief + mk + flow + lists + foot;
    if (foldOpen) host.querySelector(".usb-fold")?.setAttribute("open", "");
    usnOut(host);
  }
  window.renderUsNote = renderUsNote;
  // 제목을 카드 밖으로(12-10 사용자 "타이틀 밖으로 빼줘야지 국장처럼"): .usn-box 의 제목 줄은 밖에 두고 나머지만 흰 카드로 감쌈
  function usnOut(root) {
    root.querySelectorAll(".usn-box").forEach((sec) => {
      const h = sec.querySelector(":scope > .mc-head");
      if (!h || sec.classList.contains("usn-out")) return;
      const card = document.createElement("div");
      card.className = "macro usn-card";
      const after = [...sec.querySelectorAll(":scope > .usn-after")]; // 카드 밑에 둘 것(용어 설명 등)
      after.forEach((x) => x.remove());
      while (h.nextSibling) card.appendChild(h.nextSibling);
      sec.appendChild(card);
      after.forEach((x) => sec.appendChild(x));
      sec.classList.remove("macro");
      sec.classList.add("usn-out");
    });
  }
  window.usnOut = usnOut;
  // 헤더 '국장노트/미장노트' 누르면 전환 (고른 건 6시간 기억, 그 뒤엔 다시 시간 기준)
  function setNote(v) {
    document.documentElement.dataset.note = v;
    try { localStorage.setItem("sc:note", JSON.stringify({ v, at: Date.now() })); } catch {}
    renderUsNote();
    window.scrollTo({ top: 0, behavior: "instant" });
    window.dispatchEvent(new CustomEvent("note-change", { detail: v }));
  }
  // 스위치(12-11 독자 제안 시안): 누르면 바로 전환, 문구는 잠깐 뜨는 안내로
  const sw = document.getElementById("noteSw"), toast = document.getElementById("noteToast");
  if (toast) document.body.appendChild(toast);
  const syncSw = () => sw?.setAttribute("aria-checked", document.documentElement.dataset.note === "us");
  let tt;
  const showToast = (v) => {
    if (!toast) return;
    toast.innerHTML = v === "us" ? "<b>미장노트</b><small>밤에는 인베스팅</small>" : "<b>국장노트</b><small>낮에는 트레이딩</small>";
    toast.hidden = false; requestAnimationFrame(() => toast.classList.add("on"));
    clearTimeout(tt); tt = setTimeout(() => { toast.classList.remove("on"); setTimeout(() => (toast.hidden = true), 250); }, 1400);
  };
  syncSw();
  window.addEventListener("note-change", (e) => { syncSw(); showToast(e.detail); });
  // 12-11 사용자 "전환할 때 좀 밀리는 느낌": 스위치 손잡이를 먼저 밀고(0.16초), 그다음 한 프레임에 화면·밝기를 통째로 바꿈(전환 중엔 색 바뀜 애니메이션 끔)
  let swBusy = false;
  sw?.addEventListener("click", () => {
    if (swBusy) return;
    swBusy = true;
    const to = document.documentElement.dataset.note === "us" ? "kr" : "us";
    sw.setAttribute("aria-checked", to === "us");
    setTimeout(() => {
      const r = document.documentElement;
      r.classList.add("note-swap");
      setNote(to);
      requestAnimationFrame(() => requestAnimationFrame(() => { r.classList.remove("note-swap"); swBusy = false; }));
    }, 160);
  });
  document.getElementById("usnote")?.addEventListener("click", (e) => { const b = e.target.closest("[data-note-to]"); if (b) setNote(b.dataset.noteTo); });
  document.getElementById("usmk")?.addEventListener("click", (e) => { if (e.target.closest("[data-usmore]")) { usOpen = !usOpen; renderUs(); return; } const b = e.target.closest("[data-note-to]"); if (b) setNote(b.dataset.noteTo); });
  setInterval(() => document.visibilityState === "visible" && renderUsNote(), 60 * 1000);
  renderUsNote();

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
    renderUsNote();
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
      // 12-15 사용자 "근원 PPI 안 나온다": 브랜치 raw 주소는 GitHub가 최대 5분 묵혀서 새 값이 늦게 보임 → 최신 번호(sha) 고정 주소로(relay.js dsFile), 안 되면 예전처럼
      if (window.dsFile) { const p0 = window.__mkP; window.__mkP = null; const d = await (p0 || window.dsFile("market-data", "market.json")); render(d); keep(d); return; }
      const res = await fetch(`${SRC}?t=${Math.floor(Date.now() / 60000)}`, { cache: "no-cache" });
      if (res.ok) { const d = await res.json(); render(d); keep(d); }
    } catch {}
  }
  // 12-15 사용자 "새로고침하면 중간에 뜨는 화면 해결": 자료가 오기 전 '자료를 모으는 중' 빈 칸이 번쩍였음
  //  → 마지막으로 받은 market.json 을 기기에 두고(sc:mkCache, 12시간) 먼저 그림, 새 자료 오면 그대로 덮음
  const MK = "sc:mkCache";
  function keep(d) { (window.requestIdleCallback || setTimeout)(() => { try { localStorage.setItem(MK, JSON.stringify({ at: Date.now(), d })); } catch {} }); }
  try { const c = JSON.parse(localStorage.getItem(MK) || "null"); if (c?.d && Date.now() - c.at < 12 * 36e5) render(c.d); } catch {}
  load();
  setInterval(() => document.visibilityState === "visible" && load(), 60 * 1000);
  // 12-23 사용자 "뜨자마자 캡처해서 글 쓸 거임": PCE 발표 시각부터 15분 동안, 실제 값이 빌 때만 7초마다 새 자료가 올라왔는지 봄(번호가 바뀐 때만 파일을 받음)
  const etTs = (d, t) => [4, 5].map((o) => Date.parse(`${d}T${t}:00-0${o}:00`)).find((x) => new Date(x).toLocaleTimeString("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit" }) === t);
  const waiting = () => (lastData?.econ?.list || []).some((x) => { if (x.a || !x.t || !/PCE Price|^Personal /.test(x.n)) return false; const late = Date.now() - etTs(x.d, x.t); return late >= 0 && late < 15 * 60e3; });
  let seenSha = "", quick = false;
  setInterval(async () => {
    if (quick || !window.dsHead || document.visibilityState !== "visible" || !waiting()) return;
    quick = true;
    try {
      const s = await window.dsHead("market-data", 5000);
      if (s && s !== seenSha) { const d = await window.dsFile("market-data", "market.json"); seenSha = s; last = Date.now(); render(d); keep(d); }
    } catch {} finally { quick = false; }
  }, 7000);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && load());
})();
