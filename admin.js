/* 돈산 컨트롤타워 화면 — 중계 서버 /v1/status(relay/src/watch.js)를 대·중·소 나무로 보여 줌
 * 깊이: 크게(대분류만) · 중간(중분류까지) · 작게(소분류까지). 줄을 누르면 그 줄만 펼치고 접힘. '문제만'은 노랑·빨강·점검 실패만 */
(function () {
  "use strict";
  var RELAY = (window.DS_RELAY || "https://donsan-relay.donsan.workers.dev").replace(/\/$/, "");
  var LV = { ok: "정상", warn: "살펴볼 것", bad: "고칠 것", off: "쉬는 시간", unk: "점검 실패" };
  var $ = function (id) { return document.getElementById(id); };
  var depth = +(localStorage.getItem("adm:depth") || 1);
  var onlyBad = localStorage.getItem("adm:only") === "1";
  var open = {}; // 줄별 직접 펼침/접힘 (깊이 버튼 누르면 초기화)
  var data = null;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function dot(lv) { return el("i", "d lv-" + (LV[lv] ? lv : "unk")); }
  function ago(ms, now) {
    if (!ms) return "기록 없음";
    var s = Math.max(0, (now || Date.now()) - ms) / 1000;
    if (s < 90) return "방금";
    var m = Math.round(s / 60);
    if (m < 60) return m + "분 전";
    var h = Math.floor(m / 60);
    if (h < 48) return h + "시간" + (m % 60 ? " " + (m % 60) + "분" : "") + " 전";
    return Math.floor(h / 24) + "일 전";
  }
  function hhmm(ms) {
    var d = new Date(ms + 9 * 3600e3);
    var p = function (n) { return (n < 10 ? "0" : "") + n; };
    return (d.getUTCMonth() + 1) + "." + d.getUTCDate() + " " + p(d.getUTCHours()) + ":" + p(d.getUTCMinutes());
  }
  function cnt(n) {
    var w = el("span", "cnt");
    var parts = [];
    if (n.bad) parts.push(["cb", "빨강 " + n.bad]);
    if (n.warn) parts.push(["cw", "노랑 " + n.warn]);
    if (n.unk) parts.push(["", "실패 " + n.unk]);
    parts.push(["", "정상 " + (n.ok || 0)]);
    if (n.off) parts.push(["", "쉼 " + n.off]);
    parts.forEach(function (p, i) {
      if (i) w.appendChild(document.createTextNode(" · "));
      var b = el(p[0] ? "b" : "span", p[0], p[1]);
      w.appendChild(b);
    });
    return w;
  }
  var problem = function (lv) { return lv === "bad" || lv === "warn" || lv === "unk"; };
  function isOpen(key, level) { return key in open ? open[key] : depth > level; }
  function row(key, level, lv, nameNode, n) {
    var b = el("button", "row");
    b.type = "button";
    b.setAttribute("aria-expanded", String(isOpen(key, level)));
    b.appendChild(dot(lv));
    b.appendChild(nameNode);
    if (n) b.appendChild(cnt(n));
    b.appendChild(el("span", "chev", "▶"));
    b.addEventListener("click", function () { open[key] = !isOpen(key, level); render(); });
    return b;
  }

  function render() {
    if (!data) return;
    var now = Date.now();
    var tree = $("tree");
    tree.textContent = "";
    (data.tree || []).forEach(function (B) {
      if (onlyBad && !problem(B.lv)) return;
      var kB = B.id, oB = isOpen(kB, 1);
      var box = el("div", "big" + (oB ? " open" : ""));
      var nm = el("span", "nm");
      nm.appendChild(el("b", null, B.name));
      if (B.desc) nm.appendChild(el("small", null, B.desc));
      box.appendChild(row(kB, 1, B.lv, nm, B.n));
      if (oB) {
        var mids = el("div", "mids");
        B.mids.forEach(function (M) {
          if (onlyBad && !problem(M.lv)) return;
          var kM = B.id + "/" + M.id, oM = isOpen(kM, 2);
          var mb = el("div", "mid" + (oM ? " open" : ""));
          mb.appendChild(row(kM, 2, M.lv, el("span", "nm", M.name), M.n));
          if (oM) {
            var its = el("div", "items");
            M.items.forEach(function (I) {
              if (onlyBad && !problem(I.lv)) return;
              var it = el("div", "item " + I.lv);
              it.appendChild(dot(I.lv));
              var tx = el("div", "tx");
              tx.appendChild(el("div", "n", I.name));
              tx.appendChild(el("div", "v", I.v || LV[I.lv] || ""));
              if (I.fix && problem(I.lv)) {
                var fx = el("div", "fx", "할 일: " + I.fix + " ");
                if (I.u && /^https:\/\//.test(I.u)) {
                  var a = el("a", null, "바로 가기 ↗");
                  a.href = I.u; a.target = "_blank"; a.rel = "noopener";
                  fx.appendChild(a);
                }
                tx.appendChild(fx);
              }
              it.appendChild(tx);
              its.appendChild(it);
            });
            mb.appendChild(its);
          }
          mids.appendChild(mb);
        });
        box.appendChild(mids);
      }
      tree.appendChild(box);
    });
    if (!tree.childNodes.length) tree.appendChild(el("p", "note", onlyBad ? "문제 있는 곳이 없어요." : "점검 결과가 아직 없어요."));

    // 위 요약
    var n = data.n || {};
    $("sumDot").className = "sum-dot lv-" + (data.lv || "unk");
    $("sumTitle").textContent = !data.at ? "아직 점검 전이에요" :
      n.bad ? "고칠 것 " + n.bad + "개" + (n.warn ? ", 살펴볼 것 " + n.warn + "개" : "") :
      n.warn ? "고칠 것 없음 · 살펴볼 것 " + n.warn + "개" : "전부 정상";
    $("sumSub").textContent = data.at ? "마지막 점검 " + ago(data.at, now) + " (" + hhmm(data.at) + ") · 항목 " +
      ((n.ok || 0) + (n.warn || 0) + (n.bad || 0) + (n.off || 0) + (n.unk || 0)) + "개 · 정상 " + (n.ok || 0) + " · 쉼 " + (n.off || 0) : "";
    if (data.live) $("sumLive").textContent = "지금 접속 " + data.live.now + "명 · 오늘 최고 " + (data.live.peak || 0) + "명" + (data.live.peakAt ? " (" + hhmm(data.live.peakAt).split(" ")[1] + ")" : "");
    // 날짜별 최고 동시접속(12-21~ 쌓임): 최근 7일, 최신이 앞
    var hist = (data.live && data.live.hist) || [];
    $("sumHist").textContent = hist.length ? "지난 최고 " + hist.slice(-7).reverse().map(function (x) {
      return x.day.slice(5).replace("-", ".") + " " + x.n + "명";
    }).join(" · ") : "";
    var old = document.querySelector(".stale");
    if (old) old.remove();
    if (data.at && now - data.at > 15 * 60e3) {
      $("sum").insertAdjacentElement("afterend", el("div", "stale", "자동 점검이 " + ago(data.at, now) + " 뒤로 멈췄어요. 이 화면의 불은 옛 상태예요. (중계 서버 예약 실행 확인)"));
    }

    // 사건
    var ul = $("events");
    ul.textContent = "";
    var ev = data.events || [];
    if (!ev.length) ul.appendChild(el("li", "empty", "최근 7일 동안 빨간불 없음"));
    ev.forEach(function (e) {
      var li = el("li");
      li.appendChild(dot(e.kind === "bad" ? "bad" : "ok"));
      li.appendChild(el("span", "t", hhmm(e.at)));
      li.appendChild(el("span", null, (e.kind === "bad" ? "빨간불 · " : "복구 · ") + e.path + (e.kind === "bad" && e.v ? " — " + e.v : "")));
      ul.appendChild(li);
    });

    document.querySelectorAll(".depth button").forEach(function (b) { b.setAttribute("aria-selected", String(+b.dataset.d === depth)); });
    $("onlyBad").checked = onlyBad;
  }

  function load(fresh) {
    var btn = $("refresh");
    if (fresh) { btn.disabled = true; btn.textContent = "점검 중…"; }
    return fetch(RELAY + "/v1/status" + (fresh ? "?fresh=1" : ""), { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { data = j; render(); })
      .catch(function (e) {
        $("sumDot").className = "sum-dot lv-unk";
        $("sumTitle").textContent = "점검 결과를 못 받았어요";
        $("sumSub").textContent = "중계 서버 응답 없음 (" + e.message + ")";
      })
      .then(function () { btn.disabled = false; btn.textContent = "지금 다시 점검"; });
  }

  document.querySelectorAll(".depth button").forEach(function (b) {
    b.addEventListener("click", function () { depth = +b.dataset.d; open = {}; localStorage.setItem("adm:depth", depth); render(); });
  });
  $("onlyBad").addEventListener("change", function (e) { onlyBad = e.target.checked; localStorage.setItem("adm:only", onlyBad ? "1" : "0"); render(); });
  $("refresh").addEventListener("click", function () { load(true); });
  load(false);
  setInterval(function () { if (!document.hidden) load(false); }, 60e3);
})();
