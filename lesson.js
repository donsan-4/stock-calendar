/* 1분요약 탭 맨 위: 오늘의 1분 시황 (카드뉴스 넘기기 + 무음 판서 영상)
 * 모바일: [카드뉴스 | 1분 영상] 전환, PC: 카드 넘기기 옆에 영상 나란히 */
(function () {
  const box = document.getElementById("lesson");
  if (!box) return;
  const k = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  // 지난 1분 시황 다시 보기(2차 아이디어 3, 2026-12-06): 오늘까지 올라온 회차 전부, 최신 먼저 (같은 날은 장후 → 장전)
  // 회차 = 손으로 넣은 data/content.js + 자동 1분 시황(brief-data/content.json, 사장님 확인 후 올라간 것). 같은 날·같은 장전/장후면 손으로 넣은 것 우선
  const ord = (c) => c.ord || 1;
  const merge = (auto) => [...(window.CONTENT || []), ...auto.filter((a) => !(window.CONTENT || []).some((c) => c.date === a.date && ord(c) === ord(a)))]
    .filter((c) => c.date <= k).sort((a, b) => b.date.localeCompare(a.date) || ord(b) - ord(a));
  // 12-09 속도: 지난번 받은 자동 회차를 기억해 두었다가 바로 그림(다시 온 사람은 카드가 곧장 뜸, 새 자료 오면 바꿈)
  let cached = [];
  try { cached = JSON.parse(localStorage.getItem("sc:briefCache") || "[]"); if (!Array.isArray(cached)) cached = []; } catch (e) {}
  let past = merge(cached);
  // 12-09: 브랜치 raw 주소는 GitHub가 최대 5분 묵혀서 텔방 알림보다 늦게 보였음 → relay.js(중계 서버 최신 번호 → 고정 주소)로 바로 받음
  // index.html 이 app.js 전에 먼저 받기 시작한 것(window.__briefP)이 있으면 그걸 씀
  (window.__briefP || (window.dsFile ? window.dsFile("brief-data", "content.json")
    : fetch("https://raw.githubusercontent.com/donsan-4/stock-calendar/brief-data/content.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : []))))
    .then((auto) => {
      if (!Array.isArray(auto) || !auto.length) return;
      try { localStorage.setItem("sc:briefCache", JSON.stringify(auto.slice(0, 20))); } catch (e) {}
      const next = merge(auto);
      if (next.length === past.length && JSON.stringify(next[0]) === JSON.stringify(past[0])) return;
      past = next; render(past[0]);
    }).catch(() => {});
  const isPc = () => matchMedia("(min-width: 901px)").matches;
  // 방문한 날 세기 (홈 화면 추가 안내는 세 번째 방문한 날부터, 2차 아이디어 8)
  let visitDays = [];
  try { visitDays = JSON.parse(localStorage.getItem("sc:visitDays") || "[]"); if (!visitDays.includes(k)) { visitDays = [...visitDays, k].slice(-10); localStorage.setItem("sc:visitDays", JSON.stringify(visitDays)); } } catch (e) {}
  let ctrl = null, io = null, archOpen = false;
  if (past.length) render(past[0]);
  function render(C) {
  if (ctrl) ctrl.abort();
  ctrl = new AbortController();
  const sig = { signal: ctrl.signal };
  document.querySelector(".ls-lb")?.remove();
  if (io) { io.disconnect(); io = null; }
  const latest = C === past[0];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const n = C.cards || 0, pad = (i) => String(i).padStart(2, "0");
  const cards = Array.from({ length: n }, (_, i) => `<li class="ls-card"><img src="${C.dir}${pad(i + 1)}.webp" width="1080" height="1350" alt="${esc((C.alts || [])[i] || `${C.label} ${i + 1}번째 카드`)}" ${i > 1 ? 'loading="lazy" decoding="async"' : i === 0 ? 'fetchpriority="high"' : 'decoding="async"'}></li>`).join("");
  const ic = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  // 처음 온 사람에게 이 앱이 뭔지 한 줄 (첫 방문 점검 2, 2026-12-06 사용자 확정 문구). ✕ 누르면 다시 안 보임
  let introOff = true; try { introOff = localStorage.getItem("sc:introOff") === "1"; } catch (e) {}
  const intro = introOff ? "" : `<p class="ls-intro"><span>매일 장 전·후 1분 시황, 돈 몰린 테마와 재료를 정리합니다</span><button type="button" data-introx aria-label="안내 닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></p>`;
  // 다시 올 이유: 다음 1분 시황이 언제 올라오는지 한 줄 (content.js 에 next: "12.8(월) 08:30" 처럼 적으면 그 문구 우선)
  // 기본 = 다음 평일 장 전 (평일 9시 전이고 오늘 시황이 아직 없으면 '오늘 장 전')
  const nextTxt = (() => {
    if (C.next) return C.next;
    const now = new Date(Date.now() + 9 * 3600e3), WD = "일월화수목금토";
    const wk = (d) => d.getUTCDay() % 6 !== 0;
    if (wk(now) && now.getUTCHours() < 9 && C.date < k) return "오늘 장 전";
    if (wk(now) && now.getUTCHours() < 17 && C.date === k && ord(C) === 1) return "오늘 장 후";
    const d = new Date(now); do d.setUTCDate(d.getUTCDate() + 1); while (!wk(d));
    return `${d.getUTCMonth() + 1}.${d.getUTCDate()}(${WD[d.getUTCDay()]}) 장 전`;
  })();
  const pick = past.length > 1 ? `<button type="button" class="ls-pick" data-lsarch aria-expanded="${archOpen}" title="지난 1분 시황 보기">${esc(C.label)}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>` : esc(C.label);
  const arch = past.length > 1 && archOpen ? `<ul class="ls-arch">${past.map((c, i) => `<li><button type="button" data-lspick="${i}"${c === C ? ' aria-current="true"' : ""}><b>${esc(c.label)}</b><span>${esc(c.title || "")}</span></button></li>`).join("")}</ul>` : "";
  box.innerHTML = `<div class="ls-head"><h2>${!latest ? "지난 1분 시황" : C.date === k ? "오늘의 1분 시황" : "최근 1분 시황"}</h2><span class="ls-date">${pick}${latest ? `<span class="ls-upnext"> · 다음 시황 <b>${esc(nextTxt)}</b></span>` : ""}</span>
    ${n && C.video ? `<span class="ls-seg" role="group" aria-label="보기 선택"><button data-lsv="cards" aria-pressed="true">카드뉴스 <em>${n}장</em></button><button data-lsv="video" aria-pressed="false">1분 영상 <em>${esc(C.videoLen || "")}</em></button></span>` : ""}</div>
  <div class="ls-body" data-view="cards">
    ${n ? `<div class="ls-cards"><ol class="ls-track" tabindex="0" aria-label="카드뉴스 ${n}장, 옆으로 넘기기">${cards}</ol>
      <div class="ls-nav"><button class="ls-prev" aria-label="이전 카드">${ic("M15 5l-7 7 7 7")}</button><span class="ls-dots">${Array.from({ length: n }, (_, i) => `<i${i ? "" : ' class="on"'}></i>`).join("")}</span><span class="ls-cnt"><b>1</b> / ${n}</span><button class="ls-next" aria-label="다음 카드">${ic("M9 5l7 7-7 7")}</button></div></div>` : ""}
    ${C.video ? `<div class="ls-video"><video src="${C.dir}${C.video}" poster="${C.dir}${C.poster || ""}" muted loop playsinline preload="none" controls aria-label="${esc(C.label)} 1분 영상 (효과음 있음, 소리는 눌러서 켜기)"></video></div>` : ""}
  </div>
  <div class="ls-acts"><button type="button" class="ls-act" data-lsshare><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M7.5 8.5L12 4l4.5 4.5"/><path d="M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13"/></svg><span>공유하기</span></button><a class="ls-act" href="https://t.me/donsan4" target="_blank" rel="noopener" data-goatcounter-click="out-telegram-lesson" data-goatcounter-title="1분 시황 아래 텔레그램 버튼"><svg class="tg-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M21.5 4.2 2.9 11.4c-.9.4-.9 1.6.1 1.9l4.6 1.4 1.8 5.6c.2.7 1.1.9 1.6.4l2.6-2.5 4.7 3.5c.6.4 1.4.1 1.6-.6L22.9 5.6c.2-1-.6-1.7-1.4-1.4zM9.2 14.3l8.6-7.6-6.8 8.9-.3 3.2z"/></svg><span>매일 받기(텔레)</span></a></div>`;
  // 홈 화면 추가 안내(2차 아이디어 8): 세 번째 방문한 날부터, 모바일·앱으로 안 연 사람만, 처음 안내와 겹치지 않게, ✕ 누르면 끝
  let a2hsOff = true; try { a2hsOff = localStorage.getItem("sc:a2hsOff") === "1"; } catch (e) {}
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  const a2hs = !intro && !a2hsOff && !standalone && !isPc() && visitDays.length >= 3 && document.getElementById("installBtn") && !document.getElementById("installBtn").hidden
    ? `<p class="ls-intro ls-a2hs"><span>홈 화면에 추가하면 앱처럼 바로 열려요</span><button type="button" class="ls-a2hs-go" data-a2hs>추가하기</button><button type="button" data-a2hsx aria-label="안내 닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></p>` : "";
  // 주말엔 '이번 주 돈 흐름'(2차 아이디어 4): 그 주 월~금 주도테마로 꼽힌 날 수·대장주·거래대금 합, 3개까지
  const wkDow = new Date(k + "T00:00:00Z").getUTCDay();
  if (latest && (wkDow === 0 || wkDow === 6) && window.LEADERS) {
    const L = window.LEADERS, mon = new Date(k + "T00:00:00Z"); mon.setUTCDate(mon.getUTCDate() - (wkDow === 6 ? 5 : 6));
    const days = Array.from({ length: 5 }, (_, i) => { const d = new Date(mon); d.setUTCDate(d.getUTCDate() + i); return d.toISOString().slice(0, 10); }).filter((d) => L[d]);
    const SAME = [/양자|보안/, /초전도/, /로봇/, /2차전지|이차전지/, /원전|원자력|SMR/i, /핵융합/, /전선|전력설비/];
    const G = new Map();
    days.forEach((d) => (L[d].sectors || []).forEach((s) => {
      const nm = String(s.name || "").replace(/\s*(관련주|테마|관련)$/, "").trim(); if (!nm) return;
      const si = SAME.findIndex((re) => re.test(nm)), key = si >= 0 ? "g" + si : nm;
      const g = G.get(key) || { name: nm, days: new Set(), amt: 0, top: null };
      g.name = nm; g.days.add(d);
      (s.stocks || []).forEach((x) => { const a = +x.amount || 0; g.amt += a; if (!g.top || a > g.top.a) g.top = { n: x.name, a, d }; });
      G.set(key, g);
    }));
    const rows = [...G.values()].sort((a, b) => b.days.size - a.days.size || b.amt - a.amt).slice(0, 3);
    const md = (d) => `${+d.slice(5, 7)}.${+d.slice(8)}`;
    const money = (v) => v >= 10000 ? `${+(v / 10000).toFixed(1)}조` : `${Math.round(v).toLocaleString()}억`;
    // 대금은 '대장주 하루 최고 거래대금(그날)'만 — 테마 합을 대장주 옆에 두면 그 종목 혼자 낸 대금처럼 읽힘(2026-12-06 사용자)
    // 오른쪽 = 월~금 다섯 칸, 주도테마였던 요일만 칠함 ('4일'만으론 뭘 센 건지 모름, 2026-12-06 사용자)
    const wk5 = Array.from({ length: 5 }, (_, i) => { const d = new Date(mon); d.setUTCDate(d.getUTCDate() + i); return d.toISOString().slice(0, 10); });
    if (rows.length) box.querySelector(".ls-acts").insertAdjacentHTML("afterend", `<section class="ls-week"><h3><span>이번 주 주도테마</span><small>${md(wk5[0])}~${md(wk5[4])} · 주도였던 요일</small></h3><ol class="ls-wk">${rows.map((g, i) => `<li><b class="ls-wk-n">${i + 1}</b><span class="ls-wk-m"><span class="ls-wk-t">${esc(g.name)}</span>${g.top ? `<span class="ls-wk-s">대장 ${esc(g.top.n)}</span>${g.top.a ? `<span class="ls-wk-s">하루 최고 ${money(g.top.a)} ${md(g.top.d)}(${"일월화수목금토"[new Date(g.top.d + "T00:00:00Z").getUTCDay()]})</span>` : ""}` : ""}</span><span class="ls-wk-d" aria-label="주도테마였던 날 ${g.days.size}일">${wk5.map((d, j) => L[d] ? `<button type="button" data-wkday="${d}"${g.days.has(d) ? ' class="on"' : ""} aria-label="${md(d)}(${"월화수목금"[j]}) 주도테마 보기">${"월화수목금"[j]}</button>` : `<i>${"월화수목금"[j]}</i>`).join("")}</span></li>`).join("")}</ol><div class="ls-wkday" hidden></div></section>`);
    // 12-12 사용자 "이번주 주도테마를 월화수목금 누르면 나오게": 요일 칸 누르면 카드 아래에 그날 주도테마·주도주, 같은 요일 다시 누르면 닫힘
    const wb = box.querySelector(".ls-week"), panel = wb?.querySelector(".ls-wkday");
    const rate = (r) => r == null ? "" : `<span class="ls-wd-r ${r > 0 ? "up" : r < 0 ? "dn" : ""}">${r > 0 ? "+" : ""}${(+r).toFixed(2)}%</span>`;
    wb?.addEventListener("click", (e) => {
      const b = e.target.closest("[data-wkday]"); if (!b) return;
      const d = b.dataset.wkday, open = panel.dataset.day !== d;
      wb.querySelectorAll("[data-wkday]").forEach((x) => x.setAttribute("aria-pressed", String(open && x.dataset.wkday === d)));
      panel.hidden = !open; panel.dataset.day = open ? d : "";
      if (!open) return;
      const D = L[d], dw = "일월화수목금토"[new Date(d + "T00:00:00Z").getUTCDay()];
      panel.innerHTML = `<h4>${md(d)}(${dw}) 주도테마·주도주</h4>${(D.sectors || []).map((s, i) => `<section class="ls-wd-s"><p class="ls-wd-h"><b>${esc(s.name)}</b><em>주도${i + 1}</em></p><ul>${(s.stocks || []).slice(0, 4).map((x) => `<li><span class="ls-wd-n">${esc(x.name)}</span>${rate(x.rate)}${x.amount != null ? `<span class="ls-wd-a">${money(+x.amount)}</span>` : ""}</li>`).join("")}</ul></section>`).join("")}`;
      if (panel.getBoundingClientRect().bottom > innerHeight) panel.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  }
  box.querySelector(".ls-head").insertAdjacentHTML("afterend", arch + intro + a2hs);
  box.querySelector("[data-introx]")?.addEventListener("click", (e) => { try { localStorage.setItem("sc:introOff", "1"); } catch (_) {} e.currentTarget.closest(".ls-intro").remove(); });
  box.querySelector("[data-a2hsx]")?.addEventListener("click", (e) => { try { localStorage.setItem("sc:a2hsOff", "1"); } catch (_) {} e.currentTarget.closest(".ls-a2hs").remove(); });
  box.querySelector("[data-a2hs]")?.addEventListener("click", () => document.getElementById("installBtn")?.click());
  box.querySelector("[data-lsarch]")?.addEventListener("click", () => { archOpen = !archOpen; render(C); });
  box.querySelectorAll("[data-lspick]").forEach((b) => b.addEventListener("click", () => { archOpen = false; render(past[+b.dataset.lspick]); box.scrollIntoView({ block: "start", behavior: "smooth" }); }));
  // 공유: 휴대폰은 공유 창(카톡 등), 안 되면 링크 복사
  box.querySelector("[data-lsshare]").addEventListener("click", async (e) => {
    const b = e.currentTarget, url = "https://donsan.kr/?ref=share";
    try { window.goatcounter?.count?.({ path: "click-share-lesson", title: "1분 시황 공유하기", event: true }); } catch (_) {}
    const data = { title: `돈산 : 국장노트 · ${C.label}`, text: C.title ? `${C.title} — 1분 시황` : "매일 1분 시황", url };
    try { if (navigator.share) { await navigator.share(data); return; } } catch (err) { if (err && err.name === "AbortError") return; }
    let ok = false;
    try { await navigator.clipboard.writeText(`${data.text}\n${url}`); ok = true; } catch (_) {}
    const t = b.querySelector("span"), was = t.textContent;
    t.textContent = ok ? "링크를 복사했어요" : url; setTimeout(() => { t.textContent = was; }, 2200);
  });
  box.hidden = false;

  const body = box.querySelector(".ls-body"), track = box.querySelector(".ls-track"), video = box.querySelector("video");
  const pc = matchMedia("(min-width: 901px)");
  // 카드 넘기기: 지금 보이는 카드 번호 표시
  if (track) {
    const items = [...track.children], dots = [...box.querySelectorAll(".ls-dots i")], cnt = box.querySelector(".ls-cnt b");
    let cur = 0;
    const mark = () => {
      const x = track.scrollLeft, w = items[0].offsetWidth + parseFloat(getComputedStyle(track).columnGap || 0);
      const i = Math.max(0, Math.min(n - 1, Math.round(x / w)));
      const end = x + track.clientWidth >= track.scrollWidth - 4;
      cur = end ? n - 1 : i;
      dots.forEach((d, j) => d.classList.toggle("on", j === cur));
      cnt.textContent = cur + 1;
      box.querySelector(".ls-prev").disabled = x <= 2;
      box.querySelector(".ls-next").disabled = end;
    };
    let raf = 0;
    track.addEventListener("scroll", () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(mark); }, { passive: true });
    const go = (d) => { const w = items[0].offsetWidth + parseFloat(getComputedStyle(track).columnGap || 0); track.scrollBy({ left: d * w, behavior: "smooth" }); };
    box.querySelector(".ls-prev").addEventListener("click", () => go(-1));
    box.querySelector(".ls-next").addEventListener("click", () => go(1));
    track.addEventListener("keydown", (e) => { if (e.key === "ArrowRight") { e.preventDefault(); go(1); } if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); } });
    // 카드 누르면 전체 화면으로 크게 보기 (한 장씩 넘기기, 누르면 2배 확대, ×·뒤로가기·Esc로 닫기)
    const lb = document.createElement("div");
    lb.className = "ls-lb"; lb.hidden = true;
    lb.setAttribute("role", "dialog"); lb.setAttribute("aria-modal", "true"); lb.setAttribute("aria-label", "카드뉴스 크게 보기");
    lb.innerHTML = `<div class="lb-top"><span class="lb-cnt"><b>1</b> / ${n}</span><button class="lb-x" aria-label="닫기">${ic("M6 6l12 12M18 6L6 18")}</button></div>
      <ol class="lb-track">${items.map((li) => `<li><img src="${li.querySelector("img").src}" alt="${esc(li.querySelector("img").alt)}" draggable="false"></li>`).join("")}</ol>
      <button class="lb-prev" aria-label="이전 카드">${ic("M15 5l-7 7 7 7")}</button><button class="lb-next" aria-label="다음 카드">${ic("M9 5l7 7-7 7")}</button>`;
    document.body.appendChild(lb);
    const lt = lb.querySelector(".lb-track"), lcnt = lb.querySelector(".lb-cnt b");
    let lcur = 0, opened = false;
    const lmark = () => {
      lcur = Math.max(0, Math.min(n - 1, Math.round(lt.scrollLeft / lt.clientWidth)));
      lcnt.textContent = lcur + 1;
      lb.querySelector(".lb-prev").disabled = lcur === 0;
      lb.querySelector(".lb-next").disabled = lcur === n - 1;
    };
    const unzoom = () => { lb.classList.remove("zoomed"); lt.querySelectorAll("img").forEach((im) => { im.style.transform = ""; }); };
    lt.addEventListener("scroll", () => requestAnimationFrame(lmark), { passive: true });
    const lgo = (d) => { unzoom(); lt.scrollTo({ left: (lcur + d) * lt.clientWidth, behavior: "smooth" }); };
    const open = (i) => {
      lb.hidden = false; opened = true; document.documentElement.classList.add("ls-lock");
      lt.scrollLeft = i * lt.clientWidth; lmark();
      history.pushState({ lsLb: 1 }, "");
      lb.querySelector(".lb-x").focus({ preventScroll: true });
    };
    const close = (fromPop) => {
      if (!opened) return;
      opened = false; unzoom(); lb.hidden = true; document.documentElement.classList.remove("ls-lock");
      track.scrollTo({ left: lcur * (items[0].offsetWidth + parseFloat(getComputedStyle(track).columnGap || 0)), behavior: "instant" });
      if (!fromPop && history.state && history.state.lsLb) history.back();
    };
    window.addEventListener("popstate", () => close(true), sig);
    lb.querySelector(".lb-x").addEventListener("click", () => close());
    lb.querySelector(".lb-prev").addEventListener("click", () => lgo(-1));
    lb.querySelector(".lb-next").addEventListener("click", () => lgo(1));
    lb.addEventListener("keydown", (e) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight") { e.preventDefault(); lgo(1); }
      if (e.key === "ArrowLeft") { e.preventDefault(); lgo(-1); }
    });
    // 사진 바깥(검은 곳)을 누르면 닫기, 사진을 누르면 누른 자리 기준 2배 확대 ↔ 원래대로
    lt.addEventListener("click", (e) => {
      const im = e.target.closest("img");
      if (!im) { close(); return; }
      if (lb.classList.toggle("zoomed")) {
        const r = im.getBoundingClientRect();
        im.style.transformOrigin = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`;
        im.style.transform = "scale(2.2)";
      } else unzoom();
    });
    // 확대 중엔 손가락·마우스를 움직이는 쪽을 보여줌
    lt.addEventListener("pointermove", (e) => {
      if (!lb.classList.contains("zoomed")) return;
      const im = lt.children[lcur].querySelector("img"), li = lt.children[lcur].getBoundingClientRect();
      im.style.transformOrigin = `${Math.max(0, Math.min(100, ((e.clientX - li.left) / li.width) * 100))}% ${Math.max(0, Math.min(100, ((e.clientY - li.top) / li.height) * 100))}%`;
    });
    track.addEventListener("click", (e) => { const li = e.target.closest(".ls-card"); if (li) open(items.indexOf(li)); });
    mark();
  }
  // 영상: 화면에 보일 때만 소리 없이 재생, 안 보이면 멈춤
  if (video) {
    let seen = false;
    const visible = () => body.dataset.view === "video" || pc.matches;
    io = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      if (seen && visible() && document.body.dataset.tab === "brief") video.play().catch(() => {}); else video.pause();
    }, { threshold: 0.4 });
    io.observe(video);
    window.addEventListener("tab-change", (e) => { if (e.detail !== "brief") video.pause(); }, sig);
    box.addEventListener("click", (e) => {
      const b = e.target.closest("[data-lsv]");
      if (!b) return;
      body.dataset.view = b.dataset.lsv;
      box.querySelectorAll("[data-lsv]").forEach((x) => x.setAttribute("aria-pressed", x === b));
      if (b.dataset.lsv === "video") { video.currentTime = 0; video.play().catch(() => {}); } else if (!pc.matches) video.pause();
    }, sig);
  }
  } // render
})();
