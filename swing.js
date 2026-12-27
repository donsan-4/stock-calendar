/* 돈냄새 스윙(swing.html, 12-27 사용자가 지은 이름) — 자료는 server/kiwoom/src/donsan_thememoney.py 가 매일 넥장 뒤 올리는 movers/theme-money.json
 * 줄 하나 = 테마 하나. 막대 20개 = 최근 20거래일 거래대금이 평소(앞 20거래일 평균)의 몇 배인지. 누르면 그날 종목이 펼쳐짐
 * 앞일정 = data/theme-ahead.js. 접힌 줄엔 가장 먼저 오는 것 하나, 펼치면 전부 */
(() => {
  const RECENT = 10, TOP = 4, X = 1.5; // 최근 10거래일(2주) 안에 돈이 들어왔으면 위에, 막대는 4배에서 끝까지 참
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const eok = (v) => (v < 1e4 ? `${Math.round(v).toLocaleString("ko-KR")}억` : `${(v / 1e4).toFixed(1)}조`);
  const pct = (r) => `${r > 0 ? "+" : ""}${r.toFixed(1)}%`;
  const md = (d) => `${+d.slice(5, 7)}.${+d.slice(8)}(${"일월화수목금토"[new Date(`${d}T00:00:00Z`).getUTCDay()]})`;
  const times = (x) => `${x.toFixed(1)}배`;

  // 아직 안 지난 앞일정, 먼저 끝나는 것부터
  const today = new Date(Date.now() + 324e5).toISOString().slice(0, 10);
  const ahead = (n) => ((window.THEME_AHEAD || {})[n] || []).filter((a) => a.end >= today).sort((a, b) => (a.end < b.end ? -1 : 1));
  const plan = (a, tag = "div") => { const e = el(tag, "sw-ah"); e.append(el("b", "", a.w), ` ${a.t}`); return e; };

  // 최근에 돈이 들어온 테마부터, 같은 날이면 더 많이 늘어난 테마부터
  function split(themes, n) {
    const last = (t) => t.hit[t.hit.length - 1] ?? -1;
    const hot = themes.filter((t) => last(t) >= n - RECENT).sort((a, b) => last(b) - last(a) || b.x[last(b)] - a.x[last(a)]);
    return { hot, rest: themes.filter((t) => !hot.includes(t)).sort((a, b) => b.x[n - 1] - a.x[n - 1]) };
  }

  function row(t, F) {
    const n = F.days.length, last = t.hit[t.hit.length - 1], hot = last >= n - RECENT, k = hot ? last : n - 1;
    const box = el("details", "sw-row"), sum = el("summary"), a = el("div", "sw-a"), bars = el("div", "sw-bars");
    const cnt = t.hit.filter((i) => i >= n - RECENT).length;
    const nm = el("div", "sw-nm", t.n);
    if (cnt > 1) nm.append(el("span", "sw-cnt", `2주에 ${cnt}번`));
    const line = el("div", "sw-x");
    line.append(`${md(F.days[k])} 평소의 `, el("b", hot ? "hot" : "", times(t.x[k])));
    a.append(nm, line, el("div", "sw-sub", `${eok(t.amt[k])}, 평균 ${pct(t.ch[k])}`));
    t.x.forEach((x, i) => {
      const b = el("i", t.hit.includes(i) ? "hit" : x >= X && x >= X * F.mkt[i] && t.ch[i] < 0 ? "dn" : "");
      b.style.height = `${Math.max(3, Math.min(x, TOP) / TOP * 100)}%`;
      b.title = `${md(F.days[i])} ${times(x)}, ${eok(t.amt[i])}, ${pct(t.ch[i])}`;
      bars.append(b);
    });
    sum.append(a, bars);
    const A = ahead(t.n), tb = el("div", "sw-st");
    if (A.length) sum.append(plan(A[0]));
    for (const p of A) {
      if (!p.src) { if (p !== A[0]) tb.append(plan(p)); continue; }
      const l = p === A[0] ? el("a", "sw-ah", "앞일정 기사 보기") : plan(p, "a");
      l.href = p.src; l.target = "_blank"; l.rel = "noopener"; tb.append(l);
    }
    tb.append(el("p", "sw-sub", `${md(F.days[t.at])} ${t.cnt}종목 중 ${t.wide}종목이 평소의 1.5배를 넘었어요`));
    for (const [code, name, x, amt, ch] of t.st) {
      const r = el("a", "sw-s");
      r.href = `https://m.stock.naver.com/domestic/stock/${code}/total`; r.target = "_blank"; r.rel = "noopener";
      r.append(el("span", "nm", name), el("span", x >= X ? "x on" : "x", times(x)), el("span", "am", eok(amt)), el("span", ch > 0 ? "up" : ch < 0 ? "down" : "", pct(ch)));
      tb.append(r);
    }
    box.append(sum, tb);
    return box;
  }

  function draw(F) {
    const { hot, rest } = split(F.themes, F.days.length);
    $("swDay").textContent = `${md(F.date)} 마감`;
    $("swMsg").hidden = hot.length > 0;
    $("swMsg").textContent = "최근 2주 동안 돈이 갑자기 들어온 테마가 없어요.";
    $("swHot").replaceChildren(...hot.map((t) => row(t, F)));
    $("swRest").replaceChildren(...rest.map((t) => row(t, F)));
    $("swMoreN").textContent = `${rest.length}개`;
    $("swMore").hidden = !rest.length; $("swRule").hidden = false;
  }

  $("themeBtn").addEventListener("click", () => {
    const r = document.documentElement, dark = r.dataset.theme ? r.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    r.dataset.theme = dark ? "light" : "dark";
    try { localStorage.setItem("sc:theme", JSON.stringify(r.dataset.theme)); } catch {}
  });
  window.dsMovers("movers/theme-money.json").then((F) => { if (!F?.themes?.length) throw 0; draw(F); })
    .catch(() => { $("swMsg").textContent = "아직 자료가 없어요. 매일 밤 9시쯤 올라와요."; });
})();
