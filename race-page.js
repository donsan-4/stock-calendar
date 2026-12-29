/* 실시간 주도주 중계(race.html) — 12-19 '실시간주도주-시안'(다시보기 영상)을 실시간 자료로 옮김
 *  자료: 키움 통합(KRX+NXT) 5분/1분 스냅샷 movers-data intraday/latest.json(+kw-tail.json, 1분), 지난 날 intraday/날짜.json
 *        키움이 오늘 자료가 아니면 한투 kis-latest(+kis-tail, 15:31 뒤 kis-after) — 12-18부터 한투도 통합 대금
 *        12-21 사용자 "9시 본장으로 되어 있을 텐데 8시로 바꿔": 08:00~09:00 NXT 프리마켓은 한투 NXT 프리 순위(kis-pre, 키움은 프리 대금 없음)로 경기 시작
 *  규칙(12-19 사용자 확정, 12-22 시작 08:00): 08:00부터 대금 500억↑+고가 8%↑ 입장(그날 유지). 단계(고가, 한 번 오르면 유지) 예선 8 / 본선 10 / 준결승 15 / 결승 20(대금 미달) / 결승 진출 = 12시 전 고가 15% + 대금 1,500억, 주도주 확정 = 결승 진출 뒤 고가 20% + 대금 2,000억(12-19 사용자)
 *  순위: 확정 > 준결승 이상+대금 1,000억 > 나머지(지금 8% 아래면 맨 아래 묶음), 묶음 안에선 누적 대금. 3~5등은 5분 유지돼야 자리 바꿈
 *  상장 첫날 종목(12-22 사용자 "데스틴파워 빼는 게 낫겠다, 아니면 5~6등 끝자락"): 공모가 대비라 가격제한이 달라 순위·단계·기록·테마 돈에서 빼고 경기장 맨 아랫줄에 '신규'로만
 *  화면: 1·2등 대결 카드(일봉 막대) / 지금 돈이 가는 테마 / 경기장 레인(가로 = 등락률 비선형, 꼬리 = 대금) / 경기 기록 / 경기 결과
 *  매수 신호 아님: '확정'은 돈이 몰렸다는 사실 표시, 추천·매수 말투 금지
 */
(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const RAW = "https://raw.githubusercontent.com/donsan-4/stock-calendar/movers-data/";
  const get = (p) => (window.dsMovers ? window.dsMovers(p) : fetch(`${RAW}${p}?t=${Math.floor(Date.now() / 60000)}`, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null))).catch(() => null);
  const kst = () => new Date(Date.now() + 9 * 3600e3);
  const kDay = () => kst().toISOString().slice(0, 10);
  const nowM = () => { const d = kst(); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
  const tm = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
  const fmtT = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(Math.floor(m % 60)).padStart(2, "0");
  const fmtA = (a) => (a >= 10000 ? (a / 10000).toFixed(1) + "조" : Math.round(a).toLocaleString() + "억");
  const sg = (r) => (r >= 0 ? "+" : "") + r.toFixed(1) + "%";
  const dLabel = (d) => { const x = new Date(d + "T00:00:00Z"); return `${x.getUTCMonth() + 1}.${x.getUTCDate()}(${"일월화수목금토"[x.getUTCDay()]})`; };
  const START = 480, END = 1200; // 08:00(NXT 프리) ~ 20:00(NXT 애프터 = 연장전). 프리 자료 없는 지난 날은 09:00부터(D.st)
  const ENTER_A = 500, ENTER_H = 8, OUT_H = 5, CF_A = 1500;
  // 12-24 사용자 "7시 55분쯤엔 새로운 화면으로, 그전엔 어제꺼 리마인드": 거래일 07:55부터 자료가 오기 전까지 오늘 빈 화면(대기)
  //  휴장일: 아는 날은 여기, 빠진 날은 한투 수집기가 08:00쯤 kis-pre.json 에 적는 open:false 로 되돌림. 여기 적힌 날은 자료가 와도 경기로 안 침(12-25)
  const STANDBY = 475;
  const KR_OFF = new Set(["2026-12-25", "2026-12-31", "2027-01-01", "2027-02-08", "2027-02-09", "2027-03-01", "2027-05-05", "2027-05-13", "2027-08-16", "2027-09-14", "2027-09-15", "2027-09-16", "2027-10-04", "2027-10-11", "2027-12-27", "2027-12-31"]);
  const krxDay = (d) => { const w = new Date(d + "T00:00:00Z").getUTCDay(); return w > 0 && w < 6 && !KR_OFF.has(d); };
  const PAL = ["#F5CF6B", "#8FD3B4", "#93BFEA", "#C3A8E8", "#F2B48A", "#EFA3C6", "#C8D96F", "#C9B8A6", "#5DBCC0", "#8798E3", "#D08BD6", "#A8B16A"];
  const STN = ["", "예선", "본선", "준결승", "결승 · 대금 미달", "20%+2,000억 돌파"] // 12-19 사용자 "딱지 달지 말고 보는 사람이 판단" → 판정 말 대신 사실;
  const KN = [[0, 0], [8, .18], [10, .3], [15, .5], [20, .7], [30, 1]];
  // 12-19 사용자 "그날의 주도주, 누가 봐도 강한 놈": 12시 전 고가 15% + 대금 1,500억 = 결승 진출(q),
  //  그 뒤(오전·오후 상관없이) 결승선 고가 20% + 누적 대금 2,000억이면 주도주 확정("그놈들이 2,000억 터져야 인정").
  //  12시 전 결승 진출 못 한 종목은 확정 없음(12-07 한컴위드처럼 오후에 터진 종목은 '12시 지남'). 12-03~18 시뮬 확정 43→16개
  // 12-19 사용자 정리: 입장 500억+8% / 1차 압축 12시 이전 1,500억+15% / 확정 장마감(15:30) 전 2,000억+20%
  const lvOf = (hi, a, m, q) => (q && hi >= 20 && a >= 2000 && m <= 930 ? 5 : q || hi >= 20 ? 4 : hi >= 15 ? 3 : hi >= 10 ? 2 : 1);
  // 12-22 사용자 "5% 미만이면 빼는 게 낫지 않니"(+1.7% 안랩이 대금만으로 2등): 지금 등락률 5% 미만이면 순위에서 빠지고, 8%를 다시 넘어야 돌아옴
  const inRace = (was, r) => r >= ENTER_H || (was && r >= OUT_H);
  // 받은 자료는 화면을 다시 만들어도(앱 탭 이동·날짜 바꿈) 그대로 씀
  const CACHE = { full: null, at: 0, days: null, pre: null, preAt: 0, got: false };
  // 12-19 사용자 "앱 칸에서 바로 볼 수 있게": race.html 과 앱 주도테마 탭(#rcLive) 둘 다 이 화면을 씀 → 화면이 새로 생길 때마다 boot()
  function boot() {
  const TRK = document.getElementById("rcTrk");
  if (!TRK || TRK.dataset.on) return; // 같은 화면에 두 번 붙지 않게
  TRK.dataset.on = "1";
  const EMB = !document.body.classList.contains("race-page"); // 앱 주도테마 탭 안(빨강 바에 날짜 알약·시각)

  // ── 자료 → 종목별 누적 값 표(D) ─────────────────────────────
  // 스냅샷 줄: 키움 [code,name,rate,amt,high_rate] / 한투 [code,name,rate,amt,high,open,low,price] / 등락률 순위 줄 up·up2 [code,name,rate,amt]
  function build(file, date) {
    const names = {}, enter = {}, last = {}, mx = {}, op = {}, mn = {}, snaps = [];
    for (const sn of file.snaps || []) {
      const t = sn.t; if (!t || t < "08:00" || t > "20:00") continue;
      const rows = new Map();
      for (const k of ["s", "up", "up2"]) for (const r of sn[k] || []) if (Array.isArray(r) && r.length >= 4 && !rows.has(r[0])) rows.set(r[0], r);
      for (const [c, r] of rows) {
        const rate = +r[2], amt = +r[3]; if (!isFinite(rate) || !isFinite(amt)) continue;
        const hi = Math.max(r[4] != null ? +r[4] : rate, rate);
        if (!(c in op)) op[c] = r[5] != null ? +r[5] : rate;
        mn[c] = Math.min(mn[c] ?? 99, r[6] != null ? +r[6] : rate, rate);
        if (!enter[c] && amt >= ENTER_A && hi >= ENTER_H) { enter[c] = t; names[c] = r[1]; }
        if (enter[c]) { mx[c] = Math.max(mx[c] ?? -99, hi); last[c] = [rate, amt, mx[c], mn[c]]; }
      }
      const v = {}; for (const c in last) v[c] = last[c].slice();
      snaps.push({ m: tm(t), v });
    }
    // 상장 첫날(등락률이나 고가가 +30% 넘음, 또는 사람이 그날 '신규상장'으로 적은 종목)
    const isNew = new Set(Object.keys(enter).filter((c) => mx[c] > 31 || (window.SECTOR_TODAY || {})[date]?.[names[c]] === "신규상장"));
    const st = snaps.length && snaps[0].m < 540 ? Math.max(START, snaps[0].m) : 540; // 경기 시작 시각(프리 자료 있으면 08:00대)
    // 12-22 사용자 "8시 10분이 아니라 8시에 시작해야지": 프리 자료가 있으면 첫 값부터 바로 기록. 프리 없는 지난 날(09:00 시작)은 예전대로 09:10부터
    const go = st < 540 ? st : st + 10;
    return { date, names, enter, open: op, snaps, st, go, isNew, theme: themeMap(names, isNew, date) };
  }

  // 테마: 그날 레이더 묶음(radar-group) → 사람 표(SECTOR_FIX) → 업종 표(SECTOR_MAP). '양자암호/보안' 같은 건 보안으로
  let GROUP = null;
  const canon = (n) => (/보안|양자/.test(n) ? "보안" : /^(태양광|풍력|신재생)/.test(n) ? "태양광/신재생" : String(n).split("/")[0]);
  function themeMap(names, isNew, day) {
    const byName = {};
    for (const g of GROUP?.groups || []) for (const n of g.stocks || []) if (!byName[n]) byName[n] = canon(g.name);
    const fix = window.SECTOR_FIX || {}, map = window.SECTOR_MAP || {};
    const out = {};
    for (const c in names) {
      const n = names[c];
      const td = (window.SECTOR_TODAY || {})[day || ""]?.[n];
      let t = (td && canon(td)) || byName[n] || (fix[n] && canon(fix[n])) || "";
      if (!t) for (const k in map) if ((map[k] || []).includes(n)) { t = canon(k); break; }
      if (!t && isNew.has(c)) t = "신규상장";
      out[c] = t;
    }
    return out;
  }

  // ── 경기 진행(시뮬레이션) ─────────────────────────────
  let D = null, S = [], TC = {};
  function val(c, m) {
    if (!S.length) return null;
    let lo = 0, hi = S.length - 1;
    if (m <= S[0].m) lo = 0; else { while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (S[mid].m <= m) lo = mid; else hi = mid - 1; } }
    const a = S[lo], b = S[Math.min(lo + 1, S.length - 1)];
    const va = a.v[c]; if (!va) return null;
    const vb = b.v[c] || va;
    const f = b.m > a.m ? Math.min(1, Math.max(0, (m - a.m) / (b.m - a.m))) : 0;
    return [va[0] + (vb[0] - va[0]) * f, va[1] + (vb[1] - va[1]) * f, va[2], va[3]];
  }
  const TH = (c) => (D?.theme || {})[c] || "";
  const tcol = (c) => TC[TH(c) || "개별"] || "#c4c7cc";
  function colors() {
    const g = {}, lastS = S[S.length - 1]; if (!lastS) return {};
    for (const c in D.enter) { const v = lastS.v[c]; const t = TH(c); if (v && t && !D.isNew.has(c)) g[t] = (g[t] || 0) + v[1]; }
    const o = {}; Object.entries(g).sort((a, b) => b[1] - a[1]).forEach(([t], i) => (o[t] = PAL[i] || "#c4c7cc")); o["개별"] = "#c4c7cc";
    return o;
  }

  let SIM = null;
  function simReset() { SIM = { st: {}, events: [], lastTop: [], rest: null, cand: null, m: (D?.st ?? 540) - 1, live: [], order: [], fresh: null, otDone: false }; }
  // m 시각까지 진행(분 단위 판단 + 마지막에 소수 시각)
  function advance(mEnd) {
    if (!SIM || mEnd < SIM.m) simReset();
    let m = Math.floor(SIM.m) + 1;
    for (; m <= Math.floor(mEnd); m++) tick(m);
    if (mEnd !== Math.floor(mEnd)) tick(mEnd, true);
    SIM.m = mEnd;
  }
  function tick(m, frac) {
    const st = SIM.st, ev = SIM.events;
    if (m > 930 && !SIM.otDone && !frac) { SIM.otDone = true; ev.push({ m: 930, t: "<b>정규장 마감</b> · 연장전(NXT) 시작" }); }
    let live = [], fresh = null; // fresh: 상장 첫날 종목(여럿이면 대금 1위 하나)
    for (const c in D.enter) {
      if (tm(D.enter[c]) > m) continue; const v = val(c, m); if (!v) continue;
      const x = { c, r: v[0], a: v[1], hi: v[2] };
      if (!D.isNew.has(c)) live.push(x); else if (!fresh || x.a > fresh.a) fresh = x;
    }
    for (const x of live) {
      const s = st[x.c] || (st[x.c] = { max: 0, in: true });
      if (!frac) s.in = inRace(s.in, x.r);
      if (!s.q && m < 720 && x.hi >= 15 && x.a >= CF_A) s.q = 1;
      const lv = lvOf(x.hi, x.a, m, s.q);
      if (lv > s.max) {
        s.max = lv; if (lv === 5) s.cm = m;
        if (m >= D.go) {
          // 12-19 사용자: "한국정보통신 15.4% 1,500억" 식으로, 대금은 회색
          const n = `<b>${esc(D.names[x.c])}</b> <em>${sg(x.hi)}</em> <span class="am">${fmtA(x.a)}</span>`;
          if (lv === 5) ev.push({ m, k: "cf", c: x.c, t: `${n} <span class="tg on">20%+2,000억 돌파</span>`, s: `<em>${sg(x.hi)}</em> ${fmtA(x.a)}` });
          else if (lv === 4) ev.push({ m, t: `${n} <span class="tg">${s.q ? "1차 압축 통과" : "20% 돌파 · " + (m < 720 ? "대금 미달" : "12시 지남")}</span>` });
          else if (lv === 3) ev.push({ m, t: `${n} <span class="tg">준결승</span>` });
        }
      }
    }
    live = live.filter((x) => st[x.c].in);
    // 12-22 사용자 "좀 헷갈리네, 심플하게 못하니": 고가 15%+대금 1,500억 넘은 종목 먼저, 그다음 8% 이상 중 대금 순(20%+2,000억은 배지로만)
    // 12-22 사용자 "에피스가 3등이어야 되는 거 아니냐": 지금 8% 아래(5~8%)면 대금이 커도 8% 이상 종목 뒤로
    const tier = (x) => { const l = st[x.c].max; if (x.r < ENTER_H) return 0; return l >= 3 && x.a >= CF_A ? 2 : 1; };
    live.sort((p, q) => tier(q) - tier(p) || q.a - p.a);
    const top = live.slice(0, 2).map((x) => x.c);
    if (m >= D.go && SIM.lastTop.length && !frac) {
      if (top[0] && top[0] !== SIM.lastTop[0]) ev.push({ m, k: "flip", c: top[0], t: `<b>${esc(D.names[top[0]])}</b> <em>${sg(live[0].r)}</em> <span class="am">${fmtA(live[0].a)}</span> <span class="tg on">1등 역전</span>`, s: `<em>${sg(live[0].r)}</em> · ${fmtA(live[0].a)}` });
      else if (top[1] && top[1] !== SIM.lastTop[1]) ev.push({ m, t: `<b>${esc(D.names[top[1]])}</b> <em>${sg(live[1].r)}</em> <span class="am">${fmtA(live[1].a)}</span> <span class="tg">2등 올라옴</span>` });
    }
    if (m >= D.go && !frac) SIM.lastTop = top;
    // 3~5등은 같은 순서가 5분 유지돼야 바꿈(12-19 "정신없어 보임")
    const des = live.slice(0, 5).map((x) => x.c), top2 = des.slice(0, 2), rest0 = des.slice(2);
    if (!SIM.rest || SIM.rest.some((c) => top2.includes(c)) || rest0.some((c) => SIM.top2?.includes(c)) || (SIM.rest.length < rest0.length && !SIM.cand)) SIM.rest = rest0;
    SIM.top2 = top2; // 1·2등에서 밀린 종목은 5분 안 기다리고 바로 3~5등에(12-22 14:23 에피스가 5분 동안 사라져 보이던 것)
    const k = rest0.join();
    if (k !== SIM.rest.join()) { if (SIM.cand && SIM.cand.k === k) { if (m - SIM.cand.t >= 5) { SIM.rest = rest0; SIM.cand = null; } } else SIM.cand = { k, t: m }; } else SIM.cand = null;
    const ord = [...top2, ...SIM.rest.filter((c) => !top2.includes(c) && live.some((x) => x.c === c))];
    for (const c of rest0) if (ord.length < 5 && !ord.includes(c)) ord.push(c);
    SIM.live = live; SIM.order = ord; SIM.fresh = fresh;
  }

  // ── 화면 ─────────────────────────────
  const trk = $("rcTrk");
  let W = 0, lanes = {};
  function X(r) { r = Math.max(0, Math.min(30, r)); for (let i = 1; i < KN.length; i++) { const [a, pa] = KN[i - 1], [b, pb] = KN[i]; if (r <= b) return (pa + ((r - a) / (b - a)) * (pb - pa)) * W; } return W; }
  function drawLines() {
    W = trk.clientWidth || 0; // 숨은 채면 0 → 보이는 순간 refit 이 다시 그림
    trk.classList.toggle("narrow", W < 420);
    trk.querySelectorAll(".zone,.vl,.vlab").forEach((e) => e.remove());
    [[8, 10, "rgba(127,127,127,.04)"], [10, 15, "rgba(127,127,127,.07)"], [15, 20, "rgba(127,127,127,.10)"], [20, 30, "rgba(127,127,127,.14)"]].forEach(([a, b, c]) => {
      const z = document.createElement("div"); z.className = "zone"; z.style.left = X(a) + "px"; z.style.width = X(b) - X(a) + "px"; z.style.background = c; trk.prepend(z);
    });
    [[8, "예선 8%"], [10, "본선 10%"], [15, "준결승 15%"], [20, "결승 20%"], [30, "상한가"]].forEach(([p, l]) => {
      const x = X(p);
      const v = document.createElement("div"); v.className = "vl" + (p === 20 ? " fin" : ""); v.style.left = x + "px"; trk.prepend(v);
      const t = document.createElement("div"); t.className = "vlab" + (p === 20 ? " fin" : "") + (W < 420 && (p === 10 || p === 20) ? " lo" : ""); t.style.left = Math.min(Math.max(x, 18), W - 18) + "px"; t.textContent = l; trk.prepend(t);
    });
  }
  // 12-19 사용자 "대기보다 대금 미달·등락률 미달": 대금은 채웠는데 20%를 못 넘으면 '등락률 미달'
  function badge(c, a, m) { const lv = SIM.st[c]?.max || 1; const s = SIM.st[c] || {}; const hi = val(c, m)?.[2] ?? 0; const t = lv === 4 ? (s.q ? (m > 930 ? "결승 · 장마감" : hi < 20 ? "결승 · 등락률 미달" : "결승 · 대금 미달") : m < 720 ? "결승 · 대금 미달" : "결승 · 12시 지남") : STN[lv]; return `<span class="badge s${Math.max(1, lv - 1)}">${t}</span>`; }
  // 일봉 막대(레이더 카드식): 가운데 점선 = 전일 종가, 몸통 = 시가→지금, 검은 세로선 = 고가, ±30%
  function dayBar(c, m) {
    const v = val(c, m); if (!v) return "";
    const o = D.open[c] ?? v[0], hi = Math.max(v[2], v[0]), lo = Math.min(v[3] ?? v[0], v[0], o);
    const P = (r) => (((Math.max(-30, Math.min(30, r)) + 30) / 60) * 100);
    const k = v[0] >= o ? "#d0313b" : "#2563eb";
    return `<div class="dbar"><i class="mid"></i><i class="wk" style="left:${P(lo)}%;width:${P(hi) - P(lo)}%"></i><i class="bd" style="left:${P(Math.min(o, v[0]))}%;width:${Math.max(0.8, Math.abs(P(v[0]) - P(o)))}%;background:${k}"></i><i class="hm" style="left:${P(hi)}%"></i></div><div class="spk">일봉 · 시가 ${sg(o)} · 고가 ${sg(hi)}</div>`;
  }
  const side = (x, i, m) => x
    ? `${EMB ? '<div class="nmr">' : ""}<div class="rk">${i}등${TH(x.c) ? ` · <i style="background:${tcol(x.c)}"></i> ${esc(TH(x.c))}` : ""}</div>${EMB ? `${dayBar(x.c, m)}</div>` : ""}<div class="nm">${esc(D.names[x.c])}</div><div><span class="rate${x.r < 0 ? " dn" : ""}">${sg(x.r)}</span> <span class="amt">${fmtA(x.a)}</span></div>${badge(x.c, x.a, m)}${EMB ? "" : dayBar(x.c, m)}`
    : `<div class="rk">${i}등</div><div class="nm wait">대기 중</div>`;

  let playing = false, showAllLog = false;
  function render(m, opt = {}) {
    if (!D || !trk.isConnected) return;
    advance(m);
    const live = SIM.live, st = SIM.st;
    $("rcClk").textContent = fmtT(D.wait ? Math.min(nowM(), START) : Math.min(m, END));
    const isToday = D.date === kDay();
    const onAir = isToday && !opt.rewind && nowM() >= START && nowM() <= END + 2;
    $("rcDay").innerHTML = `<span class="live${onAir || playing ? "" : " off"}"></span>${m > 930 ? (EMB ? "NXT " : "연장전 · NXT ") : m < 540 ? "NXT 프리 " : ""}${EMB ? "" : dLabel(D.date)}${playing && !EMB ? " 다시보기" : ""}`;
    // 1·2등
    $("rcA").innerHTML = side(live[0], 1, m); $("rcB").innerHTML = side(live[1], 2, m);
    // 12-19 사용자 "돈싸움 꼭 필요하냐" → 뺌(카드에 대금이 이미 있음)
    // 지금 돈이 가는 테마(+8% 이상 종목 대금, 상위 3)
    {
      const g = {}; const up = live.filter((x) => x.r >= ENTER_H); up.forEach((x) => { const t = TH(x.c) || "개별"; g[t] = (g[t] || 0) + x.a; });
      const ar = Object.entries(g).sort((a, b) => b[1] - a[1]).slice(0, 3), t2 = up.reduce((s, x) => s + x.a, 0) || 1;
      $("rcThb").innerHTML = ar.length
        ? `<div class="tbar">${ar.map((a) => `<i style="width:${(a[1] / t2) * 100}%;background:${TC[a[0]] || "#c4c7cc"}"></i>`).join("")}</div><div class="tlab">${ar.map((a) => `<span><b style="color:${TC[a[0]] || "#c4c7cc"}">■</b> ${esc(a[0])} ${Math.round((a[1] / t2) * 100)}%</span>`).join("")}</div>`
        : `<div class="tbar"></div><div class="tlab" style="color:var(--muted)">아직 ${live.length ? "+8%" : "500억 + 8%"} 넘은 종목 없음</div>`;
    }
    // 경기장
    const byc = {}; live.forEach((x) => (byc[x.c] = x));
    const show = SIM.order.map((c) => byc[c]).filter(Boolean);
    trk.classList.toggle("has-new", !!SIM.fresh); // 상장 첫날 종목 줄(맨 아래 6번째)만큼 경기장을 늘림
    if (SIM.fresh) show[5] = SIM.fresh;
    const seen = new Set(show.filter(Boolean).map((x) => x.c));
    const smooth = playing;
    show.forEach((x, i) => {
      let L = lanes[x.c]; const ty = i * (EMB ? 44 : 62) + 26; // 앱 칸은 줄 간격 좁게(12-19 사용자 "5등까지 한 화면에")
      if (!L) { L = lanes[x.c] = { y: ty, el: document.createElement("div") }; L.el.className = "lane"; L.el.innerHTML = '<div class="lrk"></div><div class="tail"></div><div class="dot"></div><div class="pill"></div>'; trk.appendChild(L.el); }
      L.y = smooth ? L.y + (ty - L.y) * 0.2 : ty; L.el.style.top = L.y + "px"; L.el.style.opacity = 1; L.el.classList.toggle("new", D.isNew.has(x.c));
      L.el.querySelector(".lrk").textContent = D.isNew.has(x.c) ? "신규" : String(i + 1).padStart(2, "0");
      const nw = D.isNew.has(x.c), xr = nw ? 0 : Math.max(6, X(x.r)), cf = st[x.c]?.max === 5, tc = tcol(x.c);
      const tl = L.el.querySelector(".tail"); tl.style.width = xr + "px"; tl.style.height = Math.max(4, Math.min(EMB ? 16 : 26, Math.sqrt(x.a) / (EMB ? 6 : 4.2))) + "px"; tl.style.background = `linear-gradient(90deg,${tc}00,${tc}cc)`;
      const b10 = val(x.c, m - 10), sur = !nw && !!(b10 && x.r - b10[0] >= 4); // 상장 첫날은 상한가·급상승 표시 X(가격 제한 다름)
      const p = L.el.querySelector(".pill");
      p.className = "pill" + (cf ? " cf" : "") + (sur ? " sur" : "") + (TOAST && TOAST.c === x.c ? " hl" : "");
      p.innerHTML = `${x.r >= 29.5 && !nw ? '<span class="up">상</span>' : ""}${esc(D.names[x.c])}<em${x.r < 0 ? ' class="dn"' : ""}>${sg(x.r)}</em><span class="a">${fmtA(x.a)}</span>${sur ? '<span class="sg">급상승</span>' : ""}`;
      const d = L.el.querySelector(".dot"); d.style.left = xr + "px"; d.className = "dot" + (cf ? " cf" : "") + (sur ? " sur" : ""); d.style.background = tc;
      const pw = p.offsetWidth;
      // 12-19 사용자 "옆에 붙어 왼쪽 오른쪽 옮겨 다니는 것보다 아래가 낫다" → 앱 칸도 점 바로 아래 가운데(줄 44px)
      p.style.left = Math.max(-4, Math.min(W - pw + 4, xr - pw / 2)) + "px";
    });
    for (const c in lanes) if (!seen.has(c)) lanes[c].el.style.opacity = 0;
    // 한 줄 알림(확정·1등 역전): 실시간은 10분, 다시보기는 12분(경기 시각) 동안
    const key = [...SIM.events].reverse().find((e) => e.k && m - e.m <= (playing ? 12 : 10));
    TOAST = key || null;
    const tE = $("rcToast");
    if (key) { tE.innerHTML = `<span class="k">${key.k === "cf" ? "20%+2,000억 돌파" : "1등 역전"}</span><span class="n">${esc(D.names[key.c])}</span><span class="s">${key.s || ""}</span>`; fitToast(tE); tE.classList.add("on"); }
    else tE.classList.remove("on");
    // 경기 기록
    const evs = SIM.events.slice().reverse(), n = showAllLog ? evs.length : 4;
    $("rcLog").innerHTML = (evs.slice(0, n).map((e) => `<div class="ev"><span class="tm">${fmtT(e.m)}</span>${e.t}</div>`).join("") || `<div class="ev" style="color:var(--muted)">${fmtT(D.st < 540 ? START : D.go)} 시작</div>`)
      + (evs.length > 4 && !playing ? `<button type="button" class="more" id="rcMore">${showAllLog ? "접기" : `전체 ${evs.length}개 보기`}</button>` : "");
    // 경기 결과: 지난 날짜거나 20:00 지난 오늘, 다시보기는 끝에 도착했을 때
    const lastM = S.length ? S[S.length - 1].m : START;
    const done = !playing && m >= lastM && (!isToday || nowM() > END);
    const end = $("rcEnd"); end.hidden = !done;
    if (done) end.innerHTML = result(live, m);
    if (!opt.keepSlider) { $("rcAt").value = Math.round(m); }
    $("rcAtT").textContent = fmtT(Math.min(m, END));
  }
  let TOAST = null;
  // 12-22 사용자 캡처: 알림 끝 대금이 잘림 → 종목명이 길거나 폰이 좁으면 글씨를 줄여 한 줄에 다 보이게
  function fitToast(el) {
    el.style.fontSize = "";
    for (let f = parseFloat(getComputedStyle(el).fontSize) - 0.5; el.scrollWidth > el.clientWidth && f >= 8; f -= 0.5) el.style.fontSize = f + "px";
  }
  const eunNeun = (w) => { const c = String(w || "").trim().charCodeAt(String(w || "").trim().length - 1) - 0xac00; return c >= 0 && c < 11172 ? (c % 28 ? "은" : "는") : "은(는)"; };
  function result(live) {
    const st = SIM.st;
    const conf = Object.keys(st).filter((c) => st[c].max === 5).sort((a, b) => st[a].cm - st[b].cm);
    const g = {}; live.filter((x) => x.r >= ENTER_H).forEach((x) => { const t = TH(x.c) || "개별"; g[t] = (g[t] || 0) + x.a; });
    const ar = Object.entries(g).sort((a, b) => b[1] - a[1]).slice(0, 4), tot = ar.reduce((s, a) => s + a[1], 0) || 1;
    const nn = [...D.isNew].map((c) => esc(D.names[c]));
    return `<h4>${dLabel(D.date)} 마감 (NXT 20:00 포함)</h4><div class="h">오늘의 순위 결과</div>`
      + live.slice(0, 3).map((x, i) => `<div class="row" style="border-left:5px solid ${tcol(x.c)}"><div><div class="rk">${i + 1}등${TH(x.c) ? " · " + esc(TH(x.c)) : ""}</div><div class="n">${x.r >= 29.5 ? '<span class="up">상</span>' : ""}${esc(D.names[x.c])}</div><div style="margin-top:4px">${badge(x.c, x.a, SIM.m)}</div></div><div class="m"><em${x.r < 0 ? ' class="dn"' : ""}>${sg(x.r)}</em><br>${fmtA(x.a)}</div></div>`).join("")
      + (ar.length ? `<div class="tm">오늘 돈이 간 테마</div><div class="tb">${ar.map((a) => `<i style="width:${(a[1] / tot) * 100}%;background:${TC[a[0]] || "#c4c7cc"}"></i>`).join("")}</div><div class="tl">${ar.map((a) => `<span style="color:${TC[a[0]] || "#c4c7cc"}">■</span> <b>${esc(a[0])}</b> ${fmtA(a[1])}`).join("&nbsp;&nbsp;")}</div>` : "")
      + `<div class="note">20%+2,000억 돌파 순서: ${conf.map((c) => esc(D.names[c]) + " " + fmtT(st[c].cm)).join(", ") || "없음"}${nn.length ? "<br>" + nn.join(", ") + eunNeun(D.names[[...D.isNew].pop()]) + " 상장 첫날이라 순위에서 뺌" : ""}</div>`;
  }

  // ── 자료 받기 ─────────────────────────────
  const lastT = (f) => f?.snaps?.at(-1)?.t || "";
  function merge(f, t) {
    if (!f || !t?.snaps?.length || t.date !== f.date || lastT(t) <= lastT(f)) return f;
    const mp = new Map(f.snaps.map((x) => [x.t, x])); for (const x of t.snaps) mp.set(x.t, x);
    return { ...f, snaps: [...mp.values()].sort((a, b) => (a.t < b.t ? -1 : 1)) };
  }
  // 08:00~09:00 NXT 프리(한투 NXT 프리 순위, 키움은 프리 대금 없음) — 정규장 첫 스냅샷 전 시각만 앞에 붙임
  async function withPre(f, d) {
    if (!CACHE.pre || CACHE.pre.date !== d || (nowM() < 545 && Date.now() - CACHE.preAt > 50000)) { const p = await get("intraday/kis-pre.json"); if (p) CACHE.got = true; if (p?.date === d) { CACHE.pre = p; CACHE.preAt = Date.now(); } }
    const pre = CACHE.pre?.date === d ? CACHE.pre.snaps || [] : [];
    if (!pre.length) return f;
    const first = f?.snaps?.find((x) => x.t >= "09:00")?.t || "99:99";
    return { ...(f || { date: d }), date: d, snaps: [...pre.filter((x) => x.t < "09:00" && x.t < first), ...(f?.snaps || []).filter((x) => x.t >= "09:00")] };
  }
  async function loadToday() {
    const d = kDay();
    const f = await loadToday0(d);
    return f || withPre(null, d).then((x) => (x?.snaps?.length ? x : null));
  }
  async function loadToday0(d) {
    // 키움 통합: 15분마다 전체, 그 사이엔 최근 3분(kw-tail)만 이어 붙임
    if (!CACHE.full || CACHE.full.date !== d || Date.now() - CACHE.at > 15 * 60000) { const f = await get("intraday/latest.json"); if (f) CACHE.got = true; if (f?.date === d) { CACHE.full = f; CACHE.at = Date.now(); } }
    if (CACHE.full?.date === d) { CACHE.full = merge(CACHE.full, await get("intraday/kw-tail.json")); return withPre(CACHE.full, d); }
    // 키움이 비면 한투(통합)
    let k = await get("intraday/kis-latest.json");
    if (k?.date !== d) return null;
    k = merge(k, await get("intraday/kis-tail.json"));
    if (nowM() >= 931) { const a = await get("intraday/kis-after.json"); if (a?.date === d) { const lt = lastT(k); k = { ...k, snaps: [...k.snaps, ...a.snaps.filter((x) => x.t > lt && x.s?.length)] }; } }
    return withPre(k, d);
  }
  const isOpenDay = (d) => krxDay(d) && !(CACHE.pre?.date === d && CACHE.pre.open === false);
  // 오늘 자료가 아직 없을 때 빈 화면을 띄울 때인지. 중계가 끊겨 아무것도 못 받은 때(got 없음)는 '다시 받는 중' 안내로
  const standby = (d) => d === kDay() && isOpenDay(d) && CACHE.got && nowM() >= STANDBY && nowM() <= END;
  async function loadDay(d) {
    if (KR_OFF.has(d)) return false; // 12-25: 휴장일에도 수집이 돌아 직전 거래일 값이 오늘 날짜로 쌓임 → 경기로 안 침(지난 경기를 보여 줌)
    const f = d === kDay() ? await loadToday() : (CACHE[d] ||= (await get(`intraday/${d}.json`)) || (await get(`intraday/kis-${d}.json`)));
    if (!f || f.date !== d) {
      if (!standby(d) || (D?.date === d && !D.wait)) return false; // 이미 오늘 경기를 보여 주던 중이면 그대로 둠
      GROUP = null; D = build({ snaps: [{ t: "08:00" }] }, d); D.wait = true; S = D.snaps; TC = colors();
      return true;
    }
    GROUP = await get(`intraday/radar-group-${d}.json`);
    D = build(f, d); S = D.snaps; TC = colors();
    // 12-22 사용자 "시작함과 동시에 경기결과는 안 보이게": 오늘은 입장 종목이 아직 없어도 자료가 오면 바로 오늘 화면(1·2등 '대기 중')
    return S.length > 0 && (d === kDay() || Object.keys(D.enter).length > 0);
  }
  async function dates() {
    if (CACHE.days) return CACHE.days.slice();
    const out = new Set([kDay()]);
    try {
      for (const name of await (window.dsList ? window.dsList("intraday") : fetch("https://api.github.com/repos/donsan-4/stock-calendar/contents/intraday?ref=movers-data").then((r) => (r.ok ? r.json() : [])).then((a) => a.map((x) => x.name)))) { const mm = name.match(/^(\d{4}-\d{2}-\d{2})\.json$/); if (mm && !KR_OFF.has(mm[1])) out.add(mm[1]); }
    } catch {}
    // 목록 API 한도(IP당 시간 60번)에 걸리면 최근 평일 15일로(없는 날은 열 때 '자료 없음')
    const guess = out.size < 2; // 목록을 못 받았으면 어림한 날짜는 기억하지 않음(다음에 다시 물음)
    if (guess) for (let i = 1, n = 0; n < 15 && i < 30; i++) { const x = new Date(Date.now() + 9 * 3600e3 - i * 864e5); const w = x.getUTCDay(); if (w && w < 6) { out.add(x.toISOString().slice(0, 10)); n++; } }
    const l = [...out].sort().reverse(); if (!guess) CACHE.days = l;
    return l.slice();
  }

  // ── 조작: 날짜·되감기·다시보기 ─────────────────────────────
  let DAYS = [], cur = null, follow = true, liveDay = false; // liveDay: '오늘'을 열었음(경기 전이라 지난 경기를 대신 띄운 때 포함)
  const sel = $("rcDate"), at = $("rcAt");
  function resetLanes() { for (const c in lanes) lanes[c].el.remove(); lanes = {}; SIM = null; }
  function waitNote() {
    if (!D?.wait) return;
    $("rcEmpty").hidden = false;
    $("rcEmpty").textContent = nowM() < START ? "오늘 순위는 08:00(NXT 프리)부터 나와요." : "오늘 시세를 기다리는 중이에요. 들어오면 바로 보여 드려요.";
  }
  async function open(d, keepM) {
    stop(); liveDay = d === kDay();
    const ok = await loadDay(d);
    // 12-21 smoke "Cannot set properties of null": 자료 받는 사이 앱이 탭을 다시 그려 이 칸이 빠지면(새 칸은 새 boot가 맡음) 여기서 멈춤
    if (!trk.isConnected) return;
    $("rcEmpty").hidden = ok;
    const bare = (on) => trk.closest(".rc-wrap")?.classList.toggle("rc-none", on); // 보여 줄 자료가 하나도 없으면 빈 칸(VS·막대·경기장)을 숨김(12-22)
    bare(false);
    if (!ok) {
      // 오늘 07:55 전·휴장: 마지막 경기 결과를 보여 줌
      if (d === kDay()) { let p = null; for (const x of DAYS.filter((y) => y < d).slice(0, 5)) if (await loadDay(x)) { p = x; break; } if (!trk.isConnected) return; if (p) { cur = p; sel.value = p; $("rcEmpty").hidden = false; $("rcEmpty").textContent = isOpenDay(d) ? "오늘 순위는 08:00(NXT 프리)부터 나와요. 아래는 지난 거래일 순위예요." : "오늘은 장이 쉬는 날이에요. 아래는 지난 거래일 순위예요."; } else { cur = null; bare(true); $("rcEmpty").textContent = "시세를 다시 받는 중이에요. 이어지면 바로 보여 드려요."; return; } }
      else { bare(true); $("rcEmpty").textContent = "이 날은 자료가 없어요."; return; }
    } else { cur = d; waitNote(); }
    resetLanes(); drawLines();
    const lastM = S[S.length - 1].m;
    at.min = D.st; at.max = Math.max(lastM, D.st + 1); ticks();
    follow = true;
    render(keepM != null ? Math.min(keepM, lastM) : lastM);
  }
  // 12-19 사용자: 시간 막대 눈금 9:30(주도주 거의 확정)·12:00(오전장 마감)·14:40(종베 검토)·15:20(장 마감)·18:00·19:00(종베러 NXT)
  const TKS = ["09:30", "12:00", "14:40", "15:20", "18:00", "19:00"];
  function ticks() {
    const box = $("rcTk"); if (!box) return;
    const lo = +at.min, hi = +at.max, w = at.clientWidth || 300, TH = 16;
    let prev = -99, row = 0;
    box.innerHTML = TKS.map((t) => {
      const m = tm(t); if (m <= lo || m >= hi) return "";
      const fx = (m - lo) / (hi - lo), px = TH / 2 + fx * (w - TH);
      row = px - prev < 34 && row === 0 ? 1 : 0; prev = px;
      return `<button type="button" data-m="${m}" class="${row ? "lo" : ""}" style="left:${px.toFixed(1)}px">${t.replace(/^0/, "")}</button>`;
    }).join("");
  }
  $("rcTk")?.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-m]"); if (!b) return;
    at.value = b.dataset.m; at.dispatchEvent(new Event("input"));
  });
  sel.addEventListener("change", () => open(sel.value));
  at.addEventListener("input", () => {
    if (!D) return; stop();
    const v = +at.value, lastM = S[S.length - 1].m;
    follow = v >= lastM;
    render(v, { keepSlider: true, rewind: !follow });
  });
  // 다시보기: 09:00부터 끝까지 약 40초. 정규장은 천천히, 연장전은 빠르게, 확정·1등 역전에서 1.2초 멈춤
  let raf = 0, pm = 0, pause = 0, prevT = 0, seenEv = 0;
  function stop() { if (!playing) return; playing = false; cancelAnimationFrame(raf); document.querySelector(".rc-wrap").classList.remove("playing"); $("rcPlay").textContent = "▶ 다시보기"; }
  function frame(ts) {
    if (!playing || !trk.isConnected) return;
    const dt = Math.min(0.1, (ts - (prevT || ts)) / 1000); prevT = ts;
    const lastM = S[S.length - 1].m;
    if (pause > 0) pause -= dt; else pm += dt * (pm > 930 ? 40 : 15);
    if (pm >= lastM) { pm = lastM; stop(); render(pm); follow = true; refresh(); return; } // 끝까지 봤으면 다시 실시간으로(12-22 12:40에 굳어 있던 것)
    render(pm);
    const n = SIM.events.length;
    if (SIM.events.slice(seenEv).some((e) => e.k)) pause = 1.2;
    seenEv = n;
    raf = requestAnimationFrame(frame);
  }
  $("rcPlay").addEventListener("click", () => {
    if (!D) return;
    if (playing) { stop(); return; }
    resetLanes(); drawLines();
    playing = true; follow = false; pm = D.st; pause = 0.6; prevT = 0; seenEv = 0; showAllLog = false;
    document.querySelector(".rc-wrap").classList.add("playing"); $("rcPlay").textContent = "■ 멈춤";
    raf = requestAnimationFrame(frame);
  });
  document.addEventListener("click", (e) => { if (!trk.isConnected) return; if (e.target.id === "rcMore") { showAllLog = !showAllLog; render(SIM.m, { rewind: !follow }); } });
  // 폭이 바뀌면(창 크기·앱 탭이 숨었다 보일 때) 선·이름표 다시 맞춤 — 숨은 채 그려지면 폭 0이라 이름표가 칸 밖으로 나감
  const refit = () => { if (!D || !trk.isConnected) return; ticks(); const w = trk.clientWidth; if (w && Math.abs(w - W) > 2) { drawLines(); if (!playing) render(SIM.m, { rewind: !follow }); } };
  window.addEventListener("resize", refit);
  if (window.ResizeObserver) new ResizeObserver(refit).observe(trk);
  if (document.body.classList.contains("race-page")) $("themeBtn")?.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("sc:theme", JSON.stringify(next)); } catch {}
  });

  // 실시간: 1분마다(자료 올라오는 :32초 뒤) 새로 받아 끝으로 따라감. 되감기·다시보기·지난 날짜 보는 중엔 그대로
  async function refresh() {
    if (!trk.isConnected) { clearInterval(tmr); return; }
    if (document.hidden || playing || !follow) return;
    const m = nowM(); if (m < START - 10 || m > END + 5) return;
    // 12-21 "실시간 주도주 왜 안 돌아": 경기 전(또는 전날) 열어 둔 화면은 지난 경기에 멈춰 있었음
    //  → 오늘 경기 자료가 생기면 오늘로 넘어감. 사용자가 지난 날짜를 직접 고른 때는 그대로
    if (liveDay && cur !== kDay()) {
      const d = kDay();
      if (!DAYS.includes(d)) { DAYS.unshift(d); sel.insertAdjacentHTML("afterbegin", `<option value="${d}">${dLabel(d)}${EMB ? "" : " 오늘"}</option>`); }
      if (await loadDay(d)) { sel.value = d; await open(d); }
      else if (!cur) await open(d); // 아무것도 못 받았던 화면: 지난 경기라도 다시 시도
      else await loadDay(cur); // 아직 경기 전이면 보던 지난 경기 자료로 되돌림
      return;
    }
    if (cur !== kDay()) return;
    if (D?.wait) { // 대기 화면: 첫 자료가 오면 처음부터 다시 그리고(08:00 기록 빠지지 않게), 휴장으로 밝혀지면 지난 경기로
      if (!(await loadDay(cur)) || !D.wait) await open(cur); else { waitNote(); render(S[S.length - 1].m); }
      return;
    }
    if (await loadDay(cur)) { TC = colors(); const lastM = S[S.length - 1].m; at.min = D.st; at.max = Math.max(lastM, D.st + 1); ticks(); render(lastM); }
  }
  const tmr = setInterval(refresh, 60000);
  window.addEventListener("ds-back", refresh); // 끊겼던 중계가 다시 이어지면 바로(relay.js)
  document.addEventListener("visibilitychange", refresh); // 폰을 켜거나 다른 앱에서 돌아오면 바로(숨을 때는 refresh가 알아서 안 받음, 12-22)

  (async () => {
    DAYS = await dates();
    if (!trk.isConnected) return;
    sel.innerHTML = DAYS.map((d) => `<option value="${d}">${dLabel(d)}${d === kDay() && !EMB ? " 오늘" : ""}</option>`).join("");
    const q = EMB ? null : new URLSearchParams(location.search).get("d");
    if (q && /^\d{4}-\d{2}-\d{2}$/.test(q) && !DAYS.includes(q)) { DAYS.push(q); DAYS.sort().reverse(); sel.innerHTML += `<option value="${q}">${dLabel(q)}</option>`; }
    const d = q && DAYS.includes(q) ? q : DAYS[0];
    sel.value = d;
    await open(d);
    if (document.body.classList.contains("race-page") && new URLSearchParams(location.search).has("play")) $("rcPlay").click();
  })();
  }
  window.raceBoot = boot;
  if (document.body.classList.contains("race-page")) boot(); // 앱 칸은 race-live.js 가 부름
})();
