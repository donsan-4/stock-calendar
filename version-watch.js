/* 새 버전 배포되면 열어 둔 화면이 스스로 새 코드로(12-21 사용자 "새로고침을 안 해도 화면에 반영되게 돼야지")
 *  배포 때마다 sw.js 의 캐시 이름(donsan-vNNN)을 올림 → 3분마다 sw.js 를 받아 처음 연 때와 다르면 다시 불러옴
 *  보고 있는 중엔 끊지 않게: 화면이 숨어 있으면 다시 보일 때, 보이는 중이면 1분 넘게 손을 안 댔을 때 */
(() => {
  if (!("fetch" in window)) return;
  const url = () => "sw.js?vw=1"; // 주소 하나로(서비스워커 저장본이 쌓이지 않게)
  const ver = () => fetch(url(), { cache: "no-store" }).then((r) => (r.ok ? r.text() : "")).then((t) => (t.match(/donsan-v\d+/) || [""])[0]).catch(() => "");
  let first = "", stale = false, lastAct = Date.now();
  const go = () => { if (stale) location.reload(); };
  for (const e of ["pointerdown", "keydown", "wheel", "touchstart", "scroll"]) addEventListener(e, () => (lastAct = Date.now()), { passive: true, capture: true });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) go(); });
  async function check() {
    const v = await ver(); if (!v) return;
    if (!first) { first = v; return; }
    if (v !== first) stale = true;
    if (stale && (document.hidden ? false : Date.now() - lastAct > 60000)) go();
  }
  setTimeout(check, 5000);
  setInterval(check, 3 * 60000);
})();
