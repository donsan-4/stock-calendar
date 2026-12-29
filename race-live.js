/* 주도테마 탭 '실시간 주도주 BETA' 칸 — 실시간 주도테마(테마 히스토리 포함) 바로 밑
 *  12-19 사용자 "그냥 앱칸에서 바로 볼 수 있게 하자, 또 뭐 누르게 하지 말고"
 *   → race.html 중계(1·2등 대결·테마 막대·경기장·경기 기록·마감 결과·시간 막대·다시보기)를 칸 안에 통째로
 *   날짜는 실시간 주도테마처럼 빨강 바 안 흰 알약(select #rcDate)
 *  화면·규칙 코드는 race-page.js(window.raceBoot) 하나를 같이 씀, 스타일은 race.css(.rc-wrap 안으로만 적용)
 *  12-19 사용자: 실시간 주도테마·실시간 주도주는 무료 베타, 추후 유료 전환 예정을 미리 알림
 */
(() => {
  const V = "20261231-spd"
  let loading = null;
  // 스타일이 먼저 붙어야 이름표 폭을 재서 경기장 안에 맞춤(안 그러면 끝 이름표가 칸 밖으로 잘림)
  function deps() {
    return (loading ||= Promise.all([
      new Promise((ok) => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = `race.css?v=${V}`; l.dataset.race = "1"; l.onload = ok; l.onerror = ok; document.head.appendChild(l); }),
      window.raceBoot ? null : new Promise((ok) => { const s = document.createElement("script"); s.src = `race-page.js?v=${V}`; s.onload = ok; s.onerror = ok; document.head.appendChild(s); }),
    ]));
  }
  const MARKUP = `<div class="rc-wrap rc-emb">
    <div class="vr-h rl-h rcl-h"><h3>실시간 주도주</h3><span class="bt">BETA</span><select id="rcDate" class="rc-day" aria-label="날짜"></select><span class="vr-t rc-bt"><span id="rcDay"></span><b id="rcClk">--:--</b></span></div>
    <p class="rl-pay">무료 베타 · 추후 유료 전환 예정</p>
    <p class="rc-empty" id="rcEmpty" hidden></p>
    <div class="rc-vs card" id="rcVs">
      <div class="vsrow"><div class="side" id="rcA"></div><div class="vsx">VS</div><div class="side r" id="rcB"></div></div>
    </div>
    <div class="rc-ctl card"><div class="row"><span id="rcAtT"></span><div class="rc-sw"><input type="range" id="rcAt" min="540" max="1200" value="1200" aria-label="시각" /><div class="rc-tk" id="rcTk"></div></div><button type="button" class="rc-play" id="rcPlay">▶ 다시보기</button></div></div>
    <div class="rc-box card">
      <div class="th">지금 돈이 가는 테마</div>
      <div id="rcThb"></div>
      
      <p class="rc-ord">순위 : 고가 15%+1,500억 먼저, 그다음 8% 이상 중 거래대금 순</p>
      <div class="track" id="rcTrk"><div class="toast" id="rcToast"></div></div>
    </div>
    <div class="rc-log card"><h4>순위 기록</h4><div id="rcLog"></div></div>
    <div class="rc-end card" id="rcEnd" hidden></div>
    <ul class="rc-rules"><li><b>입장 기준</b> : 500억 + 8%</li><li><b>제외 기준</b> : 5% 미만 (8% 넘으면 재입장)</li><li><b>1차 압축 기준</b> : 12시 이전 1,500억 + 15%</li><li><b>확정 기준</b> : 장마감(15:30) 전 2,000억 + 20%</li></ul><p class="rc-note">KRX+NXT 통합 대금 · 매수·매도 권유 아님</p>
  </div>`;
  async function render() {
    if (document.documentElement.dataset.note === "us") return; // 미장노트에선 안 보임(국장으로 바꾸면 app.js가 다시 부름)
    const box = document.getElementById("rcLive"); if (!box) return;
    if (box.querySelector("#rcTrk")) return; // 이미 돌고 있음(갱신은 race-page.js가 1분마다)
    box.innerHTML = MARKUP; box.hidden = false;
    await deps();
    if (box.isConnected && window.raceBoot) window.raceBoot();
  }
  window.renderRaceLive = render;
})();
