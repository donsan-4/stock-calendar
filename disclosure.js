/* 주요 공시: disclosure-data 브랜치의 disclosure.json(장중 약 2분마다 자동 갱신)을 읽어 보여줍니다.
 * ?demo=1 을 붙이면 화면 확인용 예시(data/disclosure-demo.json)를 씁니다. */
(() => {
  "use strict";
  const DEMO = /[?&]demo=1/.test(location.search);
  const SRC = DEMO ? "data/disclosure-demo.json" : "https://raw.githubusercontent.com/donsan-4/stock-calendar/disclosure-data/disclosure.json";
  const RATIO_SHOW = 10, RATIO_BOLD = 30; // 수주: 매출 대비 10% 미만은 기본 숨김, 30% 이상 굵게
  const KST = 9 * 3600e3;
  const GROUPS = [
    { id: "all", name: "전체" },
    { id: "warn", name: "시장경보", cats: ["시장경보"] },
    { id: "order", name: "수주", cats: ["수주"] },
    { id: "earn", name: "실적", cats: ["실적"] },
    { id: "ret", name: "주주환원", cats: ["무상증자", "자사주", "공개매수"] },
    { id: "biz", name: "경영사항", cats: ["경영사항", "최대주주변경", "경영권분쟁"] },
    { id: "risk", name: "자금조달·위험", cats: ["유상증자", "CB·BW", "감자", "자사주처분", "계약해지", "거래정지·위험"] },
  ];
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const kst = (t) => new Date(Date.parse(t) + KST).toISOString();
  const WD = "일월화수목금토";
  const dayLabel = (d) => `${+d.slice(4, 6)}.${+d.slice(6, 8)}(${WD[new Date(`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}T00:00:00Z`).getUTCDay()]})`;
  const eok = (n) => {
    if (n == null) return null;
    const e = n / 1e8;
    return e >= 10000 ? `${(e / 10000).toFixed(e >= 100000 ? 0 : 1)}조` : `${e >= 100 ? Math.round(e).toLocaleString("ko-KR") : e.toFixed(e >= 10 ? 0 : 1)}억`;
  };

  // 테마 전환 (캘린더와 같은 저장값 공유)
  const mq = matchMedia("(prefers-color-scheme: dark)");
  const isDark = () => (document.documentElement.dataset.theme || (mq.matches ? "dark" : "light")) === "dark";
  const syncTheme = () => document.querySelector('meta[name="theme-color"]').setAttribute("content", isDark() ? "#07100d" : "#f3f4f1");
  $("themeBtn").addEventListener("click", () => {
    const next = isDark() ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("sc:theme", JSON.stringify(next)); } catch {}
    syncTheme();
  });
  syncTheme();

  let DATA = null, day = null, group = "all", small = false;
  try { small = localStorage.getItem("sc:dcSmall") === "1"; } catch {}
  $("dcSmall").checked = small;
  $("dcSmall").addEventListener("change", (e) => { small = e.target.checked; try { localStorage.setItem("sc:dcSmall", small ? "1" : "0"); } catch {} render(); });

  const visible = (x) => small || x.cat !== "수주" || x.ratio == null || x.ratio >= RATIO_SHOW;

  function row(x) {
    const time = kst(x.seen).slice(11, 16);
    const stock = x.code
      ? `<a class="dc-corp" href="https://finance.naver.com/item/main.naver?code=${esc(x.code)}" target="_blank" rel="noopener">${esc(x.corp)}</a>`
      : `<span class="dc-corp">${esc(x.corp)}</span>`;
    let facts = "";
    if (x.cat === "수주") {
      const bits = [];
      if (x.amt != null) bits.push(`계약 <b>${eok(x.amt)}</b>`);
      if (x.ratio != null) bits.push(`매출 대비 <b class="${x.ratio >= RATIO_BOLD ? "dc-big" : ""}">${x.ratio.toLocaleString("ko-KR", { maximumFractionDigits: 1 })}%</b>`);
      if (x.party) bits.push(`상대: ${esc(x.party)}`);
      if (x.what) bits.push(esc(x.what));
      if (bits.length) facts = `<div class="dc-facts">${bits.join('<span class="dc-dot">·</span>')}</div>`;
    }
    const title = x.title.replace(/^주요사항보고서/, "");
    return `<li class="dc-item tone-${x.tone}">
      <span class="dc-time">${time}</span>
      <div class="dc-body">
        <div class="dc-top">${stock}<span class="dc-mkt">${esc(x.mkt)}</span><span class="dc-cat">${esc(x.cat)}</span>${x.sub ? '<span class="dc-sub">자회사</span>' : ""}</div>
        <a class="dc-title" href="${x.url ? esc(x.url) : `https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${esc(x.no)}`}" target="_blank" rel="noopener">${esc(title)} ↗</a>
        ${facts}
      </div>
    </li>`;
  }

  function render() {
    const items = DATA.items.filter((x) => x.d === day);
    const g = GROUPS.find((x) => x.id === group);
    const count = (gg) => items.filter((x) => visible(x) && (!gg.cats || gg.cats.includes(x.cat))).length;
    $("dcChips").innerHTML = GROUPS.map((gg) => `<button data-g="${gg.id}" aria-pressed="${gg.id === group}">${gg.name} <small>${count(gg)}</small></button>`).join("");
    // 화면에 찍히는 시각 순(최신 먼저). 파일은 접수번호 순이라 시장별로 시각이 뒤섞임(12-23)
    const list = items.filter((x) => visible(x) && (!g.cats || g.cats.includes(x.cat))).sort((a, b) => String(b.seen).localeCompare(String(a.seen)) || String(b.no).localeCompare(String(a.no)));
    const hidden = items.filter((x) => !visible(x) && (!g.cats || g.cats.includes(x.cat))).length;
    $("dcRows").innerHTML = list.length
      ? `<ul class="dc-ul">${list.map(row).join("")}</ul>`
      : `<p class="dc-none">이 날 해당 공시가 없어요.</p>`;
    if (hidden) $("dcRows").insertAdjacentHTML("beforeend", `<p class="dc-hidden">매출 대비 10% 미만 수주 ${hidden}건은 숨겼어요.</p>`);
  }

  function setup() {
    const days = [...new Set(DATA.items.map((x) => x.d))].sort().reverse().slice(0, 7);
    if (!days.length) { $("dcEmpty").hidden = false; return; }
    day = days[0];
    $("dcList").hidden = false;
    $("dcDays").innerHTML = days.map((d, i) => `<button data-d="${d}" aria-pressed="${i === 0}">${i === 0 ? "오늘" : dayLabel(d)}</button>`).join("");
    if (days[0] !== kst(new Date().toISOString()).slice(0, 10).replace(/-/g, "")) $("dcDays").firstElementChild.textContent = dayLabel(days[0]);
    $("dcDays").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      day = b.dataset.d;
      $("dcDays").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b));
      render();
    });
    $("dcChips").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      group = b.dataset.g; render();
    });
    render();
  }

  // raw.githubusercontent.com 은 주소 꼬리표(?t=)를 무시하고 지역별로 최대 5분 캐시함 → 폰에서 옛 공시가 보임(2026-12-03).
  // GitHub API(캐시 1분, 같은 내용이면 304라 횟수 제한에도 안 걸림)로 먼저 읽고, 안 되면 raw 로.
  const API = "https://api.github.com/repos/donsan-4/stock-calendar/contents/disclosure.json?ref=disclosure-data";
  // 12-09: 중계 서버(relay.js)가 있으면 그걸로 최신 번호 → 고정 주소(한도 없음, 받자마자 최신)
  const load = () => (DEMO ? Promise.reject(0) : window.dsFile ? window.dsFile("disclosure-data", "disclosure.json")
    : fetch(API, { headers: { Accept: "application/vnd.github.raw" }, cache: "no-cache" }).then((r) => (r.ok ? r.json() : Promise.reject(r.status))))
    .catch(() => fetch(`${SRC}?t=${Math.floor(Date.now() / 60000)}`, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : Promise.reject(r.status))));
  load()
    .then((j) => {
      DATA = j;
      $("dcDemo").hidden = !j.demo;
      const u = kst(j.updated);
      $("dcTime").textContent = `${+u.slice(5, 7)}.${+u.slice(8, 10)} ${u.slice(11, 16)} 확인 · 출처 DART`;
      setup();
    })
    .catch(() => { $("dcEmpty").hidden = false; });
})();
