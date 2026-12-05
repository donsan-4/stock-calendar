/* 1분요약 탭 맨 위: 오늘의 1분 시황 (카드뉴스 넘기기 + 무음 판서 영상)
 * 모바일: [카드뉴스 | 판서 영상] 전환, PC: 카드 넘기기 옆에 영상 나란히 */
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
  box.innerHTML = `<div class="ls-head"><h2>오늘의 1분 시황</h2><span class="ls-date">${esc(C.label)}</span>
    ${n && C.video ? `<span class="ls-seg" role="group" aria-label="보기 선택"><button data-lsv="cards" aria-pressed="true">카드뉴스 <em>${n}장</em></button><button data-lsv="video" aria-pressed="false">판서 영상 <em>${esc(C.videoLen || "")}</em></button></span>` : ""}</div>
  <div class="ls-body" data-view="cards">
    ${n ? `<div class="ls-cards"><ol class="ls-track" tabindex="0" aria-label="카드뉴스 ${n}장, 옆으로 넘기기">${cards}</ol>
      <div class="ls-nav"><button class="ls-prev" aria-label="이전 카드">${ic("M15 5l-7 7 7 7")}</button><span class="ls-dots">${Array.from({ length: n }, (_, i) => `<i${i ? "" : ' class="on"'}></i>`).join("")}</span><span class="ls-cnt"><b>1</b> / ${n}</span><button class="ls-next" aria-label="다음 카드">${ic("M9 5l7 7-7 7")}</button></div></div>` : ""}
    ${C.video ? `<div class="ls-video"><video src="${C.dir}${C.video}" poster="${C.dir}${C.poster || ""}" muted loop playsinline preload="none" controls aria-label="${esc(C.label)} 1분 판서 영상 (소리 없음)"></video></div>` : ""}
  </div>`;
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
