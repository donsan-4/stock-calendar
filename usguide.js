/* 미장 첫걸음 (12-18 사용자: 미장 처음인 사람이 토스처럼 쉽게 시작하도록 입문 카드뉴스)
 * - 1분미장 맨 위 "미장 처음이세요?" 한 줄(market.js가 window.usGuideLine() 넣음), 마지막 장까지 본 사람에겐 안 보임(sc:usGuideDone)
 * - ETF투자 탭 맨 위 "미장 첫걸음" 버튼(usnote.js가 window.usGuideBtn() 넣음)은 늘 보임
 * - 카드 이미지 content/us-guide/01~08.webp (원본 만든 코드: 프로젝트 파일 미장첫걸음/시안/cards.mjs) */
(() => {
  const N = 8, V = "20261220c";
  const ALT = ["미국 주식, 오늘 처음이세요? 계좌, 환전, 거래 시간, 첫 종목, 세금 5가지", "계좌: 증권사 앱 설치, 비대면 계좌 개설, 해외주식 거래 신청", "환전: 원화로 주문하면 증권사가 알아서 바꿔 줘요. 환율도 수익에 들어가요", "거래 시간(겨울, 한국 시각): 프리장 18:00~23:30, 본장 23:30~06:00, 애프터장 06:00~10:00, 주간거래 낮", "국장과 다른 점: 상한가 하한가 없음, 소수점 거래, 티커", "첫 종목: S&P500, 나스닥100 따라가는 ETF, 적립식", "세금: 팔아서 번 돈 1년 250만 원 넘는 부분 22%, 배당 15%", "한 장 정리"];
  const done = () => { try { return localStorage.getItem("sc:usGuideDone") === "1"; } catch { return false; } };
  window.usGuideLine = () => done() ? "" : `<button type="button" class="ug-line" data-usguide="line" data-goatcounter-click="usguide-open-line"><span class="ug-ic" aria-hidden="true">🇺🇸</span><span class="ug-t"><b>미장 처음이세요?</b><small>5가지만 알면 오늘 밤 시작해요</small></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>`;
  window.usGuideBtn = () => `<button type="button" class="ug-line ug-etf" data-usguide="etf" data-goatcounter-click="usguide-open-etf"><span class="ug-ic" aria-hidden="true">🧭</span><span class="ug-t"><b>미장 첫걸음</b><small>계좌부터 세금까지 간단 요약</small></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>`;

  // 12-18 사용자 "아래 버튼 버벅인다"(삼성 브라우저): 네이티브 스크롤+스냅을 smooth로 움직이면 중간 scroll 이벤트가 번호를 되돌리고,
  // 버튼은 두 번 탭 확대 대기가 있었음 → transform으로 직접 넘기고(손가락 따라 끌기), 버튼은 touch-action: manipulation
  let box = null, rail = null, dots = null, cur = 0, drag = null;
  function build() {
    box = document.createElement("div");
    box.className = "ug-ov";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-label", "미장 첫걸음");
    box.innerHTML = `<div class="ug-top"><span class="ug-n"></span><button type="button" class="ug-x" aria-label="닫기">✕</button></div>
      <div class="ug-trk"><div class="ug-rail">${ALT.map((a, i) => `<figure class="ug-c"><img src="content/us-guide/${String(i + 1).padStart(2, "0")}.webp?v=${V}" alt="${a}" width="810" height="1030" decoding="async" draggable="false"></figure>`).join("")}</div></div>
      <div class="ug-bot"><button type="button" class="ug-pv" aria-label="이전">‹</button><span class="ug-dots">${ALT.map(() => "<i></i>").join("")}<b class="ug-pill"></b></span><button type="button" class="ug-nx" aria-label="다음">›</button></div>`;
    document.body.appendChild(box);
    const trk = box.querySelector(".ug-trk");
    rail = box.querySelector(".ug-rail");
    dots = [...box.querySelectorAll(".ug-dots i")];
    box.querySelector(".ug-x").addEventListener("click", close);
    box.querySelector(".ug-pv").addEventListener("click", () => go(cur - 1));
    box.querySelector(".ug-nx").addEventListener("click", () => (cur >= N - 1 ? close() : go(cur + 1)));
    box.addEventListener("click", (e) => { if (e.target === box) close(); });
    document.addEventListener("keydown", (e) => { if (!box.classList.contains("on")) return; if (e.key === "Escape") close(); if (e.key === "ArrowRight") go(cur + 1); if (e.key === "ArrowLeft") go(cur - 1); });
    // 손가락으로 밀기: 가로로 더 많이 움직이면 카드가 따라오고, 놓을 때 1/5 넘게 밀었거나 빠르게 튕기면 넘김
    trk.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse" && e.button) return; drag = { x: e.clientX, y: e.clientY, t: performance.now(), dx: 0, on: false, id: e.pointerId }; });
    trk.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.on) { if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return; drag.on = true; trk.setPointerCapture?.(e.pointerId); rail.style.transition = "none"; }
      drag.dx = (cur === 0 && dx > 0) || (cur === N - 1 && dx < 0) ? dx / 3 : dx;
      rail.style.transform = `translate3d(calc(${-cur * 100}% + ${drag.dx}px),0,0)`;
    });
    const end = () => {
      if (!drag) return;
      const d = drag; drag = null;
      if (!d.on) return;
      const w = trk.clientWidth, v = d.dx / Math.max(1, performance.now() - d.t);
      go(d.dx < -w / 5 || v < -0.4 ? cur + 1 : d.dx > w / 5 || v > 0.4 ? cur - 1 : cur);
    };
    trk.addEventListener("pointerup", end);
    trk.addEventListener("pointercancel", end);
  }
  function set(i) {
    cur = Math.max(0, Math.min(N - 1, i));
    box.querySelector(".ug-n").textContent = `${cur + 1} / ${N}`;
    box.querySelector(".ug-pill").style.transform = `translate3d(${cur * 17}px,0,0)`; // 점 줄 너비는 그대로, 흰 막대만 미끄러짐(12-18 "점들 버벅")
    box.querySelector(".ug-pv").disabled = cur === 0;
    box.querySelector(".ug-nx").textContent = cur === N - 1 ? "다 봤어요" : "›";
    box.querySelector(".ug-nx").classList.toggle("end", cur === N - 1);
    if (cur === N - 1 && !done()) { try { localStorage.setItem("sc:usGuideDone", "1"); } catch {} window.goatcounter?.count?.({ path: "usguide-done", title: "미장 첫걸음 끝까지", event: true }); }
  }
  function go(i, now) {
    set(i);
    rail.style.transition = now ? "none" : "";
    rail.style.transform = `translate3d(${-cur * 100}%,0,0)`;
  }
  function open() {
    if (!box) build();
    box.classList.add("on");
    document.documentElement.classList.add("ug-lock");
    go(0, true);
    box.querySelector(".ug-x").focus({ preventScroll: true });
  }
  function close() {
    box.classList.remove("on");
    document.documentElement.classList.remove("ug-lock");
    if (done()) { document.querySelectorAll('[data-usguide="line"]').forEach((b) => b.remove()); }
  }
  document.addEventListener("click", (e) => { if (e.target.closest("[data-usguide]")) open(); });
  window.openUsGuide = open;
})();
