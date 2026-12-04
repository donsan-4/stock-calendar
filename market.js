/* 상단 시장 지표 띠: market-data 브랜치의 market.json(장중 약 1분, 그 외 5분마다 자동 갱신)을 읽어 보여줍니다. */
(() => {
  "use strict";
  const SRC = "https://raw.githubusercontent.com/donsan-4/stock-calendar/market-data/market.json";
  const box = document.getElementById("market");
  if (!box) return;

  const nf = (n, d) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const kst = (t) => {
    const p = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(t));
    const g = (k) => p.find((x) => x.type === k)?.value;
    return { md: `${g("month")}/${g("day")}`, hm: `${g("hour")}:${g("minute")}` };
  };
  const priceTxt = (it) => {
    if (it.kind === "yield") return nf(it.price, 3) + "%";
    if (it.kind === "usd") return "$" + nf(it.price, it.price >= 10000 ? 0 : 2);
    return nf(it.price, 2);
  };
  const chgTxt = (it) => {
    if (it.chg == null) return "";
    const s = it.chg > 0 ? "+" : "";
    if (it.kind === "yield") return `${s}${(it.chg * 100).toFixed(1)}bp`;
    return s + nf(it.chg, Math.abs(it.chg) >= 1000 ? 0 : 2);
  };
  const spark = (it) => {
    const v = it.spark || [];
    if (v.length < 2) return "";
    const all = it.prev != null ? v.concat(it.prev) : v;
    const lo = Math.min(...all), hi = Math.max(...all), rng = hi - lo || 1;
    const W = 60, H = 22, y = (x) => (H - 2 - ((x - lo) / rng) * (H - 4)).toFixed(1);
    const pts = v.map((x, i) => `${((i / (v.length - 1)) * W).toFixed(1)},${y(x)}`).join(" ");
    const base = it.prev != null ? `<line x1="0" x2="${W}" y1="${y(it.prev)}" y2="${y(it.prev)}" class="mk-base"/>` : "";
    return `<svg class="mk-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${base}<polyline points="${pts}"/></svg>`;
  };

  function render(data) {
    const items = (data.items || []).filter((it) => it.price != null);
    if (!items.length) return;
    const now = kst(data.updated);
    box.innerHTML = `
      <div class="mk-head"><span class="mk-l"><span class="eyebrow">시장 지표</span><a class="mk-map" href="https://finviz.com/map" target="_blank" rel="noopener" data-goatcounter-click="out-finviz-map" title="미국 S&amp;P500 종목 지도 (finviz, 새 창)">미장 지도<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h9v9M18 6 6 18"/></svg></a></span><span class="mk-time">${now.md} ${now.hm} 기준 · 지연 시세</span></div>
      <div class="mk-row">${items.map((it) => {
        const dir = it.pct > 0 ? "up" : it.pct < 0 ? "down" : "flat";
        const closed = it.stale || !it.time || data.updated - it.time > 40 * 60 * 1000;
        const arrow = dir === "up" ? "▲" : dir === "down" ? "▼" : "";
        return `<a class="mk-item ${dir}" href="https://kr.investing.com/${it.inv}" target="_blank" rel="noopener" title="${it.name} · 인베스팅닷컴에서 보기">
          <span class="mk-name">${it.name}${closed ? `<i>마감</i>` : ""}</span>
          <span class="mk-price">${priceTxt(it)}</span>
          <span class="mk-chg">${it.kind === "yield" ? `${arrow}${chgTxt(it).replace(/^[+-]/, "")}` : `${it.pct != null ? `${arrow}${Math.abs(it.pct).toFixed(2)}%` : ""} <small>${chgTxt(it)}</small>`}</span>
          ${spark(it)}
        </a>`;
      }).join("")}</div>`;
    box.hidden = false;
  }

  let last = 0;
  async function load() {
    if (Date.now() - last < 50 * 1000) return;
    last = Date.now();
    try {
      const res = await fetch(`${SRC}?t=${Math.floor(Date.now() / 60000)}`, { cache: "no-cache" });
      if (res.ok) render(await res.json());
    } catch {}
  }
  load();
  setInterval(() => document.visibilityState === "visible" && load(), 60 * 1000);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && load());
})();
