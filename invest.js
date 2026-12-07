// 지수·수급 탭 (2026-12-07 사용자 제안): 코스피·코스닥 지수 추이 + 개인·외국인·기관 순매수 추이
//   숫자만이 아니라 '장중에 어떻게 흘러왔는지'가 핵심(사용자) → 지수 그래프와 수급 그래프를 같은 시간축으로 위아래에 두고,
//   손가락/마우스를 대면 두 그래프에 같은 시각 세로선 + 그 시각 값이 함께 뜸
//   자료: 한투 수집기(tools/kis.mjs snap)가 1분마다 movers-data/intraday/kis-latest.json 의 각 스냅샷에 idx·inv 를 넣음
//   (app.js 가 그 파일을 읽을 때 'kis-data' 이벤트로 넘겨줌 → 이 파일은 따로 받지 않음)
(() => {
  const $ = (id) => document.getElementById(id);
  const box = $("ix");
  if (!box) return;
  const MK = { KOSPI: "코스피", KOSDAQ: "코스닥" };
  const WHO = [["p", "개인"], ["f", "외국인"], ["o", "기관"]];
  let data = null, mkt = (() => { try { return localStorage.getItem("sc:ixMkt") || "KOSPI"; } catch { return "KOSPI"; } })();
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const fmt = (v) => Math.round(v).toLocaleString("ko-KR");
  const sgn = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + fmt(Math.abs(v));
  const cls = (v) => (v > 0 ? "up" : v < 0 ? "dn" : "");
  const toM = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  const T0 = 9 * 60, T1 = 15 * 60 + 30; // 정규장 09:00~15:30
  // 시간축은 쌓인 만큼만(12-07 사용자 "처음엔 잘게, 쌓이면 큰 추세로"): 첫 값 ~ 마지막 값 + 약간의 여유, 장 끝나면 하루 전체
  let A0 = T0, A1 = T1;
  function axis(rs) {
    A0 = rs[0].m;
    const last = rs[rs.length - 1].m;
    A1 = Math.min(T1, Math.max(A0 + 10, last + Math.max(3, Math.round((last - A0) * 0.08))));
  }
  const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

  function rows(m) {
    if (!data?.snaps) return [];
    return data.snaps.filter((s) => s.idx?.[m] && s.inv?.[m] && toM(s.t) >= T0 && toM(s.t) <= T1 + 5).map((s) => ({ t: s.t, m: Math.min(toM(s.t), T1), idx: s.idx[m], inv: s.inv[m] }));
  }

  // 시간축 그래프 한 개: series = [{key, label, vals:[...], color}], base = 0선 또는 전일 종가
  const W = 340, PL = 6, PR = 50;
  function chart(rs, series, { h, base, baseLabel, fmtV }) {
    const xs = (m) => PL + ((m - A0) / (A1 - A0)) * (W - PL - PR);
    const all = series.flatMap((s) => s.vals).concat(base != null ? [base] : []);
    let lo = Math.min(...all), hi = Math.max(...all);
    if (hi - lo < 1e-9) { hi += 1; lo -= 1; }
    const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
    const ys = (v) => 8 + (1 - (v - lo) / (hi - lo)) * (h - 26);
    // 눈금: 축 길이에 맞춰 10분·30분·1시간·1시간 반 간격, 양 끝은 시각 글자
    const span = A1 - A0, step = span <= 40 ? 10 : span <= 120 ? 30 : span <= 240 ? 60 : 90;
    const ticks = [];
    for (let t = Math.ceil(A0 / step) * step; t <= A1; t += step) ticks.push(t);
    const grid = `<line class="ix-g" x1="${xs(A0)}" x2="${xs(A0)}" y1="6" y2="${h - 18}"/><line class="ix-g" x1="${xs(A1)}" x2="${xs(A1)}" y1="6" y2="${h - 18}"/>`
      + ticks.filter((t) => xs(t) - xs(A0) > 40 && xs(A1) - xs(t) > 44).map((t) => `<line class="ix-g" x1="${xs(t)}" x2="${xs(t)}" y1="6" y2="${h - 18}"/><text class="ix-ax" x="${xs(t)}" y="${h - 4}" text-anchor="middle">${hm(t)}</text>`).join("")
      + `<text class="ix-ax" x="${xs(A0)}" y="${h - 4}" text-anchor="start">${hm(A0)}</text><text class="ix-ax" x="${xs(A1)}" y="${h - 4}" text-anchor="end">${hm(A1)}</text>`;
    const bl = base != null ? `<line class="ix-base" x1="${PL}" x2="${W - PR}" y1="${ys(base)}" y2="${ys(base)}"/><text class="ix-ax" x="${W - PR + 4}" y="${ys(base) + 3.5}">${baseLabel}</text>` : "";
    // 오른쪽 끝 값 라벨: 겹치지 않게 위에서부터 최소 13px 간격
    const ends = series.map((s) => ({ s, y: ys(s.vals[s.vals.length - 1]) })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
    const lines = series.map((s) => {
      const d = s.vals.map((v, i) => `${i ? "L" : "M"}${xs(rs[i].m).toFixed(1)},${ys(v).toFixed(1)}`).join("");
      const lx = xs(rs[rs.length - 1].m), ly = ys(s.vals[s.vals.length - 1]);
      return `<path class="ix-ln" d="${d}" style="stroke:${s.color}"/><circle class="ix-dot" cx="${lx}" cy="${ly}" r="3.2" style="fill:${s.color}"/>`;
    }).join("");
    const labs = ends.map(({ s, y }) => `<text class="ix-end" x="${W - PR + 4}" y="${y + 4}">${fmtV(s.vals[s.vals.length - 1])}</text>`).join("");
    return `<svg class="ix-svg" viewBox="0 0 ${W} ${h}" data-h="${h}">${grid}${bl}${lines}${labs}<line class="ix-cross" x1="0" x2="0" y1="6" y2="${h - 18}" hidden/></svg>`;
  }

  function render() {
    const rs = rows(mkt);
    const seg = `<div class="ix-seg" role="group" aria-label="시장 선택">${Object.entries(MK).map(([k, v]) => `<button data-ixm="${k}" aria-pressed="${k === mkt}">${v}</button>`).join("")}</div>`;
    if (!rs.length) {
      box.innerHTML = `<div class="ix-top">${seg}</div><div class="ix-card ix-empty"><p>장이 열리면(09:00) 1분마다 지수와 개인·외국인·기관 순매수 흐름이 그려집니다.</p></div>`;
      box.hidden = false;
      return;
    }
    axis(rs);
    const last = rs[rs.length - 1];
    const [v, chg, diff] = last.idx, prev = v - diff;
    const day = data.date ? `${+data.date.slice(5, 7)}.${+data.date.slice(8, 10)}` : "";
    const COL = { p: "var(--ix-p)", f: "var(--ix-f)", o: "var(--ix-o)" };
    // 최근 30분 변화: 지금 누가 사고 누가 파는지(추이의 방향)
    const back = rs.filter((r) => r.m <= last.m - 30).pop() || rs[0];
    const d30 = (k) => last.inv[k][2] - back.inv[k][2];
    const mins = last.m - back.m;
    // 시각별 누적 순매수 (12-07 사용자: 10시·13시·마감으로 나눠 추이 보기) — 장중엔 '지금' 줄이 끝에 붙음
    const CPS = [[600, "10시"], [780, "13시"], [930, "마감"]];
    const cps = [];
    for (const [cm, lb] of CPS) { if (last.m < cm) break; const r = rs.filter((x) => x.m <= cm).pop(); if (r) cps.push([lb, r]); }
    if (last.m < 930) cps.push([`지금 ${last.t}`, last]);
    const cpRows = cps.map(([lb, r], i) => `<div class="ix-r cp" role="row"><span>${lb}</span>${WHO.map(([k]) => {
      const v = r.inv[k][2], d = i ? v - cps[i - 1][1].inv[k][2] : null;
      return `<b class="${cls(v)}">${sgn(v)}${d != null ? `<small class="${cls(d)}">${d >= 0 ? "▲" : "▼"}${fmt(Math.abs(d))}</small>` : ""}</b>`;
    }).join("")}</div>`).join("");
    box.innerHTML = `<div class="ix-top">${seg}<span class="ix-time">${day} ${esc(last.t)} 기준</span></div>`
      + `<div class="ix-card"><div class="ix-h"><h3>${MK[mkt]} 지수</h3><span class="ix-v">${v.toLocaleString("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span><span class="ix-c ${cls(diff)}">${diff > 0 ? "▲" : diff < 0 ? "▼" : ""}${Math.abs(diff).toFixed(2)} (${chg > 0 ? "+" : ""}${chg.toFixed(2)}%)</span></div>`
      + `<div class="ix-plot" data-k="idx">${chart(rs, [{ vals: rs.map((r) => r.idx[0]), color: diff >= 0 ? "var(--up)" : "var(--down)" }], { h: 150, base: prev, baseLabel: "전일", fmtV: (x) => x.toFixed(0) })}<div class="ix-tip" hidden></div></div></div>`
      + `<div class="ix-card"><div class="ix-h"><h3>투자자별 순매수 흐름</h3><span class="ix-u">누적 · 단위 억원</span></div>`
      + `<div class="ix-leg">${WHO.map(([k, n]) => `<span><i style="background:${COL[k]}"></i>${n}</span>`).join("")}</div>`
      + `<div class="ix-plot" data-k="inv">${chart(rs, WHO.map(([k]) => ({ vals: rs.map((r) => r.inv[k][2]), color: COL[k] })), { h: 190, base: 0, baseLabel: "0", fmtV: sgn })}<div class="ix-tip" hidden></div></div>`
      + `<div class="ix-tb" role="table" aria-label="투자자별 매매 (억원)"><div class="ix-r hd" role="row"><span class="ix-unit">단위 억원</span>${WHO.map(([k, n]) => `<span role="columnheader"><i style="background:${COL[k]}"></i>${n}</span>`).join("")}</div>`
      + `<div class="ix-r net" role="row"><span>순매수</span>${WHO.map(([k]) => `<b class="${cls(last.inv[k][2])}">${sgn(last.inv[k][2])}</b>`).join("")}</div>`
      + (mins >= 10 ? `<div class="ix-r d30" role="row"><span>최근 ${mins}분</span>${WHO.map(([k]) => `<b class="${cls(d30(k))}">${sgn(d30(k))}</b>`).join("")}</div>` : "")
      + (cpRows ? `<div class="ix-r sub" role="row"><span>시각별 누적</span></div>${cpRows}` : "")
      + `<div class="ix-r" role="row"><span>매수</span>${WHO.map(([k]) => `<b>${fmt(last.inv[k][1])}</b>`).join("")}</div>`
      + `<div class="ix-r" role="row"><span>매도</span>${WHO.map(([k]) => `<b>${fmt(last.inv[k][0])}</b>`).join("")}</div></div></div>`
      + `<p class="ix-note">한국투자증권 Open API 장중 잠정치(1분마다) · 장 마감 뒤 확정치와 조금 다를 수 있음 · 참고용이며 투자 권유가 아닙니다</p>`;
    box.hidden = false;
  }

  // 두 그래프 같은 시각 세로선 + 값 말풍선 (손가락을 대고 끌거나 마우스를 올리면)
  function hover(e) {
    const p = e.target.closest?.(".ix-plot");
    if (!p) return;
    const rs = rows(mkt);
    if (!rs.length) return;
    const r = p.querySelector("svg").getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const m = A0 + ((x - PL) / (W - PL - PR)) * (A1 - A0);
    let best = rs[0];
    for (const q of rs) if (Math.abs(q.m - m) < Math.abs(best.m - m)) best = q;
    const bx = PL + ((best.m - A0) / (A1 - A0)) * (W - PL - PR);
    box.querySelectorAll(".ix-plot").forEach((pl) => {
      const c = pl.querySelector(".ix-cross"); c.setAttribute("x1", bx); c.setAttribute("x2", bx); c.hidden = false; c.removeAttribute("hidden");
      const tip = pl.querySelector(".ix-tip");
      tip.innerHTML = pl.dataset.k === "idx"
        ? `<b>${best.t}</b> ${best.idx[0].toFixed(2)} <span class="${cls(best.idx[2])}">${best.idx[1] > 0 ? "+" : ""}${best.idx[1].toFixed(2)}%</span>`
        : `<b>${best.t}</b> <em>억원</em> ${WHO.map(([k, n]) => `${n === "외국인" ? "외인" : n} <span class="${cls(best.inv[k][2])}">${sgn(best.inv[k][2])}</span>`).join("  ")}`;
      tip.hidden = false;
    });
  }
  function unhover() {
    box.querySelectorAll(".ix-cross").forEach((c) => c.setAttribute("hidden", ""));
    box.querySelectorAll(".ix-tip").forEach((t) => (t.hidden = true));
  }
  box.addEventListener("pointermove", hover);
  box.addEventListener("pointerdown", hover);
  box.addEventListener("pointerleave", unhover);
  box.addEventListener("click", (e) => {
    const b = e.target.closest("[data-ixm]");
    if (!b) return;
    mkt = b.dataset.ixm;
    try { localStorage.setItem("sc:ixMkt", mkt); } catch {}
    render();
  });
  window.addEventListener("kis-data", (e) => { data = e.detail; if (document.body.dataset.tab === "index" || box.hidden) render(); });
  window.addEventListener("tab-change", (e) => { if (e.detail === "index") render(); });
  render();
})();
