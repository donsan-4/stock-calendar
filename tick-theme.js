/* 순간체결(tick.html)에 테마 입히기 + 테마째 터지는 것 묶기
 *  - Names: 종목 → 테마. 실시간 주도테마와 같은 엔진(radar.js)에 그 시각까지의 장중 기록을 넣어 얻음(사람이 정한 테마도 그대로 따라옴)
 *  - Bursts: 체결을 시각 순으로 넣으면 '같은 테마 종목이 같이 터진 때'를 모음
 *    한 종목이 터짐 = SPAN 안에 매수가 MIN 넘게 + 그 종목의 직전 10분 흐름보다 MULT배 넘게(늘 돈이 도는 대형주가 계속 뜨지 않게)
 *    테마 단위 돈쏠림 = 그런 종목이 TOGETHER 안에 2개 이상. 값은 12월 기록 시험 전의 잠정치 */
(() => {
  const SPAN = 10e3, MIN = 30000 /* 만원 = 3억 */, MULT = 5, TOGETHER = 30e3, JOIN = 60e3, BASE = 600e3;

  class Bursts {
    // themeOf(코드, 번호) → 테마 이름 또는 null, ok(체결) → 고른 종목 기준에 맞나
    constructor(themeOf, ok) { Object.assign(this, { themeOf, ok, by: new Map(), hit: new Map(), open: new Map(), all: [], first: 0 }); }
    push(e) {
      const [at, , code, , qty, man, auction] = e;
      if (auction || qty <= 0) return;
      this.first ||= at;
      let q = this.by.get(code);
      if (!q) this.by.set(code, (q = []));
      q.push([at, man]);
      while (q[0][0] <= at - BASE - SPAN) q.shift();
      let sum = 0, before = 0;
      for (const [t, v] of q) if (t > at - SPAN) sum += v; else before += v;
      const th = this.ok(e) ? this.themeOf(code, at) : null;
      if (!th) return;
      let g = this.open.get(th);
      if (g && at - g.last > JOIN) { this.open.delete(th); g = null; }
      const slots = Math.max(6, Math.min(BASE, at - SPAN - this.first) / SPAN); // 직전 10분을 10초 칸으로(기록이 짧으면 있는 만큼, 적어도 1분)
      if (sum >= MIN && sum >= MULT * (before / slots)) {
        let h = this.hit.get(th);
        if (!h) this.hit.set(th, (h = new Map()));
        h.set(code, { at, sum });
        for (const [c, x] of h) if (x.at < at - TOGETHER) h.delete(c);
        if (g) { g.last = at; if (!g.st.has(code)) { g.st.set(code, sum); return; } }
        else if (h.size > 1) {
          g = { th, at, last: at, st: new Map([...h].map(([c, x]) => [c, x.sum])) };
          this.open.set(th, g); this.all.push(g);
          return;
        }
      }
      if (g && g.st.has(code) && at - g.last <= TOGETHER) g.st.set(code, g.st.get(code) + man);
    }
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
    // 'HH:MM' 까지의 기록으로 본 테마들: { all: 종목 → 테마, no: 테마 → 몇 위 }
    view(hm) {
      if (!this.file || !this.ts.length) return null;
      let k = this.ts[0];
      for (const t of this.ts) if (t <= hm) k = t; else break;
      if (!this.at.has(k)) {
        Object.assign(window, this.side);
        let R = null;
        try { R = window.Radar.build(this.file, window, this.news, k, this.memo); } catch {}
        this.at.set(k, R && { all: R.all, no: new Map(R.themes.map((g, i) => [g.name, i + 1])) });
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
    no(th, hm) { return this.view(hm)?.no.get(th) || 0; }
  }
  window.TickTheme = { Bursts, Names, TOGETHER };
})();
