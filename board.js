/* "했제?" 익명 게시판 — 장전뉴스 날짜별 한마디 (Supabase RPC)
 * 모든 글은 textContent로만 넣습니다(HTML로 해석하지 않음). */
(() => {
  "use strict";
  const CFG = window.BOARD_CONFIG || {};
  const URL_ = (CFG.url || "").replace(/\/+$/, "");
  const KEY = CFG.key || "";
  const root = document.getElementById("board");
  if (!root || !URL_ || !KEY) { window.DonsanBoard = { show() {} }; return; }

  const store = {
    get(k, d) { try { const v = localStorage.getItem("sc:" + k); return v == null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("sc:" + k, v); } catch (e) {} },
  };
  let cid = store.get("cid", "");
  if (!cid) { cid = (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)); store.set("cid", cid); }

  async function rpc(fn, args) {
    const headers = { apikey: KEY, "Content-Type": "application/json" };
    if (KEY.startsWith("eyJ")) headers.Authorization = "Bearer " + KEY;
    let res;
    try { res = await fetch(`${URL_}/rest/v1/rpc/${fn}`, { method: "POST", headers, body: JSON.stringify(args) }); }
    catch (e) { throw new Error("인터넷 연결을 확인해 주세요"); }
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data && data.code === "P0001" && data.message ? data.message : "잠시 후 다시 시도해 주세요");
    return data;
  }

  const h = (tag, attrs, ...kids) => {
    const n = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v; else if (k === "text") n.textContent = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? "" : v);
    }
    kids.flat().forEach((c) => c != null && n.append(c));
    return n;
  };
  const pad = (n) => String(n).padStart(2, "0");
  const ago = (iso) => {
    const t = new Date(iso), s = (Date.now() - t) / 1000;
    if (s < 60) return "방금";
    if (s < 3600) return `${Math.floor(s / 60)}분 전`;
    if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
    return `${t.getMonth() + 1}/${t.getDate()} ${pad(t.getHours())}:${pad(t.getMinutes())}`;
  };
  const md = (ds) => { const [, m, d] = ds.split("-").map(Number); return `${m}/${d}`; };
  const toast = (msg) => {
    let t = document.getElementById("toast");
    if (!t) { t = h("div", { id: "toast", class: "toast", role: "status" }); document.body.append(t); }
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toast.tm); toast.tm = setTimeout(() => t.classList.remove("show"), 2200);
  };

  let day = null, posts = [], more = false, loading = false, reqNo = 0;
  const listEl = h("ul", { class: "bd-list", "aria-live": "polite" });
  const moreBtn = h("button", { class: "pill-btn bd-more", type: "button", onclick: () => load(true) }, "이전 글 더 보기");
  const countEl = h("span", { class: "bd-count" });
  const titleEl = h("h3");

  // ── 글쓰기 폼 ──
  const nick = h("input", { class: "bd-in", maxlength: "12", placeholder: "닉네임", autocomplete: "nickname", "aria-label": "닉네임" });
  nick.value = store.get("nick", "");
  const pw = h("input", { class: "bd-in", type: "password", maxlength: "30", placeholder: "비밀번호 (수정·삭제용)", autocomplete: "new-password", "aria-label": "비밀번호" });
  const body = h("textarea", { class: "bd-ta", maxlength: "500", rows: "3", placeholder: "오늘 장전뉴스 보고 한마디. 뭐 했제?", "aria-label": "내용" });
  const counter = h("span", { class: "bd-len", text: "0/500" });
  body.addEventListener("input", () => { counter.textContent = `${body.value.length}/500`; });
  const submit = h("button", { class: "bd-submit", type: "submit" }, "올리기");
  const form = h("form", { class: "bd-form", onsubmit: async (e) => {
    e.preventDefault();
    const n = nick.value.trim(), p = pw.value, b = body.value.trim();
    if (!n) return toast("닉네임을 적어 주세요"), nick.focus();
    if (p.length < 4) return toast("비밀번호는 4자 이상 적어 주세요"), pw.focus();
    if (b.length < 2) return toast("내용을 적어 주세요"), body.focus();
    submit.disabled = true;
    try {
      await rpc("board_create", { p_day: day, p_nickname: n, p_password: p, p_body: b, p_client: cid });
      store.set("nick", n); body.value = ""; counter.textContent = "0/500";
      toast("올렸어요"); await load(false);
    } catch (err) { toast(err.message); }
    finally { submit.disabled = false; }
  } },
    h("div", { class: "bd-row" }, nick, pw),
    body,
    h("div", { class: "bd-foot" }, counter, submit));

  root.append(
    h("div", { class: "bd-head" },
      h("div", null, h("span", { class: "eyebrow", text: "Talk" }), titleEl),
      countEl),
    h("p", { class: "bd-notice", text: "투자 권유·종목 추천·홍보 글은 삭제됩니다. 책임은 작성자에게 있습니다. 연락처·오픈채팅·리딩방 링크는 올라가지 않아요." }),
    form, listEl, moreBtn);

  // ── 글 하나 ──
  function item(p) {
    const li = h("li", { class: "bd-item" });
    const tools = h("span", { class: "bd-tools" });
    const act = h("div", { class: "bd-act", hidden: true });
    const text = h("p", { class: "bd-body", text: p.body });
    const closeAct = () => { act.hidden = true; act.replaceChildren(); };

    const askPw = (mode) => {
      act.replaceChildren(); act.hidden = false;
      const ipw = h("input", { class: "bd-in", type: "password", maxlength: "30", placeholder: "비밀번호", "aria-label": "비밀번호" });
      const ita = mode === "edit" ? h("textarea", { class: "bd-ta", maxlength: "500", rows: "3", "aria-label": "수정할 내용" }) : null;
      if (ita) ita.value = p.body;
      const ok = h("button", { class: "bd-submit sm", type: "submit" }, mode === "edit" ? "수정" : "삭제");
      const cancel = h("button", { class: "pill-btn sm", type: "button", onclick: closeAct }, "취소");
      act.append(h("form", { class: "bd-actform", onsubmit: async (e) => {
        e.preventDefault(); ok.disabled = true;
        try {
          const r = mode === "edit"
            ? await rpc("board_update", { p_id: p.id, p_password: ipw.value, p_body: ita.value.trim(), p_client: cid })
            : await rpc("board_delete", { p_id: p.id, p_password: ipw.value, p_client: cid });
          if (r !== true) { toast("비밀번호가 맞지 않아요"); return; }
          toast(mode === "edit" ? "수정했어요" : "삭제했어요"); await load(false);
        } catch (err) { toast(err.message); }
        finally { ok.disabled = false; }
      } }, ita, h("div", { class: "bd-row" }, ipw, ok, cancel)));
      (ita || ipw).focus();
    };
    const askReport = () => {
      act.replaceChildren(); act.hidden = false;
      act.append(h("div", { class: "bd-row bd-confirm" },
        h("span", { text: "이 글을 신고할까요? 3명이 신고하면 숨겨져요." }),
        h("button", { class: "bd-submit sm warn", type: "button", onclick: async (e) => {
          e.currentTarget.disabled = true;
          try { await rpc("board_report", { p_id: p.id, p_client: cid }); toast("신고했어요"); closeAct(); }
          catch (err) { toast(err.message); }
        } }, "신고"),
        h("button", { class: "pill-btn sm", type: "button", onclick: closeAct }, "취소")));
    };
    tools.append(
      h("button", { type: "button", onclick: () => askPw("edit") }, "수정"),
      h("button", { type: "button", onclick: () => askPw("delete") }, "삭제"),
      h("button", { type: "button", onclick: askReport }, "신고"));
    li.append(
      h("div", { class: "bd-meta" },
        h("strong", { class: "bd-nick", text: p.nickname }),
        h("time", { datetime: p.created_at, title: new Date(p.created_at).toLocaleString("ko-KR"), text: ago(p.created_at) + (p.edited ? " · 수정됨" : "") }),
        tools),
      text, act);
    return li;
  }

  function paint() {
    listEl.replaceChildren(...(posts.length ? posts.map(item)
      : [h("li", { class: "bd-empty", text: loading ? "불러오는 중…" : "아직 글이 없어요. 첫 한마디를 남겨 보세요." })]));
    moreBtn.hidden = !more;
    countEl.textContent = posts.length ? `${posts.length}${more ? "+" : ""}개` : "";
  }

  const PAGE = 30;
  async function load(append) {
    const my = ++reqNo; loading = true;
    if (!append) { posts = []; paint(); }
    try {
      const before = append && posts.length ? posts[posts.length - 1].id : null;
      const rows = await rpc("board_list", { p_day: day, p_limit: PAGE, p_before: before });
      if (my !== reqNo) return;
      posts = append ? posts.concat(rows) : rows; more = rows.length === PAGE;
    } catch (err) {
      if (my !== reqNo) return;
      toast(err.message);
    } finally { if (my === reqNo) { loading = false; paint(); } }
  }

  window.DonsanBoard = {
    show(ds) {
      root.hidden = !ds;
      if (!ds || ds === day) return;
      day = ds;
      titleEl.replaceChildren(document.createTextNode(`${md(ds)} 했제?`), h("span", { class: "sub", text: "이날 장 어땠는지 한마디" }));
      load(false);
    },
  };
})();
