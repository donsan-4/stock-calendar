/* 새 버전 배포되면 열어 둔 화면이 스스로 새 코드로(12-21 사용자 "새로고침을 안 해도 화면에 반영되게 돼야지")
 *  배포 때마다 sw.js 의 캐시 이름(donsan-vNNN)을 올림 → 3분마다 sw.js 를 받아 처음 연 때와 다르면 다시 불러옴
 *  보고 있는 중엔 끊지 않게: 화면이 숨어 있으면 다시 보일 때, 보이는 중이면 1분 넘게 손을 안 댔을 때 * 12-22: 앱을 밤새 켜 두면 '오늘'이 어제로 남던 것 → 한국 날짜가 바뀌어도 같은 방법으로 다시 불러옴.
 *  시황 캐스트를 듣는 중, 영상·다시보기를 보는 중, 글자를 넣는 중엔 안 끊고 끝난 뒤에 */
(() => {
  if (!("fetch" in window)) return;
  const url = () => "sw.js?vw=1"; // 주소 하나로(서비스워커 저장본이 쌓이지 않게)
  const ver = () => fetch(url(), { cache: "no-store" }).then((r) => (r.ok ? r.text() : "")).then((t) => (t.match(/donsan-v\d+/) || [""])[0]).catch(() => "");
  let first = "", stale = false, lastAct = Date.now();
  const day = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), day0 = day();
  const busy = () => !!document.querySelector('.au-row.on, .au-bar [data-aubar="toggle"][data-on="true"], .rc-wrap.playing')
    || [...document.querySelectorAll("video, audio")].some((v) => !v.paused && !v.ended && !v.muted)
    || !!document.activeElement?.matches?.("input:not([type=range]):not([type=checkbox]), textarea");
  const go = () => { if (stale && !busy()) location.reload(); };
  for (const e of ["pointerdown", "keydown", "wheel", "touchstart", "scroll"]) addEventListener(e, () => (lastAct = Date.now()), { passive: true, capture: true });
  document.addEventListener("visibilitychange", () => { if (document.hidden) return; if (day() !== day0) stale = true; go(); });
  async function check() {
    const v = await ver();
    if (v && !first) first = v;
    if ((v && v !== first) || (navigator.onLine !== false && day() !== day0)) stale = true;
    if (stale && (document.hidden ? false : Date.now() - lastAct > 60000)) go();
  }
  setTimeout(check, 5000);
  setInterval(check, 3 * 60000);
})();
