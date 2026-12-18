/* 미장 첫걸음 (12-18 사용자: 미장 처음인 사람이 토스처럼 쉽게 시작하도록 입문 카드뉴스)
 * - 1분미장 맨 위 "미장 처음이세요?" 한 줄(market.js가 window.usGuideLine() 넣음), 마지막 장까지 본 사람에겐 안 보임(sc:usGuideDone)
 * - ETF투자 탭 맨 위 "미장 첫걸음" 버튼(usnote.js가 window.usGuideBtn() 넣음)은 늘 보임
 * - 카드 이미지 content/us-guide/01~08.webp (원본 만든 코드: 프로젝트 파일 미장첫걸음/시안/cards.mjs) */
(() => {
  const N = 8, V = "20261218";
  const ALT = ["미국 주식, 오늘 처음이세요? 계좌, 환전, 거래 시간, 첫 종목, 세금 5가지", "계좌: 증권사 앱 설치, 비대면 계좌 개설, 해외주식 거래 신청", "환전: 원화로 주문하면 증권사가 알아서 바꿔 줘요. 환율도 수익에 들어가요", "거래 시간(겨울, 한국 시각): 프리장 18:00~23:30, 본장 23:30~06:00, 애프터장 06:00~10:00, 주간거래 낮", "국장과 다른 점: 상한가 하한가 없음, 소수점 거래, 티커", "첫 종목: S&P500, 나스닥100 따라가는 ETF, 적립식", "세금: 팔아서 번 돈 1년 250만 원 넘는 부분 22%, 배당 15%", "한 장 정리"];
  const done = () => { try { return localStorage.getItem("sc:usGuideDone") === "1"; } catch { return false; } };
  window.usGuideLine = () => done() ? "" : `<button type="button" class="ug-line" data-usguide="line" data-goatcounter-click="usguide-open-line"><span class="ug-ic" aria-hidden="true">🇺🇸</span><span class="ug-t"><b>미장 처음이세요?</b><small>5가지만 알면 오늘 밤 시작해요</small></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>`;
  window.usGuideBtn = () => `<button type="button" class="ug-line ug-etf" data-usguide="etf" data-goatcounter-click="usguide-open-etf"><span class="ug-ic" aria-hidden="true">🧭</span><span class="ug-t"><b>미장 첫걸음</b><small>계좌부터 세금까지 카드 8장</small></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>`;

  let box = null, trk = null, dots = null, cur = 0;
  function build() {
    box = document.createElement("div");
    box.className = "ug-ov";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-label", "미장 첫걸음");
    box.innerHTML = `<div class="ug-top"><span class="ug-n"></span><button type="button" class="ug-x" aria-label="닫기">✕</button></div>
      <div class="ug-trk">${ALT.map((a, i) => `<figure class="ug-c"><img src="content/us-guide/${String(i + 1).padStart(2, "0")}.webp?v=${V}" alt="${a}" width="810" height="1030" ${i ? 'loading="lazy"' : ""} decoding="async"></figure>`).join("")}</div>
      <div class="ug-bot"><button type="button" class="ug-pv" aria-label="이전">‹</button><span class="ug-dots">${ALT.map(() => "<i></i>").join("")}</span><button type="button" class="ug-nx" aria-label="다음">›</button></div>`;
    document.body.appendChild(box);
    trk = box.querySelector(".ug-trk");
    dots = [...box.querySelectorAll(".ug-dots i")];
    trk.addEventListener("scroll", () => { const i = Math.round(trk.scrollLeft / trk.clientWidth); if (i !== cur) set(i); }, { passive: true });
    box.querySelector(".ug-x").addEventListener("click", close);
    box.querySelector(".ug-pv").addEventListener("click", () => go(cur - 1));
    box.querySelector(".ug-nx").addEventListener("click", () => (cur >= N - 1 ? close() : go(cur + 1)));
    box.addEventListener("click", (e) => { if (e.target === box) close(); });
    document.addEventListener("keydown", (e) => { if (!box.classList.contains("on")) return; if (e.key === "Escape") close(); if (e.key === "ArrowRight") go(cur + 1); if (e.key === "ArrowLeft") go(cur - 1); });
  }
  function set(i) {
    cur = Math.max(0, Math.min(N - 1, i));
    box.querySelector(".ug-n").textContent = `${cur + 1} / ${N}`;
    dots.forEach((d, j) => d.classList.toggle("on", j === cur));
    box.querySelector(".ug-pv").disabled = cur === 0;
    box.querySelector(".ug-nx").textContent = cur === N - 1 ? "다 봤어요" : "›";
    box.querySelector(".ug-nx").classList.toggle("end", cur === N - 1);
    if (cur === N - 1 && !done()) { try { localStorage.setItem("sc:usGuideDone", "1"); } catch {} window.goatcounter?.count?.({ path: "usguide-done", title: "미장 첫걸음 끝까지", event: true }); }
  }
  function go(i) { i = Math.max(0, Math.min(N - 1, i)); trk.scrollTo({ left: i * trk.clientWidth, behavior: "smooth" }); set(i); }
  function open() {
    if (!box) build();
    box.classList.add("on");
    document.documentElement.classList.add("ug-lock");
    trk.scrollLeft = 0; set(0);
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
