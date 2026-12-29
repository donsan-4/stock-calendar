/* 지금 이슈 전체 순위(issues.html) — 자료는 issue-data 브랜치 issues.json(tools/issues.mjs), 등락률은 화면에서 movers-data 로 붙임
 * 12-29 공개 전: issues.html#me 로 한 번 연 기기에서만 보임(주도테마 탭의 한 줄도 같은 표시를 봄, app.js issueChip). 비밀 자료는 아니고 아직 안 내놓은 화면이라 가려 둔 것.
 *   공개할 때: 여기 ON 확인과 app.js 의 같은 확인, issues.html 의 noindex 를 지우고 relay/src/watch.js 에 화면과 자료 점검을 넣을 것 */
(() => {
  const KEY = "ds:issue", OLD = 90 * 60e3; // 마지막으로 묶은 지 90분이 넘으면 안 보여 줌
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const http = (u) => (/^https?:\/\//.test(u) ? u : "#");
  const hm = (t) => new Date(t + 9 * 36e5).toISOString().slice(11, 16);
  // 스냅샷 여러 파일 → 종목 이름별 가장 최근 등락률과 코드. 장전 08시대는 NXT, 낮은 통합, 저녁은 애프터 값이 자연히 맨 앞에 옴
  function ratesOf(files, names) {
    const all = files.filter((f) => f?.date && f.snaps).flatMap((f) => f.snaps.map((s) => [`${f.date} ${s.t}`, s])).sort((a, b) => (a[0] < b[0] ? 1 : -1)), day = all[0]?.[0].slice(0, 10), out = {};
    for (const [k, s] of all) {
      if (k.slice(0, 10) !== day) break;
      for (const part of ["s", "up", "dn", "vw"]) for (const r of s[part] || []) if (names.has(r[1]) && !out[r[1]] && Number.isFinite(r[2])) out[r[1]] = { code: r[0], rate: r[2] };
      if (Object.keys(out).length === names.size) break;
    }
    return out;
  }
  const mv = (m) => (m === "new" ? `<span class="is-mv new">새로</span>` : m > 0 ? `<span class="is-mv up" aria-label="${m}계단 상승">▲${m}</span>` : m < 0 ? `<span class="is-mv dn" aria-label="${-m}계단 하락">▼${-m}</span>` : "");
  window.DsIssue = { ratesOf, mv, KEY, OLD };
  const $ = (id) => document.getElementById(id);
  if (!$("isList")) return;

  $("themeBtn")?.addEventListener("click", () => {
    const r = document.documentElement, dark = r.dataset.theme ? r.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    r.dataset.theme = dark ? "light" : "dark";
    try { localStorage.setItem("sc:theme", JSON.stringify(r.dataset.theme)); } catch {}
  });
  try {
    if (location.hash === "#me") { localStorage.setItem(KEY, "1"); history.replaceState(null, "", location.pathname); }
    if (location.hash === "#off") { localStorage.removeItem(KEY); history.replaceState(null, "", location.pathname); }
  } catch {}
  let ON = false; try { ON = localStorage.getItem(KEY) === "1"; } catch {}
  const none = (t) => { $("isNone").textContent = t; $("isNone").hidden = false; $("isList").hidden = $("isNote").hidden = $("isLead").hidden = true; $("isAt").textContent = ""; };
  if (!ON) return none("아직 준비하고 있는 화면이에요");

  const COLOR = { 정보보안: "#3f9f7f", 로봇: "#d9a520", 자동차: "#d9a520", 희토류: "#9a7f62", 바이오: "#2ba3a3", 의료AI: "#7a8fd0", 반도체: "#4a90d9", 디스플레이: "#4a90d9", "AI, 소프트웨어": "#e08a4a", 우주항공: "#8a6fc0", 원전: "#8a6fc0", "2차전지": "#a9bf3f", 에너지: "#b98a4a", 방산: "#7e8a2e" };
  const open = new Set();
  let D = null, RATE = {};
  function draw() {
    if (!D?.items?.length || Date.now() - D.at > OLD) return none("지금은 묶인 이슈가 없어요. 잠시 뒤에 다시 봐 주세요");
    const stock = (n) => { const x = RATE[n], code = x?.code || window.STOCK_CODES?.[n];
      return `<a href="${code ? `https://m.stock.naver.com/domestic/stock/${esc(code)}/total` : `https://m.search.naver.com/search.naver?query=${encodeURIComponent(n + " 주가")}`}" target="_blank" rel="noopener">${esc(n)}${x ? ` <b class="${x.rate > 0 ? "up" : x.rate < 0 ? "dn" : ""}">${x.rate > 0 ? "+" : ""}${x.rate.toFixed(2)}%</b>` : ""}</a>`; };
    $("isList").innerHTML = D.items.map((d, i) => `<article class="is-row"><span class="is-rk">${i + 1}</span><div><h3>${esc(d.t)}</h3>${d.w ? `<p class="is-w">${esc(d.w)}</p>` : ""}${d.th || d.s?.length ? `<div class="is-st">${d.th ? `<span class="is-tag" style="--t:${COLOR[d.th] || "#8b9490"}">${esc(d.th)}</span>` : ""}${(d.s || []).map(stock).join("")}</div>` : ""}
      <button class="is-ft" type="button" data-id="${esc(d.id)}" aria-expanded="${open.has(d.id)}" aria-controls="o-${esc(d.id)}"><span>언론사 ${+d.c}곳</span>${mv(d.m)}<u>기사 ${open.has(d.id) ? "접기" : "보기"}</u></button>
      <div class="is-op" id="o-${esc(d.id)}"${open.has(d.id) ? "" : " hidden"}>${(d.n || []).map((n) => `<a href="${esc(http(n[3]))}" target="_blank" rel="noopener">${esc(n[0])}<span>${esc(n[1])} ${hm(n[2])}</span></a>`).join("")}${d.q ? `<a class="is-dict" href="themes.html?q=${encodeURIComponent(d.th)}">테마사전에서 ${esc(d.th)} 관련주 보기</a>` : ""}</div></div></article>`).join("");
    $("isNote").textContent = `최근 ${D.win}시간에 그 이슈를 다룬 언론사 수로 순위를 매기고, 화살표는 한 시간 전 순위와 비교한 거예요. 증권사 목표가와 시장과 상관없는 기사는 뺐어요.`;
    $("isAt").textContent = hm(D.t); $("isNone").hidden = true; $("isList").hidden = $("isNote").hidden = $("isLead").hidden = false;
  }
  $("isList").addEventListener("click", (e) => {
    const b = e.target.closest(".is-ft"); if (!b) return;
    const on = !open.has(b.dataset.id); open[on ? "add" : "delete"](b.dataset.id);
    b.setAttribute("aria-expanded", String(on)); b.querySelector("u").textContent = on ? "기사 접기" : "기사 보기"; b.nextElementSibling.hidden = !on;
  });
  async function load() {
    let j = null; try { j = await window.dsFile("issue-data", "issues.json"); } catch {}
    if (j?.items) D = j;
    draw();
    const names = new Set((D?.items || []).flatMap((x) => x.s || []));
    if (!names.size) return;
    const files = await Promise.all(["kis-latest", "latest", "kis-pre", "kis-after"].map((f) => window.dsMovers(`intraday/${f}.json`).catch(() => null)));
    RATE = { ...RATE, ...ratesOf(files, names) }; draw();
  }
  load();
  setInterval(() => document.visibilityState === "visible" && load(), 60e3);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && load());
})();
