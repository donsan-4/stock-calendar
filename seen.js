/* 칸별 노출 측정: 각 칸이 화면에 처음 보이면(0.6초 이상 머묾) GoatCounter 이벤트를 한 번만 보낸다.
   화면은 바꾸지 않고, 개인정보는 더 모으지 않는다(이벤트 이름·제목만 보냄).
   결과: donsan.goatcounter.com → 경로 목록에서 'seen-' 으로 시작하는 항목. 방문자 수 ÷ 홈('/') 방문자 수 = 그 칸까지 본 비율.
   referrer 는 비워 보낸다: 이벤트가 '출처(Referrers)' 채널 통계(?ref=)를 부풀리지 않게. */
(function () {
  if (!("IntersectionObserver" in window)) return;

  var TAB = { brief: "1분요약", index: "지수·수급", leaders: "주도테마", news: "당일뉴스", events: "일정이슈" };
  var IXCARD = [["지수", "chart", "지수 차트"], ["투자자별", "who", "투자자별 순매수"], ["움직임", "couple", "오늘 움직임(정비례·반비례)"], ["선물", "fut", "선물 수급"]]; // 지수·수급 탭 카드 제목 낱말
  var CARD = [ // 상세 칸 제목에 든 낱말 → 이름 (제목이 바뀌어도 잡히게 짧게) (제목이 카드 밖 h3.sx-h 로 나온 새 구성도 같은 이름)
    ["주도테마·주도주", "leads", "주도섹터 카드"],
    ["한마디", "comment", "오늘의 한마디"],
    ["특징테마", "themes", "특징테마"],
    ["특징주", "features", "특징주"],
    ["신고가", "highs", "신고가"],
    ["테마별 뉴스", "news", "테마별 뉴스"],
    ["주요일정", "schedule", "주요일정"]
  ];
  var sent = {}, queue = [], obs = new Map(), timers = new Map();

  // 아래 탭(2026-12-05 앱 구조): 1분요약 탭이면 brief, 아니면 지금 보는 캘린더(당일뉴스·주도테마·일정이슈)
  function tab() { var b = document.body.dataset.tab; if (b === "brief" || b === "index") return b; var t = document.querySelector(".tabs"); return (t && t.dataset.active) || "leaders"; }

  function flush() {
    var gc = window.goatcounter;
    if (!gc || typeof gc.count !== "function") return;
    while (queue.length) { var q = queue.shift(); try { gc.count({ path: q[0], title: q[1], event: true, referrer: "" }); } catch (e) {} }
  }
  var tries = 0, wait = setInterval(function () { flush(); if ((window.goatcounter && window.goatcounter.count) || ++tries > 30) clearInterval(wait); }, 1000);

  // 12-14 사용자 "미장은 따로 고트카운트 안 되어 있지 않나": 미장노트도 같은 탭 id(brief 등)를 써서 국장과 섞여 셌음 →
  //  미장노트를 보는 중이면 이름 앞에 us- 를 붙여 따로 셈(seen-us-tab-brief, stay-us-brief-60s 등). 국장 이름은 그대로
  function isUs() { return document.documentElement.dataset.note === "us"; }
  var UST = { brief: "1분미장", index: "ETF투자", news: "주요뉴스", leaders: "주도섹터", events: "일정이슈" };
  var USCARD = [ // 미장노트 칸 제목 낱말 → 이름(seen-us-…)
    ["관전 포인트", "brief-card", "1분미장 · 시황 카드"], ["미장 흐름", "brief-card", "1분미장 · 시황 카드"], ["미장 마감", "brief-card", "1분미장 · 시황 카드"],
    ["돈의 흐름", "brief-flow", "1분미장 · 돈의 흐름"], ["섹터, 종목", "brief-detail", "1분미장 · 섹터, 종목 자세히"], ["섹터 자세히", "brief-detail", "1분미장 · 섹터, 종목 자세히"],
    ["미국 지수", "etf-ix", "ETF투자 · 미국 지수"], ["대표 ETF", "etf-list", "ETF투자 · 대표 ETF"],
    ["적립식", "etf-dca", "ETF투자 · 적립식 계산기"], ["배당", "etf-div", "ETF투자 · 배당 시뮬레이션"],
    ["속보 브리핑", "news-flash", "주요뉴스 · 속보 브리핑"],
    ["조회순위", "lead-view", "주도섹터 · 실시간 조회순위"], ["등락률 순위", "lead-gain", "주도섹터 · 등락률 순위"],
    ["섹터 등락", "lead-sec", "주도섹터 · 섹터 등락"], ["돈 몰린", "lead-mv", "주도섹터 · 돈 몰린 업종"]
  ];
  function send(key, title, raw) { // raw: 이름·제목 그대로(머문 시간 stay-…)
    if (isUs()) {
      key = raw ? key.replace(/^stay-/, "stay-us-") : "us-" + key;
      title = "미장노트 · " + String(title).replace(/^머문 시간 · /, "머문 시간 · ").replace(/1분요약|지수·수급|당일뉴스|주도테마/, function (m) { for (var k in TAB) if (TAB[k] === m) return UST[k]; return m; });
    }
    if (sent[key]) return;
    sent[key] = 1;
    queue.push(raw ? [key, title] : ["seen-" + key, "칸 노출 · " + title]);
    flush();
  }
  // 미장노트를 연 사람(방문당 한 번) + 그때 보고 있던 탭
  function usOpen() { if (!isUs()) return; send("open", "미장노트 열림"); var b = document.body.dataset.tab; if (b) send("tab-" + b, "탭 열기 · " + (TAB[b] || b)); }
  new MutationObserver(usOpen).observe(document.documentElement, { attributes: true, attributeFilter: ["data-note"] });
  setTimeout(usOpen, 1500);

  var io = new IntersectionObserver(function (ents) {
    ents.forEach(function (en) {
      var el = en.target, k = obs.get(el);
      if (!k) return;
      if (en.isIntersecting && en.boundingClientRect.height > 0) {
        if (!timers.has(el)) timers.set(el, setTimeout(function () { timers.delete(el); if (obs.get(el) === k) { send(k.key, k.title); io.unobserve(el); obs.delete(el); } }, 600));
      } else if (timers.has(el)) { clearTimeout(timers.get(el)); timers.delete(el); }
    });
  }, { rootMargin: "0px 0px -20% 0px" }); // 화면 아래 20%는 '아직 안 본 것'으로

  function watch(el, key, title) {
    if (!el || sent[key]) return;
    var k = obs.get(el);
    if (k && k.key === key) return;
    if (k) { io.unobserve(el); if (timers.has(el)) { clearTimeout(timers.get(el)); timers.delete(el); } }
    obs.set(el, { key: key, title: title });
    io.observe(el);
  }

  function scan() {
    var t = tab(), tn = TAB[t] || t, $ = function (s) { return document.querySelector(s); };
    watch($("#market"), "market", "지표 띠");
    watch($("#ticker"), "ticker", "한 줄 롤링");
    watch($("#quick"), "quick", "공시·뉴스 급증 바로가기");
    watch($("#lesson"), "lesson", "오늘의 1분 시황(카드뉴스·영상)");
    watch($("#lesson .ls-track > li:last-child"), "lesson-cards-end", "카드뉴스 마지막 장");
    watch($("#lesson .ls-acts"), "lesson-acts", "1분 시황 · 공유·텔레 버튼");
    watch($("#lesson .ls-week"), "lesson-week", "1분 시황 · 이번 주 주도테마(주말)");
    watch($("#brief"), "brief", "1분 요약");
    document.querySelectorAll("#brief .br-sec").forEach(function (sec) { // 시황 디테일 안 칸들: 돈의 흐름·시장이 반응한 재료·주도테마…
      var k = (sec.className.match(/\bbr-(?!sec\b)([\w-]+)/) || [])[1], h = sec.querySelector("h3 > span");
      if (k) watch(sec, "brief-" + k, "시황 디테일 · " + (h ? h.textContent.trim() : k));
    });
    watch($("#flow"), "flow", "1초 종목압축");
    watch($("#newsHot"), "news-hot", "당일뉴스 · 뉴스 급증 띠");
    if (t !== "brief") watch($("#calendar"), t + "-calendar", tn + " · 달력");
    watch($("#detail .agenda"), "events-agenda", "일정이슈 · 날짜별 목록");
    document.querySelectorAll("#detail h3.sx-h, #detail .card > h3").forEach(function (h) {
      var box = h.classList.contains("sx-h") ? h.nextElementSibling : h.parentNode;
      var txt = (h.firstChild && h.firstChild.textContent || "").trim();
      if (!box) return;
      for (var i = 0; i < CARD.length; i++) if (txt.indexOf(CARD[i][0]) > -1) { watch(box, t + "-" + CARD[i][1], tn + " · " + CARD[i][2]); break; }
    });
    watch($("#detail .pm-note"), t + "-news-end", tn + " · 테마별 뉴스 끝");
    watch($("#macro"), t + "-macro", tn + " · 매크로 한눈에");
    watch($("#viewRank"), "leaders-viewrank", "주도테마 · 실시간 조회순위");
    // 12-08 새 칸: 전일 미장(1분시황), 실시간 주도테마 BETA·테마 히스토리·관심 많은데 돈 작은 테마·전일 자료 접힌 바(주도테마 장중)
    watch($("#usmk"), "usmk", "1분시황 · 전일 미장");
    watch($("#usmk .us-grp:last-of-type"), "usmk-stk", "1분시황 · 전일 미장 특징 종목");
    watch($("#rdLive .rl-h"), "leaders-rdlive", "주도테마 · 실시간 주도테마");
    watch($("#rdLive .rl-al"), "leaders-rdlive-al", "주도테마 · 테마 히스토리");
    watch($("#rdLive .rl-watch"), "leaders-rdlive-watch", "주도테마 · 관심 많은데 돈 작은 테마");
    watch($(".rl-prev"), "leaders-rlprev", "주도테마 · 전일 자료 접힌 바");
    // 12-29 그동안 빠져 있던 칸: 실시간 주도주, 지금 이슈 한 줄, 테마사전 줄 (무엇을 눌렀나는 hits.js)
    watch($("#rcLive .rcl-h"), "leaders-rclive", "주도테마 · 실시간 주도주");
    watch($("#detail > .is-chip"), "leaders-issues", "주도테마 · 지금 이슈 한 줄");
    watch($("#detail > .td-chip"), "leaders-dict", "주도테마 · 테마사전 줄");
    document.querySelectorAll("#ix .ix-card h3").forEach(function (h) { // 지수·수급 탭 카드들
      var txt = h.textContent;
      for (var i = 0; i < IXCARD.length; i++) if (txt.indexOf(IXCARD[i][0]) > -1) { watch(h.closest(".ix-card"), "index-" + IXCARD[i][1], "지수·수급 · " + IXCARD[i][2]); break; }
    });
    watch($(".foot"), "footer", "맨 아래");
    // 12-15 사용자 "오늘 미장 배당탭이랑 등등 다 수정했잖아 그것도 고트카운터에 반영해": 미장노트 칸별 노출(seen-us-<이름>)
    //  미장노트 칸은 1분마다 다시 그려지므로 제목 낱말로 찾음(제목 바뀌면 여기 낱말도 같이)
    if (isUs()) document.querySelectorAll("#usnote .usn-box h3, #usnBrief .usn-box h3").forEach(function (h) {
      var txt = h.textContent, box = h.closest(".usn-box");
      for (var i = 0; i < USCARD.length; i++) if (txt.indexOf(USCARD[i][0]) > -1) { watch(box.querySelector(".usn-card") || box, USCARD[i][1], USCARD[i][2]); break; }
    });
    if (isUs()) {
      watch($("#usnBrief .usn-mk"), "brief-mk", "1분미장 · 미장 지표");
      watch($("#usnote .fl-list"), "news-flash", "주요뉴스 · 속보 브리핑");
      watch($("#usnote .un-row"), "news-list", "주요뉴스 · 기사 목록");
      watch($("#usnote .usn-ag"), "events-agenda", "일정이슈 · 미국 일정");
      watch($("#usnote .pt-add"), "div-port", "배당 시뮬레이션 · 내 포트");
      watch($("#usnote .usn-back"), "brief-end", "1분미장 · 맨 아래");
    }
  }

  // 탭을 열면 한 번: seen-tab-news 처럼 (탭별로 몇 명이 들어가 봤는지)
  window.addEventListener("install-nudge", function () { send("install-nudge", "홈 화면 추가 안내 · 보임"); });
  window.addEventListener("tab-change", function (e) { send("tab-" + e.detail, "탭 열기 · " + (TAB[e.detail] || e.detail)); });

  // 1분 시황 영상 보기·카드 크게 보기, 매크로 더보기를 누른 사람 (방문당 한 번)
  document.addEventListener("click", function (e) {
    var t = e.target.closest ? e.target : e.target.parentNode;
    if (t.closest('#lesson [data-lsv="video"]')) send("lesson-video", "1분 영상 누름");
    else if (t.closest("#lesson .ls-card")) send("lesson-zoom", "카드뉴스 크게 보기");
    else if (t.closest("#macro [data-mcmore]")) send("macro-more", "매크로 한눈에 더보기 누름");
    else if (t.closest('#viewRank [data-vramt="1"]')) send("viewrank-amt", "조회순위 · 거래대금 누름");
    else if (t.closest('#viewRank [data-vramt="0"]')) send("viewrank-rate", "조회순위 · 등락률 누름");
    else if (t.closest("#viewRank a")) send("viewrank-stock", "조회순위 · 종목 누름");
    else if (t.closest("#ix [data-ixm]")) send("index-mkt", "지수·수급 · 시장 바꿈");
    else if (t.closest("#ix .ix-plot")) send("index-touch", "지수·수급 · 차트 만짐");
    else if (t.closest("#installBtn")) send("install", "홈 화면에 추가 누름");
    else if (t.closest('#instNudge [data-in="open"]')) send("install-nudge-open", "홈 화면 추가 안내 · 방법 보기 누름");
    else if (t.closest('#instNudge [data-in="x"]')) send("install-nudge-x", "홈 화면 추가 안내 · 닫음");
    else if (t.closest("#usmk .us-grp:first-child a")) send("usmk-sec", "전일 미장 · 섹터 누름");
    else if (t.closest("#usmk a")) send("usmk-stock", "전일 미장 · 종목 누름");
    else if (t.closest("#rdLive a.all")) send("rdlive-all", "실시간 주도테마 · 전체 보기 누름");
    else if (t.closest("#rdLive .rl-more > summary")) send("rdlive-al-more", "테마 히스토리 · 더보기 누름");
    else if (t.closest(".rl-prev > summary")) send("rlprev-open", "전일 자료 접힌 바 펼침");
    else if (t.closest("#rdLive .rd-grid a, #rdLive .rd-grid .card")) send("rdlive-card", "실시간 주도테마 · 카드 누름");
  }, true);
  // 미장노트 안에서 누른 것(방문당 한 번, 12-15): 배당 시뮬레이션·적립식 계산기·ETF·뉴스·섹터. 이름 앞에 us- 가 붙음(seen-us-div-up 등)
  document.addEventListener("click", function (e) {
    if (!isUs()) return;
    var t = e.target.closest ? e.target : e.target.parentNode, d;
    if ((d = t.closest("#usnote [data-dvv]"))) send("div-v-" + d.dataset.dvv, "배당 · " + ({ port: "내 포트", up: "다가오는 배당", map: "월별 지도" }[d.dataset.dvv] || d.dataset.dvv) + " 누름");
    else if ((d = t.closest("#usnote [data-dvmk]"))) send("div-mk-" + d.dataset.dvmk, "배당 · " + (d.dataset.dvmk === "kr" ? "국장" : "미장") + " 누름");
    else if (t.closest("#usnote [data-dvf]")) send("div-filter", "배당 · 월배당/분기배당 칩 누름");
    else if (t.closest("#usnote [data-dvs]")) send("div-row", "배당 · 종목 펼침");
    else if (t.closest("#usnote [data-dvmore]")) send("div-more", "배당 · 더보기 누름");
    else if (t.closest("#usnote [data-ptadd]")) send("div-port-add", "배당 · 내 포트 담기 누름");
    else if (t.closest("#usnote [data-ptdel]")) send("div-port-del", "배당 · 내 포트 빼기 누름");
    else if (t.closest("#usnote [data-dcs],#usnote [data-dcq],#usnote [data-dcy]")) send("dca-use", "적립식 계산기 · 조건 바꿈");
    else if (t.closest("#usnote [data-eg]")) send("etf-group", "대표 ETF · 분류 칩 누름");
    else if (t.closest("#usnote [data-etfmore]")) send("etf-more", "대표 ETF · 더보기 누름");
    else if (t.closest("#usnote .usx-etf")) send("etf-click", "대표 ETF · 종목 누름");
    else if (t.closest('#usnote [data-nv="list"]')) send("news-v-list", "주요뉴스 · 기사 보기 누름");
    else if (t.closest("#usnote .fl-list")) send("news-flash-open", "주요뉴스 · 브리핑 펼침");
    else if (t.closest("#usnote .un-row")) send("news-click", "주요뉴스 · 기사 누름");
    else if (t.closest("#usnote [data-uspick]")) send("lead-pick", "주도섹터 · 섹터 범례 누름");
    else if (t.closest("#usnote .uv-row")) send("lead-view-click", "주도섹터 · 조회순위 종목 누름");
    else if (t.closest("#usnote .ug-row")) send("lead-gain-click", "주도섹터 · 등락률 종목 누름");
    else if (t.closest("#usnote .usn-ft")) send("fold", "칸 접기/펴기 누름");
    else if (t.closest("#usnBrief .usb-fold > summary")) send("brief-detail-open", "1분미장 · 섹터, 종목 자세히 펼침");
  }, true);
  document.addEventListener("input", function (e) {
    if (!isUs() || !e.target.closest) return;
    if (e.target.closest("#usnote [data-dcamt], #usnote .dc-rg")) send("dca-use", "적립식 계산기 · 조건 바꿈");
    else if (e.target.closest("#usnote [data-ptq], #usnote [data-ptedit]")) send("div-port-qty", "배당 · 내 포트 수량 입력");
  }, true);

  // 실시간 주도테마 되감기 막대를 움직인 사람 (12-08)
  document.addEventListener("input", function (e) { if (e.target.closest && e.target.closest("#rdLive .rl-at")) send("rdlive-rewind", "실시간 주도테마 · 되감기 막대 움직임"); }, true);

  // 탭별 머무는 시간: 화면이 켜져 있고 그 탭을 보고 있는 시간만 더해서, 10초·30초·1분·3분·10분을 넘으면 방문당 한 번씩
  // stay-<탭>-<구간> 이벤트(제목 '머문 시간 · …'). 2분 넘게 손을 안 대면(켜 두고 자리 비움) 멈춘다. 이벤트라 진짜 방문자 Totals엔 안 섞임
  // 읽는 법: stay-brief-60s 방문자 ÷ seen-tab-brief 방문자 = 1분시황 탭에 1분 넘게 머문 비율
  var STAY = [[10, "10s", "10초"], [30, "30s", "30초"], [60, "60s", "1분"], [180, "3m", "3분"], [600, "10m", "10분"]];
  var stay = {}, lastAct = Date.now(), lastTick = Date.now();
  ["scroll", "touchstart", "pointerdown", "keydown", "wheel"].forEach(function (ev) { window.addEventListener(ev, function () { lastAct = Date.now(); }, { passive: true, capture: true }); });
  setInterval(function () {
    var now = Date.now(), dt = Math.min(now - lastTick, 5000) / 1000; lastTick = now;
    if (document.visibilityState !== "visible" || now - lastAct > 120000) return;
    var b = document.body.dataset.tab; if (!b) return;
    var s0 = stay[b] || 0, s1 = s0 + dt; stay[b] = s1;
    STAY.forEach(function (x) { if (s0 < x[0] && s1 >= x[0]) send("stay-" + b + "-" + x[1], "머문 시간 · " + (TAB[b] || b) + " · " + x[2] + "↑", 1); });
  }, 1000);

  // 실시간 주도테마(#rdLive) 머문 시간(12-08 사용자 "주도테마 탭에서 실시간 주도테마에 엄청 많이 머물 거 같은데 알아보고 싶어"):
  //  주도테마 탭 + 화면 켜짐 + 2분 안에 손댐 + 레이더 칸이 화면의 40%↑(칸이 작으면 칸의 60%↑)를 차지할 때만 셈 → stay-radar-10s…10m
  //  같은 동안 주도테마 탭의 나머지 칸을 본 시간은 stay-leaders-other-…(둘을 비교)
  //  읽는 법: stay-radar-60s ÷ seen-leaders-rdlive = 레이더를 본 사람 중 1분 넘게 머문 비율
  var rdStay = 0, otStay = 0;
  function rdOn() {
    var el = document.getElementById("rdLive");
    if (!el || el.hidden || !el.offsetHeight) return false;
    var r = el.getBoundingClientRect(), vh = window.innerHeight || 1, vis = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
    return vis >= Math.min(vh * 0.4, r.height * 0.6);
  }
  setInterval(function () {
    if (document.visibilityState !== "visible" || Date.now() - lastAct > 120000 || document.body.dataset.tab !== "leaders") return;
    var on = rdOn(), s0 = on ? rdStay : otStay, s1 = s0 + 1;
    if (on) rdStay = s1; else otStay = s1;
    STAY.forEach(function (x) {
      if (s0 < x[0] && s1 >= x[0]) {
        if (on) send("stay-radar-" + x[1], "머문 시간 · 실시간 주도테마 · " + x[2] + "↑", 1);
        else send("stay-leaders-other-" + x[1], "머문 시간 · 주도테마 탭 나머지 칸 · " + x[2] + "↑", 1);
      }
    });
  }, 1000);
  // 실시간 주도주(#rcLive) 머문 시간(12-29): 레이더와 같은 잣대 → stay-race-10s…10m. 읽는 법: stay-race-60s ÷ seen-leaders-rclive
  var rcStay = 0;
  setInterval(function () {
    if (document.visibilityState !== "visible" || Date.now() - lastAct > 120000 || document.body.dataset.tab !== "leaders" || !onScreen(document.getElementById("rcLive"))) return;
    var s0 = rcStay, s1 = ++rcStay;
    STAY.forEach(function (x) { if (s0 < x[0] && s1 >= x[0]) send("stay-race-" + x[1], "머문 시간 · 실시간 주도주 · " + x[2] + "↑", 1); });
  }, 1000);
  // 미장 배당 시뮬레이션·적립식 계산기 머문 시간(12-15): 그 칸이 화면의 40%↑(칸이 작으면 칸의 60%↑)일 때만 → stay-us-div-…, stay-us-dca-…
  //  읽는 법: stay-us-div-60s ÷ seen-us-etf-div = 배당 칸을 본 사람 중 1분 넘게 머문 비율
  var usStay = {};
  function onScreen(el) {
    if (!el || !el.offsetHeight) return false;
    var r = el.getBoundingClientRect(), vh = window.innerHeight || 1, vis = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
    return vis >= Math.min(vh * 0.4, r.height * 0.6);
  }
  setInterval(function () {
    if (!isUs() || document.visibilityState !== "visible" || Date.now() - lastAct > 120000 || document.body.dataset.tab !== "index") return;
    [["div", ".dv-box", "배당 시뮬레이션"], ["dca", "#usnDcaOut", "적립식 계산기"]].forEach(function (c) {
      var el = document.querySelector("#usnote " + c[1]); if (c[0] === "dca" && el) el = el.closest(".usn-box");
      if (!onScreen(el)) return;
      var s0 = usStay[c[0]] || 0, s1 = s0 + 1; usStay[c[0]] = s1;
      STAY.forEach(function (x) { if (s0 < x[0] && s1 >= x[0]) send("stay-" + c[0] + "-" + x[1], "머문 시간 · " + c[2] + " · " + x[2] + "↑", 1); });
    });
  }, 1000);
  // 실시간 주도테마 안에서 손댄 것(방문당 한 번): 카드 종목 넘기기(밀기·‹›·점), 테마 수급 버튼, 날짜 알약
  document.addEventListener("scroll", function (e) { if (e.target.closest && e.target.closest("#rdLive .rl-pg") && e.target.scrollLeft > 0) send("rdlive-swipe", "실시간 주도테마 · 카드 종목 넘김"); }, true);
  document.addEventListener("click", function (e) {
    var t = e.target.closest ? e.target : e.target.parentNode;
    if (t.closest("#rdLive .rl-nv, #rdLive .rl-dots button")) send("rdlive-swipe", "실시간 주도테마 · 카드 종목 넘김");
    else if (t.closest("#rdLive .rl-fbtn")) send("rdlive-flow", "실시간 주도테마 · 수급 버튼 누름");
    else if (t.closest("#rdLive .rl-day, #rdLive [data-rlday]")) send("rdlive-day", "실시간 주도테마 · 지난 날짜 누름");
  }, true);

  // 재방문·주간/월간 사용자(지원서 지표, 12-07): 기기에 익명 날짜만 남긴다(localStorage 'ds-visit', 이름·ID 없음). 하루 첫 방문에만 보냄
  //   visit-new = 이 기기 첫 방문(누적 합 = 누적 사용자 기기 수) · visit-ret = 다시 온 기기 · visit-ret-1d/7d/30d = 마지막 방문이 1일/7일/30일 안
  //   visit-week = 이번 주(월~일) 첫 방문 → 한 주 합 = 주간 사용자(WAU) · visit-month = 이번 달 첫 방문 → 한 달 합 = 월간 사용자(MAU)
  (function () {
    try {
      var kst = new Date(Date.now() + 9 * 3600e3), day = kst.toISOString().slice(0, 10);
      var dow = (kst.getUTCDay() + 6) % 7, mon = new Date(kst.getTime() - dow * 864e5).toISOString().slice(0, 10), month = day.slice(0, 7);
      var v = JSON.parse(localStorage.getItem("ds-visit") || "null");
      if (v && v.d === day) return;
      // 12-08: 'ds-visit'은 12-07 저녁에 생김 → 그 전 단골은 시작 화면 날짜 'sc:splash'(12-03~, index.html이 덮기 전 값을 __dsPrevDay에 남김)나 다른 sc: 설정으로 기존 기기로 잡는다
      if (!v) {
        var pd = window.__dsPrevDay, old = null;
        if (pd && /^\d{4}-\d{2}-\d{2}$/.test(pd) && pd < day) old = { d: pd };
        // 12-09: app.js가 먼저 sc: 설정을 써서 처음 온 기기도 기존으로 잡히던 문제 → 페이지 맨 앞(index.html)에서 미리 본 값만 씀
        else if (window.__dsHadSc) old = { d: null };
        if (old) { v = old; send("visit-ret-legacy", "방문 · 기록 전부터 온 기기", 1); }
      }
      if (!v) send("visit-new", "방문 · 이 기기 첫 방문", 1);
      else if (!v.d) send("visit-ret", "방문 · 다시 온 기기", 1);
      else {
        var gap = Math.round((Date.parse(day) - Date.parse(v.d)) / 864e5);
        send("visit-ret", "방문 · 다시 온 기기", 1);
        if (gap <= 1) send("visit-ret-1d", "방문 · 어제도 온 기기", 1);
        if (gap <= 7) send("visit-ret-7d", "방문 · 7일 안에 다시 온 기기", 1);
        if (gap <= 30) send("visit-ret-30d", "방문 · 30일 안에 다시 온 기기", 1);
      }
      if (!v || v.w !== mon) send("visit-week", "방문 · 이번 주 첫 방문(주간 사용자)", 1);
      if (!v || v.m !== month) send("visit-month", "방문 · 이번 달 첫 방문(월간 사용자)", 1);
      localStorage.setItem("ds-visit", JSON.stringify({ d: day, w: mon, m: month, f: (v && v.f) || day }));
    } catch (e) {}
  })();

  var st = 0;
  function later() { clearTimeout(st); st = setTimeout(scan, 300); }
  function start() {
    scan();
    if (document.body.dataset.tab) send("tab-" + document.body.dataset.tab, "탭 열기 · " + (TAB[document.body.dataset.tab] || document.body.dataset.tab));
    new MutationObserver(later).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-active", "data-tab", "hidden"] });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
