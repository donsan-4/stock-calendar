/* 무엇을 눌렀나 세기(12-29 사용자 "고트카운터에 사람들이 뭐뭐 많이보는지 다 심자", "오늘하는 실시간 이슈도 같이")
   seen.js 가 '어느 칸까지 봤나'라면 여기는 '어디를, 어떤 종목·테마·이슈를 눌렀나'. 메인과 딸린 화면(공시, 뉴스 관심도, 테마사전, 지금 이슈)이 같이 씀
   이름(방문당 한 번씩):
     hit-<자리>-stock|theme|link|btn  그 자리에서 종목·테마·기사(바깥 링크)·버튼을 누른 사람 (미장노트에서는 hit-us-<자리>-…)
     stock-<종목>  theme-<테마>  issue-<이슈 제목>  kw-<뉴스 키워드>  무엇을 눌렀나 (미국 종목은 stock-us-<티커>)
     stay-page-<화면>-10s…10m  딸린 화면에 머문 시간(2분 넘게 손을 안 대면 멈춤)
   검색창에 친 글자와 직접 적은 내용은 보내지 않음. 새 칸을 만들면 SECT 에 한 줄 넣을 것 */
(function () {
  // [고르는 말, 자리, 제목] 위에서부터 먼저 맞는 것(안쪽 칸을 위에)
  var SECT = [
    ["#ticker", "ticker", "거래대금 TOP10 줄"], ["#market", "market", "지표 띠"], ["#quick", "quick", "공시·뉴스 급증 바로가기"],
    [".is-chip", "issue-chip", "지금 이슈 한 줄"], [".td-chip", "dict-chip", "테마사전 줄"],
    ["#lesson", "lesson", "1분 시황 카드"], ["#flow, .fl-body", "flow", "1초 종목압축"], ["#usmk", "usmk", "전일 미장"], ["#macro", "macro", "매크로 한눈에"],
    ["#brief .br-mxs", "brief-money", "시황 디테일 · 돈의 흐름"], ["#brief .br-react", "brief-react", "시황 디테일 · 반응한 재료"], ["#brief", "brief", "시황 디테일"],
    ["#ix", "index", "지수·수급"],
    ["#viewRank", "viewrank", "실시간 조회순위"], ["#rdLive", "radar", "실시간 주도테마"], ["#rcLive", "race", "실시간 주도주"],
    ["#newsHot", "newshot", "당일뉴스 · 뉴스 급증 띠"], [".pm-filter", "news-filter", "당일뉴스 · 재료 성격"], [".pm-jumpbox", "news-jump", "당일뉴스 · 테마 바로가기"], [".pm-card", "news", "당일뉴스 · 기사 목록"],
    [".ag-bar, .ag-strip, .agenda", "events", "일정이슈"],
    [".leads2", "leads", "주도섹터 카드"], ["#detail .themes", "themes", "특징테마"], ["#detail .tbl-wrap", "table", "특징주·신고가 표"], ["#detail .d-head", "dayhead", "날짜 줄"],
    ["#calendar", "calendar", "달력"], ["#detail", "detail", "탭 안 나머지"],
    // 딸린 화면
    ["#dcChips, #dcDays", "dc-filter", "주요 공시 · 고르기"], ["#dcRows", "dc", "주요 공시 · 목록"],
    ["#trHotRow, #trPreRow", "trend-hot", "뉴스 관심도 · 급증 카드"], ["#trRows, #trSort, #trMore", "trend", "뉴스 관심도 · 목록"],
    ["#tdForm", "dict-search", "테마사전 · 검색"], ["#tdMap", "dict-map", "테마사전 · 그림"], ["#tdUs, #tdAll", "dict-list", "테마사전 · 테마 목록"], ["#tdMore, #tdCard", "dict-more", "테마사전 · 재료와 연관"],
    ["#isList", "issues", "지금 이슈 · 전체 순위"]
  ];
  var KIND = { stock: "종목", theme: "테마", link: "기사, 링크", btn: "버튼" };
  var NAMES = 40; // 한 번 방문에 이름을 남기는 최대 개수(마구 눌러도 요청이 쏟아지지 않게)
  var sent = {}, queue = [], names = 0;

  function flush() {
    var gc = window.goatcounter;
    if (!gc || typeof gc.count !== "function") return;
    while (queue.length) { var q = queue.shift(); try { gc.count({ path: q[0], title: q[1], event: true, referrer: "" }); } catch (e) {} }
  }
  var tries = 0, wait = setInterval(function () { flush(); if ((window.goatcounter && window.goatcounter.count) || ++tries > 30) clearInterval(wait); }, 1000);
  function send(key, title) { if (sent[key]) return; sent[key] = 1; queue.push([key, title]); flush(); }

  var clean = function (s) { return String(s || "").replace(/\s+/g, " ").trim().slice(0, 40); };
  function named(kind, label, v) { v = clean(v); if (!v || sent[kind + "-" + v] || names >= NAMES) return; names++; send(kind + "-" + v, label + " · " + v); }
  // 이름만: 등락률처럼 뒤에 붙은 조각을 빼고 맨 앞 글자 조각
  function first(el) { for (var n = el.firstChild; n; n = n.nextSibling) { var t = clean(n.nodeType === 3 ? n.data : ""); if (t) return t; } return clean(el.textContent); }

  // 누른 것 → { kind, stock, us, theme, issue, kw }
  function read(t) {
    var a = t.closest("a[href]"), b = t.closest("button, summary, select, [role=button], [data-snphelp]"), o = {}, h = a ? a.getAttribute("href") : "", m;
    if (b && (!a || a.contains(b))) a = null;
    if (!a && !b) return null;
    if (a) {
      if ((m = h.match(/finance\.yahoo\.com\/quote\/([^/?#]+)/))) { o.kind = "stock"; try { o.us = decodeURIComponent(m[1]); } catch (e) { o.us = m[1]; } }
      else if (/stock\.naver\.com\/domestic\/stock\/|finance\.naver\.com\/item\//.test(h) || (/^https:\/\/(m\.)?search\.naver\.com\/search\.naver\?query=/.test(h) && /%20%EC%A3%BC%EA%B0%80/.test(h))) { o.kind = "stock"; o.stock = first(a); }
      else if ((m = h.match(/themes\.html\?q=([^&#]+)/))) { o.kind = "theme"; try { o.theme = decodeURIComponent(m[1]); } catch (e) {} }
      else if (/^https?:/.test(h)) { o.kind = "link"; var pg0 = a.closest(".pm-group"), h4 = pg0 && pg0.querySelector("h4"); if (h4) o.theme = first(h4); } // 당일뉴스 기사는 어느 테마 기사인지도
      else { o.kind = "btn"; if (a.dataset.jump) { o.kind = "theme"; o.theme = first(a); } } // 당일뉴스 테마 바로가기
    } else {
      var d = b.dataset;
      o.kind = "btn";
      if (b.matches(".tht")) { o.kind = "stock"; o.stock = d.n; }                     // 실시간 주도테마: 종목 테마 펼치기
      else if (b.matches(".td-s")) { o.kind = "stock"; o.stock = d.s; }               // 테마사전 종목
      else if (d.k && d.n && b.closest("#tdSug")) { o.kind = d.k === "stock" ? "stock" : "theme"; o[o.kind] = d.n; } // 테마사전 검색에서 고른 것(친 글자는 안 보냄)
      else if (d.vrpick) { o.kind = "theme"; o.theme = d.vrpick; }                    // 조회순위 테마 범례
      else if (b.closest("#tdMap, #tdAll, #tdUs, #tdMore, #tdCard") && d.t) { o.kind = "theme"; o.theme = d.t; }
      else if (b.matches(".tr-line")) o.kw = first(b.querySelector(".tr-name") || b);
      else if (b.matches(".is-ft")) { var r = b.closest(".is-row"), hh = r && r.querySelector("h3"); if (hh && b.getAttribute("aria-expanded") !== "true") o.issue = hh.textContent; } // 펼칠 때만
    }
    return o;
  }
  function place(t) { for (var i = 0; i < SECT.length; i++) if (t.closest(SECT[i][0])) return SECT[i]; return null; }

  // 캡처 단계: 누른 뒤 화면이 다시 그려져도 원래 자리를 읽게
  document.addEventListener("click", function (e) {
    try {
      var t = e.target && e.target.closest ? e.target : e.target && e.target.parentElement;
      if (!t) return;
      // count.js 는 처음 뜰 때 있던 버튼에만 data-goatcounter-click 을 달아서, 나중에 그린 버튼(테마사전 줄, 지금 이슈 한 줄, 공시·뉴스 급증 등)은 안 세였음 → 여기서 대신 셈(이미 달린 것은 건너뜀)
      var g = t.closest("[data-goatcounter-click]");
      if (g && !g.dataset.goatcounterBound) { queue.push([g.dataset.goatcounterClick, g.dataset.goatcounterTitle || g.title || clean(g.textContent)]); flush(); }
      var o = read(t);
      if (!o) return;
      var s = place(t), us = document.documentElement.dataset.note === "us" && document.getElementById("tabbar");
      if (s) send("hit-" + (us ? "us-" : "") + s[1] + "-" + o.kind, "누름 · " + (us ? "미장노트 · " : "") + s[2] + " · " + KIND[o.kind]);
      if (o.us) named("stock-us", "미국 종목 누름", o.us);
      if (o.stock) named("stock", "종목 누름", o.stock);
      if (o.theme) named("theme", "테마 누름", o.theme);
      if (o.issue) named("issue", "이슈 펼침", o.issue);
      if (o.kw) named("kw", "뉴스 키워드 펼침", o.kw);
    } catch (err) {}
  }, true);

  // 딸린 화면에 머문 시간(메인은 seen.js 가 탭별로 셈)
  var PAGE = { issues: "지금 이슈", themes: "테마사전", trend: "뉴스 관심도", disclosure: "주요 공시" }, pg = (location.pathname.match(/\/(\w+)(?:\.html)?$/) || [])[1];
  if (!PAGE[pg]) return;
  var STAY = [[10, "10s", "10초"], [30, "30s", "30초"], [60, "60s", "1분"], [180, "3m", "3분"], [600, "10m", "10분"]], sum = 0, act = Date.now(), last = Date.now();
  ["scroll", "touchstart", "pointerdown", "keydown", "wheel"].forEach(function (ev) { window.addEventListener(ev, function () { act = Date.now(); }, { passive: true, capture: true }); });
  setInterval(function () {
    var now = Date.now(), dt = Math.min(now - last, 5000) / 1000; last = now;
    if (document.visibilityState !== "visible" || now - act > 120000) return;
    sum += dt;
    STAY.forEach(function (x) { if (sum >= x[0]) send("stay-page-" + pg + "-" + x[1], "머문 시간 · " + PAGE[pg] + " · " + x[2] + "↑"); });
  }, 1000);
})();
