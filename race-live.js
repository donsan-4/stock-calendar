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
  const lastT = (f) => f?.snaps?.at(-1)?.t || "";
  async function load() {
    const a = await get("intraday/kw-tail.json");
    let f = a;
    if (!a || a.date !== kDay()) { const b = await get("intraday/kis-tail.json"); if (b?.snaps?.length && (!a || b.date + lastT(b) > a.date + lastT(a))) f = b; }
    if (f?.snaps?.length) F = f;
  }
  function rows() {
    const sn = F.snaps.at(-1), m = new Map();
    for (const k of ["s", "up", "up2"]) for (const r of sn[k] || []) if (Array.isArray(r) && r.length >= 4 && !m.has(r[0])) m.set(r[0], r);
    const out = [];
    for (const [c, r] of m) {
      const rate = +r[2], a = +r[3], hi = Math.max(r[4] != null ? +r[4] : rate, rate);
      if (!(a >= 500 && hi >= 8)) continue;
      const lv = lvOf(hi, a), nw = rate > 31;
      const tier = rate < 8 ? 1 : lv === 5 ? 3 : lv >= 3 && a >= 1000 ? 2 : 1;
      out.push({ c, n: r[1], r: rate, a, hi, lv, nw, tier });
    }
    return out.sort((p, q) => q.tier - p.tier || q.a - p.a);
  }
  const badge = (x) => `<span class="rcl-b s${Math.max(1, x.lv - 1)}">${STN[x.lv]}</span>${x.nw ? '<span class="rcl-b nw">신규 상장</span>' : ""}`;
  const side = (x, i) => x
    ? `<div class="rcl-rk">${i}등</div><div class="rcl-nm">${x.r >= 29.5 && !x.nw ? '<span class="rcl-up">상</span>' : ""}${esc(x.n)}</div><div><span class="rcl-r${x.r < 0 ? " dn" : ""}">${sg(x.r)}</span> <span class="rcl-a">${fmtA(x.a)}</span></div>${badge(x)}`
    : `<div class="rcl-rk">${i}등</div><div class="rcl-nm wait">대기 중</div>`;
  function html() {
    const L = rows(), d = F.date, t = lastT(F);
    const head = `<div class="vr-h rl-h rcl-h"><h3>실시간 주도주</h3><span class="bt">BETA</span><span class="vr-t">${d === kDay() ? "" : dLabel(d) + " "}${esc(t)}</span><a class="all" href="race.html" aria-label="전체 중계 보기">중계 ›</a></div>`;
    const pay = `<p class="rl-pay">무료 베타 · 추후 유료 전환 예정</p>`;
    if (!L.length) return head + pay + `<a class="rcl card" href="race.html"><p class="rcl-empty">아직 입장한 종목이 없어요 · 대금 500억 + 8%부터 입장</p></a>`;
    const a = L[0], b = L[1], sa = a.a, sb = b?.a || 0, tot = sa + sb || 1;
    const rest = L.slice(2, 5).map((x, i) => `<li><span class="k">0${i + 3}</span><b>${x.r >= 29.5 && !x.nw ? '<span class="rcl-up">상</span>' : ""}${esc(x.n)}</b><em${x.r < 0 ? ' class="dn"' : ""}>${sg(x.r)}</em><span class="a">${fmtA(x.a)}</span>${x.lv === 5 ? '<span class="cf">확정</span>' : ""}</li>`).join("");
    return head + pay + `<a class="rcl card" href="race.html" aria-label="실시간 주도주 중계 보기">`
      + `<div class="rcl-vs"><div class="rcl-s">${side(a, 1)}</div><div class="rcl-x">VS</div><div class="rcl-s r">${side(b, 2)}</div></div>`
      + `<div class="rcl-tug"><i class="p" style="width:${(sa / tot) * 100}%"></i><i class="q" style="width:${(sb / tot) * 100}%"></i></div>`
      + `<div class="rcl-tl"><span>${esc(a.n)} ${Math.round((sa / tot) * 100)}%</span><span>돈싸움 (누적 대금)</span><span>${b ? `${Math.round((sb / tot) * 100)}% ${esc(b.n)}` : ""}</span></div>`
      + (rest ? `<ol class="rcl-rest">${rest}</ol>` : "")
      + `<div class="rcl-go">경기장·기록·다시보기 보기 ›</div></a>`
      + `<p class="rcl-note">대금 500억+, 8%부터 입장 · 확정 = 고가 20% + 대금 1,500억 · KRX+NXT 통합 · 매수·매도 권유가 아닙니다</p>`;
  }
  async function render() {
    const box = document.getElementById("rcLive"); if (!box) return;
    if (busy) return; busy = true;
    try { if (!F || Date.now() - at > 55000) { await load(); at = Date.now(); } } finally { busy = false; }
    if (!F) { box.hidden = true; return; }
    const h = html();
    if (box.innerHTML !== h) box.innerHTML = h;
    box.hidden = false;
  }
  window.renderRaceLive = render;
  setInterval(() => { if (document.getElementById("rcLive") && !document.hidden) render(); }, 60000);
})();
