/* 주도테마 탭 '실시간 주도주 BETA' 칸(12-19 사용자 "오픈되게 해서 넣자") — 실시간 주도테마 바로 밑
 *  1·2등 대결 카드 + 돈싸움 막대 + 3~5등 한 줄씩, 누르면 전체 중계(race.html: 경기장·기록·되감기·다시보기)
 *  자료: 키움 통합(KRX+NXT) kw-tail.json(최근 3분) — 없거나 지난 자료면 한투 kis-tail(12-18부터 통합)
 *  규칙은 race-page.js 와 같음: 대금 500억+·고가 8%+ 입장 / 확정 = 고가 20% + 1,500억
 *   단계는 고가·누적 대금 기준이라 마지막 스냅샷만으로 그날 단계가 정해짐(한 번 오르면 유지되는 것과 같음)
 *  12-19 사용자: 실시간 주도테마·실시간 주도주는 무료 베타, 추후 유료 전환 예정을 미리 알림
 */
(() => {
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const RAW = "https://raw.githubusercontent.com/donsan-4/stock-calendar/movers-data/";
  const get = (p) => (window.dsMovers ? window.dsMovers(p) : fetch(`${RAW}${p}?t=${Math.floor(Date.now() / 60000)}`, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null))).catch(() => null);
  const kst = () => new Date(Date.now() + 9 * 3600e3);
  const kDay = () => kst().toISOString().slice(0, 10);
  const fmtA = (a) => (a >= 10000 ? (a / 10000).toFixed(1) + "조" : Math.round(a).toLocaleString() + "억");
  const sg = (r) => (r >= 0 ? "+" : "") + r.toFixed(1) + "%";
  const dLabel = (d) => { const x = new Date(d + "T00:00:00Z"); return `${x.getUTCMonth() + 1}.${x.getUTCDate()}(${"일월화수목금토"[x.getUTCDay()]})`; };
  const STN = ["", "예선", "본선", "준결승", "결승 · 대금 대기", "주도주 확정"];
  const lvOf = (hi, a) => (hi >= 20 && a >= 1500 ? 5 : hi >= 20 ? 4 : hi >= 15 ? 3 : hi >= 10 ? 2 : 1);

  let F = null, at = 0, busy = false;
  let FULL = null, FULL_AT = 0, AT = null; // AT = 되감은 시각(분), null 이면 지금
  const lastT = (f) => f?.snaps?.at(-1)?.t || "";
  const tm = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
  const fmtT = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
  async function load() {
    const a = await get("intraday/kw-tail.json");
    let f = a;
    if (!a || a.date !== kDay()) { const b = await get("intraday/kis-tail.json"); if (b?.snaps?.length && (!a || b.date + lastT(b) > a.date + lastT(a))) f = b; }
    if (f?.snaps?.length) F = f;
  }
  // 되감기용 하루 전체(키움 latest.json 약 1MB): 막대를 처음 만질 때만, 15분마다 전체 + 사이엔 tail 이어 붙임
  async function loadFull() {
    if (!F) return null;
    const src = F.source && /kis/.test(F.source) ? "intraday/kis-latest.json" : "intraday/latest.json";
    if (!FULL || FULL.date !== F.date || Date.now() - FULL_AT > 15 * 60000) {
      const f = F.date === kDay() || !FULL ? await get(src) : null;
      const g = f?.date === F.date ? f : await get(`intraday/${/kis/.test(src) ? "kis-" : ""}${F.date}.json`);
      if (g?.date === F.date) { FULL = g; FULL_AT = Date.now(); }
    }
    if (FULL && lastT(F) > lastT(FULL)) { const mp = new Map(FULL.snaps.map((x) => [x.t, x])); for (const x of F.snaps) mp.set(x.t, x); FULL = { ...FULL, snaps: [...mp.values()].sort((a, b) => (a.t < b.t ? -1 : 1)) }; }
    return FULL;
  }
  // 스냅샷들을 차례로 훑어 그 시각까지의 종목 값(한 번 입장하면 유지, 고가는 그때까지 최고)
  function rowsOf(snaps) {
    const last = new Map();
    for (const sn of snaps) {
      if (!sn.t || sn.t < "09:00") continue;
      const m = new Map();
      for (const k of ["s", "up", "up2"]) for (const r of sn[k] || []) if (Array.isArray(r) && r.length >= 4 && !m.has(r[0])) m.set(r[0], r);
      for (const [c, r] of m) {
        const rate = +r[2], a = +r[3]; if (!isFinite(rate) || !isFinite(a)) continue;
        const p = last.get(c), hi = Math.max(r[4] != null ? +r[4] : rate, rate, p?.hi ?? -99);
        if (p || (a >= 500 && hi >= 8)) last.set(c, { c, n: r[1], r: rate, a, hi });
      }
    }
    const out = [];
    for (const x of last.values()) {
      const lv = lvOf(x.hi, x.a), nw = x.r > 31;
      out.push({ ...x, lv, nw, tier: x.r < 8 ? 1 : lv === 5 ? 3 : lv >= 3 && x.a >= 1000 ? 2 : 1 });
    }
    return out.sort((p, q) => q.tier - p.tier || q.a - p.a);
  }
  function rows() {
    if (AT != null && FULL) return rowsOf(FULL.snaps.filter((x) => x.t <= fmtT(AT)));
    return rowsOf(F.snaps.slice(-1));
  }
  const badge = (x) => `<span class="rcl-b s${Math.max(1, x.lv - 1)}">${STN[x.lv]}</span>${x.nw ? '<span class="rcl-b nw">신규 상장</span>' : ""}`;
  const side = (x, i) => x
    ? `<div class="rcl-rk">${i}등</div><div class="rcl-nm">${x.r >= 29.5 && !x.nw ? '<span class="rcl-up">상</span>' : ""}${esc(x.n)}</div><div><span class="rcl-r${x.r < 0 ? " dn" : ""}">${sg(x.r)}</span> <span class="rcl-a">${fmtA(x.a)}</span></div>${badge(x)}`
    : `<div class="rcl-rk">${i}등</div><div class="rcl-nm wait">대기 중</div>`;
  function body() {
    const L = rows();
    if (!L.length) return `<a class="rcl card" href="race.html"><p class="rcl-empty">아직 입장한 종목이 없어요 · 대금 500억 + 8%부터 입장</p></a>`;
    const a = L[0], b = L[1], sa = a.a, sb = b?.a || 0, tot = sa + sb || 1;
    const rest = L.slice(2, 5).map((x, i) => `<li><span class="k">0${i + 3}</span><b>${x.r >= 29.5 && !x.nw ? '<span class="rcl-up">상</span>' : ""}${esc(x.n)}</b><em${x.r < 0 ? ' class="dn"' : ""}>${sg(x.r)}</em><span class="a">${fmtA(x.a)}</span>${x.lv === 5 ? '<span class="cf">확정</span>' : ""}</li>`).join("");
    return `<a class="rcl card" href="race.html${F.date !== kDay() ? `?d=${F.date}` : ""}" aria-label="실시간 주도주 중계 보기">`
      + `<div class="rcl-vs"><div class="rcl-s">${side(a, 1)}</div><div class="rcl-x">VS</div><div class="rcl-s r">${side(b, 2)}</div></div>`
      + `<div class="rcl-tug"><i class="p" style="width:${(sa / tot) * 100}%"></i><i class="q" style="width:${(sb / tot) * 100}%"></i></div>`
      + `<div class="rcl-tl"><span>${esc(a.n)} ${Math.round((sa / tot) * 100)}%</span><span>돈싸움 (누적 대금)</span><span>${b ? `${Math.round((sb / tot) * 100)}% ${esc(b.n)}` : ""}</span></div>`
      + (rest ? `<ol class="rcl-rest">${rest}</ol>` : "")
      + `<div class="rcl-go">경기장·기록·다시보기 보기 ›</div></a>`;
  }
  // 겉틀(머리·알림·시간 막대)은 한 번만 만들고 안쪽만 바꿈 — 막대를 끄는 도중에 다시 그려지면 손가락이 놓침
  function shell(box) {
    box.innerHTML = `<div class="vr-h rl-h rcl-h"><h3>실시간 주도주</h3><span class="bt">BETA</span><span class="vr-t rcl-tt"></span><a class="all" href="race.html" aria-label="전체 중계 보기">중계 ›</a></div>`
      + `<p class="rl-pay">무료 베타 · 추후 유료 전환 예정</p>`
      + `<div class="rcl-time"><span class="rl-t0">09:00</span><input type="range" class="rcl-at" min="540" max="541" value="541" aria-label="시각" /><span class="rcl-now"></span></div>`
      + `<div class="rcl-body"></div>`
      + `<p class="rcl-note">대금 500억+, 8%부터 입장 · 확정 = 고가 20% + 대금 1,500억 · KRX+NXT 통합 · 매수·매도 권유가 아닙니다</p>`;
  }
  function paint(box) {
    if (!box.querySelector(".rcl-body")) shell(box);
    const lastM = Math.max(541, tm(lastT(F)) || 541), m = AT ?? lastM;
    const sl = box.querySelector(".rcl-at"); sl.max = lastM; if (document.activeElement !== sl) sl.value = m;
    box.querySelector(".rcl-tt").textContent = `${F.date === kDay() ? "" : dLabel(F.date) + " "}${fmtT(m)}${AT != null ? " 되감기" : ""}`;
    box.querySelector(".rcl-now").textContent = AT != null ? "지금 ›" : "";
    const h = body(), b = box.querySelector(".rcl-body");
    if (b.innerHTML !== h) b.innerHTML = h;
  }
  async function render() {
    const box = document.getElementById("rcLive"); if (!box) return;
    if (busy) return; busy = true;
    try { if (!F || Date.now() - at > 55000) { await load(); at = Date.now(); } } finally { busy = false; }
    if (!F) { box.hidden = true; return; }
    paint(box); box.hidden = false;
  }
  // 시간 막대: 밀면 그 시각의 1·2등·3~5등, 끝까지 밀거나 '지금 ›' 누르면 다시 실시간
  document.addEventListener("input", async (e) => {
    const sl = e.target.closest?.("#rcLive .rcl-at"); if (!sl || !F) return;
    const v = +sl.value, box = document.getElementById("rcLive");
    AT = v >= +sl.max ? null : v;
    if (AT != null && !FULL) { box.querySelector(".rcl-tt").textContent = "불러오는 중…"; await loadFull(); }
    paint(box);
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest?.("#rcLive .rcl-now")) return;
    AT = null; const box = document.getElementById("rcLive"); if (box && F) paint(box);
  });
  window.renderRaceLive = render;
  setInterval(() => { if (document.getElementById("rcLive") && !document.hidden) { if (AT != null && FULL) loadFull(); render(); } }, 60000);
})();
