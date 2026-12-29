// 지수·수급 탭 (2026-12-07 사용자 제안): 코스피·코스닥 지수(+나스닥선물 % 겹침) 추이 · 커플링 막대 · 개인·외국인·기관 현물/선물 순매수 추이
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
  // 12-29 사용자 "코스피 코스닥 선물수급 숫자 같은데 이거 오류냐": 두 탭 다 코스피200 선물이었음 → 코스닥 탭은 코스닥150 선물.
  //   주식선물은 두 시장 종목을 합친 값이라 두 탭이 같음 → 이름에 '전체'
  const FUT = { KOSPI: { K200F: "코스피200 선물", STKF: "주식선물 전체" }, KOSDAQ: { K150F: "코스닥150 선물", STKF: "주식선물 전체" } };
  const IXF = { KOSPI: "K200F", KOSDAQ: "K150F" }; // 그 시장의 지수선물
  let futStk = false, moreOpen = false;
  // 오늘 자료에 있는 선물만 고를 수 있음(코스닥150은 12-30부터 쌓임, 그 전 자료엔 없음)
  const futKeys = (m) => Object.keys(FUT[m]).filter((k) => data?.snaps?.some((s) => s.fut?.[k]));
  const futKey = (m) => { const ks = futKeys(m), want = futStk ? "STKF" : IXF[m]; return ks.includes(want) ? want : ks[0]; };
  const pct = (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(2)}%`;
  // 커플링(12-07 사용자 "그날그날 어디랑 커플링되는지가 중요"): 오늘 지수(등락률) 흐름과 각 흐름이 얼마나 같이 움직였나 = 상관계수(−1~1)
  function corr(a, b) {
    const xs = [], ys = [];
    a.forEach((v, i) => { if (v != null && b[i] != null) { xs.push(v); ys.push(b[i]); } });
    if (xs.length < 6) return null; // 변화 6개 이상 쌓여야(12-14: 8개면 10시 가까이 빈 칸 → 6개, 09:45쯤부터)
    const mx = xs.reduce((p, v) => p + v, 0) / xs.length, my = ys.reduce((p, v) => p + v, 0) / ys.length;
    let sxy = 0, sxx = 0, syy = 0;
    xs.forEach((x, i) => { const dx = x - mx, dy = ys[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; });
    return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
  }
  // 12-07 사용자 "처음 본 사람이 이해 안 돼" → 높음·보통·낮음·역상관 대신 일상어, 말은 짧게(자세한 세기는 막대 길이)
  // 12-23 사용자 "왜 기관 무관 뜨냐": 막대가 나와 있는데 무관이라 헷갈림 → 0.2~0.4는 '약한 정비례·약한 반비례'
  const cword = (c) => { const a = Math.abs(c), w = c > 0 ? "정비례" : "반비례"; return a >= 0.4 ? w : a >= 0.2 ? `약한 ${w}` : "무관"; };
  // 12-11 사용자 "증권앱이랑 왜케 갭이 있지?": 한투 시장별 수급은 KRX만(11:55 개인 +15,544억 vs 증권앱 +20,627억) →
  //   키움 ka10051 KRX+NXT 통합 순매수(서버 donsan_flow.py, movers-data intraday/kw-flow.json, 1분)가 있으면 순매수만 그 값으로 덮음.
  //   매수·매도 금액은 통합이 없어 한투 KRX 그대로(표에 'KRX' 표시)
  let KW = null;
  const kwPick = (t) => { // 같은 분 또는 3분 안쪽의 가장 가까운 앞 시각
    if (!KW?.snaps?.length || KW.date !== data?.date) return null;
    const m = toM(t);
    for (let i = KW.snaps.length - 1; i >= 0; i--) { const d = m - toM(KW.snaps[i].t); if (d >= 0) return d <= 3 ? KW.snaps[i] : null; }
    return null;
  };
  let data = null, mkt = (() => { try { return localStorage.getItem("sc:ixMkt") || "KOSPI"; } catch { return "KOSPI"; } })();
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const fmt = (v) => Math.round(v).toLocaleString("ko-KR");
  const sgn = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + fmt(Math.abs(v));
  const cls = (v) => (v > 0 ? "up" : v < 0 ? "dn" : "");
  const toM = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  const T0 = 9 * 60, T1 = 15 * 60 + 30; // 정규장 09:00~15:30
  const FT1 = 15 * 60 + 45; // 선물은 15:45까지(15:35~15:45 마감 동시호가)
  // 시간축은 쌓인 만큼만(12-07 사용자 "처음엔 잘게, 쌓이면 큰 추세로"): 첫 값 ~ 마지막 값 + 약간의 여유, 장 끝나면 하루 전체
  function axis(rs) {
    const A0 = rs[0].m, AL = rs[rs.length - 1].m;
    return { A0, AL, A1: Math.min(AL > T1 ? FT1 : T1, Math.max(A0 + 10, AL + Math.max(3, Math.round((AL - A0) * 0.08)))) };
  }
  const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

  function rows(m) {
    if (!data?.snaps) return [];
    return data.snaps.filter((s) => s.idx?.[m] && s.inv?.[m] && toM(s.t) >= T0 && toM(s.t) <= T1 + 5).map((s) => {
      const w = kwPick(s.t)?.u?.[m];
      const inv = w ? { p: [s.inv[m].p[0], s.inv[m].p[1], w[0]], f: [s.inv[m].f[0], s.inv[m].f[1], w[1]], o: [s.inv[m].o[0], s.inv[m].o[1], w[2]] } : s.inv[m];
      return { t: s.t, m: Math.min(toM(s.t), T1), idx: s.idx[m], inv, u: !!w, nq: s.nq || null, fut: s.fut || null };
    });
  }
  // 선물 수급 줄: 정규장 줄은 15:35까지만 읽어 선물 마감 체결이 빠졌음(12-21 외국인 화면 +2,635억, 마감 뒤 −504억) → 12-23 사용자 확인 후 15:45까지
  //   마감 값은 15:45~15:49에 나눠 들어와 모두 15:45 자리에 모으고 마지막 것만 남김. 장중엔 다른 그래프와 같은 줄·같은 축
  function futRows(m) {
    const by = new Map(), k = futKey(m);
    for (const s of data?.snaps || []) {
      const t = toM(s.t);
      if (s.fut?.[k] && s.idx?.[m] && t >= T0 && t <= FT1 + 15) by.set(Math.min(t, FT1), { t: s.t, m: Math.min(t, FT1), idx: s.idx[m], fut: s.fut[k] });
    }
    return [...by.values()];
  }
  // 나스닥선물 시각 맞추기(12-14 사용자 "실시간 반영 안 됨"): 야후 CME 시세는 약 10분 늦음.
  //   수집 시각에 그대로 찍으면 11:33 줄에 11:24 값이 붙어 코스피와 어긋남 → nq[2](시세 실제 시각)가 있으면 그 시각 자리로 옮김.
  //   그래서 점선은 지수보다 10분쯤 앞에서 끝남(늦은 만큼 비워 둠)
  let NQ = null; // 가장 최근 시세 [가격, %, 시각]
  function alignNq(rs) {
    NQ = null;
    // 시각이 안 적힌 예전 자료는 수집 시각 −10분(12-14 실측: 11:34에 받은 값이 11:24 시세)으로 둠
    const qs = (data?.snaps || []).filter((s) => s.nq).map((s) => ({ m: s.nq[2] ? toM(s.nq[2]) : toM(s.t) - 10, nq: s.nq })).sort((a, b) => a.m - b.m);
    if (!qs.length) return rs;
    NQ = qs[qs.length - 1].nq;
    // 12-21 사용자 "나스닥선물 선 왜 저러냐": 예전엔 지수 줄 시각 3분 안에 시세가 있어야만 찍어서,
    //   수집이 빠진 구간(10:10→10:35 등) 10분 뒤 자리가 통째로 비고 홀로 남은 점은 안 그려져 선이 뚝뚝 끊겼음
    //   → 앞뒤 시세 사이(45분 안)는 이어서 그림(코스피 선이 빈 구간을 곧게 잇는 것과 같게). 마지막 시세 뒤(늦은 10분)는 그대로 비움
    let j = -1;
    return rs.map((r) => {
      while (j + 1 < qs.length && qs[j + 1].m <= r.m) j++;
      let q = null;
      if (j >= 0 && r.m - qs[j].m <= 3) q = qs[j].nq;
      else if (j >= 0 && j + 1 < qs.length && qs[j + 1].m - qs[j].m <= 45) {
        const a = qs[j], b = qs[j + 1], k = (r.m - a.m) / (b.m - a.m);
        q = [a.nq[0] + (b.nq[0] - a.nq[0]) * k, a.nq[1] + (b.nq[1] - a.nq[1]) * k];
      }
      return { ...r, nq: q };
    });
  }

  // 시간축 그래프 한 개: series = [{key, label, vals:[...], color}], base = 0선 또는 전일 종가
  const W = 340, PL = 4, PR = 42;
  function chart(rs, series, { ax, h, base, baseLabel, fmtV, bg }) {
    const { A0, A1, AL } = ax;
    const xs = (m) => PL + ((m - A0) / (A1 - A0)) * (W - PL - PR);
    const all = series.flatMap((s) => s.vals).filter((v) => v != null).concat(base != null ? [base] : []);
    let lo = Math.min(...all), hi = Math.max(...all);
    if (hi - lo < 1e-9) { hi += 1; lo -= 1; }
    const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
    const ys = (v) => 8 + (1 - (v - lo) / (hi - lo)) * (h - 26);
    // 눈금: 축 길이에 맞춰 10분·30분·1시간·1시간 반 간격, 양 끝은 시각 글자
    const span = A1 - A0, step = span <= 40 ? 10 : span <= 120 ? 30 : span <= 240 ? 60 : 90;
    const ticks = [];
    for (let t = Math.ceil(A0 / step) * step; t <= A1; t += step) ticks.push(t);
    const grid = `<line class="ix-g" x1="${xs(A0)}" x2="${xs(A0)}" y1="6" y2="${h - 18}"/><line class="ix-g" x1="${xs(A1)}" x2="${xs(A1)}" y1="6" y2="${h - 18}"/>`
      + ticks.filter((t) => xs(t) - xs(A0) > 40 && xs(AL) - xs(t) > 40).map((t) => `<line class="ix-g" x1="${xs(t)}" x2="${xs(t)}" y1="6" y2="${h - 18}"/><text class="ix-ax" x="${xs(t)}" y="${h - 4}" text-anchor="middle">${hm(t)}</text>`).join("")
      + `<text class="ix-ax" x="${xs(A0)}" y="${h - 4}" text-anchor="start">${hm(A0)}</text>${xs(A1) - xs(AL) < 16 ? `<text class="ix-ax" x="${xs(A1)}" y="${h - 4}" text-anchor="end">${hm(AL)}</text>` : `<text class="ix-ax" x="${xs(AL)}" y="${h - 4}" text-anchor="middle">${hm(AL)}</text>`}`; // 오른쪽 끝 글자 = 마지막 자료 시각(12-11: 11:55인데 축 여유 칸 끝 12:09가 찍혔음)
    const bl = base != null ? `<line class="ix-base" x1="${PL}" x2="${W - PR}" y1="${ys(base)}" y2="${ys(base)}"/>` : "";
    // 오른쪽 끝 값 라벨: 겹치지 않게 위에서부터 최소 13px 간격
    const lastOf = (s) => { for (let i = s.vals.length - 1; i >= 0; i--) if (s.vals[i] != null) return i; return -1; };
    const ends = series.filter((s) => lastOf(s) >= 0).map((s) => ({ s, y: ys(s.vals[lastOf(s)]) })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
    // 그래프가 낮아져(12-22) 밀린 글자가 시각 글자를 덮지 않게 아래에서 다시 밀어 올림
    for (let i = ends.length - 1, lim = h - 22; i >= 0; i--, lim -= 13) if (ends[i].y > lim) ends[i].y = lim;
    const lines = series.filter((s) => lastOf(s) >= 0).map((s) => {
      let d = "", pen = false;
      s.vals.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? "L" : "M"}${xs(rs[i].m).toFixed(1)},${ys(v).toFixed(1)}`; pen = true; });
      const li = lastOf(s), lx = xs(rs[li].m), ly = ys(s.vals[li]);
      return `<path class="ix-ln${s.dash ? " dash" : ""}" d="${d}" style="stroke:${s.color}"/><circle class="ix-dot" cx="${lx}" cy="${ly}" r="3.2" style="fill:${s.color}"/>`;
    }).join("");
    const blab = base != null && !ends.some((e) => Math.abs(e.y - ys(base)) < 11) ? `<text class="ix-ax" x="${W - PR + 4}" y="${ys(base) + 3.5}">${baseLabel}</text>` : "";
    const labs = blab + ends.map(({ s, y }) => `<text class="ix-end" x="${W - PR + 4}" y="${y + 4}">${s.name || fmtV(s.vals[lastOf(s)])}</text>`).join("");
    // 뒤 배경: 지수 흐름(12-07 사용자 "순매수에 지수도 넣자") — 자기 칸 높이에 맞춘 모양만(눈금 없음), 옅은 회색 면
    let bgp = "";
    if (bg) {
      const bv = bg.filter((v) => v != null);
      if (bv.length > 1) {
        let blo = Math.min(...bv), bhi = Math.max(...bv); if (bhi - blo < 1e-9) { bhi += 1; blo -= 1; }
        const by = (v) => 10 + (1 - (v - blo) / (bhi - blo)) * (h - 32);
        const pts = bg.map((v, i) => (v == null ? null : [xs(rs[i].m).toFixed(1), by(v).toFixed(1)])).filter(Boolean);
        bgp = `<path class="ix-bg" d="M${pts[0][0]},${h - 18}L${pts.map((q) => q.join(",")).join("L")}L${pts[pts.length - 1][0]},${h - 18}Z"/><path class="ix-bgl" d="M${pts.map((q) => q.join(",")).join("L")}"/>`;
      }
    }
    return `<svg class="ix-svg" viewBox="0 0 ${W} ${h}" data-h="${h}">${bgp}${grid}${bl}${lines}${labs}<line class="ix-cross" x1="0" x2="0" y1="6" y2="${h - 18}" hidden/></svg>`;
  }

  function render() {
    const rs = alignNq(rows(mkt));
    const seg = `<div class="ix-seg" role="group" aria-label="시장 선택">${Object.entries(MK).map(([k, v]) => `<button data-ixm="${k}" aria-pressed="${k === mkt}">${v}</button>`).join("")}</div>`;
    if (!rs.length) {
      box.innerHTML = `<div class="ix-dh">${seg}</div><div class="ix-card ix-empty"><p>장이 열리면(09:00) 1분마다 지수와 개인·외국인·기관 순매수 흐름이 그려집니다.</p></div>`;
      box.hidden = false;
      return;
    }
    const ax = axis(rs);
    const last = rs[rs.length - 1];
    const [v, chg, diff] = last.idx, prev = v - diff;
    const day = data.date ? `${+data.date.slice(5, 7)}.${+data.date.slice(8, 10)}` : "";
    // 날짜 줄은 다른 탭과 같은 '12.7(월)' 모양으로 맨 위에(12-07 밤 사용자 "날짜 양식 통일")
    const wd = data.date ? "일월화수목금토"[new Date(data.date + "T12:00:00Z").getUTCDay()] : "";
    const dh = (t) => `<div class="ix-dh">${data.date ? `<h2>${day}(${wd})</h2>` : ""}${t ? `<span class="ix-time">${esc(t)} 기준</span>` : ""}${seg}</div>`; // 코스피·코스닥 전환은 카드뉴스 버튼처럼 네모·오른쪽(사용자)
    const COL = { p: "var(--ix-p)", f: "var(--ix-f)", o: "var(--ix-o)" };
    // 최근 30분 변화: 지금 누가 사고 누가 파는지(추이의 방향)
    const back = rs.filter((r) => r.m <= last.m - 30).pop() || rs[0];
    const d30 = (k) => last.inv[k][2] - back.inv[k][2];
    const mins = last.m - back.m;
    // 시각별 누적 순매수 (10시·12시·15시 30분으로 나눠 추이 보기, 12-28 사용자: 13시 → 12시, 텔방 수급표와 같은 시각) — 장중엔 '지금' 줄이 끝에 붙음
    const CPS = [[600, "10시"], [720, "12시"], [930, "15시 30분"]];
    const cps = [];
    for (const [cm, lb] of CPS) { if (last.m < cm) break; const r = rs.filter((x) => x.m <= cm).pop(); if (r) cps.push([lb, r]); }
    // 12-22 사용자 "한눈에, 컴팩트하게": 장중엔 맨 위 '순매수'와 같은 숫자가 되는 줄은 뺌
    //   장 끝난 뒤 15시 30분 줄은 남김(12-22 밤 사용자 "왜 수급 13시까지밖에 없지": 빠지니 자료가 끊긴 것처럼 보이고 NXT 줄 ▲▼의 기준도 안 보임)
    if (last.m < T1 && cps.length && cps[cps.length - 1][1] === last) cps.pop();
    const cpRows = cps.map(([lb, r], i) => `<div class="ix-r cp" role="row"><span>${lb}까지</span>${WHO.map(([k]) => {
      const v = r.inv[k][2], d = i ? v - cps[i - 1][1].inv[k][2] : null;
      return `<b class="${cls(v)}">${sgn(v)}${d != null ? `<small class="${cls(d)}">${d >= 0 ? "▲" : "▼"}${fmt(Math.abs(d))}</small>` : ""}</b>`;
    }).join("")}</div>`).join("");
    // 15:30 뒤 NXT 애프터마켓(~20:00)도 통합 순매수는 계속 바뀜 → 표에 한 줄(그래프는 정규장까지)
    const kwl = KW?.date === data.date ? KW.snaps[KW.snaps.length - 1] : null;
    const aftRow = kwl?.u?.[mkt] && toM(kwl.t) > 935 ? `<div class="ix-r cp" role="row"><span>NXT ${kwl.t}</span>${WHO.map(([k], i) => { const v = kwl.u[mkt][i], d = v - last.inv[k][2]; return `<b class="${cls(v)}">${sgn(v)}<small class="${cls(d)}">${d >= 0 ? "▲" : "▼"}${fmt(Math.abs(d))}</small></b>`; }).join("")}</div>` : "";
    const idxCol = diff >= 0 ? "var(--up)" : "var(--down)";
    const nqLast = NQ;
    // 커플링 막대: 지수 등락률과 같이 움직인 정도
    // 12-07 사용자 선택: 하나만 '15분 등락' — 5분마다 직전 15분 변화끼리(5분은 잔떨림에 묻히고, 값끼리는 같은 방향 추세만 있어도 '높음' 착시)
    const at = (m) => { for (let k = 0; k <= 2; k++) { const r = rs.find((x) => x.m === m - k) || rs.find((x) => x.m === m + k); if (r) return r; } return null; };
    // 12-14 사용자 "오늘 코스피 움직임 란이 비어있다": 한투 스냅샷이 1~2분씩 빠지는 날(09:05·09:10·09:20 없음)엔 정각 5분 행만 골라서는 짝이 모자람
    //   → 5분 눈금마다 ±2분 안 가장 가까운 행으로 짝을 만듦
    const g5 = [];
    for (let m = Math.ceil((rs[0].m + 15) / 5) * 5; m <= last.m; m += 5) { const r = at(m); if (r && g5[g5.length - 1] !== r) g5.push(r); }
    const pairs = g5.map((r) => [r, at(r.m - 15)]).filter(([a, b]) => b && b !== a);
    const dif = (f) => pairs.map(([a, b]) => { const x = f(a), y = f(b); return x == null || y == null ? null : x - y; });
    const ix = dif((r) => r.idx[1]);
    // 12-07 사용자: 선물·현물 섞여 눈에 안 들어옴 → 현물 / 선물 / 해외 묶음으로 나눔
    const cands = [
      ["현물", "외국인", dif((r) => r.inv.f[2])], ["현물", "기관", dif((r) => r.inv.o[2])], ["현물", "개인", dif((r) => r.inv.p[2])],
      ["선물", "외인 지수선물", dif((r) => r.fut?.[IXF[mkt]]?.f[0] ?? null)], ["선물", "외인 주식선물", dif((r) => r.fut?.STKF?.f[0] ?? null)],
      ["해외", "나스닥선물", dif((r) => (r.nq ? r.nq[1] : null))],
    ];
    const cs = cands.map(([g, n, a]) => [g, n, corr(ix, a)]).filter(([, , c]) => c != null);
    const coupleCard = !cs.length ? `<div class="ix-card"><div class="ix-h"><h3>오늘 ${MK[mkt]} 움직임<sup>*</sup></h3></div><p class="ix-cnote">09:45쯤부터 표시 · * 15분마다 지수와 같은 쪽으로 움직였나</p></div>` : `<div class="ix-card"><div class="ix-h"><h3>오늘 ${MK[mkt]} 움직임<sup>*</sup></h3></div>`
      + `<div class="ix-cp"><div class="ix-cr ix-cax"><span></span><span></span><span class="ix-cax-t"><b>← 반비례</b><b>정비례 →</b></span><span></span></div>${cs.map(([g, n, c], k) => `<div class="ix-cr">` + (k === 0 || cs[k - 1][0] !== g ? `<span class="ix-cg">${g}</span>` : `<span class="ix-cg"></span>`) + `<span class="ix-cn">${n}</span><span class="ix-cb"><i class="${c >= 0 ? "pos" : "neg"} k-${/기관/.test(n) ? "o" : /개인/.test(n) ? "p" : /외/.test(n) ? "f" : "n"}" style="${c >= 0 ? "left:50%" : `left:${50 + c * 50}%`};width:${Math.abs(c) * 50}%"></i></span><span class="ix-cw ${Math.abs(c) >= 0.4 ? "on" : ""}">${cword(c)}</span></div>`).join("")}</div>`
      + `<p class="ix-cnote">* 15분마다 지수와 같은 쪽으로 움직였나</p></div>`;
    // 선물 수급: 12-23 사용자 "계약수 빼고 억원만" → 두 선물 모두 표·그래프·말풍선 억원 하나로(자료의 [계약, 억원] 중 뒤쪽)
    const fr = futRows(mkt), fk = futKey(mkt);
    const fl = fr[fr.length - 1];
    // 12-22 사용자 "한눈에, 컴팩트하게": 색 이름표는 표 머리(개인·외국인·기관)가 겸하고, 선 끝엔 숫자 대신 이름 → 같은 숫자·이름표를 두 번 안 씀
    const hd = (unit) => `<div class="ix-r hd" role="row"><span class="ix-unit">${unit}</span>${WHO.map(([k, n]) => `<span role="columnheader"><i style="background:${COL[k]}"></i>${n}</span>`).join("")}</div>`;
    const bgKey = `<span class="ix-u"><i class="bgk"></i>${MK[mkt]}</span>`;
    const futCard = fl ? `<div class="ix-card"><div class="ix-h"><h3>선물 수급</h3>${bgKey}`
      + `<div class="ix-seg sm" role="group" aria-label="선물 선택">${futKeys(mkt).map((k) => `<button data-ixf="${k}" aria-pressed="${k === fk}">${FUT[mkt][k]}</button>`).join("")}</div></div>`
      + `<div class="ix-tb" role="table" aria-label="선물 순매수 (억원)">${hd("억원")}`
      + `<div class="ix-r net" role="row"><span>순매수</span>${WHO.map(([k]) => `<b class="${cls(fl.fut[k][1])}">${sgn(fl.fut[k][1])}</b>`).join("")}</div></div>`
      + `<div class="ix-plot" data-k="fut">${chart(fr, WHO.map(([k, n]) => ({ name: n, vals: fr.map((r) => r.fut[k][1]), color: COL[k] })), { ax: axis(fr), h: 104, base: 0, baseLabel: "0", fmtV: sgn, bg: fr.map((r) => r.idx[0]) })}<div class="ix-tip" hidden></div></div></div>` : "";
    box.innerHTML = dh(last.t)
      + `<div class="ix-card"><div class="ix-h"><h3>${MK[mkt]} 지수</h3><span class="ix-v">${v.toLocaleString("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span><span class="ix-c ${cls(diff)}">${diff > 0 ? "▲" : diff < 0 ? "▼" : ""}${Math.abs(diff).toFixed(2)} (${chg > 0 ? "+" : ""}${chg.toFixed(2)}%)</span></div>`
      + `<div class="ix-leg"><span><i style="background:${idxCol}"></i>${MK[mkt]}</span>${nqLast ? `<span><i class="dash" style="background:var(--ix-nq)"></i>나스닥선물 <b class="${cls(nqLast[1])}">${pct(nqLast[1])}</b></span>${nqLast[2] ? `<small>${nqLast[2]} 기준(10분 늦음)</small>` : ""}` : ""}</div>`
      + `<div class="ix-plot" data-k="idx">${chart(rs, [{ vals: rs.map((r) => r.idx[1]), color: idxCol }].concat(nqLast ? [{ vals: rs.map((r) => (r.nq ? r.nq[1] : null)), color: "var(--ix-nq)", dash: true }] : []), { ax, h: 100, base: 0, baseLabel: "전일", fmtV: pct })}<div class="ix-tip" hidden></div></div></div>`
      + `<div class="ix-card"><div class="ix-h"><h3>투자자별 순매수</h3>${bgKey}</div>`
      + `<div class="ix-tb" role="table" aria-label="투자자별 순매수 (억원)">${hd("억원")}`
      + `<div class="ix-r net" role="row"><span>순매수</span>${WHO.map(([k]) => `<b class="${cls(last.inv[k][2])}">${sgn(last.inv[k][2])}</b>`).join("")}</div>`
      + (mins >= 10 ? `<div class="ix-r d30" role="row"><span>최근 ${mins}분</span>${WHO.map(([k]) => `<b class="${cls(d30(k))}">${sgn(d30(k))}</b>`).join("")}</div>` : "") + `</div>`
      + `<div class="ix-plot" data-k="inv">${chart(rs, WHO.map(([k, n]) => ({ name: n, vals: rs.map((r) => r.inv[k][2]), color: COL[k] })), { ax, h: 112, base: 0, baseLabel: "0", fmtV: sgn, bg: rs.map((r) => r.idx[0]) })}<div class="ix-tip" hidden></div></div>`
      // 12-16 사용자 "구분되게 살짝 음영": 시각별 누적 묶음(NXT 포함 줄까지)을 옅은 바탕 한 덩어리로
      + (cpRows || aftRow ? `<div class="ix-cpg" role="table" aria-label="시각별 누적 순매수 (억원)">${cpRows}${aftRow}</div>` : "")
      // 매수·매도 총액은 접어 둠(순매수가 핵심). 1분마다 다시 그려도 펼친 상태 유지
      + `<details class="ix-more"${moreOpen ? " open" : ""}><summary>매수·매도 금액${last.u ? " (KRX)" : ""}</summary>`
      + `<div class="ix-r" role="row"><span>매수</span>${WHO.map(([k]) => `<b>${fmt(last.inv[k][1])}</b>`).join("")}</div>`
      + `<div class="ix-r" role="row"><span>매도</span>${WHO.map(([k]) => `<b>${fmt(last.inv[k][0])}</b>`).join("")}</div></details></div>`
      + futCard
      + coupleCard // 12-07 사용자 "오늘 코스피 움직임 맨 밑으로"
      + `<p class="ix-note">${last.u ? "순매수는 KRX+NXT 합산(키움 Open API), 지수·매수·매도는 KRX(한국투자증권 Open API)" : "한국투자증권 Open API(KRX)"} 장중 잠정치(1분마다) · 장 마감 뒤 확정치와 조금 다를 수 있음 · 참고용이며 투자 권유가 아닙니다</p>`;
    // 제목은 카드 밖(12-07 사용자 "카드 밖으로 제목 빼야지", 모든 탭 공통 규칙)
    box.querySelectorAll(".ix-card > .ix-h").forEach((h) => h.parentElement.before(h));
    box.hidden = false;
  }

  // 두 그래프 같은 시각 세로선 + 값 말풍선 (손가락을 대고 끌거나 마우스를 올리면)
  function hover(e) {
    const p = e.target.closest?.(".ix-plot");
    if (!p) return;
    const rs = alignNq(rows(mkt));
    if (!rs.length) return;
    const r = p.querySelector("svg").getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const fr = futRows(mkt), rowsOf = (pl) => (pl.dataset.k === "fut" ? fr : rs); // 선물 그래프만 15:45까지라 줄·축을 따로 씀
    const pa = axis(rowsOf(p)), m = pa.A0 + ((x - PL) / (W - PL - PR)) * (pa.A1 - pa.A0);
    box.querySelectorAll(".ix-plot").forEach((pl) => {
      const ls = rowsOf(pl), { A0, A1 } = axis(ls);
      let best = ls[0];
      for (const q of ls) if (Math.abs(q.m - m) < Math.abs(best.m - m)) best = q;
      const bx = PL + ((best.m - A0) / (A1 - A0)) * (W - PL - PR);
      const c = pl.querySelector(".ix-cross"); c.setAttribute("x1", bx); c.setAttribute("x2", bx); c.hidden = false; c.removeAttribute("hidden");
      const tip = pl.querySelector(".ix-tip");
      tip.innerHTML = pl.dataset.k === "idx"
        ? `<b>${best.t}</b> ${best.idx[0].toFixed(2)} <span class="${cls(best.idx[2])}">${pct(best.idx[1])}</span>${best.nq ? ` 나스닥선물 <span class="${cls(best.nq[1])}">${pct(best.nq[1])}</span>` : ""}`
        : pl.dataset.k === "fut"
        ? `<b>${best.t}</b> <em>억원</em> ${WHO.map(([k, n]) => `${n === "외국인" ? "외인" : n} <span class="${cls(best.fut[k][1])}">${sgn(best.fut[k][1])}</span>`).join("  ")}`
        : `<b>${best.t}</b> <em>억원</em> ${WHO.map(([k, n]) => `${n === "외국인" ? "외인" : n} <span class="${cls(best.inv[k][2])}">${sgn(best.inv[k][2])}</span>`).join("  ")}  ${MK[mkt]} <span class="${cls(best.idx[1])}">${pct(best.idx[1])}</span>`;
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
  box.addEventListener("toggle", (e) => { if (e.target.matches?.(".ix-more")) moreOpen = e.target.open; }, true);
  box.addEventListener("click", (e) => {
    const f = e.target.closest("[data-ixf]");
    if (f) { futStk = f.dataset.ixf === "STKF"; render(); return; }
    const b = e.target.closest("[data-ixm]");
    if (!b) return;
    mkt = b.dataset.ixm;
    try { localStorage.setItem("sc:ixMkt", mkt); } catch {}
    render();
  });
  // 12-24: 08:00~09:00엔 화면(data)은 전 거래일인데 kw-flow.json은 오늘 것으로 바뀌어, 어제 순매수가 KRX만으로 되돌아갔음(외국인 +2,179억 → −30억)
  //   → 날짜가 다르면 서버가 그날 처음 올려 둔 전 거래일 파일(kw-flow-prev.json)을 씀. 그 날짜도 안 맞으면 예전처럼 한투 KRX
  const kwFile = (f) => (window.dsMovers ? window.dsMovers(`intraday/${f}.json`).catch(() => null) : Promise.resolve(null));
  const kwPair = async (day, read) => {
    const j = await read("kw-flow");
    if (!j?.date || !day || j.date === day) return j;
    const p = await read("kw-flow-prev");
    return p?.date === day ? p : j;
  };
  window.addEventListener("kis-data", (e) => {
    data = e.detail;
    if (document.body.dataset.tab === "index" || box.hidden) render();
    kwPair(data?.date, kwFile).then((j) => { if (j?.snaps?.length && j.made !== KW?.made) { KW = j; if (document.body.dataset.tab === "index") render(); } });
  });
  window.addEventListener("tab-change", (e) => { if (e.detail === "index") render(); });
  render();
})();
