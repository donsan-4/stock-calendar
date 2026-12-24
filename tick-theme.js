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
    themes(hm) { return [...(this.view(hm)?.no.keys() || [])].filter((t) => this.show(t)); } // 그 시각 주도테마 순위대로
    no(th, hm) { return this.view(hm)?.no.get(th) || 0; }
  }
  window.TickTheme = { Bursts, Names, SPAN };
})();
