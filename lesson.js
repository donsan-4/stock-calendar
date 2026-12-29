/* 1분요약 탭 맨 위: 오늘의 1분 시황 (카드뉴스 넘기기 + 무음 판서 영상)
 * 모바일: [카드뉴스 | 1분 영상] 전환, PC: 카드 넘기기 옆에 영상 나란히 */
(function () {
  const box = document.getElementById("lesson");
  if (!box) return;
  const k = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  // 지난 1분 시황 다시 보기(2차 아이디어 3, 2026-12-06): 오늘까지 올라온 회차 전부, 최신 먼저 (같은 날은 장후 → 장전)
  // 회차 = 손으로 넣은 data/content.js + 자동 1분 시황(brief-data/content.json, 사장님 확인 후 올라간 것). 같은 날·같은 장전/장후면 손으로 넣은 것 우선
  const ord = (c) => c.ord || 1;
  // 국장 휴장일: race-page.js 의 KR_OFF 와 같은 목록(시험이 같은지 확인). 해마다 두 곳 같이 고칠 것
  const KR_OFF = new Set(["2026-12-25", "2026-12-31", "2027-01-01", "2027-02-08", "2027-02-09", "2027-03-01", "2027-05-05", "2027-05-13", "2027-08-16", "2027-09-14", "2027-09-15", "2027-09-16", "2027-10-04", "2027-10-11", "2027-12-27", "2027-12-31"]);
  // 다음 1분 시황 때: 다음 거래일 장 전 (거래일 9시 전이고 오늘 시황이 없으면 '오늘 장 전', 17시 전이고 장전만 있으면 '오늘 장 후')
  //  12-24: 주말만 건너뛰어서 성탄절 휴장인 12.25(금) 로 나옴 → 휴장일도 건너뜀. now = 한국 시각을 UTC 칸에 담은 Date
  function nextBriefTxt(date, o, now) {
    const day = (d) => d.toISOString().slice(0, 10), open = (d) => d.getUTCDay() % 6 !== 0 && !KR_OFF.has(day(d));
    if (open(now) && now.getUTCHours() < 9 && date < day(now)) return "오늘 장 전";
    if (open(now) && now.getUTCHours() < 17 && date === day(now) && o === 1) return "오늘 장 후";
    const d = new Date(now); do d.setUTCDate(d.getUTCDate() + 1); while (!open(d));
    return `${d.getUTCMonth() + 1}.${d.getUTCDate()}(${"일월화수목금토"[d.getUTCDay()]}) 장 전`;
  }
  const merge = (auto) => [...(window.CONTENT || []), ...auto.filter((a) => !(window.CONTENT || []).some((c) => c.date === a.date && ord(c) === ord(a)))]
    .filter((c) => c.date <= k).sort((a, b) => b.date.localeCompare(a.date) || ord(b) - ord(a));
  // 12-09 속도: 지난번 받은 자동 회차를 기억해 두었다가 바로 그림(다시 온 사람은 카드가 곧장 뜸, 새 자료 오면 바꿈)
  let cached = [];
  try { cached = JSON.parse(localStorage.getItem("sc:briefCache") || "[]"); if (!Array.isArray(cached)) cached = []; } catch (e) {}
  let past = merge(cached);
  // 12-16 점검: 처음 온 사람(기억한 회차 없음)은 손으로 넣은 옛 회차(12-05)가 먼저 그려져 카드 그림 10장(약 300KB)을 받고 잠깐 옛 시황이 보였다가 바뀌었음
  //  → 자동 회차가 올 때까지(최대 2.5초) 같은 자리만 잡아 두고(안 보이게, 그림 안 받음) 오면 그걸로 그림. 못 받으면 예전처럼 옛 회차
  let hold = !cached.length && !!window.__briefP;
  const release = () => { if (!hold) return; hold = false; if (past.length) render(past[0]); };
  // 12-09: 브랜치 raw 주소는 GitHub가 최대 5분 묵혀서 텔방 알림보다 늦게 보였음 → relay.js(중계 서버 최신 번호 → 고정 주소)로 바로 받음
  // index.html 이 app.js 전에 먼저 받기 시작한 것(window.__briefP)이 있으면 그걸 씀
  (window.__briefP || (window.dsFile ? window.dsFile("brief-data", "content.json")
    : fetch("https://raw.githubusercontent.com/donsan-4/stock-calendar/brief-data/content.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : []))))
    .then((auto) => {
      if (!Array.isArray(auto) || !auto.length) return release();
      try { localStorage.setItem("sc:briefCache", JSON.stringify(auto.slice(0, 20))); } catch (e) {}
      const next = merge(auto);
      if (next.length === past.length && JSON.stringify(next[0]) === JSON.stringify(past[0])) return release();
      past = next; hold = false; render(past[0]);
    }).catch(release);
  if (hold) setTimeout(release, 2500);
  const isPc = () => matchMedia("(min-width: 901px)").matches;
  // 방문한 날 세기 (홈 화면 추가 안내는 세 번째 방문한 날부터, 2차 아이디어 8)
  let visitDays = [];
  try { visitDays = JSON.parse(localStorage.getItem("sc:visitDays") || "[]"); if (!visitDays.includes(k)) { visitDays = [...visitDays, k].slice(-10); localStorage.setItem("sc:visitDays", JSON.stringify(visitDays)); } } catch (e) {}
  let ctrl = null, io = null, archOpen = false;
  // ── 브리핑 듣기(12-17 사용자 "매일 자동으로 가즈아"): 음성 있는 가장 최근 회차(3일 안)를 1분시황 맨 위 한 줄로.
  //    누르면 아래 탭 위에 작은 재생 바가 떠서 다른 탭으로 옮겨도 계속 들림. 음성·자막은 brief-data(audio.mp3·audio.srt)
  const AU = { el: null, C: null, bar: null, sent: {} };
  const auEsc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const auMin = new Date(Date.parse(k + "T00:00:00Z") - 3 * 864e5).toISOString().slice(0, 10);
  const auEntry = () => past.find((c) => c.audio && c.dir && c.date >= auMin);
  const auKind = (c) => (ord(c) === 1 ? (new Date(c.date + "T00:00:00Z").getUTCDay() === 6 ? "주말" : "장전") : "장후");
  const auFmt = (t) => { t = Math.max(0, Math.round(t || 0)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };
  const auLen = (c) => { if (AU.C === c && AU.el?.duration) return auFmt(AU.el.duration); const m = /(\d+)분\s*(\d+)초/.exec(c.audioLen || ""); return m ? `${m[1]}:${m[2].padStart(2, "0")}` : c.audioLen || ""; };
  const AU_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';
  const AU_PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
  const auOn = () => !!(AU.el && !AU.el.paused);
  const AU_HP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="13.5" width="4.5" height="7" rx="2"/><rect x="16.5" y="13.5" width="4.5" height="7" rx="2"/></svg>';
  // 12-17 사용자 "이렇게 길어야 되나? 돈산 캐스트": 이름은 '돈산 캐스트', 옆에 작게 회차(장전·장후, 지난 날이면 날짜도)
  const auName = () => "시황 캐스트";
  const auSub = (c) => auKind(c); // 12-17 사용자 "글씨 없어질 건 빼고": 날짜·길이 뺌(길이는 재생 중에만)
  const AU_EQ = '<i class="au-eq" aria-hidden="true"><i></i><i></i><i></i></i>';
  // 12-17 사용자 "깔끔하게 안되려나": 한 줄 알약(헤드폰 · 이름 · 길이 · ▶), 재생 중엔 길이 자리에 진행 시간
  // 12-17 사용자 "듣기 있는 곳 누르면 바 나오게, 돌리기 쓰는 사람 있을까봐": 듣기 시작하면 그 줄 안에 진행선(눌러서 이동)·15초 뒤로.
  //   아래 재생 바는 그 줄이 화면에 안 보일 때(스크롤·다른 탭)만
  const AU_BACK = '<svg viewBox="0 0 24 24" aria-hidden="true" class="au-o"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/></svg><em>15</em>';
  const auPct = () => (AU.el?.duration ? (AU.el.currentTime / AU.el.duration) * 100 : 0);
  function auRow() {
    const c = auEntry(); if (!c) return "";
    const on = AU.C === c && auOn(), act = AU.C === c && AU.active;
    return `<div class="au-row${on ? " on" : ""}${act ? " act" : ""}" data-au="toggle" role="button" tabindex="0" aria-label="${auEsc(auName(c))} ${auEsc(auSub(c))} 듣기">
      <span class="au-hp">${on ? AU_EQ : AU_HP}</span><b>${auEsc(auName(c))}<small class="au-sub">${auEsc(auSub(c))}</small></b><span class="au-len">${auEsc(auMeta(c))}</span>
      <button type="button" class="au-bk" data-au="back" aria-label="15초 뒤로">${AU_BACK}</button><span class="au-pb">${on ? AU_PAUSE : AU_PLAY}</span>
      <span class="au-rprog" data-au="seek" aria-hidden="true"><i style="width:${act ? auPct() : 0}%"></i></span></div>`;
  }
  // 12-17 사용자 "재생하면 숫자 나오게": 시간·15초·진행선은 재생 중에만(줄 폭은 늘 넓게)
  const auMeta = (c) => (AU.C === c && AU.active ? `${auFmt(AU.el.currentTime)} / ${auLen(c)}` : "");
  function auSync() {
    const c = AU.C; if (!c) return;
    const on = auOn(), cur = AU.el.currentTime || 0, dur = AU.el.duration || 0;
    const row = box.querySelector(".au-row");
    if (row && auEntry() === c) {
      if (row.dataset.on !== String(on)) { row.dataset.on = String(on); row.classList.toggle("on", on); row.querySelector(".au-hp").innerHTML = on ? AU_EQ : AU_HP; row.querySelector(".au-pb").innerHTML = on ? AU_PAUSE : AU_PLAY; }
      row.classList.toggle("act", !!AU.active);
      row.querySelector(".au-len").textContent = auMeta(c);
      row.querySelector(".au-rprog i").style.width = `${auPct()}%`;
    }
    const bar = AU.bar; if (!bar) return;
    bar.querySelector(".au-prog i").style.width = `${auPct()}%`;
    bar.querySelector(".au-bt span").textContent = `${auFmt(cur)} / ${dur ? auFmt(dur) : c.audioLen || ""}`;
    const pb = bar.querySelector("[data-aubar=toggle]"); if (pb.dataset.on !== String(on)) { pb.dataset.on = String(on); pb.innerHTML = on ? AU_PAUSE : AU_PLAY; pb.setAttribute("aria-label", on ? "일시정지" : "재생"); }
    // 얼마나 듣나(고트카운터): 시작·절반·끝, 회차마다 한 번씩
    if (dur) for (const [p, key] of [[0.25, "q1"], [0.5, "half"], [0.75, "q3"], [0.97, "end"]]) if (cur / dur >= p) auCount(key);
  }
  // 아래 바: 듣는 중(닫기 전)이고 듣기 줄이 화면에 안 보일 때만
  function auBarShow() {
    if (!AU.bar) return;
    const want = !!AU.active && !AU.rowVis;
    if (AU.bar.hidden === want) { AU.bar.hidden = !want; }
    auPlace();
  }
  let auIo = null;
  function auWatch() {
    if (auIo) auIo.disconnect();
    const row = box.querySelector(".au-row"); AU.rowVis = false;
    if (row) { auIo = new IntersectionObserver(([e]) => { AU.rowVis = e.isIntersecting; auBarShow(); }, { threshold: 0.6 }); auIo.observe(row); }
    auBarShow();
  }
  // 12-17 사용자 "바를 클릭하면 좌우로 돌리기·되감기": 진행선을 잡고 좌우로 끌면 그 위치로(손 떼면 이어 재생)
  function auScrub(line, e) {
    if (!AU.el?.duration) return;
    e.preventDefault(); e.stopPropagation();
    const set = (x) => { const r = line.getBoundingClientRect(); AU.el.currentTime = Math.max(0, Math.min(0.999, (x - r.left) / r.width)) * AU.el.duration; auSync(); };
    line.classList.add("drag"); try { line.setPointerCapture(e.pointerId); } catch (_) {}
    set(e.clientX);
    const mv = (ev) => set(ev.clientX), up = () => { line.classList.remove("drag"); line.removeEventListener("pointermove", mv); line.removeEventListener("pointerup", up); line.removeEventListener("pointercancel", up); AU.scrubAt = Date.now(); };
    line.addEventListener("pointermove", mv); line.addEventListener("pointerup", up); line.addEventListener("pointercancel", up);
  }
  addEventListener("pointerdown", (e) => { const l = e.target.closest?.(".au-rprog, .au-prog"); if (l && (l.classList.contains("au-prog") || AU.active)) auScrub(l, e); }, true);
  function auRowClick(e) {
    if (Date.now() - (AU.scrubAt || 0) < 400) return; // 끌기 끝난 뒤 따라오는 click 은 무시
    const t = e.target.closest("[data-au]"); if (!t || !AU) return;
    const a = t.dataset.au, c = auEntry();
    if (a === "back" && AU.C === c) { AU.el.currentTime = Math.max(0, AU.el.currentTime - 15); auSync(); }
    else if (a === "seek" && AU.C === c && AU.active && AU.el.duration) { const r = t.getBoundingClientRect(); AU.el.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * AU.el.duration; auSync(); }
    else auToggle(c);
  }
  function auCount(key) {
    const id = `${AU.C.slot || AU.C.date}-${key}`; if (AU.sent[id]) return; AU.sent[id] = 1;
    try { window.goatcounter?.count?.({ path: `audio-${key}`, title: `브리핑 듣기 ${key}`, event: true }); } catch (_) {}
  }
  function auPlace() {
    if (!AU.bar) return;
    const tb = document.getElementById("tabbar"), r = tb?.getBoundingClientRect();
    const bottom = r && r.height && r.top > innerHeight / 2 ? innerHeight - r.top + 8 : 14;
    AU.bar.style.bottom = `${bottom}px`;
    document.documentElement.style.setProperty("--au-bar", AU.bar.hidden ? "0px" : `${AU.bar.offsetHeight + 10}px`);
  }
  function auBar() {
    if (AU.bar) return AU.bar;
    const b = document.createElement("div");
    b.className = "au-bar"; b.hidden = true; b.setAttribute("role", "region"); b.setAttribute("aria-label", "브리핑 재생");
    b.innerHTML = `<div class="au-prog" data-aubar="seek"><i></i></div><div class="au-in"><button type="button" class="au-btn au-tg" data-aubar="toggle" aria-label="재생">${AU_PLAY}</button><div class="au-bt"><b></b><span></span></div>
      <button type="button" class="au-btn" data-aubar="back" aria-label="15초 뒤로"><svg viewBox="0 0 24 24" aria-hidden="true" class="au-o"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/></svg><em>15</em></button>
      <button type="button" class="au-btn au-x" data-aubar="close" aria-label="닫기"><svg viewBox="0 0 24 24" aria-hidden="true" class="au-o"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`;
    document.body.appendChild(b);
    b.addEventListener("click", (e) => {
      if (Date.now() - (AU.scrubAt || 0) < 400) return;
      const t = e.target.closest("[data-aubar]"); if (!t) return;
      const a = t.dataset.aubar;
      if (a === "toggle") auToggle(AU.C);
      else if (a === "back") AU.el.currentTime = Math.max(0, AU.el.currentTime - 15);
      else if (a === "close") { AU.el.pause(); AU.active = false; auBarShow(); }
      else if (a === "seek" && AU.el.duration) { const r = t.getBoundingClientRect(); AU.el.currentTime = ((e.clientX - r.left) / r.width) * AU.el.duration; }
      auSync();
    });
    addEventListener("resize", auPlace); addEventListener("tab-change", () => setTimeout(auPlace, 50));
    return (AU.bar = b);
  }
  function auToggle(c) {
    if (!c) return;
    if (!AU.el) {
      AU.el = new Audio(); AU.el.preload = "none";
      for (const ev of ["timeupdate", "play", "pause", "ended", "loadedmetadata"]) AU.el.addEventListener(ev, auSync);
    }
    if (AU.C !== c) {
      AU.C = c; AU.el.src = c.dir + c.audio;
      if ("mediaSession" in navigator) try {
        navigator.mediaSession.metadata = new MediaMetadata({ title: `시황 캐스트 ${c.label}`, artist: "돈산 : 국장노트", artwork: [{ src: "icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }] });
        navigator.mediaSession.setActionHandler("seekbackward", () => { AU.el.currentTime = Math.max(0, AU.el.currentTime - 15); });
      } catch (_) {}
    }
    const b = auBar(); b.querySelector(".au-bt b").innerHTML = `${auEsc(auName(c))}<small class="au-sub">${auEsc(auSub(c))}</small>`;
    if (auOn()) AU.el.pause();
    else { AU.el.play().catch(() => {}); auCount("play"); AU.active = true; }
    auBarShow(); auSync();
  }
  // 12-31 속도: 미장노트를 보는 동안엔 안 보이는 국장 카드 그림(10장 안팎, 약 500KB)을 안 받음 → 국장으로 바꿀 때 그림
  let later = null;
  const usOn = () => document.documentElement.dataset.note === "us";
  window.addEventListener("note-change", () => { if (later && !usOn()) render(later); });
  if (past.length) render(past[0]);
  function render(C) {
  if (usOn()) { later = C; return; }
  later = null;
  if (ctrl) ctrl.abort();
  ctrl = new AbortController();
  const sig = { signal: ctrl.signal };
  document.querySelector(".ls-lb")?.remove();
  if (io) { io.disconnect(); io = null; }
  const latest = C === past[0];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const n = C.cards || 0, pad = (i) => String(i).padStart(2, "0");
  const cards = Array.from({ length: n }, (_, i) => `<li class="ls-card"><img ${hold ? "data-src" : "src"}="${C.dir}${pad(i + 1)}.webp" width="1080" height="1350" alt="${esc((C.alts || [])[i] || `${C.label} ${i + 1}번째 카드`)}" ${i > 1 ? 'loading="lazy" decoding="async"' : i === 0 ? 'fetchpriority="high"' : 'decoding="async"'}></li>`).join("");
  const ic = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  // 처음 온 사람에게 이 앱이 뭔지 한 줄 (첫 방문 점검 2, 2026-12-06 사용자 확정 문구). ✕ 누르면 다시 안 보임
  let introOff = true; try { introOff = localStorage.getItem("sc:introOff") === "1"; } catch (e) {}
  const intro = introOff ? "" : `<p class="ls-intro"><span>매일 장 전·후 1분 시황, 돈 몰린 테마와 재료를 정리합니다</span><button type="button" data-introx aria-label="안내 닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></p>`;
  // 다시 올 이유: 다음 1분 시황이 언제 올라오는지 한 줄 (content.js 에 next: "12.8(월) 08:30" 처럼 적으면 그 문구 우선)
  // 기본 = 다음 거래일 장 전 (nextBriefTxt)
  const nextTxt = C.next || nextBriefTxt(C.date, ord(C), new Date(Date.now() + 9 * 3600e3));
  const pick = past.length > 1 ? `<button type="button" class="ls-pick" data-lsarch aria-expanded="${archOpen}" title="지난 1분 시황 보기">${esc(C.label)}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>` : esc(C.label);
  const arch = past.length > 1 && archOpen ? `<ul class="ls-arch">${past.map((c, i) => `<li><button type="button" data-lspick="${i}"${c === C ? ' aria-current="true"' : ""}><b>${esc(c.label)}</b><span>${esc(c.title || "")}</span></button></li>`).join("")}</ul>` : "";
  box.classList.toggle("ls-hold", hold);
  box.innerHTML = `<div class="ls-head"><h2>${latest ? "1분 시황" : "지난 1분 시황"}</h2>${auRow()}<span class="ls-date">${pick}
    ${n && C.video ? `<span class="ls-seg" role="group" aria-label="보기 선택"><button data-lsv="cards" aria-pressed="true">카드뉴스 <em>${n}장</em></button><button data-lsv="video" aria-pressed="false">1분 영상 <em>${esc(C.videoLen || "")}</em></button></span>` : ""}</span></div>
  <div class="ls-body" data-view="cards">
    ${n ? `<div class="ls-cards"><ol class="ls-track" tabindex="0" aria-label="카드뉴스 ${n}장, 옆으로 넘기기">${cards}</ol>
      <div class="ls-nav"><button class="ls-prev" aria-label="이전 카드">${ic("M15 5l-7 7 7 7")}</button><span class="ls-dots">${Array.from({ length: n }, (_, i) => `<i${i ? "" : ' class="on"'}></i>`).join("")}</span><span class="ls-cnt"><b>1</b> / ${n}</span><button class="ls-next" aria-label="다음 카드">${ic("M9 5l7 7-7 7")}</button></div>${latest ? `<p class="ls-next-note">다음 시황 <b>${esc(nextTxt)}</b></p>` : ""}</div>` : ""}
    ${C.video ? `<div class="ls-video"><video src="${C.dir}${C.video}" ${hold ? "" : `poster="${C.dir}${C.poster || ""}"`} muted loop playsinline preload="none" controls aria-label="${esc(C.label)} 1분 영상 (효과음 있음, 소리는 눌러서 켜기)"></video></div>` : ""}
  </div>
  <div class="ls-acts"><button type="button" class="ls-act" data-lsshare><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M7.5 8.5L12 4l4.5 4.5"/><path d="M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13"/></svg><span>공유하기</span></button><a class="ls-act" href="https://t.me/donsan4" target="_blank" rel="noopener" data-goatcounter-click="out-telegram-lesson" data-goatcounter-title="1분 시황 아래 텔레그램 버튼"><svg class="tg-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M21.5 4.2 2.9 11.4c-.9.4-.9 1.6.1 1.9l4.6 1.4 1.8 5.6c.2.7 1.1.9 1.6.4l2.6-2.5 4.7 3.5c.6.4 1.4.1 1.6-.6L22.9 5.6c.2-1-.6-1.7-1.4-1.4zM9.2 14.3l8.6-7.6-6.8 8.9-.3 3.2z"/></svg><span>매일 받기(텔레)</span></a></div>`;
  // 홈 화면 추가 안내(2차 아이디어 8): 세 번째 방문한 날부터, 모바일·앱으로 안 연 사람만, 처음 안내와 겹치지 않게, ✕ 누르면 끝
  let a2hsOff = true; try { a2hsOff = localStorage.getItem("sc:a2hsOff") === "1"; } catch (e) {}
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  const a2hs = !intro && !a2hsOff && !standalone && !isPc() && visitDays.length >= 3 && document.getElementById("installBtn") && !document.getElementById("installBtn").hidden
    ? `<p class="ls-intro ls-a2hs"><span>홈 화면에 추가하면 앱처럼 바로 열려요</span><button type="button" class="ls-a2hs-go" data-a2hs>추가하기</button><button type="button" data-a2hsx aria-label="안내 닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></p>` : "";
  // 주말엔 '이번 주 주도테마': 월~금 버튼 한 줄, 누르면 아래에 그날 주도테마·주도주 (12-12 사용자 "그냥 월화수목금을 누르게 해놓고 아래에 그날 주도테마가 나오게", "그게 심플하지않아?")
  //  예전 '테마별 줄 + 주도였던 요일 칸'은 뜻이 헷갈려(12-12 사용자 "이게 뭔 뜻인지 모르겠어") 뺌
  const wkDow = new Date(k + "T00:00:00Z").getUTCDay();
  if (latest && (wkDow === 0 || wkDow === 6) && window.LEADERS) {
    const L = window.LEADERS, mon = new Date(k + "T00:00:00Z"); mon.setUTCDate(mon.getUTCDate() - (wkDow === 6 ? 5 : 6));
    const wk5 = Array.from({ length: 5 }, (_, i) => { const d = new Date(mon); d.setUTCDate(d.getUTCDate() + i); return d.toISOString().slice(0, 10); });
    const has = wk5.filter((d) => L[d]?.sectors?.length);
    const md = (d) => `${+d.slice(5, 7)}.${+d.slice(8)}`;
    const money = (v) => v >= 10000 ? `${+(v / 10000).toFixed(1)}조` : `${Math.round(v).toLocaleString()}억`;
    const rate = (r) => r == null ? "" : `<span class="ls-wd-r ${r > 0 ? "up" : r < 0 ? "dn" : ""}">${r > 0 ? "+" : ""}${(+r).toFixed(2)}%</span>`;
    const dayHtml = (d) => (L[d].sectors || []).map((sc, i) => `<section class="ls-wd-s"><p class="ls-wd-h"><b>${esc(sc.name)}</b><em>주도${i + 1}</em></p><ul>${(sc.stocks || []).slice(0, 4).map((x) => `<li><span class="ls-wd-n">${esc(x.name)}</span>${rate(x.rate)}${x.amount != null ? `<span class="ls-wd-a">${money(+x.amount)}</span>` : ""}</li>`).join("")}</ul></section>`).join("");
    if (has.length) {
      const cur = has[has.length - 1];
      box.querySelector(".ls-acts").insertAdjacentHTML("afterend", `<section class="ls-week"><h3><span>이번 주 주도테마</span><small>${md(wk5[0])}~${md(wk5[4])}</small></h3><div class="ls-wkbox"><div class="ls-wkdays" role="group" aria-label="요일 고르기">${wk5.map((d, j) => `<button type="button" data-wkday="${d}" aria-pressed="${d === cur}"${has.includes(d) ? "" : " disabled"}><b>${"월화수목금"[j]}</b><small>${md(d)}</small></button>`).join("")}</div><div class="ls-wkday">${dayHtml(cur)}</div></div></section>`);
      const wb = box.querySelector(".ls-week");
      wb.addEventListener("click", (e) => {
        const bt = e.target.closest("[data-wkday]"); if (!bt || bt.disabled) return;
        wb.querySelectorAll("[data-wkday]").forEach((x) => x.setAttribute("aria-pressed", String(x === bt)));
        wb.querySelector(".ls-wkday").innerHTML = dayHtml(bt.dataset.wkday);
      });
    }
  }
  box.querySelector(".ls-head").insertAdjacentHTML("afterend", arch + intro + a2hs);
  const auR = box.querySelector(".au-row");
  if (auR) { auR.addEventListener("click", auRowClick); auR.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target === auR) { e.preventDefault(); auToggle(auEntry()); } }); }
  auWatch();
  box.querySelector("[data-introx]")?.addEventListener("click", (e) => { try { localStorage.setItem("sc:introOff", "1"); } catch (_) {} e.currentTarget.closest(".ls-intro").remove(); });
  box.querySelector("[data-a2hsx]")?.addEventListener("click", (e) => { try { localStorage.setItem("sc:a2hsOff", "1"); } catch (_) {} e.currentTarget.closest(".ls-a2hs").remove(); });
  box.querySelector("[data-a2hs]")?.addEventListener("click", () => document.getElementById("installBtn")?.click());
  box.querySelector("[data-lsarch]")?.addEventListener("click", () => { archOpen = !archOpen; render(C); });
  box.querySelectorAll("[data-lspick]").forEach((b) => b.addEventListener("click", () => { archOpen = false; render(past[+b.dataset.lspick]); box.scrollIntoView({ block: "start", behavior: "smooth" }); }));
  // 공유: 휴대폰은 공유 창(카톡 등), 안 되면 링크 복사
  box.querySelector("[data-lsshare]").addEventListener("click", async (e) => {
    const b = e.currentTarget, url = "https://donsan.kr/?ref=share";
    try { window.goatcounter?.count?.({ path: "click-share-lesson", title: "1분 시황 공유하기", event: true }); } catch (_) {}
    const data = { title: `돈산 : 국장노트 · ${C.label}`, text: C.title ? `${C.title} — 1분 시황` : "매일 1분 시황", url };
    try { if (navigator.share) { await navigator.share(data); return; } } catch (err) { if (err && err.name === "AbortError") return; }
    let ok = false;
    try { await navigator.clipboard.writeText(`${data.text}\n${url}`); ok = true; } catch (_) {}
    const t = b.querySelector("span"), was = t.textContent;
    t.textContent = ok ? "링크를 복사했어요" : url; setTimeout(() => { t.textContent = was; }, 2200);
  });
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
    // 카드 누르면 전체 화면으로 크게 보기 (한 장씩 넘기기, 누르면 2배 확대, ×·뒤로가기·Esc로 닫기)
    const lb = document.createElement("div");
    lb.className = "ls-lb"; lb.hidden = true;
    lb.setAttribute("role", "dialog"); lb.setAttribute("aria-modal", "true"); lb.setAttribute("aria-label", "카드뉴스 크게 보기");
    lb.innerHTML = `<div class="lb-top"><span class="lb-cnt"><b>1</b> / ${n}</span><button class="lb-x" aria-label="닫기">${ic("M6 6l12 12M18 6L6 18")}</button></div>
      <ol class="lb-track">${items.map((li) => `<li><img src="${li.querySelector("img").src}" alt="${esc(li.querySelector("img").alt)}" draggable="false"></li>`).join("")}</ol>
      <button class="lb-prev" aria-label="이전 카드">${ic("M15 5l-7 7 7 7")}</button><button class="lb-next" aria-label="다음 카드">${ic("M9 5l7 7-7 7")}</button>`;
    document.body.appendChild(lb);
    const lt = lb.querySelector(".lb-track"), lcnt = lb.querySelector(".lb-cnt b");
    let lcur = 0, opened = false;
    const lmark = () => {
      lcur = Math.max(0, Math.min(n - 1, Math.round(lt.scrollLeft / lt.clientWidth)));
      lcnt.textContent = lcur + 1;
      lb.querySelector(".lb-prev").disabled = lcur === 0;
      lb.querySelector(".lb-next").disabled = lcur === n - 1;
    };
    const unzoom = () => { lb.classList.remove("zoomed"); lt.querySelectorAll("img").forEach((im) => { im.style.transform = ""; }); };
    lt.addEventListener("scroll", () => requestAnimationFrame(lmark), { passive: true });
    const lgo = (d) => { unzoom(); lt.scrollTo({ left: (lcur + d) * lt.clientWidth, behavior: "smooth" }); };
    const open = (i) => {
      lb.hidden = false; opened = true; document.documentElement.classList.add("ls-lock");
      lt.scrollLeft = i * lt.clientWidth; lmark();
      history.pushState({ lsLb: 1 }, "");
      lb.querySelector(".lb-x").focus({ preventScroll: true });
    };
    const close = (fromPop) => {
      if (!opened) return;
      opened = false; unzoom(); lb.hidden = true; document.documentElement.classList.remove("ls-lock");
      track.scrollTo({ left: lcur * (items[0].offsetWidth + parseFloat(getComputedStyle(track).columnGap || 0)), behavior: "instant" });
      if (!fromPop && history.state && history.state.lsLb) history.back();
    };
    window.addEventListener("popstate", () => close(true), sig);
    lb.querySelector(".lb-x").addEventListener("click", () => close());
    lb.querySelector(".lb-prev").addEventListener("click", () => lgo(-1));
    lb.querySelector(".lb-next").addEventListener("click", () => lgo(1));
    lb.addEventListener("keydown", (e) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight") { e.preventDefault(); lgo(1); }
      if (e.key === "ArrowLeft") { e.preventDefault(); lgo(-1); }
    });
    // 사진 바깥(검은 곳)을 누르면 닫기, 사진을 누르면 누른 자리 기준 2배 확대 ↔ 원래대로
    lt.addEventListener("click", (e) => {
      const im = e.target.closest("img");
      if (!im) { close(); return; }
      if (lb.classList.toggle("zoomed")) {
        const r = im.getBoundingClientRect();
        im.style.transformOrigin = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`;
        im.style.transform = "scale(2.2)";
      } else unzoom();
    });
    // 확대 중엔 손가락·마우스를 움직이는 쪽을 보여줌
    lt.addEventListener("pointermove", (e) => {
      if (!lb.classList.contains("zoomed")) return;
      const im = lt.children[lcur].querySelector("img"), li = lt.children[lcur].getBoundingClientRect();
      im.style.transformOrigin = `${Math.max(0, Math.min(100, ((e.clientX - li.left) / li.width) * 100))}% ${Math.max(0, Math.min(100, ((e.clientY - li.top) / li.height) * 100))}%`;
    });
    track.addEventListener("click", (e) => { const li = e.target.closest(".ls-card"); if (li) open(items.indexOf(li)); });
    mark();
  }
  // 영상: 화면에 보일 때만 소리 없이 재생, 안 보이면 멈춤
  if (video) {
    let seen = false;
    const visible = () => body.dataset.view === "video" || pc.matches;
    io = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      if (seen && visible() && document.body.dataset.tab === "brief") video.play().catch(() => {}); else video.pause();
    }, { threshold: 0.4 });
    io.observe(video);
    window.addEventListener("tab-change", (e) => { if (e.detail !== "brief") video.pause(); }, sig);
    box.addEventListener("click", (e) => {
      const b = e.target.closest("[data-lsv]");
      if (!b) return;
      body.dataset.view = b.dataset.lsv;
      box.querySelectorAll("[data-lsv]").forEach((x) => x.setAttribute("aria-pressed", x === b));
      if (b.dataset.lsv === "video") { video.currentTime = 0; video.play().catch(() => {}); } else if (!pc.matches) video.pause();
    }, sig);
  }
  } // render
})();
