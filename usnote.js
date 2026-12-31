/* 미장노트 하단탭 (12-10 사용자): 1분미장 · ETF투자 · 주요뉴스 · 주도섹터 · 일정이슈
 *  국장노트와 같은 자리, 같은 탭 id(brief/index/news/leaders/events). 1분미장은 market.js 의 renderUsNote.
 *  자료: market.json(us.hist·etf·all·mv·live, usnews) + data/events.js 의 미국 일정. 지연 시세, 참고용 */
(() => {
  "use strict";
  const root = document.documentElement;
  // 12-18 사용자 "종목 클릭 시 시총 등 종목 요약정보가 나옵니다 안내 1회": 한 번 누르거나 ×로 닫으면 다시 안 보임
  let usdHintSeen = (() => { try { return !!localStorage.getItem("sc:usdHint"); } catch { return true; } })();
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const W = ["일", "월", "화", "수", "목", "금", "토"];
  const dLb = (d) => { const x = new Date(d + "T12:00:00Z"); return `${x.getUTCMonth() + 1}.${x.getUTCDate()}(${W[x.getUTCDay()]})`; };
  const kHm = (t) => { const k = new Date(t + 9 * 36e5); return `${String(k.getUTCHours()).padStart(2, "0")}:${String(k.getUTCMinutes()).padStart(2, "0")}`; };
  const kDay = (t) => new Date(t + 9 * 36e5).toISOString().slice(0, 10);
  // 기사 시각(12-12 사용자 "오전 오후 모르겠다" → "그냥 17시 이런 식으로"): 한국 시각 24시간제 '17:05', 오늘이 아니면 위에 날짜 '12.11'
  const kAp = (t) => { const k = new Date(t + 9 * 36e5); return `${kDay(t) !== kDay(Date.now()) ? `<i>${k.getUTCMonth() + 1}.${k.getUTCDate()}</i>` : ""}${kHm(t)}`; };
  const sg = (v, d = 1) => `${v > 0 ? "+" : ""}${v.toFixed(d)}%`;
  const cls = (v) => (v > 0 ? "up" : v < 0 ? "dn" : "");
  const isLive = (U) => { const L = U?.live; return L?.at && Date.now() - L.at < 20 * 60e3 ? L : null; };
  // 칸 접기(12-15 사용자 "다 접기 기능 넣고"): 제목 줄을 누르면 접고 펼침, 접은 칸은 기기에 기억(sc:usFold)
  let FOLD = new Set();
  try { FOLD = new Set(JSON.parse(localStorage.getItem("sc:usFold") || "[]")); } catch {}
  const head = (title, right = "") => { const k = String(title).replace(/<[^>]+>/g, ""), f = FOLD.has(k); return `<div class="mc-head usn-fh" data-fold="${esc(k)}"><button type="button" class="usn-ft" aria-expanded="${!f}"><h3>${title}</h3><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button><span class="mc-time">${f ? "" : right}</span></div>`; };
  const applyFold = (el) => {
    // 긴 안내 문구(60자 넘는 것)는 '안내 보기'로 접어 둠(12-15 사용자 "화면 넘어가는 긴 건 접자")
    el.querySelectorAll("p.usn-note").forEach((n) => {
      if (n.closest("details") || n.textContent.length <= 60) return;
      const d = document.createElement("details"); d.className = "usn-nd";
      d.innerHTML = `<summary>안내 보기</summary>`; n.replaceWith(d); d.appendChild(n);
    });
    foldBoxes(el);
  };
  const foldBoxes = (el) => el.querySelectorAll(".usn-box").forEach((sec) => { const k = sec.querySelector(".usn-fh")?.dataset.fold; sec.classList.toggle("usn-folded", !!k && FOLD.has(k)); });

  // ── ETF투자(12-10 사용자 "이렇게까지 클 필요 있니" → 지수는 한 줄씩: 이름·값 | 작은 차트 | 20일선·고점): 지수 차트 4개 + 대표 ETF 고점 대비·1년 적립식 ──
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
        <span class="usx-l"><b>${NM[k]}</b><span class="usx-p">${last.toLocaleString("en-US", { maximumFractionDigits: 2 })}</span><i class="${cls(pct)}">${sg(pct, 2)}</i></span>
        ${chart(c, n)}
        <span class="usx-sub"><span>20일선 <b class="${cls(gap)}">${sg(gap)}</b></span><span>고점 <b class="${dd <= -10 ? "dn" : ""}">${sg(dd)}</b></span></span>
      </a>`;
    }).join("");
    const rg = `<span class="usn-seg" role="group" aria-label="차트 기간">${[[21, "1개월"], [63, "3개월"], [126, "6개월"]].map(([n, l]) => `<button type="button" data-ixr="${n}" aria-pressed="${ixRange === n}">${l}</button>`).join("")}</span>`;
    // 12-10 사용자 "지수추종 ETF 적립식 시나리오" + "계산기를 넣을 수 있냐": 지수 칸(1분미장 지표와 겹침) 대신 적립식 계산기. 자료 오기 전엔 옛 지수 칸
    // 장중엔 계산기 '지금 가치'도 지금 가격으로(12-10 "반영 안 됨")
    const LP = isLive(U)?.etf;
    DCA = U.dca?.length ? U.dca.map((e) => (LP?.[e.s] ? { ...e, now: LP[e.s][0], liveAt: isLive(U).at } : e)) : null;
    const ixBox = DCA ? dcaBox() : ix ? `<section class="macro usn-box">${head("미국 지수", rg)}<div class="usx-grid">${ix}</div><p class="usn-note">일봉 종가, 점선은 20일선. 고점 대비는 최근 6개월 종가 고점 기준이에요.</p></section>` : "";
    // 12-10 사용자 "지수추종·배당·금·원자재·채권·커버드콜로 나눠서 좌우 스와이프" + "대표 분류 더 덧붙여": 분류 칩 + 좌우로 밀면 다음 분류
    const ALL = U.etf || [];
    const have = ETF_G.filter(([k]) => ALL.some((e) => gOf(e) === k));
    if (have.length && !have.some(([k]) => k === etfG)) etfG = have[0][0];
    const G = ETF_G.find(([k]) => k === etfG);
    const E = ALL.filter((e) => gOf(e) === etfG);
    const gChips = have.length > 1 ? `<div class="usn-chips ue-chips" role="tablist">${have.map(([k, l]) => `<button type="button" role="tab" data-eg="${k}" aria-pressed="${etfG === k}">${l}</button>`).join("")}</div>${G?.[2] ? `<p class="ue-gd">${G[2]}</p>` : ""}` : "";
    const LE = isLive(U)?.etf; // 장중엔 10분마다 지금 가격·등락
    const E2 = LE ? E.map((e) => (LE[e.s] ? { ...e, p: LE[e.s][0], pct: LE[e.s][1] } : e)) : E;
    const E3 = etfMore ? E2 : E2.slice(0, 4); // 12-15 사용자 "화면 넘어가는 긴 건 접자": 처음엔 4개
    const etf = E3.length ? E3.map((e) => `<a class="usx-etf" href="https://finance.yahoo.com/quote/${encodeURIComponent(e.s)}" target="_blank" rel="noopener" data-goatcounter-click="out-usn-etf-${esc(e.s)}">
        <span class="ue-l"><b>${esc(e.s)}</b><small>${esc(typeof e.n === "string" ? e.n : ETF_KO[e.s] || "")}</small></span>
        <span class="ue-m"><span>1년 <b class="${cls(e.y1)}">${sg(e.y1)}</b></span><span>고점 대비 <b class="${e.dd <= -10 ? "dn" : ""}">${sg(e.dd)}</b></span>${e.dca != null ? `<span class="ue-dca">매달 적립 <b class="${cls(e.dca)}">${sg(e.dca)}</b></span>` : ""}</span>
        <span class="ue-r"><span>$${e.p.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span><i class="${cls(e.pct)}">${sg(e.pct, 2)}</i></span>
      </a>`).join("") : `<p class="usn-empty">ETF 자료를 모으는 중이에요. 미국 장 마감 뒤에 채워져요.</p>`;
    const etfBox = `<section class="macro usn-box">${head("대표 ETF", LE ? `<span class="usn-live">장중</span> ${kHm(isLive(U).at)} 기준 <small class="usn-int">10분마다</small>` : E[0]?.d ? `${dLb(E[0].d)} 마감` : "")}${gChips}<div class="usx-etfs" data-swipe="etf">${etf}</div>${E2.length > 4 ? `<button type="button" class="usn-more" data-etfmore aria-expanded="${etfMore}">${etfMore ? "접기" : `+${E2.length - 4}개 더보기`}</button>` : ""}<p class="usn-note">매달 적립 = 최근 12개월 동안 매달 첫 거래일에 같은 금액을 샀다면 지금 수익률(분배금 재투자 가정). 지난 기록으로 계산한 참고용 통계이며 투자 권유가 아닙니다.</p></section>`;
    // 순서(12-15 사용자 "처음 보는 사람 입장에서"): 대표 ETF → 적립식 계산기 → 배당 달력 → 배당 계산
    return (window.usGuideBtn?.() || "") + etfBox + ixBox + divBox(D);
  }

  // ── 적립식 계산기: 매달 첫 거래일에 같은 금액(분배금 재투자). 계산은 여기서, 자료는 market.json us.dca(m = [월, 그달 첫 거래일 수정가], now = 지금 수정가) ──
  let DCA = null, dcaS = "SPY", dcaAmt = 30, dcaY = 10, dcaFrom = "", dcaTo = ""; // dcaY 0 = 직접 설정(12-10 사용자 "언제부터 언제까지 직접 설정")
  const won = (v) => (v >= 1e8 ? `${(v / 1e8).toFixed(v >= 1e9 ? 1 : 2).replace(/\.?0+$/, "")}억 원` : `${Math.round(v / 1e4).toLocaleString("ko-KR")}만 원`);
  function dcaCalc() {
    const E = DCA.find((x) => x.s === dcaS) || DCA[0], m = E.m, amt = Math.max(0, dcaAmt) * 1e4;
    const maxY = Math.floor(m.length / 12);
    let y = Math.min(dcaY, maxY), n = y * 12, buy = m.slice(-n), end = E.now;
    if (dcaY === 0) { // 직접: 시작 달~끝 달 매달 사고, 끝 달 다음 달 첫 거래일 가격(끝 달이 이번 달이면 지금 가격)으로 평가
      const lo = m[0][0], hi = m.at(-1)[0];
      if (!dcaFrom || dcaFrom < lo || dcaFrom > hi) dcaFrom = m[Math.max(0, m.length - 120)][0];
      if (!dcaTo || dcaTo > hi || dcaTo < lo) dcaTo = hi;
      if (dcaTo < dcaFrom) [dcaFrom, dcaTo] = [dcaTo, dcaFrom];
      const i0 = m.findIndex((x) => x[0] >= dcaFrom), i1 = m.findLastIndex((x) => x[0] <= dcaTo);
      buy = m.slice(i0, i1 + 1); n = buy.length; y = n / 12; end = m[i1 + 1]?.[1] ?? E.now;
    }
    if (!n || !amt) return { E, y, maxY, n: 0 };
    let u = 0;
    const path = buy.map(([, p], i) => { u += amt / p; return [(i + 1) * amt, u * (buy[i + 1]?.[1] ?? end)]; });
    const val = u * end, put = amt * n;
    const all = [];
    for (let i = 0; i + n < m.length; i++) { let k = 0; for (let j = i; j < i + n; j++) k += 1 / m[j][1]; all.push([m[i][0], (k * m[i + n][1]) / n - 1]); }
    const lo = all.length ? all.reduce((a, b) => (b[1] < a[1] ? b : a)) : null, hi = all.length ? all.reduce((a, b) => (b[1] > a[1] ? b : a)) : null;
    return { E, y, maxY, n, put, val, path, lo, hi, up: all.length ? Math.round((all.filter((x) => x[1] > 0).length / all.length) * 100) : null, cnt: all.length, since: m[0][0].slice(0, 4) };
  }
  function dcaOut() {
    const R = dcaCalc();
    if (!R.n) return `<p class="usn-empty">금액을 넣어 주세요.</p>`;
    const g = (R.val / R.put - 1) * 100, mx = Math.max(...R.path.map((x) => Math.max(x[0], x[1]))), W = 300, H = 80;
    const pt = (k) => R.path.map((x, i) => `${((i / Math.max(1, R.path.length - 1)) * W).toFixed(1)},${(H - 3 - (x[k] / mx) * (H - 6)).toFixed(1)}`).join(" ");
    const ym = (s) => `${s.slice(0, 4)}.${+s.slice(5, 7)}`;
    return `<div class="dc-res"><div class="dc-big"><span>${dcaY === 0 && dcaTo < R.E.m.at(-1)[0] ? `${ym(dcaTo)} 말 가치` : "지금 가치"}</span><b class="${cls(g)}">${won(R.val)}</b><i class="${cls(g)}">${sg(g)}</i></div>
      <div class="dc-sub"><span>넣은 돈 <b>${won(R.put)}</b></span><span>수익 <b class="${cls(g)}">${R.val >= R.put ? "+" : "-"}${won(Math.abs(R.val - R.put))}</b></span></div>
      <svg class="dc-ch" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polyline class="put" points="${pt(0)}"/><polyline class="val ${g >= 0 ? "up" : "dn"}" points="${pt(1)}"/></svg>
      <p class="dc-leg"><i class="val"></i>평가금액 <i class="put"></i>넣은 돈, ${dcaY === 0 ? `${ym(dcaFrom)}부터 ${ym(dcaTo)}까지 ${R.n}개월` : `${ym(R.E.m.at(-R.n)[0])}부터 ${R.y}년`}</p>
      ${R.cnt ? `<div class="dc-hist"><span>${R.since}년 이후 ${dcaY === 0 ? `${R.n}개월` : `${R.y}년`}씩 적립한 모든 경우(${R.cnt}번)</span><div><span>최악 <b class="${cls(R.lo[1])}">${sg(R.lo[1] * 100)}</b> <small>${ym(R.lo[0])} 시작</small></span><span>최고 <b class="${cls(R.hi[1])}">${sg(R.hi[1] * 100)}</b> <small>${ym(R.hi[0])} 시작</small></span><span>플러스로 끝난 비율 <b>${R.up}%</b></span></div></div>` : ""}</div>`;
  }
  function dcaBox() {
    const R = dcaCalc();
    const ys = [1, 3, 5, 10, 20].filter((y) => y <= R.maxY);
    const etf = `<div class="usn-chips dc-etf">${DCA.map((e) => `<button type="button" data-dcs="${esc(e.s)}" aria-pressed="${e.s === R.E.s}">${esc(e.s)} <small>${esc(e.n)}</small></button>`).join("")}</div>`;
    const amt = `<label class="dc-amt">매달 <input type="number" inputmode="numeric" min="1" max="10000" step="1" value="${dcaAmt}" data-dcamt aria-label="매달 적립 금액(만 원)"> 만 원</label><span class="dc-q">${[10, 30, 50, 100].map((v) => `<button type="button" data-dcq="${v}" aria-pressed="${dcaAmt === v}">${v}만</button>`).join("")}</span>`;
    const yr = `<span class="usn-seg dc-y" role="group" aria-label="기간">${ys.map((y) => `<button type="button" data-dcy="${y}" aria-pressed="${dcaY !== 0 && R.y === y}">${y}년</button>`).join("")}<button type="button" data-dcy="0" aria-pressed="${dcaY === 0}">직접</button></span>`;
    const lo = R.E.m[0][0], hi = R.E.m.at(-1)[0];
    // 12-10 사용자 "January 말고 1월처럼 한글로": 기본 달력(폰 언어 따라감) 대신 연·월 고르기
    const y0 = +lo.slice(0, 4), y1 = +hi.slice(0, 4);
    const sel = (k, v) => `<select data-dc${k}y aria-label="${k === "f" ? "시작" : "끝"} 연도">${Array.from({ length: y1 - y0 + 1 }, (_, i) => y1 - i).map((y) => `<option value="${y}"${+v.slice(0, 4) === y ? " selected" : ""}>${y}년</option>`).join("")}</select><select data-dc${k}m aria-label="${k === "f" ? "시작" : "끝"} 월">${Array.from({ length: 12 }, (_, i) => i + 1).map((m) => `<option value="${m}"${+v.slice(5, 7) === m ? " selected" : ""}>${m}월</option>`).join("")}</select>`;
    const pick = dcaY === 0 ? `<div class="dc-in dc-rg"><span class="dc-rp"><span class="dc-rl">시작</span>${sel("f", dcaFrom)}</span><span class="dc-rp"><span class="dc-rl">끝</span>${sel("t", dcaTo)}</span></div>` : "";
    return `<section class="macro usn-box">${head("적립식 계산기", R.E.liveAt ? `<span class="usn-live">장중</span> ${kHm(R.E.liveAt)} 기준` : R.E.d ? `${dLb(R.E.d)} 기준` : "")}${etf}<div class="dc-in">${amt}</div><div class="dc-in">${yr}</div>${pick}<div id="usnDcaOut">${dcaOut()}</div><p class="usn-note">매달 첫 거래일에 같은 금액을 샀다고 가정한 계산이에요(분배금 재투자, 환율 변동과 세금, 수수료 제외). 지난 기록으로 계산한 참고용이며 투자 권유가 아닙니다.</p></section>`;
  }

  // ── 주요뉴스: 밤사이 미장 기사 (제목·출처·링크만) ──
  let newsG = "all", newsSort = "imp", newsK = null, newsV = "brief";
  const flOpen = new Set();
  // 12-11 사용자 "주요뉴스란을 요약으로만, 어차피 원문 안 봐": 시간대별 브리핑(market.json usflash, tools/usflash.mjs). 기사 목록은 '기사' 칸 뒤로
  // 12-17 사용자 "시간 왜 이러냐": 정시에 몇 건씩 쓰니 쓴 시각(00:00)이 다 같아 보였음 → 기사 시각(nt, 옛 글은 기사 목록에서 주소로 찾음)을 보여 주고 그 순서로
  function flTime(x, D) {
    if (x.bf || x.ek) return x.at;
    const s0 = x.src?.[0] || {}, c = [x.nt];
    for (const y of D?.usnews?.list || []) if (y.url === s0.url) c.push(y.t, y.fs);
    for (const h of D?.usnews?.hist || []) if (s0.en && h[2] === s0.en) c.push(h[0]); // 기사 기록 [시각, 티커, 영어 제목]
    const ok = c.filter((t) => t && t <= x.at && x.at - t < 36 * 36e5); // 기사 갱신으로 시각이 브리핑보다 늦어지면 안 씀
    return ok.length ? Math.min(...ok) : x.at;
  }
  // 실적 속보 막대(12-25 사용자 "딱 한눈에 들어오게", "다른 서비스보다 더 나은걸"): 1년 전, 예상, 이번, 다음 전망을 같은 자로 견줌
  function erChart(e) {
    const mx = Math.max(...e.bars.map((b) => b[2]), 1);
    const bars = e.bars.map(([n, t, v, k]) => `<div class="er-r er-${esc(k)}"><span>${esc(n)}</span><i><em style="width:${Math.max(2, (v / mx) * 100).toFixed(1)}%"></em></i><b>${esc(t)}</b></div>`).join("");
    const etc = e.etc.map(([n, v, c]) => `<span>${esc(n)} <b>${esc(v)}</b>${c ? ` <small>${esc(c)}</small>` : ""}</span>`).join("");
    return `<div class="er"><p class="er-c">${esc([e.p, e.k].filter(Boolean).join(" "))} <small>(달러)</small></p>${bars}${e.es?.length ? `<p class="er-s">발표 전 예상 ${e.es.map(([v, n]) => `<span><b>${esc(v)}</b> ${esc(n)}</span>`).join("")}</p>` : ""}${etc ? `<p class="er-e">${etc}</p>` : ""}${e.kr?.length ? `<p class="er-k">관련 국장 <b>${esc(e.kr.join(", "))}</b></p>` : ""}</div>`;
  }
  function renderFlash(FL0, D) {
    const FL = FL0.map((x) => ({ ...x, tm: flTime(x, D) })).sort((a, b) => b.tm - a.tm);
    const now = Date.now(), ago = (t) => { const m = Math.max(1, Math.round((now - t) / 60e3)); return m < 60 ? `${m}분 전` : m < 1440 ? `${Math.floor(m / 60)}시간 전` : `${Math.floor(m / 1440)}일 전`; };
    // 시각은 하나만(12-11 사용자 "7시인지 19분 전인지 헷갈린다"): 쓴 시각을 분까지, 지난 시간대를 채운 글(bf)은 다룬 시간대 'N시대'
    // 12-12 사용자 "오전 오후 모르겠다, 그냥 17시 이런 식으로" → 브리핑 시각도 24시간제
    const hr = (x) => { const d = new Date((x.bf ? x.at - 36e5 : x.tm) + 9 * 36e5), h = d.getUTCHours(); return x.bf ? `${h}시대` : `${String(h).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`; };
    const md = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\*\*/g, "");
    let last = "";
    return FL.map((x) => {
      const d = kDay(x.tm), sep = d !== last ? `<div class="fl-day">${d === kDay(now) ? "오늘 " : ""}${dLb(d)}</div>` : "";
      last = d;
      const open = flOpen.has(x.at);
      const src = open && x.src?.length ? `<div class="fl-src">${x.src.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" data-goatcounter-click="out-usn-flash">${esc(s.ko)} <small>${esc(s.s || "")}</small></a>`).join("")}</div>` : "";
      return `${sep}<article class="fl-it${open ? " open" : ""}" data-fl="${x.at}" role="button" tabindex="0" aria-expanded="${open}"><div class="fl-tm"><b>${hr(x)}</b></div><h4>${esc(x.t)}</h4>${x.er?.bars?.length ? erChart(x.er) : `<p class="fl-b">${md(x.body)}</p>`}${src}</article>`;
    }).join("");
  }
  function renderNews(D) {
    const FL = D.usnews?.src === "en" ? D.usflash?.list || [] : [];
    const sw = FL.length ? `<div class="usn-seg fl-sw" role="group" aria-label="보기">${[["brief", "브리핑"], ["list", "기사"]].map(([k, l]) => `<button type="button" data-nv="${k}" aria-pressed="${newsV === k}">${l}</button>`).join("")}</div>` : "";
    if (FL.length && newsV === "brief") return `<section class="macro usn-box fl-box">${head("속보 브리핑", sw)}<div class="fl-list">${renderFlash(FL, D)}</div><p class="usn-note">해외 기사와 미국 기업의 실적 공시(SEC)를 자동으로 요약한 브리핑이에요. 시각은 기사나 공시가 나온 한국 시각이고, 누르면 전체와 원문이 보여요. 실적의 예상은 발표 전 기사에 나온 시장 예상치, 다음 전망은 회사가 직접 밝힌 매출 전망이에요. 참고용이며 투자 권유가 아닙니다.</p></section>`;
    return (sw ? `<div class="fl-swrow">${sw}</div>` : "") + renderNewsList(D);
  }
  // 12-30 사용자 카드 '시간 지나면 내리기': 중요순 = 점수에서 1시간에 2점씩 깎은 값. 시각은 처음 나온 시각(t0, 없으면 처음 본 시각 fs와 기사 시각 중 이른 것)
  const newsT = (x) => x.t0 ?? Math.min(x.t, x.fs ?? x.t);
  const newsRank = (x, now) => (x.s ?? 0) - (2 * (now - newsT(x))) / 36e5;
  function renderNewsList(D) {
    const N = D.usnews, EN = N?.src === "en", L = N?.list || [];
    // 12-10 사용자 "해외 개별주, 섹터 뉴스로, 아예 번역본으로": 야후 파이낸스 영어 기사 제목 + 한글 번역(제목·출처·링크만)
    const G = EN ? [["all", "전체"], ["mkt", "시장"], ["stk", "종목"], ["sec", "섹터"]] : [["all", "전체"], ["mkt", "시장"], ["fed", "연준·금리"], ["stk", "종목·산업"]];
    if (!G.some(([k]) => k === newsG)) newsG = "all";
    // 12-10 사용자 "시장에 핏한, 지금 내러티브·센티에 영향 주는 중요한 것만" + 카드 '라벨만, 점수는 정렬에': 점수 40 아래는 숨기고, 기본은 중요순(점수 높은 순)
    const judged = EN && L.some((x) => x.s != null);
    const imp = judged && newsSort === "imp", now = Date.now();
    // 12-10 사용자 "기사 너무 많다, 어차피 다 안 봄" → 판정된 날엔 점수 높은 20건만(번역된 기사만)
    const VL = judged ? L.filter((x) => x.s != null && x.s >= 40 && x.ko && now - newsT(x) <= 24 * 36e5).sort((a, b) => newsRank(b, now) - newsRank(a, now)).slice(0, 30) : L; // 12-10 "10개 정도 더" → 30건
    const chips = `<div class="usn-chips">${G.map(([k, l]) => `<button type="button" data-ng="${k}" aria-pressed="${newsG === k}">${l}${k !== "all" ? ` <small>${VL.filter((x) => x.g === k).length}</small>` : ""}</button>`).join("")}</div>`;
    // 12-10 사용자 "섹터별 산업별 분류도 되냐": 기사마다 붙은 섹터(k) 칩, 많은 순. 누르면 그 섹터만, 다시 누르면 해제
    const kc = new Map();
    for (const x of VL) if (x.k && x.k !== "시장" && (newsG === "all" || x.g === newsG)) kc.set(x.k, (kc.get(x.k) || 0) + 1);
    if (newsK && !kc.has(newsK)) newsK = null;
    const kChips = kc.size > 1 ? `<div class="usn-chips ue-chips un-kc">${[...kc].sort((a, b) => b[1] - a[1]).map(([k, n]) => `<button type="button" data-nk="${esc(k)}" aria-pressed="${newsK === k}">${esc(k)} <small>${n}</small></button>`).join("")}</div>` : "";
    // 12-10 사용자 "SAVE 속보처럼": 3시간 안 속보(b)는 전체 보기에서 맨 위 고정, 빨간 '속보'
    const BRK = newsG === "all" && !newsK ? VL.filter((x) => x.b && now - newsT(x) < 3 * 36e5).sort((a, b) => newsT(b) - newsT(a)) : [];
    const rows = VL.filter((x) => !BRK.includes(x) && (newsG === "all" || x.g === newsG) && (!newsK || x.k === newsK))
      .sort((a, b) => (imp ? newsRank(b, now) - newsRank(a, now) : 0) || newsT(b) - newsT(a));
    // 안전장치(12-12): 번역이 본 원문 제목(kt)이 지금 원문과 다르면 한글 제목을 안 쓰고 원문만 보임
    const koOf = (x) => (x.ko && (x.kt == null || x.kt === x.en) ? x.ko : "");
    let lastDay = "";
    const list = [...BRK, ...rows].map((x) => {
      const d = kDay(newsT(x)), sep = !imp && d !== lastDay ? `<div class="un-day">${dLb(d)}</div>` : "";
      lastDay = d;
      if (!EN) return `${sep}<a class="un-row" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer" data-goatcounter-click="out-usn-news"><span class="un-t">${kAp(x.t)}</span><span class="un-h">${esc(x.title)}<small>${esc(x.src)}${x.k > 1 ? ` <b class="un-k">기사 ${x.k}건</b>` : ""}</small></span></a>`;
      const tag = x.tk || x.tn || x.k ? `<b class="un-tk">${esc(x.tn || x.tk || x.k)}${x.tn && x.tk && x.g === "stk" ? ` <i>${esc(x.tk)}</i>` : ""}</b>` : "";
      const lb = ""; // 12-11 사용자 "미장 뉴스란은 신선·연속·확장 쓰지 말자, 국장에만 해당"
      return `${BRK.includes(x) ? "" : sep}<a class="un-row${BRK.includes(x) ? " un-brk" : ""}" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer" data-goatcounter-click="out-usn-news"><span class="un-t">${kAp(newsT(x))}</span><span class="un-h">${BRK.includes(x) ? `<b class="un-bk">속보</b>` : ""}${esc(koOf(x) || x.en)}${koOf(x) ? `<span class="un-en" lang="en">${esc(x.en)}</span>` : ""}<small>${lb}${tag}${esc(x.src)}</small></span></a>`;
    }).join("");
    const note = EN ? `로이터, 블룸버그, CNBC, 마켓워치 등 주요 외신 먼저, 홍보성 매체는 빼고 미국 기사 제목을 한글로 옮겼어요(최근 24시간, 5분마다${N?.at ? `, ${kHm(N.at)} 기준` : ""}). 지금 시장 이야기와 심리에 영향이 큰 기사 30건만 남겼어요. 자동 판정이라 참고용이며 매수 추천이 아닙니다.` : "최근 20시간, 같은 소식은 하나로 묶었어요.";
    const seg = judged ? `<span class="usn-seg" role="group" aria-label="기사 순서">${[["imp", "중요순"], ["new", "최신순"]].map(([k, l]) => `<button type="button" data-ns="${k}" aria-pressed="${newsSort === k}">${l}</button>`).join("")}</span>` : N?.at ? `${kHm(N.at)} 기준` : "";
    // 12-10 사용자 "번역 위에 돈산's Summary로 요약 보라고, 사람들 시간 아끼게": market.json usnsum(Claude가 점수 높은 기사 제목만 보고 3줄)
    const SM = null; // 12-11 사용자 "돈산's Summary 빼자"(시간대별 브리핑과 겹침)
    const md = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\*\*/g, "");
    const sum = SM ? `<section class="usn-box usb un-sum">${head("돈산's Summary", `${kHm(SM.at)} 정리`)}<ol class="usb-l">${SM.lines.map((x) => `<li>${md(x)}</li>`).join("")}</ol><p class="usn-note usn-after">중요 기사 ${SM.n}개 제목을 자동으로 묶은 요약이에요. 참고용이며 투자 권유가 아닙니다.</p></section>` : "";
    return `${sum}<section class="macro usn-box">${head(EN ? "해외 주요뉴스" : "밤사이 미장 뉴스", seg)}${chips}${kChips}<div class="un-list">${list || `<p class="usn-empty">${L.length ? "이 칸엔 기사가 없어요." : "해외 기사를 모으는 중이에요. 5분마다 채워져요."}</p>`}</div><p class="usn-note">${note}</p></section>`;
  }

  let gN = 10, mvOpen = false; // 12-18 사용자 "10개 보여주고 10개 더보기, 또 10개 더보기"
  const moreBtn = (k, open, n) => `<button type="button" class="usn-more" data-umore="${k}" aria-expanded="${open}">${open ? "접기" : `+${n}개 더보기`}</button>`;
  // 순위 줄 대금(12-30, us.dv, tools/usdv.mjs): 정규장 중 = 오늘 지금까지 쌓인 대금, 장 끝난 뒤 = 그날 하루치
  //  사용자 "전일대금 나오는건좀 아닌거같은데?" → 새 거래일이 시작되면 전일 대금은 안 보여 줌(프리장엔 전체 거래량을 주는 곳이 없어 빈칸)
  const dvAmt = (m, D) => {
    if (m == null) return "";
    const fx = (D.items || []).find((x) => x.id === "usdkrw")?.price;
    if (!fx) return m >= 1000 ? `$${(m / 1000).toFixed(1)}B` : `$${Math.round(m)}M`;
    const eok = (m * 1e6 * fx) / 1e8;
    return eok >= 9999.5 ? `${(eok / 10000).toFixed(1)}조` : eok >= 1 ? `${Math.round(eok).toLocaleString("en-US")}억` : "1억 미만";
  };
  const US_OFF = new Set(["2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31", "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24"]); // 뉴욕거래소 휴장일
  const dvNow = () => {
    const V = window.MARKET_DATA?.us?.dv;
    if (!V?.d) return null;
    if (V.now && V.now.d > V.d && Date.now() - V.now.at < 20 * 60e3) return { m: V.now.m, lb: `오늘 대금 <b>${kHm(V.now.at)}</b>까지` };
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false }).formatToParts(new Date()).map((x) => [x.type, x.value]));
    const et = `${p.year}-${p.month}-${p.day}`;
    if (et > V.d && !/Sat|Sun/.test(p.weekday) && !US_OFF.has(et) && +p.hour % 24 >= 4) return null; // 프리장 04:00부터 새 거래일
    return { m: V.m, lb: `대금 <b>${dLb(V.d)}</b> 하루치` };
  };
  const dvOf = (tk) => dvAmt(dvNow()?.m?.[tk], window.MARKET_DATA || {});
  const dvWhen = () => { const x = dvNow(); return x ? `<p class="us-dvw">${x.lb}</p>` : ""; };

  // ── 주도섹터: 섹터 ETF 25개 등락 + 돈 몰린 업종(+5% 이상 종목 거래대금 합) ──
  function renderSector(D) {
    const U = D.us || {}, L = isLive(U), V = L || U;
    // 12-10 사용자 "시간도 안 들어가 있어, 몇 분 기준인지": 기준 시각 + 바뀌는 간격을 같이
    const when = L ? `<span class="usn-live">장중</span> ${kHm(L.at)} 기준 <small class="usn-int">10분마다</small>` : U.d ? `${dLb(U.d)} 마감 기준 <small class="usn-int">본장 열리면 10분마다</small>` : "";
    const all = V.all || [];
    const mx = Math.max(1, ...all.map((x) => Math.abs(x.pct)));
    const bars = all.map((x, i) => `<a class="us-bar" href="https://finance.yahoo.com/quote/${encodeURIComponent(x.s)}" target="_blank" rel="noopener" data-goatcounter-click="out-usn-sec"><span class="ub-n">${i < 3 && x.pct > 0 ? `<i class="ub-top">${i + 1}</i>` : ""}${esc(x.n)} <small>${esc(x.s)}</small></span><span class="ub-t"><span class="ub-f ${cls(x.pct)}" style="width:${((Math.abs(x.pct) / mx) * 100).toFixed(1)}%"></span></span><b class="${cls(x.pct)}">${sg(x.pct, 2)}</b></a>`).join("");
    const secBox = `<section class="macro usn-box">${head("섹터 등락", when)}${bars ? `<div class="ub-list">${bars}</div>` : `<p class="usn-empty">섹터 자료를 모으는 중이에요.</p>`}<p class="usn-note">미국 섹터와 테마 ETF 25개 등락률 순서예요.</p></section>`;
    const fx = (D.items || []).find((x) => x.id === "usdkrw")?.price;
    const amt = (m) => { if (!fx) return m >= 1000 ? `$${(m / 1000).toFixed(1)}B` : `$${m}M`; const eok = (m * 1e6 * fx) / 1e8; return eok >= 10000 ? `${(eok / 10000).toFixed(1)}조` : `${Math.round(eok).toLocaleString("en-US")}억`; };
    // 12-25 사용자 "유료전환 이후에도 유지 가능한 화면으로": 장중 전체 대금은 유료로 열면 못 보여 줘서 늘 마감 자료로
    const by = {};
    for (const [s, n, k0, pct, dv] of U.mv || []) { const k = US_FIX[s] || k0; (by[k] ||= { k, dv: 0, st: [] }).dv += dv, by[k].st.push({ s, n, pct, dv }); }
    const grp = Object.values(by).sort((a, b) => b.dv - a.dv).slice(0, 8);
    // 12-10 사용자 "업종 3개만 보이고 접기"
    const cards = grp.filter((_, i) => mvOpen || i < 3).map((g, i) => `<div class="um-card"><div class="um-h"><b>${i + 1}. ${esc(g.k)}</b><span>${g.st.length}종목 <b>${amt(g.dv)}</b></span></div><div class="um-st">${g.st.slice(0, 5).map((x) => `<a href="https://finance.yahoo.com/quote/${encodeURIComponent(x.s)}" target="_blank" rel="noopener" data-goatcounter-click="out-usn-mv" data-usd="${esc(x.s)}" data-usn="${esc(x.n)}"><b>${esc(x.s)}</b> <i class="${cls(x.pct)}">${sg(x.pct)}</i></a>`).join("")}</div></div>`).join("");
    const mvBox = `<section class="macro usn-box">${head("돈 몰린 업종", U.d ? `${dLb(U.d)} 마감 기준` : "")}${cards ? `<div class="um-list">${cards}</div>${grp.length > 3 ? moreBtn("mv", mvOpen, grp.length - 3) : ""}` : `<p class="usn-empty">미국 장 마감 뒤에 채워져요.</p>`}<p class="usn-note">+5% 이상 오른 종목(주가 $5 이상, 시총 $3억 이상)의 거래대금을 업종별로 더한 순서예요.</p></section>`;
    // 등락률 순위 (12-10 사용자 "미장에서도 단타"): 등락률 큰 순 20 (나스닥 공개 스크리너, 장중 10분마다)
    // 12-10 사용자 "한글 좀 넣어줄까, 옆에라도": 키움 usa20910(1분, 한글 이름) 우선, 15분 넘게 끊기면 나스닥 자료로
    const indOf = { ...(U.ind || {}), ...Object.fromEntries((V.gn || []).filter((g) => g[2]).map((g) => [g[0], g[2]])), ...US_FIX }; // 사람 정정 US_FIX가 등락률 순위에도 먹게 처음부터 덮음
    // 12-18 사용자 "이거 왜 영어로 나와?": 애프터장 끝(한국 10시쯤) 뒤 키움 자료가 멈추면 15분 지나 나스닥 영어 목록(그것도 지난 날)으로 바뀌던 것
    //  → 키움 마지막 목록(애프터장까지 당일 누적)을 다음 프리장 자료가 올 때까지 20시간 그대로 보여 줌
    // 12-20 사용자 "피씨, 모바일 다 영어로 나온다": 토요일 10시 애프터장 끝 → 월요일 18시 프리장까지 56시간(연휴면 80시간)이라 20시간 제한에 걸려 주말 내내 영어
    //  → 키움 목록을 4일(96시간)까지 유지. 그보다 오래돼 나스닥 자료로 넘어가도 키움·조회순위에서 아는 한글 이름은 붙임
    const KG = GAIN && Date.now() - GAIN.at < US_KEEP ? GAIN : null, KGlive = KG && Date.now() - KG.at < 15 * 60e3;
    const koNm = {};
    for (const r of VIEW?.rows || []) if (/[가-힣]/.test(r[2] || "")) koNm[r[1]] = short(r[2]);
    for (const r of GAIN?.rows || []) if (/[가-힣]/.test(r[2] || "")) koNm[r[1]] = r[2];
    const gn = KG ? KG.rows.slice(0, 50).map(([, tk, nm, en, p, rt, , dv]) => [tk, nm && nm !== tk ? nm : en, indOf[tk] || "", rt, dv, p]) : (V.gn || []).map((g) => (koNm[g[0]] ? [g[0], koNm[g[0]], ...g.slice(2)] : g));
    // 섹터 색(12-10 사용자 "국장 테마별처럼 미장은 섹터별로"): 등락률 순위에 많은 섹터부터 국장 조회순위와 같은 파스텔 12색, 막대·범례 누르면 그 섹터만
    const cnt = new Map();
    for (const g of gn) if (g[2]) cnt.set(g[2], (cnt.get(g[2]) || 0) + 1);
    const order = [...cnt].sort((a, b) => b[1] - a[1]);
    SC = new Map(order.slice(0, US_COLORS.length).map(([k], i) => [k, US_COLORS[i]]));
    // 사람 정정(12-10 사용자 "실SQ 보안 아니냐"): 업종이 아니라 시장이 사고파는 테마로 덮음 → US_FIX
    Object.assign(indOf, US_FIX);
    // 12-10 사용자 "반도체 3배롱도 숏도 반도체지": ETF는 업종 표에 없음 → 이름으로 기초 섹터를 붙임(롱·숏·배수 상관없이 같은 색)
    for (const r of VIEW?.rows || []) if (!indOf[r[1]]) { const k = etfInd(r[1], r[2]); if (k) indOf[r[1]] = k; }
    // 12-10: 색은 조회순위 20 + 등락률 순위를 합쳐 많은 섹터부터(조회순위에만 있는 섹터도 색·범례가 생기게)
    const vcn = new Map();
    for (const r of (VIEW?.rows || []).slice(0, 20)) { const k = indOf[r[1]]; if (k) vcn.set(k, (vcn.get(k) || 0) + 1); }
    // 12-31: 조회순위에 하나뿐인 섹터가 색을 다 가져가 등락률 순위 9종목(클라우드)이 막대에서 빠지던 것 → 어느 쪽이든 3종목 이상이면 먼저
    const big = (k) => +(Math.max(vcn.get(k) || 0, cnt.get(k) || 0) >= 3);
    const keys = [...new Set([...vcn.keys(), ...cnt.keys()])].sort((a, b) => big(b) - big(a) || (vcn.get(b) || 0) - (vcn.get(a) || 0) || (cnt.get(b) || 0) - (cnt.get(a) || 0)); // 조회순위에 많은 섹터 먼저, 그다음 등락률
    SC = new Map(keys.slice(0, US_COLORS.length).map((k, i) => [k, US_COLORS[i]]));
    IND = indOf;
    const etcN = gn.length - order.filter(([k]) => SC.has(k)).reduce((a, [, n]) => a + n, 0);
    const gBar = order.length ? `<div class="vr-bar ug-bar" aria-hidden="true">${order.filter(([k]) => SC.has(k)).map(([k, n]) => `<i style="flex:${n};background:${SC.get(k)}"></i>`).join("")}${etcN ? `<i class="etc" style="flex:${etcN}"></i>` : ""}</div><div class="vr-lg ug-lg">${order.filter(([k]) => SC.has(k)).map(([k, n]) => `<button type="button" data-uspick="${esc(k)}" aria-pressed="${usPick === k}" style="--vc:${SC.get(k)}"><i></i>${esc(k)} ${n}</button>`).join("")}</div>` : "";
    // 12-25 사용자 "미장 지금부터 대금 빼버릴까" → 뺐다가, 12-30 다시 넣음(dvOf, 300억 거르기는 서버에서 그대로). 12-10 사용자 "너무 다 글씨가 잘려": 두 줄로. 윗줄 = 한글 이름(크게) + 티커, 아랫줄 = 섹터 알약, 가격. 한글 이름이 없으면(나스닥 자료) 티커가 크게
    const hasKo = (t) => /[가-힣]/.test(t || "");
    // 12-10 사용자 "10등까지만 보이게 하고 접기" (섹터 범례로 고르면 다 보임)
    const gShow = usPick ? gn : gn.slice(0, gN);
    const gRows = gShow.map(([s, n, k, pct, , p], i) => `<a class="ug-row${usPick && k !== usPick ? " dim" : ""}" href="https://finance.yahoo.com/quote/${encodeURIComponent(s)}" target="_blank" rel="noopener" data-goatcounter-click="out-usn-gain" data-usd="${esc(s)}" data-usn="${esc(n)}"><span class="uv-rk">${i + 1}</span><span class="ug-nm"><span class="ug-l1">${hasKo(n) ? `<b>${esc(n)}</b><small>${esc(s)}</small>` : `<b>${esc(s)}</b><small>${esc(n)}</small>`}</span><span class="ug-l2">${k ? `<em class="us-ind"${SC.has(k) ? ` style="--vc:${SC.get(k)}"` : ""}>${esc(k)}</em>` : ""}<span>$${p}</span></span></span><span class="ug-r"><i class="${cls(pct)}">${sg(pct)}</i><small>${dvOf(s)}</small></span></a>`).join("");
    const gWhen = KGlive ? `<span class="usn-live">실시간</span> ${kHm(KG.at)} 기준 <small class="usn-int">1분마다</small>` : KG ? `${dLb(kDay(KG.at))} ${kHm(KG.at)} 마지막 기준 <small class="usn-int">프리장 열리면 1분마다</small>` : when;
    // 12-18 사용자 "필터 기준 어디 하나 적어놔줘" → "위에 꼭 있어야 하나?" → 아래 안내문에만
    const gNote = KG ? "키움증권 미국주식 전일대비 등락률 상위(1분)예요. 주가 $5 이상, 시총 4천억 이상, 거래대금 300억 이상만 등락률 순으로 보여 줘요. ETF는 빼고, 300억은 장중과 장후(애프터장)를 합친 당일 누적으로 걸러요. 줄에 적힌 대금은 미국 정규장 중엔 오늘 지금까지, 장이 끝나면 그날 하루치예요(가격 x 거래량으로 어림, 5분쯤마다). 시총은 나스닥 자료로 하루 두 번 확인해요." : "많이 오른 순서예요(주가 $1 이상, 거래대금 $300만 이상). 미국 정규장(한국 23:30~06:00, 서머타임엔 22:30~05:00) 중 10분마다 바뀌고, 장 밖엔 전날 마감 기준이에요.";
    const gnBox = gn.length ? `<section class="macro usn-box">${head("등락률 순위", gWhen)}${usdHintSeen ? "" : `<p class="ug-hint">종목을 누르면 시총, PER 같은 요약 정보가 나와요<button type="button" class="ug-hint-x" aria-label="안내 닫기">×</button></p>`}<div class="ug-top"><div class="ug-tl">${gBar}</div></div>${dvWhen()}<div class="ug-list">${gRows}</div>${gn.length > 10 && !usPick ? `<button type="button" class="usn-more" data-umore="gn" aria-expanded="${gN >= gn.length}">${gN >= gn.length ? "접기" : `+${Math.min(10, gn.length - gN)}개 더보기`}</button>` : ""}<p class="usn-note">${gNote} 작은 종목은 하루에도 크게 오르내려요. 참고용이며 매수 추천이 아닙니다.</p></section>` : "";
    return viewBox() + gnBox + mvBox + secBox;
  }

  // 미국 실시간 조회순위 (키움 usa01980, AWS 서버 1분마다 → movers-data intraday/us-view.json). 테마 분류 없이 순위만
  // ── 배당 달력(12-15 사용자 "슈드나 제피 같은 거 샀을 때 배당 언제 받고 언제 하고 싹 정리해서 포트 짤 수 있게"): market.json usdiv(tools/usdiv.mjs)
  //  '다가오는 배당' = 오늘부터 6주 안 배당락일, 지급일(날짜별) / '월별 지도' = ETF마다 돈 들어오는 달 12칸 + 누르면 최근 배당 기록
  let divV = "port", divOpen = null, divF = "all", divMore = false, divMk = "us";
  const DIV_F = { m: "월배당", q: "분기배당", h: "반기배당", y: "연배당" };
  const usd = (a) => `$${a < 1 ? a.toFixed(4).replace(/0{1,2}$/, "") : a.toFixed(2)}`;
  // 국장(12-15 사용자 "국장 대표 배당주도", 같은 칸에서 미장/국장 전환): m:"kr"은 금액, 가격이 원. 화면 이름은 종목명, 코드는 작게
  const isKr = (e) => e?.m === "kr";
  const FX0 = 1450;
  const toW = (e, a, fx) => (isKr(e) ? a : a * (fx || FX0)); // 원으로
  const wonF = (n) => `${Math.round(n).toLocaleString("en-US")}원`;
  const amtSub = (e, a) => (isKr(e) ? "" : usd(a));
  const lbl = (e) => (isKr(e) ? e.n : e.s), sub = (e) => (isKr(e) ? e.s : e.n);
  // 세금(12-15 사용자 "배당은 세금이 중요"): 일반 계좌 기준 미국 직접 = 미국 원천징수 15%(국내 추가 없음), 국장 주식, 국내 상장 ETF = 15.4%
  const TAX = (e) => (isKr(e) ? 0.154 : 0.15);
  const tkAttr = (e) => `class="dv-tk${lbl(e).length > 7 ? " long" : ""}" data-usd="${esc(e.s)}" data-usn="${esc(e.n)}"`;
  function divBox(D) {
    const V = D.usdiv;
    if (!V?.list?.length) return "";
    const fx = (D.items || []).find((x) => x.id === "usdkrw")?.price;
    const today = kDay(Date.now()), end = new Date(Date.now() + 42 * 864e5 + 9 * 36e5).toISOString().slice(0, 10);
    const hasKr = V.list.some(isKr);
    if (!hasKr) divMk = "us";
    const L = V.list.filter((e) => (isKr(e) ? "kr" : "us") === divMk && (divF === "all" || e.f === divF));
    const seg = `<span class="usn-seg dv-seg" role="group" aria-label="배당 보기">${[["port", "내 포트"], ["up", "다가오는 배당"], ["map", "월별 지도"]].map(([k, l]) => `<button type="button" data-dvv="${k}" aria-pressed="${divV === k}">${l}</button>`).join("")}</span>`;
    const mk = hasKr ? `<span class="dv-mk">${[["us", "미장"], ["kr", "국장"]].map(([k, l]) => `<button type="button" data-dvmk="${k}" aria-pressed="${divMk === k}">${l}</button>`).join("")}</span>` : "";
    const chips = `<div class="usn-chips dv-chips">${mk}${[["all", "전체"], ["m", "월배당"], ["q", "분기배당"]].map(([k, l]) => `<button type="button" data-dvf="${k}" aria-pressed="${divF === k}">${l}</button>`).join("")}</div>`;
    const N = 4; // 처음엔 4개만, 나머지는 더보기(접기)
    let body = "", more = 0;
    // 내 포트(12-15 사용자 "내 포트폴리오를 맨 앞에, 궁금해할 만한 포트 500~1000 정도 넣어 놓고"), 미장 국장 섞어 담기
    if (divV === "port") return `<section class="macro usn-box dv-box">${head("배당 시뮬레이션", `${dLb(V.d)} 기준`)}<div class="dv-top">${seg}</div>${portBox(V, fx)}</section>`;
    if (divV === "up") {
      const ev = [];
      for (const e of L) {
        const seen = new Set();
        // 국장 입금일은 어림이라 '다가오는 배당'엔 배당락만
        const add = (d, k, a, est) => { if (d && d >= today && d <= end && !(k === "pay" && e.pe) && !seen.has(k + d)) { seen.add(k + d); ev.push({ d, k, e, a, est }); } };
        for (const [ex, pay, a] of e.h || []) { add(ex, "ex", a); add(pay, "pay", a); }
        if (e.nx) { const a = e.nx.a || e.h?.[0]?.[2]; add(e.nx.ex, "ex", a, e.nx.est); add(e.nx.pay, "pay", a, e.nx.est); }
      }
      ev.sort((a, b) => (a.d === b.d ? (a.k === b.k ? lbl(a.e).localeCompare(lbl(b.e)) : a.k === "ex" ? -1 : 1) : a.d < b.d ? -1 : 1));
      const days = [];
      for (const x of ev) { if (days.at(-1)?.d !== x.d) days.push({ d: x.d, xs: [] }); days.at(-1).xs.push(x); }
      const show = divMore ? days : days.slice(0, N);
      more = days.length - show.length;
      body = show.length ? show.map(({ d, xs }) => {
        const dt = new Date(d + "T12:00:00Z"), td = d === today;
        return `<div class="dv-dg${td ? " today" : ""}"><div class="dv-date"><b>${dt.getUTCMonth() + 1}.${dt.getUTCDate()}</b><span>${td ? "오늘" : W[dt.getUTCDay()]}</span></div><div class="dv-evs">${xs.map((x) => `<div class="dv-ev ${x.k}"><span class="dv-k">${x.k === "ex" ? "배당락" : "입금"}</span><span class="dv-t"><b ${tkAttr(x.e)}>${esc(lbl(x.e))}</b><small>${esc(sub(x.e))}</small></span><span class="dv-a">${x.a ? `<b>${wonF(toW(x.e, x.a, fx))}</b><small>${x.est ? "예상, 직전 " : "1주 "}${amtSub(x.e, x.a)}</small>` : `<small>금액 발표 전</small>`}</span></div>`).join("")}</div></div>`;
      }).join("") : `<p class="usn-empty">6주 안에 잡힌 배당 일정이 없어요.</p>`;
    } else {
      const cm = +today.slice(5, 7);
      const show = divMore ? L : L.slice(0, N + 2);
      more = L.length - show.length;
      body = show.map((e) => {
        const cells = Array.from({ length: 12 }, (_, i) => `<i class="${(e.mo || []).includes(i + 1) ? "on" : ""}${i + 1 === cm ? " now" : ""}">${i + 1}</i>`).join("");
        const open = divOpen === e.s;
        const amt = (a) => (isKr(e) ? wonF(a) : usd(a));
        const hist = open ? `<div class="dv-hist"><div class="dv-sum"><span>1주 1년 배당<b>${wonF(toW(e, e.sum, fx))}</b><small>세후 ${wonF(toW(e, e.sum, fx) * (1 - TAX(e)))}</small></span>${e.nx ? `<span>다음 배당락${e.nx.est ? " 예상" : ""}<b>${dLb(e.nx.ex)}</b><small>입금 ${e.nx.pay ? `${dLb(e.nx.pay)}${e.pe ? " 무렵" : ""}` : "미정"}</small></span>` : ""}</div><div class="dv-tb"><span>배당락</span><span>입금${e.pe ? "(어림)" : ""}</span><span>1주 배당</span>${(e.h || []).slice(0, 12).map(([ex, pay, a]) => `<i>${ex.slice(2).replace(/-/g, ".")}</i><i>${pay ? pay.slice(2, 7).replace(/-/g, ".") + (e.pe ? "월" : pay.slice(7).replace(/-/g, ".")) : "-"}</i><i>${amt(a)}</i>`).join("")}</div></div>` : "";
        return `<div class="dv-item${open ? " open" : ""}"><button type="button" class="dv-row" data-dvs="${esc(e.s)}" aria-expanded="${open}"><span class="dv-l"><b ${tkAttr(e)}>${esc(lbl(e))}</b><small><em class="dv-f ${e.f}">${DIV_F[e.f] || ""}</em>${e.y != null ? `연 ${e.y.toFixed(1)}%` : ""}</small></span><span class="dv-mo" aria-label="배당 들어오는 달 ${(e.mo || []).join(", ")}월">${cells}</span><svg class="dv-cv" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>${hist}</div>`;
      }).join("");
    }
    const moreB = more > 0 || divMore ? `<button type="button" class="usn-more" data-dvmore aria-expanded="${divMore}">${divMore ? "접기" : `+${more}개 더보기`}</button>` : "";
    const note = divMk === "kr"
      ? (divV === "up" ? "국장은 배당락일 전 거래일 장 마감까지 갖고 있어야 받아요(결산배당은 회사마다 기준일이 달라요). 국장 입금일은 자료가 없어 빼고 배당락만 보여 드려요. 세금은 15.4%예요." : "국장 입금 달은 어림이에요(12월 결산배당은 4월, 그 밖은 배당락 한 달 뒤). 연 배당률은 최근 12개월 배당 합을 지금 가격으로 나눈 값이에요. 세금은 15.4%예요.")
      : divV === "up"
        ? "배당락일 전 미국 거래일 장 마감까지 갖고 있어야 받아요(한국 시각으로 배당락일 새벽 6시, 서머타임엔 5시 전). 날짜는 미국 기준이고, 국내 증권사 계좌엔 보통 입금일 하루 이틀 뒤 세금 15% 떼고 들어와요. 원화는 지금 환율로 바꾼 1주 기준 금액이에요. '예상'은 아직 발표 전이라 지난 기록으로 짐작한 날짜와 직전 배당이에요."
        : "빨간 칸이 배당 들어오는 달이에요(칸 안 숫자가 월, 최근 12개월 입금일 기준). 테두리 칸은 이번 달. 연 배당률은 최근 12개월 배당 합을 지금 가격으로 나눈 값이에요. 줄을 누르면 최근 기록이 펼쳐져요.";
    return `<section class="macro usn-box dv-box">${head("배당 시뮬레이션", `${dLb(V.d)} 기준`)}<div class="dv-top">${seg}</div>${chips}<div class="dv-body">${body}</div>${moreB}<p class="usn-note">${note} 지난 기록을 모은 참고용이며 투자 권유가 아닙니다.</p></section>`;
  }

  // ── 내 포트(12-15 사용자 "ㄱㄱ", 2단계): 종목과 수량을 넣으면 최근 12개월 배당 기록으로 월별 예상 배당 막대. 미장 국장 섞어 담기. 로그인 없이 이 기기에만(sc:usPort) ──
  let PORT = [];
  try { PORT = (JSON.parse(localStorage.getItem("sc:usPort") || "[]") || []).filter((x) => x && x.s && x.q > 0); } catch {}
  let portPick = "SCHD", EXP = [];
  // 넣는 단위(12-15 사용자 "주 단위로만 돼 있는데 원 단위로는 안 되나" → "둘 다 변환 가능하게"): 주 | 금액(만원). 금액이면 지금 가격, 환율로 주 수로 바꿔 저장(미장은 0.01주, 국장은 1주 단위)
  let portU = "q", PX_R = FX0, PV_LIST = [];
  try { if (localStorage.getItem("sc:usPortU") === "w") portU = "w"; } catch {}
  const usdivList = () => PV_LIST;
  const wonToQ = (e, man) => { const px = toW(e, e.p, PX_R); if (!px || !(man > 0)) return 0; const q = (man * 1e4) / px; return isKr(e) ? Math.floor(q) : Math.floor(q * 100) / 100; };
  const savePort = () => { try { localStorage.setItem("sc:usPort", JSON.stringify(PORT)); } catch {} };
  const P_COLORS = ["#C8323F", "#F2B48A", "#93BFEA", "#8FD3B4", "#C3A8E8", "#F5CF6B", "#EFA3C6", "#5DBCC0", "#C8D96F", "#8798E3"];
  const krwS = (w) => (w >= 1e8 ? `${(w / 1e8).toFixed(w >= 1e9 ? 0 : 1)}억` : w >= 1e4 ? `${Math.round(w / 1e4).toLocaleString("en-US")}만` : `${Math.round(w).toLocaleString("en-US")}`);
  // 한 해 배당을 들어오는 달로 나눔: 입금일 달, 입금일 없으면 배당락 5일 뒤 달(월말 배당락은 다음 달 입금)
  function portMonths(e, today) {
    const yAgo = new Date(Date.parse(today + "T12:00:00Z") - 365 * 864e5).toISOString().slice(0, 10), m = Array(12).fill(0);
    for (const [ex, pay, a] of e.h || []) {
      if (ex <= yAgo || ex > today) continue;
      const d = pay || new Date(Date.parse(ex + "T12:00:00Z") + 5 * 864e5).toISOString().slice(0, 10);
      m[+d.slice(5, 7) - 1] += a;
    }
    return m;
  }
  function portBox(V, fx) {
    const today = kDay(Date.now()), by = new Map(V.list.map((e) => [e.s, e])), R = fx || FX0;
    const H = PORT.filter((x) => by.has(x.s));
    const og = (kr, label) => { const xs = V.list.filter((e) => isKr(e) === kr); return xs.length ? `<optgroup label="${label}">${xs.map((e) => `<option value="${esc(e.s)}"${e.s === portPick ? " selected" : ""}>${esc(lbl(e))}  ${esc(sub(e))}</option>`).join("")}</optgroup>` : ""; };
    PX_R = R; PV_LIST = V.list;
    const isW = portU === "w", uL = isW ? "만원" : "주";
    const uSeg = `<div class="pt-u" role="group" aria-label="넣는 단위"><span>넣는 단위</span><button type="button" data-ptu="q" aria-pressed="${!isW}">주</button><button type="button" data-ptu="w" aria-pressed="${isW}">금액</button></div>`;
    const form = `<div class="pt-add"><select data-ptpick aria-label="종목 고르기">${og(false, "미장")}${og(true, "국장")}</select><label class="pt-q"><input type="number" inputmode="decimal" min="0" step="any" placeholder="${isW ? "금액" : "수량"}" data-ptq aria-label="${isW ? "금액(만원)" : "수량(주)"}"><span>${uL}</span></label><button type="button" class="pt-btn" data-ptadd>담기</button></div>`;
    // 비었으면 예시 포트: SCHD, JEPI, JEPQ 각 250만 원어치쯤(지금 가격, 환율로 수량 계산) = 약 750만 원
    const isEx = !H.length;
    if (isEx) {
      EXP = [["SCHD", 2.5e6], ["JEPI", 2.5e6], ["JEPQ", 2.5e6]].filter(([t]) => by.get(t)?.p).map(([t, won]) => ({ s: t, q: Math.max(1, Math.round(won / (by.get(t).p * R))) }));
      H.push(...EXP);
    }
    // 모두 원으로 계산
    const rows = H.map((x, i) => { const e = by.get(x.s), m = portMonths(e, today).map((v) => toW(e, v, R) * x.q); const yr = m.reduce((a, b) => a + b, 0); return { ...x, e, m, c: P_COLORS[i % P_COLORS.length], yr, tax: yr * TAX(e), val: toW(e, e.p, R) * x.q }; });
    const mon = Array.from({ length: 12 }, (_, i) => rows.reduce((a, r) => a + r.m[i], 0));
    const yr = mon.reduce((a, b) => a + b, 0), tax = rows.reduce((a, r) => a + r.tax, 0), net = yr - tax, val = rows.reduce((a, r) => a + r.val, 0), mx = Math.max(...mon, 1e-9), cm = +today.slice(5, 7);
    const w = (won) => `${krwS(won)}원`;
    const sum = `<div class="pt-sum"><span>1년 예상 배당<b>${w(yr)}</b><small>세후 약 ${w(net)}</small></span><span>한 달 평균<b>${w(yr / 12)}</b><small>세후 약 ${w(net / 12)}</small></span><span>평가금액<b>${w(val)}</b><small>배당률 ${val ? ((yr / val) * 100).toFixed(1) : "0"}%</small></span></div>`;
    // 세금 한 줄 + 금융소득종합과세 경고(연 2,000만 원 넘으면)
    const hasUs = rows.some((r) => !isKr(r.e)), hasKrR = rows.some((r) => isKr(r.e));
    const taxL = `<div class="pt-tax"><span>세금 약 <b>${w(tax)}</b> (${[hasUs ? "미장 15%" : "", hasKrR ? "국장 15.4%" : ""].filter(Boolean).join(", ")}, 일반 계좌)</span>${yr > 2e7 ? `<em>배당이 1년 2,000만 원을 넘어 금융소득종합과세 대상이 될 수 있어요. 이자와 합쳐 따져요.</em>` : ""}</div>`;
    const bars = `<div class="pt-ch" role="img" aria-label="월별 예상 배당">${mon.map((v, i) => `<div class="pt-col${i + 1 === cm ? " now" : ""}"><span class="pt-v">${v > 0 ? krwS(v) : ""}</span><div class="pt-bar">${rows.filter((r) => r.m[i] > 0).map((r) => `<i style="height:${((r.m[i] / mx) * 100).toFixed(1)}%;background:${r.c}"></i>`).join("")}</div><span class="pt-m">${i + 1}월</span></div>`).join("")}</div>`;
    const list = rows.map((r) => `<div class="pt-row"><i class="pt-dot" style="background:${r.c}"></i><span class="pt-nm"><b ${tkAttr(r.e)}>${esc(lbl(r.e))}</b><small>${isW ? `${r.q.toLocaleString("en-US")}주, ` : isKr(r.e) ? "국장, " : ""}${DIV_F[r.e.f] || ""}, 연 ${r.e.y != null ? r.e.y.toFixed(1) : "-"}%</small></span><label class="pt-q sm"><input type="number" inputmode="decimal" min="0" step="any" value="${isW ? Math.round(r.val / 1e4) : r.q}" data-ptedit="${esc(r.s)}" aria-label="${esc(lbl(r.e))} ${isW ? "금액(만원)" : "수량(주)"}"><span>${uL}</span></label><span class="pt-yr"><b>${w(r.yr)}</b><small>세후 ${w(r.yr - r.tax)}</small></span><button type="button" class="pt-del" data-ptdel="${esc(r.s)}" aria-label="${esc(lbl(r.e))} 빼기">×</button></div>`).join("");
    const exB = isEx ? `<div class="pt-ex"><span><b>예시 포트</b> 약 ${w(val)}어치를 담아 봤어요. 수량을 고치면 내 포트로 저장되고, 새로 담으면 내 종목만으로 시작해요. 미장, 국장 섞어 담을 수 있어요.</span></div>` : "";
    return `${exB}${sum}${taxL}${bars}${uSeg}<div class="pt-list">${list}</div>${form}<p class="usn-note">최근 12개월 배당 기록을 그대로 다시 받는다고 가정한 예상이에요(입금 달 기준, 지금 환율). 금액으로 넣으면 지금 가격으로 주 수를 바꿔 저장해요(미장은 소수점 0.01주까지, 국장은 1주 단위). 세금은 일반 계좌 기준으로 미국 직접 투자는 미국 원천징수 15%, 국장 주식과 국내 상장 ETF는 15.4%를 뺐어요. 국장 고배당 기업 분리과세 신청(2026~2028년), ISA, 연금 계좌는 따로 계산하지 않았어요. 국장 입금 달은 어림이에요. 담은 종목은 이 기기에만 저장돼요. 지난 기록을 모은 참고용이며 투자 권유나 세무 조언이 아닙니다.</p>`;
  }

  let VIEW = null, GAIN = null, viewAt = 0;
  const US_KEEP = 96 * 36e5; // 키움 마지막 목록 유지(주말·연휴 포함 4일, 12-20)
  // 12-15 새로고침 번쩍임: 조회순위·등락률 마지막 값을 기기에 두고(sc:usView, 12시간) 먼저 그림
  const UV = "sc:usView";
  try { const c = JSON.parse(localStorage.getItem(UV) || "null"); if (c && Date.now() - c.at < US_KEEP) { VIEW = c.v || null; GAIN = c.g || null; } } catch {}
  const keepView = () => { try { localStorage.setItem(UV, JSON.stringify({ at: Date.now(), v: VIEW, g: GAIN })); } catch {} };
  // 조회순위 이름 줄이기(12-10 "글씨가 잘려"): '미국 ' 앞말, ETF 운용사 이름 빼기 (SOXL 미국 반도체 3배 디렉시온 ETF → 반도체 3배 ETF)
  const short = (t) => String(t || "").replace(/^미국\s+/, "").replace(/\s*(디렉시온|프로셰어즈|인베스코|SPDR|아이셰어즈|뱅가드)\s*/g, " ").replace(/\s*\(ADR\)/, "").replace(/\s+(테크놀로지스?|코퍼레이션|인코퍼레이티드|홀딩스)$/, "").replace(/인버스\s*(\d)배/, "숏$1배").replace(/레버리지\s*(\d)배/, "$1배").replace(/(\d배)\s*ETF$/, "$1").replace(/\s+/g, " ").trim();
  // ETF 분류(탭 순서, 12-10 사용자 "섹터, 커버드콜, 배당 왼쪽으로", "지수추종 오른쪽에 레버리지"): [키, 칩 이름, 한 줄 설명]. 티커 목록은 tools/usmarket.mjs US_ETF 세 번째 칸
  const ETF_G = [
    ["ix", "지수추종", "시장 전체를 그대로 따라가는 ETF예요. 적립식의 기본."],
    ["lev", "레버리지", "하루 등락의 3배를 따라가요. 오래 들면 원래 지수와 크게 달라질 수 있어요."],
    ["sec", "섹터", "한 업종만 골라 담아요."],
    ["cc", "커버드콜", "콜옵션을 팔아 월배당을 주는 대신 크게 오를 땐 덜 올라요."],
    ["div", "배당", "배당을 꾸준히 주거나 늘려 온 회사들을 담아요."],
    ["gold", "금", "금 현물을 담거나 금 캐는 회사(GDX)를 담아요."],
    ["cmd", "원자재", "은, 원유, 구리 같은 원자재 가격을 따라가요. 선물형은 오래 들면 비용이 생겨요."],
    ["bond", "채권", "만기가 길수록 금리 변화에 크게 움직여요(TLT·TMF). 짧은 건(SGOV·SHY) 현금처럼 써요."],
    ["glob", "해외", "미국 밖 나라와 지역에 투자해요."],
    ["coin", "코인", "비트코인, 이더리움 현물을 담은 ETF예요."],
  ];
  const OLD_G = { SPY: "ix", VOO: "ix", QQQ: "ix", QQQM: "ix", SCHD: "div", SOXX: "sec", TQQQ: "lev", JEPI: "cc", TLT: "bond" }; // 분류 없던 옛 자료
  const gOf = (e) => e.g || OLD_G[e.s] || "ix";
  let etfG = "ix", etfMore = false;
  const ETF_KO = { SPY: "S&P500", VOO: "S&P500", QQQ: "나스닥100", QQQM: "나스닥100", SCHD: "미국 배당", SOXX: "반도체", TQQQ: "나스닥100 3배", JEPI: "월배당 커버드콜", TLT: "미국채 20년+" }; // 옛 자료는 n이 숫자(적립 횟수)로 덮여 있음
  // 미장 테마 정정(국장 SECTOR_FIX와 같은 자리): 티커 → 섹터. 업종 표보다 먼저
  // 12-31 사용자 "다 소프트인게 이상한데", "이정돈좀 심하자나": 나스닥 업종은 보안, 클라우드, 양자, 네트워크 장비를 전부 소프트웨어로 묶고 팔로알토는 하드웨어로 둠
  //  → 회사 본업으로 나눔. tools/usmarket.mjs US_FIX와 똑같이 유지(tests/us-parse.test.mjs가 비교)
  const US_FIX = Object.fromEntries(Object.entries({
    보안: "LAES S OKTA CRWD ZS PANW FTNT CHKP TENB QLYS RPD SAIL NTSK RBRK VRNS GEN AKAM CYCU RDWR TLS OSPN",
    클라우드: "NET FSLY DDOG DT SNOW MDB ESTC AVPT CVLT NTNX DOCN CRWV NBIS APLD BRUN SHAZ",
    양자: "IONQ RGTI QBTS QUBT QNT QXL ARQQ",
    우주항공: "SPCX RKLB ASTS",
    AI소프트웨어: "ANT",
    반도체: "SNDK QCOM KLAC TER CAMT",
    "컴퓨터·하드웨어": "HPE NTAP P STX WDC QMCO",
    통신장비: "CSCO ANET EXTR FFIV ATEN COHR",
    통신: "VZ T TMUS LUMN",
    "인터넷 플랫폼": "GOOG GOOGL META SNAP RDDT PINS MTCH BILI",
    "미디어·엔터": "NFLX",
    항공사: "UAL DAL AAL LUV ALK JBLU",
    "항공우주·방산": "GE",
    "전력·유틸리티": "GEV",
    의료기기: "ABT",
    금융서비스: "V MA PYPL FISV FIS FOUR",
    "유통·패션": "AMZN BABA PDD MELI GME BBY",
    코인: "MSTR",
  }).flatMap(([k, v]) => v.split(" ").map((s) => [s, k])));
  const ETF_IND = [[/반도체|SOX|SMH/i, "반도체"], [/QQQ|나스닥|S&P|SPX|다우|러셀|NDX|500/i, "지수"], [/비트코인|이더리움|BTC|ETH|코인|가상/i, "코인"], [/채권|국채|TLT|TMF/i, "채권"], [/골드|실버|금 |원유|천연가스/, "원자재"], [/바이오|헬스/, "바이오"], [/금융|은행|FAS/, "금융"], [/에너지|ERX/, "에너지"]];
  const ETF_TK = { SOXL: "반도체", SOXS: "반도체", SOXX: "반도체", SMH: "반도체", USD: "반도체", SSG: "반도체", QQQ: "지수", QQQM: "지수", TQQQ: "지수", SQQQ: "지수", SPY: "지수", VOO: "지수", IVV: "지수", UPRO: "지수", SPXL: "지수", SPXS: "지수", SPXU: "지수", SDS: "지수", SSO: "지수", QLD: "지수", PSQ: "지수", DIA: "지수", IWM: "지수", TNA: "지수", TZA: "지수", TLT: "채권", TMF: "채권", GLD: "원자재", SLV: "원자재", USO: "원자재" };
  const etfInd = (tk, nm) => { if (ETF_TK[tk]) return ETF_TK[tk]; if (!/ETF|ETN/i.test(nm || "")) return ""; const t = String(nm).replace(/\s*(디렉시온|프로셰어즈|인베스코|SPDR|아이셰어즈|뱅가드)\s*/g, " "); for (const [re, k] of ETF_IND) if (re.test(t)) return k; return "ETF"; };
  const US_COLORS = ["#F5CF6B", "#8FD3B4", "#93BFEA", "#C3A8E8", "#F2B48A", "#EFA3C6", "#C8D96F", "#C9B8A6", "#5DBCC0", "#8798E3", "#D08BD6", "#A8B16A"]; // 국장 조회순위 VR_COLORS와 같은 순서
  let SC = new Map(), IND = {}, usPick = null;
  function loadView() {
    if (root.dataset.note !== "us" || document.body.dataset.tab !== "leaders" || Date.now() - viewAt < 55e3 || !window.dsMovers) return;
    viewAt = Date.now();
    window.dsMovers("intraday/us-view.json").then((j) => { if (j?.rows?.length) { VIEW = j; keepView(); render(); } }).catch(() => {});
    window.dsMovers("intraday/us-gain.json").then((j) => { if (j?.rows?.length) { GAIN = j; keepView(); render(); } }).catch(() => {});
  }
  function viewBox() {
    const V = VIEW;
    if (!V) return "";
    const old = Date.now() - V.at > 30 * 60e3;
    const rows = V.rows.slice(0, 20).map(([rk, tk, nm, , rate]) => { const k = IND[tk]; return `<a class="uv-row${usPick && k !== usPick ? " dim" : ""}" href="https://finance.yahoo.com/quote/${encodeURIComponent(tk)}" target="_blank" rel="noopener" data-goatcounter-click="out-usn-view"${etfInd(tk, nm) ? "" : ` data-usd="${esc(tk)}" data-usn="${esc(nm)}"`}><span class="uv-rk">${rk}</span><span class="uv-nm"><b${SC.has(k) ? ` class="uv-hl" style="--vc:${SC.get(k)}"` : ""}${k ? ` title="${esc(k)}"` : ""}${short(nm || tk).length >= 6 ? ` data-long="${short(nm || tk).length >= 7 ? 2 : 1}"` : ""}>${esc(short(nm || tk))}</b><small>${esc(tk)}${k ? ` · ${esc(k)}` : ""}</small></span><span class="uv-r">${rate != null ? `<i class="${cls(rate)}">${sg(rate)}</i>` : ""}<small>${dvOf(tk)}</small></span></a>`; }).join("");
    // 12-10 사용자 "조회순위에 색만 칠해져 있고 분류 바가 없네": 등락률 순위와 같은 비율 막대 + 범례(같은 색, 누르면 그 섹터만)
    const vc = new Map();
    for (const r of V.rows.slice(0, 20)) { const k = IND[r[1]]; if (k) vc.set(k, (vc.get(k) || 0) + 1); }
    const vo = [...vc].filter(([k]) => SC.has(k)).sort((a, b) => b[1] - a[1]);
    const vEtc = Math.min(20, V.rows.length) - vo.reduce((a, [, n]) => a + n, 0);
    const vBar = vo.length ? `<div class="vr-bar ug-bar" aria-hidden="true">${vo.map(([k, n]) => `<i style="flex:${n};background:${SC.get(k)}"></i>`).join("")}${vEtc ? `<i class="etc" style="flex:${vEtc}"></i>` : ""}</div><div class="vr-lg ug-lg">${vo.map(([k, n]) => `<button type="button" data-uspick="${esc(k)}" aria-pressed="${usPick === k}" style="--vc:${SC.get(k)}"><i></i>${esc(k)} ${n}</button>`).join("")}</div>` : "";
    return `<section class="macro usn-box">${head("실시간 조회순위", `${old ? "" : `<span class="usn-live">실시간</span> `}${kHm(V.at)} 기준`)}${vBar}${dvWhen()}<div class="uv-grid">${rows}</div><p class="usn-note">키움증권 미국주식 실시간 조회 순위(1분)예요. 대금은 미국 정규장 중엔 오늘 지금까지, 장이 끝나면 그날 하루치예요(가격 x 거래량으로 어림, 5분쯤마다). 많이 찾아본 종목 순서이며 매수 추천이 아닙니다.</p></section>`;
  }

  // ── 일정이슈: 美 일정만 (한국 시각) ──
  // 같은 미국 날짜 안에선 실제 한국 시각 순서로 (장전 실적 23:30이 CPI 22:30보다 앞에 오지 않게)
  const kKey = (e) => { const m = /(\d{1,2})\.(\d{1,2})\([^)]\) (\d{2}:\d{2})/.exec(e._kst || ""); return m ? `${m[1].padStart(2, "0")}${m[2].padStart(2, "0")}${m[3]}` : "9999"; };
  // 일정이슈(12-10 사용자 "국장 일정처럼 별표 프레임 그대로"): 국장 일정이슈 틀(중요도 별·2주 달력·날짜별 목록)에 美 일정만 (app.js window.dsAgenda)
  let usDay = null;
  function renderEvents() {
    if (!window.dsAgenda) return `<p class="usn-empty">일정을 불러오는 중이에요.</p>`;
    return `<div class="usn-ag">${window.dsAgenda(usDay)}<p class="usn-note">미국 일정만 모았어요. 날짜는 미국 기준, 시각은 한국 시각으로 바꿔 보여 줘요(서머타임 자동). 지표 값은 예상·이전 포렉스팩토리, 실제는 미국 정부 발표값이에요. PCE는 발표 직후, 나머지는 보통 10분 안에 붙어요.</p></div>`;
  }

  const PANELS = { index: renderEtf, news: renderNews, leaders: renderSector, events: renderEvents };
  function render() {
    if (root.dataset.note !== "us") return;
    const D = window.MARKET_DATA || {};
    for (const [k, fn] of Object.entries(PANELS)) {
      const el = document.querySelector(`#usnote [data-p="${k}"]`);
      if (el) { el.innerHTML = fn(D); window.usnOut?.(el); applyFold(el); }
    }
  }
  // 대표 ETF 좌우로 밀면 다음/이전 분류(12-10 사용자 "스와이프 우측으로")
  function showEg() { document.querySelector('#usnote [data-eg][aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" }); }
  let sw = null;
  $("usnote")?.addEventListener("touchstart", (e) => { const t = e.touches[0]; sw = e.target.closest('[data-swipe="etf"]') && e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null; }, { passive: true });
  $("usnote")?.addEventListener("touchend", (e) => {
    if (!sw) return;
    const t = e.changedTouches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y;
    sw = null;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const ks = [...document.querySelectorAll("#usnote [data-eg]")].map((b) => b.dataset.eg), i = ks.indexOf(etfG);
    const j = i + (dx < 0 ? 1 : -1);
    if (i < 0 || j < 0 || j >= ks.length) return;
    etfG = ks[j]; etfMore = false; render(); showEg();
    const box = document.querySelector('#usnote [data-swipe="etf"]');
    box?.animate?.([{ transform: `translateX(${dx < 0 ? 24 : -24}px)`, opacity: 0.4 }, { transform: "none", opacity: 1 }], { duration: 180, easing: "ease-out" });
  }, { passive: true });
  // 금액 칸은 다시 그리지 않고 결과만 바꿈(입력 중 커서 유지)
  $("usnote")?.addEventListener("input", (e) => {
    const t = e.target.closest("[data-dcamt]");
    if (!t || !DCA) return;
    dcaAmt = Math.min(10000, Math.max(0, Math.round(+t.value || 0)));
    const o = $("usnDcaOut"); if (o) o.innerHTML = dcaOut();
    document.querySelectorAll("#usnote [data-dcq]").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.dcq === dcaAmt)));
  });
  $("usnote")?.addEventListener("change", (e) => {
    const pk = e.target.closest("[data-ptpick]");
    if (pk) { portPick = pk.value; return; }
    const pe = e.target.closest("[data-ptedit]");
    if (pe) { if (!PORT.length) PORT = EXP.map((x) => ({ ...x })); const s0 = pe.dataset.ptedit, e0 = usdivList().find((x) => x.s === s0), q = portU === "w" && e0 ? wonToQ(e0, +pe.value || 0) : Math.round((+pe.value || 0) * 100) / 100; PORT = q > 0 ? PORT.map((x) => (x.s === s0 ? { ...x, q } : x)) : PORT.filter((x) => x.s !== s0); savePort(); render(); return; }
    const t = e.target.closest("[data-dcfy],[data-dcfm],[data-dcty],[data-dctm]");
    if (!t || !DCA) return;
    const box = t.closest(".dc-rg"), v = (k) => box.querySelector(`[data-dc${k}]`).value;
    const ym = (y, m) => `${y}-${String(m).padStart(2, "0")}`;
    if (t.matches("[data-dcfy],[data-dcfm]")) dcaFrom = ym(v("fy"), v("fm")); else dcaTo = ym(v("ty"), v("tm"));
    render();
  });
  window.renderUsTabs = render;
  // 1분마다 새 시세가 와도 숫자를 넣거나 고르는 중이면 다시 그리지 않음(12-22: 배당 수량·적립 금액이 입력 중에 지워지던 것)
  const typing = () => !!document.activeElement?.closest?.("#usnote")?.contains(document.activeElement) && document.activeElement.matches("input, select, textarea");
  window.addEventListener("market-data", () => { if (!typing()) render(); });
  window.addEventListener("tab-change", () => { loadView(); render(); });
  setInterval(() => document.visibilityState === "visible" && loadView(), 60e3);
  window.addEventListener("note-change", () => { loadView(); render(); });
  $("usnote")?.addEventListener("click", (e) => {
    const r = e.target.closest("[data-ixr]"), g = e.target.closest("[data-ng]");
    if (r) { ixRange = +r.dataset.ixr; render(); }
    if (g) { newsG = g.dataset.ng; render(); }
    const nv = e.target.closest("[data-nv]");
    if (nv) { newsV = nv.dataset.nv; render(); }
    const fl = e.target.closest("[data-fl]");
    if (fl && !e.target.closest("a")) { const k = +fl.dataset.fl; flOpen.has(k) ? flOpen.delete(k) : flOpen.add(k); render(); }
    const um = e.target.closest("[data-umore]");
    if (um) { if (um.dataset.umore === "gn") gN = gN >= (GAIN?.rows?.length || 50) || um.getAttribute("aria-expanded") === "true" ? 10 : gN + 10; else mvOpen = !mvOpen; render(); }
    const dc = e.target.closest("[data-dcs],[data-dcq],[data-dcy]");
    if (dc) { if (dc.dataset.dcs) dcaS = dc.dataset.dcs; if (dc.dataset.dcq) dcaAmt = +dc.dataset.dcq; if (dc.dataset.dcy) dcaY = +dc.dataset.dcy; render(); }
    const nk = e.target.closest("[data-nk]");
    if (nk) { newsK = newsK === nk.dataset.nk ? null : nk.dataset.nk; render(); }
    const ns = e.target.closest("[data-ns]");
    if (ns) { newsSort = ns.dataset.ns; render(); }
    const eg = e.target.closest("[data-eg]");
    if (eg) { etfG = eg.dataset.eg; etfMore = false; render(); showEg(); }
    if (e.target.closest("[data-etfmore]")) { etfMore = !etfMore; render(); }
    const ft = e.target.closest(".usn-ft");
    if (ft) { const k = ft.closest("[data-fold]").dataset.fold; FOLD.has(k) ? FOLD.delete(k) : FOLD.add(k); try { localStorage.setItem("sc:usFold", JSON.stringify([...FOLD])); } catch {} render(); return; }
    const dvv = e.target.closest("[data-dvv]");
    if (dvv) { divV = dvv.dataset.dvv; divMore = false; render(); }
    const dvf = e.target.closest("[data-dvf]");
    if (dvf) { divF = dvf.dataset.dvf; divMore = false; render(); }
    const dvmk = e.target.closest("[data-dvmk]");
    if (dvmk) { divMk = dvmk.dataset.dvmk; divMore = false; divOpen = null; render(); }
    if (e.target.closest("[data-dvmore]")) { divMore = !divMore; render(); }
    if (e.target.closest("[data-ptadd]")) {
      const box = e.target.closest(".pt-add"), s0 = box.querySelector("[data-ptpick]").value, v0 = +box.querySelector("[data-ptq]").value || 0, e0 = usdivList().find((x) => x.s === s0);
      const q = portU === "w" && e0 ? wonToQ(e0, v0) : Math.round(v0 * 100) / 100;
      portPick = s0;
      if (q > 0) { const o = PORT.find((x) => x.s === s0); if (o) o.q = Math.round((o.q + q) * 100) / 100; else PORT.push({ s: s0, q }); savePort(); render(); }
      else box.querySelector("[data-ptq]").focus();
    }
    const pu = e.target.closest("[data-ptu]");
    if (pu) { portU = pu.dataset.ptu; try { localStorage.setItem("sc:usPortU", portU); } catch {} render(); return; }
    const pd = e.target.closest("[data-ptdel]");
    if (pd) { if (!PORT.length) PORT = EXP.map((x) => ({ ...x })); PORT = PORT.filter((x) => x.s !== pd.dataset.ptdel); savePort(); render(); }
    const dvs = e.target.closest("[data-dvs]");
    if (dvs) { divOpen = divOpen === dvs.dataset.dvs ? null : dvs.dataset.dvs; render(); }
    const up = e.target.closest("[data-uspick]");
    if (up) { usPick = usPick === up.dataset.uspick ? null : up.dataset.uspick; render(); }
    if (e.target.closest(".usn-ag")) {
      const st = e.target.closest("[data-star]"), dy = e.target.closest("[data-agday]");
      if (st) window.dsAgendaSet({ star: +st.dataset.star });
      else if (e.target.closest("[data-agfull]")) window.dsAgendaSet({ full: true });
      else if (e.target.closest("[data-agtoday]")) usDay = null;
      else if (dy) usDay = dy.dataset.agday;
      else return;
      render();
    }
  });

  // ── 회사 소개 말풍선(12-10 사용자 "잡주는 티커도 뭔 기업인지도 모르니, 이름을 누르거나 갖다 대면 짧고 굵게 요약해서 말풍선") ──
  //  자료: market-data us-desc.json (tools/usdesc.mjs, SEC 공시 + Claude 한 줄 요약). 폰은 누르면, PC는 마우스를 올리면 뜸
  let DESC = null, descAt = 0, pop = null, popFor = null, hoverT = 0;
  const canHover = matchMedia("(hover: hover) and (pointer: fine)").matches;
  function loadDesc() {
    if (Date.now() - descAt < 10 * 60e3 || !window.dsFile) return Promise.resolve(DESC);
    descAt = Date.now();
    return window.dsFile("market-data", "us-desc.json").then((j) => (DESC = j?.d || DESC)).catch(() => DESC);
  }
  const mcap = (m) => {
    const fx = (window.MARKET_DATA?.items || []).find((x) => x.id === "usdkrw")?.price;
    if (!fx) return m >= 1000 ? `$${(m / 1000).toFixed(1)}B` : `$${m}M`;
    const eok = (m * 1e6 * fx) / 1e8;
    return eok >= 10000 ? `${(eok / 10000).toFixed(eok >= 100000 ? 0 : 1)}조원` : `${Math.round(eok).toLocaleString("en-US")}억원`;
  };
  // 지금 가격(12-15 사용자 "티커에 갖다 대면 지금 얼만지"): 장중 10분 값 → 대표 ETF 마감 값 → 배당 자료 값
  function pxOf(tk) {
    const U = window.MARKET_DATA?.us || {}, L = isLive(U)?.etf?.[tk];
    if (L) return { p: L[0], pct: L[1], when: `장중 ${kHm(isLive(U).at)}` };
    const e = (U.etf || []).find((x) => x.s === tk);
    if (e?.p) return { p: e.p, pct: e.pct, when: e.d ? `${dLb(e.d)} 마감` : "" };
    const v = (window.MARKET_DATA?.usdiv?.list || []).find((x) => x.s === tk);
    return v?.p ? { p: v.p, pct: null, when: window.MARKET_DATA.usdiv.d ? `${dLb(window.MARKET_DATA.usdiv.d)} 기준` : "" } : null;
  }
  function popHtml(tk, nm) {
    const P = pxOf(tk), V = (window.MARKET_DATA?.usdiv?.list || []).find((x) => x.s === tk);
    const fx = (window.MARKET_DATA?.items || []).find((x) => x.id === "usdkrw")?.price;
    const kr = V?.m === "kr";
    const pxB = P ? `<div class="usd-px">${kr ? `<b>${Math.round(P.p).toLocaleString("en-US")}원</b>` : `<b>$${P.p.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b>${fx ? `<span>약 ${Math.round(P.p * fx).toLocaleString("en-US")}원</span>` : ""}`}${P.pct != null ? `<i class="${cls(P.pct)}">${sg(P.pct, 2)}</i>` : ""}<small>${esc(P.when)}</small></div>` : "";
    if (V && !DESC?.[tk]?.ko) {
      const dv = `<p class="usd-ko">${DIV_F[V.f] || ""}${V.y != null ? `, 연 배당률 ${V.y.toFixed(1)}%` : ""}${V.sum ? `, 1주 1년 배당 ${kr ? `${Math.round(V.sum).toLocaleString("en-US")}원` : fx ? `약 ${Math.round(V.sum * fx).toLocaleString("en-US")}원` : `$${V.sum}`}` : ""}</p>`;
      return `<div class="usd-h"><b>${esc(nm || V.n || tk)}</b><small>${esc(tk)}</small><button type="button" class="usd-x" aria-label="닫기">×</button></div>${pxB}${dv}<a class="usd-go" href="${kr ? `https://finance.naver.com/item/main.naver?code=${encodeURIComponent(tk)}` : `https://finance.yahoo.com/quote/${encodeURIComponent(tk)}`}" target="_blank" rel="noopener" data-goatcounter-click="out-usn-desc">${kr ? "네이버 증권에서 보기" : "야후 파이낸스에서 보기"} ↗</a>`;
    }
    const d = DESC?.[tk];
    const name = /[가-힣]/.test(nm || "") ? nm : d?.n || nm || tk;
    const body = d?.ko ? `<p class="usd-ko">${esc(d.ko)}</p>` : d?.en ? `<p class="usd-en" lang="en">${esc(d.en)}</p>` : `<p class="usd-en">${DESC ? "아직 소개를 못 모은 회사예요. 몇 분 뒤 다시 눌러 보세요." : "소개를 불러오는 중이에요."}</p>`;
    const meta = [d?.c, US_FIX[tk] || IND[tk] || d?.k, d?.mc ? `시총 ${mcap(d.mc)}` : ""].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join("");
    // 12-18 사용자 "PE랑 PBR PSR까지": SEC 공시 최근 12개월 기준, 값 없으면(적자, 해외 기업 등) –
    const vf = (x) => (x == null ? "–" : x >= 1000 ? Math.round(x).toLocaleString("en-US") : x.toFixed(1));
    const val = d && (d.pe != null || d.pb != null || d.ps != null) ? `<div class="usd-v"><span>PER <b>${vf(d.pe)}</b></span><span>PBR <b>${vf(d.pb)}</b></span><span>PSR <b>${vf(d.ps)}</b></span></div>` : "";
    return `<div class="usd-h"><b>${esc(name)}</b><small>${esc(tk)}</small><button type="button" class="usd-x" aria-label="닫기">×</button></div>${pxB}${body}${meta ? `<div class="usd-m">${meta}</div>` : ""}${val}<a class="usd-go" href="https://finance.yahoo.com/quote/${encodeURIComponent(tk)}" target="_blank" rel="noopener" data-goatcounter-click="out-usn-desc">야후 파이낸스에서 보기 ↗</a>`;
  }
  function place(a) {
    const r = a.getBoundingClientRect(), vw = innerWidth, vh = innerHeight, w = Math.min(300, vw - 24);
    pop.style.width = `${w}px`;
    pop.style.left = `${Math.max(12, Math.min(r.left, vw - w - 12))}px`;
    const h = pop.offsetHeight, below = r.bottom + 6 + h < vh - 8 || r.top < h + 14;
    pop.style.top = `${below ? r.bottom + 6 : r.top - h - 6}px`;
  }
  function showPop(a) {
    const tk = a.dataset.usd, nm = a.dataset.usn;
    if (!pop) {
      pop = document.createElement("div");
      pop.className = "usd-pop";
      pop.setAttribute("role", "dialog");
      document.body.appendChild(pop);
      pop.addEventListener("click", (e) => { if (e.target.closest(".usd-x")) hidePop(); });
      pop.addEventListener("mouseenter", () => clearTimeout(hoverT));
      pop.addEventListener("mouseleave", () => { if (canHover) hoverT = setTimeout(hidePop, 200); });
    }
    popFor = a;
    pop.innerHTML = popHtml(tk, nm);
    pop.hidden = false;
    // 등락률 순위 안내(12-18): 종목을 한 번 눌러 봤으면 다시 안 보임
    if (!usdHintSeen) { usdHintSeen = true; try { localStorage.setItem("sc:usdHint", "1"); } catch {} document.querySelectorAll(".ug-hint").forEach((x) => x.remove()); }
    place(a);
    loadDesc().then(() => { if (popFor === a && !pop.hidden) { pop.innerHTML = popHtml(tk, nm); place(a); } });
    window.goatcounter?.count?.({ path: "usn-desc-open", event: true });
  }
  function hidePop() { if (pop) pop.hidden = true; popFor = null; }
  // 폰: 누르면 말풍선(다시 누르면 닫힘), 이동은 말풍선 안 링크로. PC: 올리면 말풍선, 누르면 원래대로 야후
  document.addEventListener("click", (e) => {
    if (e.target.closest(".ug-hint-x")) { usdHintSeen = true; try { localStorage.setItem("sc:usdHint", "1"); } catch {} document.querySelectorAll(".ug-hint").forEach((x) => x.remove()); return; }
    const a = e.target.closest("#usnote [data-usd]");
    if (a && (!canHover || a.classList.contains("dv-tk"))) { e.preventDefault(); e.stopPropagation(); if (popFor === a && !pop.hidden) hidePop(); else showPop(a); return; }
    if (pop && !pop.hidden && !e.target.closest(".usd-pop")) hidePop();
  }, true);
  if (canHover) {
    document.addEventListener("mouseover", (e) => {
      const a = e.target.closest?.("#usnote [data-usd]");
      if (!a) return;
      clearTimeout(hoverT);
      if (popFor !== a) hoverT = setTimeout(() => showPop(a), 250);
    });
    document.addEventListener("mouseout", (e) => {
      const a = e.target.closest?.("#usnote [data-usd]");
      if (a && !a.contains(e.relatedTarget) && !e.relatedTarget?.closest?.(".usd-pop")) { clearTimeout(hoverT); hoverT = setTimeout(hidePop, 200); }
    });
  }
  addEventListener("scroll", () => pop && !pop.hidden && hidePop(), { passive: true, capture: true });
  addEventListener("keydown", (e) => e.key === "Escape" && hidePop());
  window.addEventListener("note-change", hidePop);
  window.addEventListener("tab-change", hidePop);
  // 회사 소개(약 190KB)는 첫 화면에 안 쓰임 → 화면을 처음 만질 때 받음(12-31 속도). 말풍선을 바로 눌러도 showPop이 받아 채움
  const descSoon = () => { if (root.dataset.note !== "us") return; ["pointermove", "pointerdown", "scroll"].forEach((n) => removeEventListener(n, descSoon, true)); loadDesc(); };
  ["pointermove", "pointerdown", "scroll"].forEach((n) => addEventListener(n, descSoon, { passive: true, capture: true }));

  render();
  loadView();
})();
