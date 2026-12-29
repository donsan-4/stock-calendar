/* 순간체결(tick.html)에 테마 입히기 + 테마째 터지는 것 묶기
 *  - Names: 종목 → 테마. 실시간 주도테마와 같은 엔진(radar.js)에 그 시각까지의 장중 기록을 넣어 얻음(사람이 정한 테마도 그대로 따라옴)
 *  - Bursts: 체결을 시각 순으로 넣으면 '같은 테마 종목이 같이 터진 때'를 모음
 *    같은 테마에서 SPAN 안에 큰 매수가 EACH 넘게 들어온 종목이 2개 이상이고, 합쳐서 SUM 을 넘으면 돈쏠림.
 *    평소 대비 몇 배는 안 봄(12-25 사용자 "평소의 5배 이런건 빼버려"). 값은 12월 기록 시험 전의 잠정치 */
(() => {
  const SPAN = 30e3, EACH = 30000 /* 만원 = 3억 */, SUM = 200000 /* 20억 */, JOIN = 60e3;

  class Bursts {
    // themeOf(코드, 번호) → 테마 이름 또는 null, ok(체결) → 고른 종목 기준에 맞나
    constructor(themeOf, ok) { Object.assign(this, { themeOf, ok, by: new Map(), open: new Map(), all: [] }); }
    push(e) {
      const [at, , code, , qty, man, auction] = e;
      if (auction || qty <= 0 || !this.ok(e)) return;
      const th = this.themeOf(code, at);
      if (!th) return;
      let q = this.by.get(th);
      if (!q) this.by.set(th, (q = []));
      q.push([at, code, man]);
      while (q[0][0] <= at - SPAN) q.shift();
      let g = this.open.get(th);
      if (g && at - g.last > JOIN) { this.open.delete(th); g = null; }
      const st = new Map();
      for (const [, c, v] of q) st.set(c, (st.get(c) || 0) + v);
      const big = [...st].filter(([, v]) => v >= EACH), on = big.length > 1 && big.reduce((a, [, v]) => a + v, 0) >= SUM;
      if (!g) {
        if (!on) return;
        g = { th, at, last: at, st: new Map(big) };
        this.open.set(th, g); this.all.push(g);
        return;
      }
      if (on) g.last = at;
      if (at - g.last > SPAN) return;
      if (g.st.has(code)) g.st.set(code, g.st.get(code) + man);
      else if (st.get(code) >= EACH) g.st.set(code, st.get(code));
    }
  }

  /* 한 종목이 세게 터진 것(10초 돈쏠림)도 그 테마의 돈쏠림으로 침(12-25 사용자 "한놈이 많이터져도 써야지"). 같은 테마가 1분 안에 이어지면 한 줄.
     all = Bursts.all, solos = [{ at, code, th, man(10초 금액, 만원) }], ev = 최근 큰 체결(그때 같이 산 같은 테마 종목을 옆에 적음), themeOf(코드, 번호)
     → [{ th, at, last, st, pair: 여러 종목이 같이 터졌나 }] 시각 순 */
  function mix(all, solos, ev, themeOf) {
    const L = [...all.map((g) => ({ th: g.th, at: g.at, last: g.last, st: new Map(g.st), pair: true })), ...solos.map((s) => ({ th: s.th, at: s.at, last: s.at, st: new Map([[s.code, s.man]]), pair: false }))].sort((a, b) => a.at - b.at);
    const out = [], open = new Map();
    for (const g of L) {
      const p = open.get(g.th);
      if (!p || g.at - p.last > JOIN) { open.set(g.th, g); out.push(g); continue; }
      p.last = Math.max(p.last, g.last); p.pair ||= g.pair;
      for (const [c, v] of g.st) p.st.set(c, Math.max(v, p.st.get(c) || 0));
    }
    for (const g of out) {
      if (g.pair) continue;
      const by = new Map();
      for (const [at, , c, , qty, man, auction, up] of ev) if (!auction && qty > 0 && up >= 2 && !g.st.has(c) && at > g.at - SPAN && at <= g.last + SPAN && themeOf(c, at) === g.th) by.set(c, (by.get(c) || 0) + man);
      for (const [c, v] of by) g.st.set(c, v);
    }
    return out;
  }

  class Names {
    constructor(day) { Object.assign(this, { day, file: null, news: {}, memo: {}, at: new Map(), old: new Map() }); }
    async load() {
      const get = (p) => window.dsMovers(p).catch(() => null), d = this.day;
      const own = async (now, past) => { const f = await get(now); return f?.date === d ? f : await get(past); };
      const [f, p, news, th, group, auto] = await Promise.all([own("intraday/kis-latest.json", `intraday/kis-${d}.json`), own("intraday/kis-pre.json", `intraday/kis-pre-${d}.json`),
        get(`intraday/radar-news-${d}.json`), get(`intraday/radar-theme-${d}.json`), get(`intraday/radar-group-${d}.json`), window.AUTO_TH || get("themes-auto.json")]);
      const file = window.Radar.withPre(f?.date === d ? f : null, p?.date === d ? p : null);
      if (file) this.file = file; // 한 번 못 받으면 앞에 받은 것 그대로
      this.side = { RADAR_THEME: th || {}, RADAR_GROUP: group, AUTO_TH: auto || {} };
      this.news = news || this.news;
      this.memo = {}; this.at.clear(); this.old.clear();
      this.ts = (this.file?.snaps || []).filter((x) => x.s?.length).map((x) => x.t);
      return this;
    }
    // 그 시각 지수 등락률 [코스피, 코스닥] 또는 null
    index(hm) {
      let v = null;
      for (const x of this.file?.snaps || []) if (x.t > hm) break; else if (x.idx?.KOSPI && x.idx.KOSDAQ) v = [x.idx.KOSPI[1], x.idx.KOSDAQ[1]];
      return v;
    }
    // 'HH:MM' 까지의 기록으로 본 테마들: { all: 종목 → 테마, no: 테마 → 몇 위, sum: 테마 → 하루 거래대금(억) }
    view(hm) {
      if (!this.file || !this.ts.length) return null;
      let k = this.ts[0];
      for (const t of this.ts) if (t <= hm) k = t; else break;
      if (!this.at.has(k)) {
        Object.assign(window, this.side);
        let R = null;
        try { R = window.Radar.build(this.file, window, this.news, k, this.memo); } catch {}
        // 12-29 사용자 "이거왜 다르냐": 실시간 주도테마처럼 신규주(상장 며칠 된 종목, 엔진은 테마 돈에서 뺌)도 한 테마로 대금 순위에 넣음(radar-live.js withIpo와 같게)
        let L = R ? [...R.themes] : [];
        const ip = (R?.ipo || []).filter((x) => x.amt >= 300);
        if (ip.length) { L.push({ name: "신규주", sum: ip.reduce((a, x) => a + x.amt, 0), stocks: [...ip].sort((a, b) => b.amt - a.amt) }); L.sort((a, b) => b.sum - a.sum); }
        const all = R ? { ...R.all } : null; if (all) for (const x of ip) all[x.name] = "신규주";
        this.at.set(k, R && { all, no: new Map(L.map((g, i) => [g.name, i + 1])), sum: new Map(L.map((g) => [g.name, g.sum])), who: new Map(L.map((g) => [g.name, (g.stocks || []).map((x) => x.name)])) });
      }
      return this.at.get(k);
    }
    of(name, hm) {
      const all = this.view(hm)?.all;
      if (all && Object.hasOwn(all, name)) return this.show(all[name]);
      // 그 시각 주도테마 목록에 없는 종목: 같은 후보 표에서 첫 후보
      if (!this.old.has(name)) {
        let t = null;
        try { Object.assign(window, this.side); const c = window.Radar.cands(name, window.Radar.dict(window, this.day), this.news); t = c.lock || c.list[0] || null; } catch {}
        this.old.set(name, t);
      }
      return this.show(this.old.get(name));
    }
    show(t) { return t && !/개별/.test(t) ? t : null; }
    themes(hm) { return [...(this.view(hm)?.no.keys() || [])].filter((t) => this.show(t)); } // 그 시각 주도테마 순위대로
    who(th, hm) { return this.view(hm)?.who.get(th) || []; } // 그 테마를 끌고 가는 종목 이름(실시간 주도테마 카드 순서)
    sum(th, hm) { return this.view(hm)?.sum.get(th) || 0; } // 실시간 주도테마 카드에 적힌 금액 그대로(억)
    no(th, hm) { return this.view(hm)?.no.get(th) || 0; }
  }
  // 12-29 사용자 "한화솔루션 oci홀딩스는 태양광이지": 엔진은 태양광을 '신재생에너지'로 합쳐 셈 → 그날 사람이 지정한 이름이 2종목↑이면 화면엔 그 이름(주도테마 카드와 같음)
  const kday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  function label(th, who) { // who = 그 테마 카드 종목 이름: 절반 넘게 기본값이 태양광이면 태양광(주도테마 카드와 같음)
    if (!th) return th;
    const F = window.SECTOR_FIX || {}, sun = (who || []).filter((n) => F[n] === "태양광").length;
    if (th === "신재생에너지" && sun >= 2 && sun * 2 > who.length) return "태양광";
    const td = (window.SECTOR_TODAY || {})[kday()] || {}, c = new Map();
    for (const v of Object.values(td)) { if (v === th) continue; let k = v; try { k = window.Radar.canon(v) || v; } catch {} if (k === th) c.set(v, (c.get(v) || 0) + 1); }
    const b = [...c.entries()].sort((x, y) => y[1] - x[1])[0];
    return b && b[1] >= 2 ? b[0] : th;
  }
  // 12-29 사용자 "oci 태양광이라고": 아침에 열어 둔 화면이 옛 테마표(data/sectormap.js)와 엔진(radar.js)을 계속 씀
  //  → 3분마다 sw.js 캐시 이름을 보고 바뀌면 두 파일만 새로 받아 바꿔 끼움(새로 고침 없이, 보던 기록과 소리 그대로). 다음 테마 계산부터 새 표
  (() => {
    let first = "";
    const ver = () => fetch("sw.js?vw=1", { cache: "no-store" }).then((r) => (r.ok ? r.text() : "")).then((t) => (t.match(/donsan-v\d+/) || [""])[0]).catch(() => "");
    const load = (src) => new Promise((ok) => { const x = document.createElement("script"); x.src = src; x.onload = x.onerror = () => { x.remove(); ok(); }; document.head.append(x); });
    async function check() {
      const v = await ver(); if (!v) return;
      if (!first) { first = v; return; }
      if (v === first) return;
      first = v;
      await load(`data/sectormap.js?v=${v}`); await load(`radar.js?v=${v}`);
      window.dispatchEvent(new Event("tick-themes"));
    }
    if (typeof document !== "undefined" && "fetch" in window) { setTimeout(check, 5000); setInterval(check, 3 * 60000); }
  })();
  window.TickTheme = { Bursts, Names, SPAN, mix, label };
})();
