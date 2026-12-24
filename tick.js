/* 순간체결 급증(tick.html) — 사장님 혼자 보는 화면. 자료는 중계 서버 /v1/tick/get(relay/src/tick.js), 수집은 server/kiwoom/src/donsan_tick.py
 * 텔레그램으로 받은 링크(#k=열쇠)로 한 번 열면 이 기기에 열쇠를 적어 두고 주소에서는 지움. 화면 파일은 공개지만 자료는 열쇠가 있어야 옴
 * 금액·수량 기준은 '하나라도 넘으면'(키움 기본과 같음). 값 목록은 donsan_tick.py WON_STEPS·QTY_STEPS 와 같아야 함(시험이 견줌) */
(() => {
  const WON = [5000, 10000, 30000, 50000, 100000, 300000]; // 만원
  const QTY = [5000, 10000, 20000, 30000]; // 주
  const RELAY = (window.DS_RELAY || "https://donsan-relay.donsan.workers.dev").replace(/\/$/, "");
  const KEEP = 600e3, SHOW = 100, TOP = 20;
  const $ = (id) => document.getElementById(id);
  const get = (k, d) => { try { return localStorage.getItem("tick:" + k) ?? d; } catch { return d; } };
  const set = (k, v) => { try { localStorage.setItem("tick:" + k, v); } catch {} };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const comma = (n) => Math.round(n).toLocaleString("ko-KR");
  const won = (man) => (man >= 10000 ? `${(man / 10000).toFixed(man >= 1e6 ? 0 : 1).replace(/\.0$/, "")}억` : `${comma(man)}만`);
  const signed = (r) => `${r > 0 ? "+" : ""}${r.toFixed(2)}%`;
  const tone = (r) => (r > 0 ? "up" : r < 0 ? "dn" : "");

  const m = /^#k=([0-9a-f]{64})$/.exec(location.hash);
  if (m) { set("key", m[1]); history.replaceState(null, "", location.pathname); }
  const key = m ? m[1] : get("key", "");
  const lock = (t) => { $("lock").textContent = t; $("lock").hidden = false; $("main").hidden = $("pause").hidden = true; $("state").textContent = ""; };
  if (!key) return lock("혼자 보는 화면이에요. 텔레그램으로 받은 링크로 열어 주세요.");
  $("main").hidden = $("pause").hidden = false;

  // 고른 기준(이 기기에 기억). 12-24 사용자 "압축해봐, 쓸데없는 잡주 매매하려는 거 아님" → 하루 대금(KRX+NXT) 500억 이상 + 지금 5% 이상인 종목만
  //  (12-04~12-24 장중 기록: 9시 반 5종목, 10시 7종목, 11시 12종목쯤 남음). 한 건은 1억 이상, 수량은 안 봄(싼 주식만 걸려서). 0 = 안 봄
  const f = { amt: +get("amt", 500), up: +get("up", 5), won: +get("won", 10000), qty: +get("qty", 0), buy: get("buy", "1") === "1", r: get("r", "5") };
  let ev = [], st = {}, tally = {}, info = {}, day = "", now = 0, end = false, seq = 0, got = 0, fails = 0, paused = false, drawn = 0, dayAt = 0, news = {};

  const of = (c) => st[c] || tally[c] || [c, 0, 0, 0];
  const keep = (c) => { const s = of(c); return s[3] >= f.amt && (!f.up || s[2] >= f.up); };
  const pass = (e) => keep(e[2]) && (e[5] >= f.won || (f.qty && Math.abs(e[4]) >= f.qty)) && (!f.buy || e[4] > 0);

  // 최근 5분: 받은 체결을 셈. 오늘: 서버가 금액·수량 칸마다 세어 둔 것을 기준에 맞는 칸만 더함
  function ranks() {
    const by = {};
    const add = (c, buy, sell, amt) => { const x = (by[c] ||= { c, buy: 0, sell: 0, amt: 0 }); x.buy += buy; x.sell += sell; x.amt += amt; };
    if (f.r === "day") {
      const w = WON.indexOf(f.won) + 1, q = f.qty ? QTY.indexOf(f.qty) + 1 : 9;
      for (const [c, v] of Object.entries(tally)) if (keep(c)) for (const [k, n] of Object.entries(v[4])) {
        if (+k[0] >= w || +k[1] >= q) add(c, n[0], f.buy ? 0 : n[1], n[2] + (f.buy ? 0 : n[3]));
      }
    } else for (const e of ev) if (!e[6] && e[0] > now - 300e3 && pass(e)) add(e[2], +(e[4] > 0), +(e[4] < 0), e[5]);
    return Object.values(by).filter((x) => x.buy + x.sell).sort((a, b) => b.buy + b.sell - a.buy - a.sell || b.amt - a.amt).slice(0, TOP);
  }

  function rankRow(x, i) {
    const [name, , rate, amt, mult] = st[x.c] || [...(tally[x.c] || [x.c, 0, 0, 0]).slice(0, 4), null];
    const li = el("li");
    li.append(el("span", "no", i + 1));
    const nm = el("span", "nm"), a = el("a", "", name);
    a.href = `https://m.stock.naver.com/domestic/stock/${x.c}/total`; a.target = "_blank"; a.rel = "noopener";
    nm.append(a, el("span", tone(rate), signed(rate)));
    li.append(nm, el("span", "cnt", `${x.buy + x.sell}번`));
    const more = el("div", "more");
    const usual = mult == null ? "" : `, 평소의 ${mult >= 10 ? Math.round(mult) : mult}배`;
    more.append(el("span", "", `합 ${won(x.amt)}${usual}`));
    if (!f.buy) { const s = el("span"); s.append(el("span", "up", `매수 ${x.buy}`), " ", el("span", "dn", `매도 ${x.sell}`)); more.append(s); }
    else more.append(el("span", "", `누적 ${comma(amt)}억`));
    li.append(more);
    const n = news[name];
    if (n && n.title && /^https?:\/\//.test(n.link || "")) {
      const d = el("div", "news"), l = el("a", "", n.title);
      l.href = n.link; l.target = "_blank"; l.rel = "noopener";
      if (n.th) d.append(el("b", "", n.th), " ");
      d.append(l);
      li.append(d);
    }
    return li;
  }

  function listRow(e) {
    const tr = el("tr", e[0] > drawn && drawn ? "new" : ""), s = of(e[2]);
    const side = e[6] ? "" : e[4] > 0 ? "up" : "dn";
    tr.append(el("td", "", `${e[1].slice(0, 2)}:${e[1].slice(2, 4)}:${e[1].slice(4)}`));
    const nm = el("td", "", s[0]);
    if (e[6]) nm.append(el("small", "", "동시호가"));
    const pr = el("td", "", comma(e[3]));
    pr.append(el("small", tone(s[2]), signed(s[2])));
    tr.append(nm, pr, el("td", side, comma(Math.abs(e[4]))), el("td", side, won(e[5])));
    return tr;
  }

  function draw() {
    if (paused) return;
    const R = ranks(), L = ev.filter(pass).slice(-SHOW).reverse();
    $("rank").replaceChildren(...(R.length ? R.map(rankRow) : [el("li", "empty", f.r === "day" ? "오늘 기준을 넘은 체결이 없어요" : "최근 5분 동안 기준을 넘은 체결이 없어요")]));
    const none = el("tr"), td = el("td", "empty", "기준을 넘은 체결이 없어요");
    td.colSpan = 5; none.append(td);
    $("list").replaceChildren(...(L.length ? L.map(listRow) : [none]));
    $("span").textContent = L.length === SHOW ? `최근 ${SHOW}건` : "최근 10분";
    drawn = seq;
    $("foot").textContent = info.on ? `지금 ${info.on}종목의 체결을 보고 있어요(조회순위, 거래량 급증, 등락률·대금 상위, 기사 난 종목). 여기 없는 종목의 큰 체결은 안 잡혀요. 종목 대금은 오늘 KRX와 NXT를 합친 거래대금이고, 한 건 금액과 수량은 하나라도 넘으면 잡아요. 몇 배는 최근 5분 대금을 그 종목이 평소 이 시간대에 터지던 대금과 견준 값이에요.` : "";
  }

  function state() {
    const s = $("state"), late = Math.round((Date.now() - got) / 1000);
    let t = "", bad = false;
    if (fails > 2) { t = "연결이 끊겼어요. 다시 잇는 중"; bad = true; }
    else if (!got) t = "불러오는 중";
    else if (!day) t = "아직 받은 체결이 없어요";
    else if (end || day !== new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)) t = `${+day.slice(5, 7)}월 ${+day.slice(8)}일 마감 화면`;
    else if (lag > 60 || late > 60) { t = `${Math.round(Math.max(lag, late) / 60)}분째 새 자료가 없어요`; bad = true; }
    else if (info.ws !== "연결됨") { t = "키움 연결이 끊겨 다시 잇는 중"; bad = true; }
    else t = paused ? "멈춰 둠" : "실시간";
    s.textContent = t; s.classList.toggle("bad", bad);
  }
  let lag = 0; // 중계가 수집 서버에서 마지막으로 받은 지 몇 초

  async function load() {
    const wantDay = f.r === "day" && Date.now() - dayAt > 15e3;
    try {
      const r = await fetch(`${RELAY}/v1/tick/get?since=${seq}${wantDay ? "&day=1" : ""}`, { headers: { Authorization: `Bearer ${key}` }, cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (r.status === 401) { set("key", ""); lock("이 링크는 더 이상 안 열려요. 텔레그램으로 받은 가장 최근 링크로 열어 주세요."); return false; }
      if (!r.ok) throw new Error(r.status);
      const j = await r.json();
      if (j.day !== day || j.seq < seq) { const again = seq > 0; ev = []; seq = 0; tally = {}; dayAt = 0; day = j.day; if (again) return load(); } // 날이 바뀜
      ev = ev.concat(j.ev).filter((e) => e[0] > j.now - KEEP);
      ({ st, info, now, end } = j); seq = j.seq; got = Date.now(); fails = 0;
      lag = (j.at - j.now) / 1000;
      if (j.tally) { tally = j.tally; dayAt = Date.now(); }
      draw();
    } catch { fails++; }
    state();
    return true;
  }
  const loadNews = () => day && window.dsMovers(`intraday/radar-news-${day}.json`).then((j) => { news = j || {}; draw(); }).catch(() => {});

  const opts = (id, vals, cur) => vals.forEach(([v, t]) => { const o = el("option", "", t); o.value = v; o.selected = v === cur; $(id).append(o); });
  opts("amt", [[0, "전체"], [300, "300억"], [500, "500억"], [1000, "1,000억"], [1500, "1,500억"], [2000, "2,000억"]], f.amt);
  opts("up", [[0, "전체"], [5, "+5%"], [8, "+8%"], [15, "+15%"]], f.up);
  opts("won", WON.map((v) => [v, won(v)]), f.won);
  opts("qty", [[0, "안 봄"], ...QTY.map((v) => [v, `${v >= 1e4 ? `${v / 1e4}만` : comma(v)} 주`])], f.qty);
  $("buy").checked = f.buy;
  const seg = () => document.querySelectorAll(".seg button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.r === f.r)));
  for (const id of ["amt", "up", "won", "qty"]) $(id).onchange = (e) => { f[id] = +e.target.value; set(id, f[id]); draw(); };
  $("buy").onchange = (e) => { f.buy = e.target.checked; set("buy", f.buy ? "1" : "0"); draw(); };
  document.querySelectorAll(".seg button").forEach((b) => { b.onclick = () => { f.r = b.dataset.r; set("r", f.r); seg(); draw(); load(); }; });
  $("pause").onclick = () => { paused = !paused; $("pause").setAttribute("aria-pressed", String(paused)); $("pause").textContent = paused ? "계속" : "멈춤"; draw(); state(); };
  seg(); state();

  let timer = 0;
  const loop = async () => { clearTimeout(timer); if (document.hidden) return; if (await load()) { clearTimeout(timer); timer = setTimeout(loop, end ? 60e3 : 2000); } };
  document.addEventListener("visibilitychange", loop);
  loop().then(loadNews);
  setInterval(() => { if (!document.hidden) loadNews(); }, 60e3);
})();
