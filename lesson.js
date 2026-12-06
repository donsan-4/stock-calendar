/* 1분요약 탭 맨 위: 오늘의 1분 시황 (카드뉴스 넘기기 + 무음 판서 영상)
 * 모바일: [카드뉴스 | 1분 영상] 전환, PC: 카드 넘기기 옆에 영상 나란히 */
(function () {
  const box = document.getElementById("lesson");
  const list = window.CONTENT || [];
  if (!box || !list.length) return;
  const k = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const C = list.filter((c) => c.date <= k).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!C) return;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const n = C.cards || 0, pad = (i) => String(i).padStart(2, "0");
  const cards = Array.from({ length: n }, (_, i) => `<li class="ls-card"><img src="${C.dir}${pad(i + 1)}.webp" width="1080" height="1350" alt="${esc((C.alts || [])[i] || `${C.label} ${i + 1}번째 카드`)}" ${i > 1 ? 'loading="lazy"' : ""} decoding="async"></li>`).join("");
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
    const d = new Date(now); do d.setUTCDate(d.getUTCDate() + 1); while (!wk(d));
    return `${d.getUTCMonth() + 1}.${d.getUTCDate()}(${WD[d.getUTCDay()]}) 장 전`;
  })();
  box.innerHTML = `<div class="ls-head"><h2>${C.date === k ? "오늘의 1분 시황" : "최근 1분 시황"}</h2><span class="ls-date">${esc(C.label)}<span class="ls-upnext"> · 다음 시황 <b>${esc(nextTxt)}</b></span></span>
    ${n && C.video ? `<span class="ls-seg" role="group" aria-label="보기 선택"><button data-lsv="cards" aria-pressed="true">카드뉴스 <em>${n}장</em></button><button data-lsv="video" aria-pressed="false">1분 영상 <em>${esc(C.videoLen || "")}</em></button></span>` : ""}</div>
  <div class="ls-body" data-view="cards">
    ${n ? `<div class="ls-cards"><ol class="ls-track" tabindex="0" aria-label="카드뉴스 ${n}장, 옆으로 넘기기">${cards}</ol>
      <div class="ls-nav"><button class="ls-prev" aria-label="이전 카드">${ic("M15 5l-7 7 7 7")}</button><span class="ls-dots">${Array.from({ length: n }, (_, i) => `<i${i ? "" : ' class="on"'}></i>`).join("")}</span><span class="ls-cnt"><b>1</b> / ${n}</span><button class="ls-next" aria-label="다음 카드">${ic("M9 5l7 7-7 7")}</button></div></div>` : ""}
    ${C.video ? `<div class="ls-video"><video src="${C.dir}${C.video}" poster="${C.dir}${C.poster || ""}" muted loop playsinline preload="none" controls aria-label="${esc(C.label)} 1분 영상 (소리 없음)"></video></div>` : ""}
  </div>`;
  box.querySelector(".ls-head").insertAdjacentHTML("afterend", intro);
  box.querySelector("[data-introx]")?.addEventListener("click", (e) => { try { localStorage.setItem("sc:introOff", "1"); } catch (_) {} e.currentTarget.closest(".ls-intro").remove(); });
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
    window.addEventListener("popstate", () => close(true));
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
    const io = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      if (seen && visible() && document.body.dataset.tab === "brief") video.play().catch(() => {}); else video.pause();
    }, { threshold: 0.4 });
    io.observe(video);
    window.addEventListener("tab-change", (e) => { if (e.detail !== "brief") video.pause(); });
    box.addEventListener("click", (e) => {
      const b = e.target.closest("[data-lsv]");
      if (!b) return;
      body.dataset.view = b.dataset.lsv;
      box.querySelectorAll("[data-lsv]").forEach((x) => x.setAttribute("aria-pressed", x === b));
      if (b.dataset.lsv === "video") { video.currentTime = 0; video.play().catch(() => {}); } else if (!pc.matches) video.pause();
    });
  }
})();
