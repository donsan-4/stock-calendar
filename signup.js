/* 플레이스토어 앱 출시 알림 · 베타 테스터 신청 (헤더 '앱 설치' 버튼 · 푸터 링크 → 같은 시트)
   - 저장: 사용자 구글 설문지(data/signup-config.js). 응답 시트에 '타임스탬프'가 남아 날짜별 신청 수 = 지원서 증빙.
   - 유료 이야기는 절대 안 씀(사용자 12-07: 유료 대기명단은 거부감).
   - 설정이 비어 있거나 플레이스토어 앱 안에서 열면 아무것도 안 보임.
   - GoatCounter 에는 이메일 없이 'signup-app' / 'signup-beta' 이벤트만 셈(보조 지표). */
(function () {
  var C = window.SIGNUP || {};
  var KEY = "sc:signup";
  var inApp = /^android-app:\/\//.test(document.referrer || "");
  try { if (inApp) sessionStorage.setItem("sc:inapp", "1"); else inApp = sessionStorage.getItem("sc:inapp") === "1"; } catch (e) {}
  var on = !!(C.action && C.email) && !inApp;

  function done() { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { return null; } }
  function count(path, title) {
    var go = function () { try { window.goatcounter.count({ path: path, title: title, event: true, referrer: "" }); } catch (e) {} };
    if (window.goatcounter && window.goatcounter.count) go(); else setTimeout(go, 1500);
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  function html() {
    var d = done();
    var head = '<li class="su-h">플레이스토어 앱 출시 알림</li>';
    if (d) return head + '<li class="su-done">신청 완료 ✓ <span>' + esc(d.date) + (d.beta ? " · 베타 테스터" : "") + "</span><br>출시되면 메일로 가장 먼저 알려드릴게요.</li>";
    return head +
      '<li class="su-box"><form class="su-form" novalidate>' +
      '<p class="su-desc">안드로이드 앱이 나오면 메일로 알려드려요.</p>' +
      '<input class="su-mail" type="email" inputmode="email" autocomplete="email" placeholder="구글(Gmail) 주소" required>' +
      '<label class="su-chk"><input type="checkbox" class="su-beta"><span>출시 전에 베타로 먼저 써볼게요<em>안드로이드 · 선착순 12명</em></span></label>' +
      '<label class="su-chk su-agree"><input type="checkbox" class="su-ok"><span>이메일 수집·이용 동의<em>출시·베타 안내에만 쓰고 정식 출시 3개월 뒤 지워요. 동의해야 신청돼요. <a href=\"privacy.html\" target=\"_blank\">자세히</a></em></span></label>' +
      '<button type="submit" class="su-go">알림 신청</button>' +
      '<p class="su-msg" role="status"></p>' +
      "</form></li>";
  }

  function bind(root) {
    var f = root.querySelector(".su-form");
    if (!f) return;
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var mail = f.querySelector(".su-mail").value.trim(), beta = f.querySelector(".su-beta").checked, msg = f.querySelector(".su-msg");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) { msg.textContent = "메일 주소를 다시 확인해 주세요."; return; }
      if (!f.querySelector(".su-ok").checked) { msg.textContent = "동의에 체크해 주세요."; return; }
      if (beta && !/@(gmail|googlemail)\.com$/i.test(mail)) { msg.textContent = "베타는 플레이스토어 계정(Gmail)으로만 초대돼요."; return; }
      var btn = f.querySelector(".su-go"); btn.disabled = true; btn.textContent = "보내는 중…";
      var body = new URLSearchParams();
      body.append(C.email, mail);
      if (C.beta) body.append(C.beta, beta ? "예" : "아니오");
      if (C.from) body.append(C.from, (window.matchMedia("(display-mode: standalone)").matches || navigator.standalone) ? "홈화면앱" : "웹");
      fetch(C.action, { method: "POST", mode: "no-cors", body: body }).then(function () {
        var d = new Date(Date.now() + 324e5), date = (d.getUTCMonth() + 1) + "." + d.getUTCDate();
        try { localStorage.setItem(KEY, JSON.stringify({ date: date, beta: beta })); } catch (e) {}
        count("signup-app", "앱 출시 알림 신청");
        if (beta) count("signup-beta", "베타 테스터 신청");
        var li = f.closest("li"); li.className = "su-done";
        li.innerHTML = "신청 완료 ✓ <span>" + date + (beta ? " · 베타 테스터" : "") + "</span><br>" + (beta ? "베타가 열리면 이 메일로 초대장을 보내드릴게요." : "출시되면 메일로 가장 먼저 알려드릴게요.");
      }).catch(function () {
        btn.disabled = false; btn.textContent = "알림 신청";
        msg.textContent = "보내지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.";
      });
    });
  }

  window.donsanSignup = { on: on, done: function () { return !!done(); }, html: html, bind: bind };
})();
