/* 순간체결 급증(tick.html) — 사장님 혼자 보는 화면. 자료는 중계 서버 /v1/tick/get(relay/src/tick.js), 수집은 server/kiwoom/src/donsan_tick.py
 * 텔레그램으로 받은 링크(#k=열쇠)로 한 번 열면 이 기기에 열쇠를 적어 두고 주소에서는 지움. 화면 파일은 공개지만 자료는 열쇠가 있어야 옴
 * 다시보기(12-24 사용자 "이것도 리플레이 넣으면"): 하루치 30분 조각(/v1/tick/part)을 받아 그 시각까지의 체결만으로 같은 화면을 그림
 * 테마 이름과 '테마 단위 돈쏠림'(12-24 사용자 "테마째 터지는거")은 tick-theme.js
 * 줄 하나 = 같은 1초에 같은 쪽으로 체결된 돈(큰 주문도 잘게 쪼개져 체결돼서 합침). 값 목록은 donsan_tick.py WON_STEPS 와 같아야 함(시험이 견줌) */
(() => {
  const WON = [10000, 30000, 50000, 100000, 300000]; // 만원
  const RELAY = (window.DS_RELAY || "https://donsan-relay.donsan.workers.dev").replace(/\/$/, "");
  const KEEP = 600e3, SHOW = 20, TOP = 5; // 12-24 사용자 "이것도 압축이 중요하다고"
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
  const lock = (t) => { $("lock").textContent = t; $("lock").hidden = false; $("main").hidden = $("pause").hidden = $("replay").hidden = true; $("state").textContent = ""; };
  if (!key) return lock("혼자 보는 화면이에요. 텔레그램으로 받은 링크로 열어 주세요.");
  $("main").hidden = $("pause").hidden = $("replay").hidden = false;

  // 고른 기준(이 기기에 기억). 12-24 사용자 "압축해봐, 쓸데없는 잡주 매매하려는 거 아님" → 하루 대금(KRX+NXT) 500억 이상 + 지금 5% 이상인 종목만
  //  (12-04~12-24 장중 기록: 9시 반 5종목, 10시 7종목, 11시 12종목쯤 남음). 1초에 3억 이상(12-24 정규장 5분에 가운데 3줄, 1억이면 16줄). 0 = 안 봄
  const f = { amt: +get("amt", 500), up: +get("up", 5), won: Math.max(WON[0], +get("won", 30000)), buy: get("buy", "1") === "1", r: get("r", "5") };
  let ev = [], st = {}, tally = {}, info = {}, day = "", now = 0, end = false, seq = 0, got = 0, fails = 0, paused = false, drawn = 0, dayAt = 0, news = {}, names = null, rp = null;

  const of = (c) => st[c] || tally[c] || [c, 0, 0, 0];
  const keep = (c) => { const s = of(c); return s[3] >= f.amt && (!f.up || s[2] >= f.up); };
  const pass = (e) => keep(e[2]) && e[5] >= f.won && (!f.buy || e[4] > 0);

  // ── 테마 ──
  const clock = (ms) => new Date(ms + (rp ? 0 : 9 * 3600e3)).toISOString(); // 번호 → 시각(실시간은 진짜 시각, 다시보기는 그날 0시부터)
  const nowHm = () => clock(now).slice(11, 16);
  const themeOf = (c, at = now) => (names && now ? names.of(of(c)[0], clock(at).slice(11, 16)) : null);
  const newBursts = () => new TickTheme.Bursts((c, at) => themeOf(c, at), (e) => e[7] >= 2); // 빨리 눈치채려고 위 기준(500억, 5%)을 기다리지 않음. 2% = 주도테마에 끼는 하한
  let bursts = newBursts();
  const rebursts = () => { if (rp) { if (rp.ev.length) { const t = rp.t; rp.t = 0; seek(t); } } else { bursts = newBursts(); ev.forEach((e) => bursts.push(e)); } };
  // 테마 이름표. 순위 = 그 시각 실시간 주도테마 순위(네 번째까지만)
  function tag(th, rank) {
    const s = el("span", "th", th), no = rank && names.no(th, nowHm());
    s.style.background = ThemeColor.soft(th);
    if (no && no < 5) s.append(el("i", "", `주도 ${no}위`));
    return s;
  }
  const naver = (c, text) => { const a = el("a", "", text); a.href = `https://m.stock.naver.com/domestic/stock/${c}/total`; a.target = "_blank"; a.rel = "noopener"; return a; };

  // 소리(12-24 사용자 "빠르게 눈치채는게 핵심이야"): 테마에 돈이 쏠리면 짧게 두 번. 브라우저는 화면을 한 번 눌러야 소리를 내줌
  let sound = get("sound", "0") === "1", au = null;
  const wake = () => { if (sound) { au ||= new AudioContext(); au.resume(); } };
  function ding() {
    if (!sound || !au || au.state !== "running") return;
    [[880, 0], [1320, 0.14]].forEach(([hz, at]) => {
      const o = au.createOscillator(), g = au.createGain(), t = au.currentTime + at;
      o.frequency.value = hz; g.gain.setValueAtTime(0.22, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      o.connect(g).connect(au.destination); o.start(t); o.stop(t + 0.24);
    });
  }
  const soundBtn = () => { $("sound").textContent = sound ? "소리 켜짐" : "소리 꺼짐"; $("sound").setAttribute("aria-pressed", String(sound)); };
  $("sound").onclick = () => { sound = !sound; set("sound", sound ? "1" : "0"); soundBtn(); wake(); if (sound) au.resume().then(ding); };
  document.addEventListener("pointerdown", wake);
  soundBtn();

  // 맨 위 칸: 같은 테마 종목이 같이 터진 때, 최근 것부터. 두 개는 크게, 나머지는 한 줄씩(다시보기에선 누르면 그때로 감)
  function drawBursts() {
    const L = bursts.all.slice().sort((a, b) => b.last - a.last), money = (g) => [...g.st.values()].reduce((a, b) => a + b, 0);
    const byMoney = (g) => [...g.st].sort((a, b) => b[1] - a[1]);
    // 돈이 모이는 흐름(12-25 사용자 "돈이 얼마나 많이 모이는지 그 흐름을 알게하는것"): 그 테마 종목들에 들어온 큰 매수를 1분씩 10칸
    const thOf = {}, flow = (th) => {
      const m = Array(10).fill(0);
      for (const e of ev) if (!e[6] && e[4] > 0 && e[0] > now - KEEP && (thOf[e[2]] ??= themeOf(e[2]) || "") === th) m[9 - Math.min(9, Math.floor((now - e[0]) / 60e3))] += e[5];
      const sum = m.reduce((a, b) => a + b, 0), max = Math.max(...m), box = el("div", "flow"), bars = el("div", "bars");
      if (!sum) return null;
      m.forEach((v, i) => { const b = el("i", v ? "" : "zero"); b.style.height = `${v ? Math.max(12, (v / max) * 100) : 0}%`; b.title = `${i === 9 ? "최근 1분" : `${9 - i}분 전`} ${won(v)}`; bars.append(b); });
      const tx = el("span", "", "10분 동안 "); tx.append(el("b", "", won(sum)));
      box.append(bars, tx);
      return box;
    };
    const card = (g) => {
      const age = now - g.last, hot = age <= TickTheme.TOGETHER, box = el("div", hot || (rp?.play && age <= rp.sp * 1500) ? "burst hot" : "burst"), top = el("div", "bt");
      top.append(tag(g.th, true), el("b", "", `${won(money(g))} 들어옴`), el("span", "sub", `${hot ? "지금" : age < 60e3 ? `${Math.round(age / 1000)}초 전` : age < 3600e3 ? `${Math.floor(age / 60e3)}분 전` : `${Math.floor(age / 3600e3)}시간 전`}`));
      const ul = el("ul");
      for (const [c, m] of byMoney(g).slice(0, 6)) { const s = of(c), li = el("li"); li.append(naver(c, s[0]), el("span", tone(s[2]), signed(s[2])), el("b", "", won(m))); ul.append(li); }
      box.append(top, ul);
      const fl = flow(g.th);
      if (fl) box.append(fl);
      const past = performance.now() - (g.seen ||= performance.now()); // 새로 뜬 묶음은 2.4초 번쩍임(그 사이 다시 그려도 이어지게)
      if (hot && past < 2400) { box.classList.add("pop"); box.style.animationDelay = `${-past}ms`; }
      return box;
    };
    const line = (g) => {
      const b = el(rp ? "button" : "div", "bl"), all = byMoney(g).map(([c]) => of(c)[0]);
      b.append(el("span", "sub", clock(g.at).slice(11, 19)), tag(g.th), el("span", "bn", all.join(", ")), el("b", "", won(money(g))));
      if (rp) { b.type = "button"; b.onclick = () => { stop(); seek(Math.ceil(g.at / 1000)); $("rpAt").value = rp.t; scrollTo(0, 0); }; }
      return b;
    };
    const hotG = L.find((g) => now - g.last <= TickTheme.TOGETHER);
    document.title = hotG && !rp ? `${hotG.th} ${won(money(hotG))} 들어옴` : "순간체결";
    if (L.some((g) => !g.rung && (g.rung = true) && now - g.at <= TickTheme.TOGETHER) && (!rp || rp.play)) ding();
    const old = L.slice(2);
    $("bursts").replaceChildren(...(L.length ? L.slice(0, 2).map(card) : [el("p", "empty", names ? "아직 한 테마에 돈이 쏠린 때가 없어요" : "테마를 불러오는 중")]));
    $("burstN").textContent = L.length ? `${rp ? "이 시각까지" : "화면을 연 뒤"} ${L.length}번` : "";
    $("burstOld").hidden = !old.length;
    $("burstOldN").textContent = `앞서 돈 쏠린 테마 ${old.length}번`;
    if ($("burstOld").open || !old.length) $("burstL").replaceChildren(...old.map(line));
  }

  // 들어온 돈 순(12-24 사용자 "제일 중요한 건 우린 돈을 쫓는다는 거야"). 최근 1분·5분: 받은 체결을 셈. 오늘: 서버가 금액 칸마다 세어 둔 것을 기준에 맞는 칸만 더함
  function ranks() {
    const by = {};
    const add = (c, buy, sell, amt) => { const x = (by[c] ||= { c, buy: 0, sell: 0, amt: 0 }); x.buy += buy; x.sell += sell; x.amt += amt; };
    if (f.r === "day") {
      const w = WON.indexOf(f.won) + 1;
      for (const [c, v] of Object.entries(tally)) if (keep(c)) for (const [k, n] of Object.entries(v[4])) {
        if (+k >= w) add(c, n[0], f.buy ? 0 : n[1], n[2] + (f.buy ? 0 : n[3]));
      }
    } else for (const e of ev) if (!e[6] && e[0] > now - f.r * 60e3 && pass(e)) add(e[2], +(e[4] > 0), +(e[4] < 0), e[5]);
    return Object.values(by).filter((x) => x.buy + x.sell).sort((a, b) => b.amt - a.amt).slice(0, TOP);
  }

  function rankRow(x, i) {
    const [name, , rate, amt, mult] = st[x.c] || [...(tally[x.c] || [x.c, 0, 0, 0]).slice(0, 4), null];
    const li = el("li");
    li.dataset.c = x.c;
    li.append(el("span", "no", i + 1));
    const nm = el("span", "nm"), th = themeOf(x.c);
    nm.append(naver(x.c, name), el("span", tone(rate), signed(rate)));
    if (th) nm.append(tag(th, true));
    li.append(nm, el("span", "cnt", won(x.amt)));
    const more = el("div", "more");
    const usual = mult == null ? "" : `, 평소의 ${mult >= 10 ? Math.round(mult) : mult}배`;
    more.append(el("span", "", f.buy ? `큰 매수 ${x.buy}번${usual}` : `${x.buy + x.sell}번${usual}`));
    if (!f.buy) { const s = el("span"); s.append(el("span", "up", `매수 ${x.buy}`), " ", el("span", "dn", `매도 ${x.sell}`)); more.append(s); }
    else more.append(el("span", "", `오늘 거래 ${comma(amt)}억`));
    li.append(more);
    const n = news[name];
    if (n && n.title && (!rp || (n.pub && n.pub.slice(0, 16) <= `${day}T${hm(rp.t)}`)) && /^https?:\/\//.test(n.link || "")) {
      const d = el("div", "news"), l = el("a", "", n.title);
      l.href = n.link; l.target = "_blank"; l.rel = "noopener";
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
    const th = themeOf(e[2]);
    if (e[6] || th) nm.append(el("small", "", [e[6] ? "동시호가" : "", th].filter(Boolean).join(" ")));
    const pr = el("td", "", comma(e[3]));
    pr.append(el("small", tone(s[2]), signed(s[2])));
    tr.append(nm, pr, el("td", side, `${won(e[5])}${f.buy || e[6] ? "" : e[4] > 0 ? " 매수" : " 매도"}`));
    return tr;
  }

  // 다시보기: 순위가 바뀌면 줄이 옮겨 가는 게 보이게
  function slide() {
    const old = new Map([...$("rank").children].map((x) => [x.dataset.c, x.getBoundingClientRect().top]));
    return () => { for (const x of $("rank").children) {
      const from = old.get(x.dataset.c), d = from == null ? 0 : from - x.getBoundingClientRect().top;
      if (Math.abs(d) > 2) x.animate([{ transform: `translateY(${d}px)` }, { transform: "none" }], { duration: 260, easing: "ease-out" });
    } };
  }
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  // 고른 기준을 말로(12-24 사용자 "직관적이어야돼 누가봐도 알수있는")
  const crit = () => {
    const who = [f.amt && `오늘 ${comma(f.amt)}억 넘게 거래`, f.up && `${f.up}% 넘게 상승`].filter(Boolean).join(", ");
    $("crit").textContent = `${who ? `${who}한 종목에` : "모든 종목에"} 1초 동안 ${won(f.won)} 넘게 ${f.buy ? "산" : "사고판"} 돈만 보여요`;
    $("moneyH").textContent = f.buy ? "들어온 돈" : "사고판 돈";
  };
  function draw() {
    if (paused && !rp) return;
    const R = ranks(), L = ev.filter(pass).slice(-SHOW).reverse();
    const go = rp && rp.play && !calm.matches ? slide() : null;
    ThemeColor.show({ card: [...new Set(bursts.all.slice(-12).reverse().map((g) => g.th))].slice(0, 6), view: [...new Set(R.map((x) => themeOf(x.c)).filter(Boolean))] });
    drawBursts();
    const ix = names && now ? names.index(nowHm()) : null; // 12-24 사용자: 돈 들어온 종목 + 시황 + 지수 좋을 때
    $("idx").hidden = !ix;
    if (ix) $("idx").replaceChildren(...["코스피", "코스닥"].flatMap((n, i) => [el("span", "", n), el("b", tone(ix[i]), signed(ix[i]))]));
    $("rank").replaceChildren(...(R.length ? R.map(rankRow) : [el("li", "empty", f.r === "day" ? "오늘 큰돈 들어온 종목이 없어요" : `최근 ${f.r}분 동안 큰돈 들어온 종목이 없어요`)]));
    if (go) go();
    if (rp) $("rank").style.minHeight = rp.play ? `${(rp.h = Math.max(rp.h, $("rank").offsetHeight))}px` : ""; // 재생 중 아래 칸이 들썩이지 않게
    const none = el("tr"), td = el("td", "empty", "아직 들어온 큰돈이 없어요");
    td.colSpan = 4; none.append(td);
    $("list").replaceChildren(...(L.length ? L.map(listRow) : [none]));
    $("span").textContent = L.length === SHOW ? `최근 ${SHOW}번` : "최근 10분";
    drawn = seq;
    $("foot").textContent = rp ? (rp.est.size ? "이날은 장이 끝난 뒤 되받은 기록이라 매수와 매도를 가격 움직임으로 추정했어요. 되받은 종목은 장중에 300억, 5%를 넘은 적이 있는 종목뿐이에요." : "그 시각까지 들어온 체결만으로 그린 화면이에요. 등락률과 누적 대금은 그 종목에 마지막으로 큰 체결이 나온 때의 값이에요.") : info.on ? `지금 ${info.on}종목의 체결을 보고 있어요(조회순위, 거래량 급증, 등락률·대금 상위, 기사 난 종목). 여기 없는 종목의 큰 체결은 안 잡혀요. 종목 대금은 오늘 KRX와 NXT를 합친 거래대금이고, 큰 주문도 잘게 쪼개져 체결되기 때문에, 같은 1초에 같은 방향으로 체결된 돈을 합쳐서 봐요. 몇 배는 최근 5분 대금을 그 종목이 평소 이 시간대에 터지던 대금과 견준 값이에요.` : "";
    $("foot").textContent += " 테마 단위 돈쏠림은 같은 테마 종목 두 개 이상에 30초 안에 같이 큰돈이 들어온 때예요. 10초 동안 큰 매수가 3억 넘게, 그 종목의 직전 10분 흐름보다 5배 넘게 들어오면 큰돈으로 봐요. 이 칸은 위에서 고른 종목 기준과 상관없이 2% 넘게 오른 종목이면 다 봐요.";
  }

  function state() {
    if (rp) { $("state").textContent = rp.msg || `${+day.slice(5, 7)}월 ${+day.slice(8)}일 다시보기`; $("state").classList.toggle("bad", !!rp.bad); return; }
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
    if (rp) return true;
    const wantDay = f.r === "day" && Date.now() - dayAt > 15e3;
    try {
      const r = await fetch(`${RELAY}/v1/tick/get?since=${seq}${wantDay ? "&day=1" : ""}`, { headers: { Authorization: `Bearer ${key}` }, cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (r.status === 401) { set("key", ""); lock("이 링크는 더 이상 안 열려요. 텔레그램으로 받은 가장 최근 링크로 열어 주세요."); return false; }
      if (!r.ok) throw new Error(r.status);
      const j = await r.json();
      if (rp) return true; // 받는 사이 다시보기를 켬
      if (j.day !== day || j.seq < seq) { const again = seq > 0; ev = []; seq = 0; tally = {}; dayAt = 0; day = j.day; names = null; bursts = newBursts(); if (again) return load(); } // 날이 바뀜
      ev = ev.concat(j.ev).filter((e) => e[0] > j.now - KEEP);
      ({ st, info, now, end } = j); if (names) j.ev.forEach((e) => bursts.push(e)); seq = j.seq; got = Date.now(); fails = 0;
      lag = (j.at - j.now) / 1000;
      if (j.tally) { tally = j.tally; dayAt = Date.now(); }
      draw();
    } catch { fails++; }
    state();
    return true;
  }
  // 테마와 기사(실시간은 1분마다 새로). 테마를 처음 받으면 받아 둔 체결로 테마 단위 돈쏠림을 다시 셈
  async function loadNews() {
    const d = day, me = rp;
    if (!d) return;
    const n = !rp && names?.day === d ? names : new TickTheme.Names(d);
    try { await n.load(); } catch { return; }
    if (d !== day || me !== rp) return;
    const first = names !== n;
    names = n; news = n.news;
    if (first) rebursts();
    draw();
  }

  // ── 다시보기 ──
  const hm = (t) => `${String(Math.floor(t / 3600)).padStart(2, "0")}:${String(Math.floor(t / 60) % 60).padStart(2, "0")}`;
  const ask = async (path) => {
    const r = await fetch(`${RELAY}/v1/tick/${path}`, { headers: { Authorization: `Bearer ${key}` }, cache: "no-store", signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(r.status);
    return r;
  };
  const cells = (e) => WON.filter((v) => e[5] >= v).length;

  // 하루치 → [번호(그날 0시부터 ms), 시각, 코드, 가격, 주, 만원, 동시호가, 등락률, 누적 대금(억)] 시각 순
  async function openDay(d) {
    const me = rp;
    if (rp.play) stop();
    Object.assign(rp, { ev: [], i: 0, t: 0, est: new Set(), names: {}, msg: "하루 기록을 불러오는 중", bad: false });
    day = d; news = {}; names = null; reset(); draw(); state();
    try {
      const parts = await Promise.all(Object.keys(me.days[d]).sort().map(async (p) => {
        const r = await ask(`part?d=${d}&p=${p}`);
        return new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).json();
      }));
      if (rp !== me || day !== d) return;
      const all = [];
      for (const p of parts) {
        Object.assign(rp.names, p.names); p.est.forEach((c) => rp.est.add(c));
        for (const e of p.ev) all.push([((+e[0].slice(0, 2)) * 3600 + e[0].slice(2, 4) * 60 + +e[0].slice(4)) * 1000, ...e]);
      }
      rp.ev = all.sort((a, b) => a[0] - b[0]);
      if (!all.length) throw new Error("empty");
      rp.from = Math.max(8 * 3600, Math.floor(all[0][0] / 60e3) * 60); rp.to = Math.ceil(all.at(-1)[0] / 1000);
      $("rpAt").min = rp.from; $("rpAt").max = rp.to; rp.msg = "";
      loadNews();
      seek(rp.from); state(); play();
    } catch { if (rp === me && day === d) { rp.msg = "하루 기록을 못 불러왔어요. 날짜를 다시 골라 주세요"; rp.bad = true; state(); } }
  }
  function reset() { ev = []; st = {}; tally = {}; now = 0; seq = 0; drawn = 0; bursts = newBursts(); }
  // 그 시각까지의 체결만으로 화면 값을 만듦(뒤로 가면 처음부터 다시 셈)
  function seek(t) {
    if (t < rp.t || !rp.t) { reset(); rp.i = 0; }
    rp.t = t; now = seq = t * 1000;
    for (; rp.i < rp.ev.length && rp.ev[rp.i][0] <= now; rp.i++) {
      const e = rp.ev[rp.i], c = e[2];
      st[c] = [rp.names[c] || c, e[3], e[7], e[8], null];
      if (e[0] > now - KEEP) ev.push(e);
      if (names) bursts.push(e);
      if (e[6]) continue;
      const v = (tally[c] ||= [st[c][0], 0, 0, 0, {}])[4], n = (v[cells(e)] ||= [0, 0, 0, 0]), s = e[4] > 0 ? 0 : 1;
      n[s]++; n[s + 2] += e[5];
    }
    const cut = ev.findIndex((e) => e[0] > now - KEEP);
    ev = cut < 0 ? [] : cut ? ev.slice(cut) : ev;
    $("rpT").textContent = hm(t);
    draw();
  }
  let raf = 0;
  function stop() { rp.play = false; cancelAnimationFrame(raf); $("rpPlay").textContent = "▶ 재생"; }
  function play() {
    if (!rp.ev.length) return;
    if (rp.t >= rp.to) seek(rp.from);
    rp.play = true; rp.h = 0; $("rpPlay").textContent = "■ 멈춤";
    let last = 0, shown = 0, t = rp.t;
    const step = (ts) => {
      if (!rp || !rp.play) return;
      t = Math.min(rp.to, t + (last ? Math.min(ts - last, 250) / 1000 : 0) * rp.sp); last = ts;
      $("rpAt").value = t; // 손잡이는 매 장면, 목록은 1초에 8번
      if (ts - shown >= 125 || t >= rp.to) { shown = ts; seek(t); }
      if (t >= rp.to) { stop(); draw(); return; }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }
  async function enter() {
    clearTimeout(timer);
    rp = { ev: [], i: 0, t: 0, h: 0, est: new Set(), names: {}, days: {}, sp: +get("sp", 300), msg: "불러오는 중" };
    const me = rp;
    $("rp").hidden = false; $("pause").hidden = true; $("replay").textContent = "실시간으로"; $("rpSp").value = rp.sp;
    state();
    try { me.days = await (await ask("days")).json(); } catch { me.bad = true; }
    if (rp !== me) return;
    const L = Object.keys(me.days).sort().reverse();
    $("rpDay").replaceChildren(...L.map((d) => { const o = el("option", "", `${+d.slice(5, 7)}/${+d.slice(8)}`); o.value = d; return o; }));
    if (L.length) openDay(L[0]);
    else { me.msg = me.bad ? "기록 목록을 못 불러왔어요" : "아직 다시 볼 기록이 없어요"; reset(); draw(); state(); }
  }
  function leave() {
    stop(); rp = null; reset(); day = ""; dayAt = 0; news = {}; names = null; $("rank").style.minHeight = "";
    $("rp").hidden = true; $("pause").hidden = false; $("replay").textContent = "▶ 다시보기";
    got = 0; state(); loop().then(loadNews);
  }
  $("burstOld").ontoggle = () => drawBursts();
  $("replay").onclick = () => (rp ? leave() : enter());
  $("rpPlay").onclick = () => { if (rp.play) { stop(); draw(); } else play(); };
  $("rpAt").oninput = (e) => { if (!rp.ev.length) return; stop(); seek(+e.target.value); };
  $("rpDay").onchange = (e) => openDay(e.target.value);

  const opts = (id, vals, cur) => vals.forEach(([v, t]) => { const o = el("option", "", t); o.value = v; o.selected = v === cur; $(id).append(o); });
  opts("amt", [[0, "전체"], [300, "300억"], [500, "500억"], [1000, "1,000억"], [1500, "1,500억"], [2000, "2,000억"]], f.amt);
  opts("up", [[0, "전체"], [5, "+5%"], [8, "+8%"], [15, "+15%"]], f.up);
  opts("won", WON.map((v) => [v, won(v)]), f.won);
  opts("rpSp", [[30, "1초에 30초"], [60, "1초에 1분"], [300, "1초에 5분"], [900, "1초에 15분"]], 300);
  $("rpSp").onchange = (e) => { rp.sp = +e.target.value; set("sp", rp.sp); };
  $("buy").checked = f.buy;
  const seg = () => document.querySelectorAll(".seg button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.r === f.r)));
  for (const id of ["amt", "up", "won"]) $(id).onchange = (e) => { f[id] = +e.target.value; set(id, f[id]); crit(); draw(); };
  $("buy").onchange = (e) => { f.buy = e.target.checked; set("buy", f.buy ? "1" : "0"); crit(); draw(); };
  document.querySelectorAll(".seg button").forEach((b) => { b.onclick = () => { f.r = b.dataset.r; set("r", f.r); seg(); draw(); load(); }; });
  $("pause").onclick = () => { paused = !paused; $("pause").setAttribute("aria-pressed", String(paused)); $("pause").textContent = paused ? "계속" : "멈춤"; draw(); state(); };
  seg(); crit(); state();

  let timer = 0;
  const loop = async () => { clearTimeout(timer); if (document.hidden || rp) return; if (await load()) { clearTimeout(timer); if (!rp) timer = setTimeout(loop, end ? 60e3 : 1000); } };
  document.addEventListener("visibilitychange", loop);
  loop().then(loadNews);
  setInterval(() => { if (!document.hidden) loadNews(); }, 60e3);
})();
