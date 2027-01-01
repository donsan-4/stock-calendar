/* 테마 색 한 곳에서 정하기(12-24 사용자 "이거 위아래 색깔 통일 못하냐") — 조회순위(app.js)와 실시간 주도테마 카드(radar-live.js)가 같이 씀. 둘보다 먼저 불러야 함.
 *  전엔 조회순위는 종목 수 순서, 카드는 그때 조회순위를 보고 따로 정해서, 순위가 바뀌거나 되감기 중이면 위아래 색이 어긋났음.
 *  → 테마마다 자리(0~11)를 하나 정해 하루 동안 그대로 쓰고, 색은 화면 전체가 같이 보는 CSS 변수로 넣음(한쪽만 다시 그려도 늘 같은 색).
 *  자주 나오는 테마는 정해 둔 색(PREF)을 먼저, 지금 화면에 같이 떠 있는 다른 테마와는 겹치지 않게. 12개가 넘으면 뒤쪽부터 회색 */
(() => {
  // 옅은 판(조회순위 이름표, 12-07·12-09 사용자 선택) / 진한 판(카드) — 같은 번호 = 같은 계열
  const SOFT = ["#F5CF6B", "#8FD3B4", "#93BFEA", "#C3A8E8", "#F2B48A", "#EFA3C6", "#C8D96F", "#C9B8A6", "#5DBCC0", "#8798E3", "#D08BD6", "#A8B16A"];
  const DEEP = ["#D9A21B", "#2FA57E", "#3D8BD9", "#8A63D6", "#E07B35", "#D2569A", "#7FA22A", "#A88A6A", "#1F9EA6", "#5469D4", "#B54BC2", "#7E8A2E"];
  const N = SOFT.length;
  // 이름이 달라도 같은 테마는 하나로('정보보안/양자암호' = '양자암호/보안', '반도체 대형주' = '반도체'). radar.js CANON과 같아야 함(tests/theme-color.test.mjs가 맞춰 봄)
  const ALIAS = [
    [/양자|보안|해킹|인증|PQC|시큐/i, "양자암호/보안"], [/광통신|광모듈|광트랜시버/, "광통신"], [/전선|전력|변압기|송전|배전/, "전선/전력설비"],
    [/원전|원자력|SMR/i, "원전"], [/핵융합/, "핵융합"], [/초전도/, "초전도"], [/로봇|휴머노이드|액추에이터/, "로봇"],
    [/유리기판/, "유리기판"], [/소부장/, "반도체 소부장"], [/HBM|반도체|파운드리|웨이퍼|후공정|전공정/i, "반도체"], [/2차전지|이차전지|배터리|리튬|양극재|음극재|전고체/, "2차전지"],
    [/조선|LNG선|선박|해운/, "조선"], [/방산|방위|미사일|탄약/, "방산"], [/우주|위성|발사체|항공우주/, "우주항공"], [/항공주|항공사|(?<!M)LCC|저비용항공/, "항공"],
    [/의료\s?AI|의료\s?인공지능|AI\s?진단|AI\s?판독/i, "의료AI"],
    [/바이오|제약|신약|임상|치료제|비만|GLP|헬스케어|의료/i, "바이오"], [/스테이블|원화코인|지역화폐|전자결제|간편결제|핀테크/, "스테이블코인"], [/가상자산|비트코인|코인|블록체인|STO/i, "가상자산"],
    [/자율주행|전기차|자동차|완성차|SDV/i, "자동차"], [/게임|인터넷|플랫폼/, "인터넷·게임"], [/엔터|K팝|미디어|드라마|콘텐츠/i, "엔터·미디어"],
    [/화장품|뷰티|소비재/, "화장품·소비재"], [/재건|건설|SOC/i, "건설"], [/희토류|광물|게르마늄|구리|아연/, "희토류/광물"], [/남북|대북|북한/, "남북경협"],
    [/수소|연료전지/, "수소"], [/태양광|풍력|신재생/, "태양광/신재생"], [/데이터센터|AI|인공지능|GPU|소프트웨어|클라우드/i, "AI·소프트웨어"],
    [/지주|지배구조|밸류업|자사주/, "지주사/밸류업"], [/증권|금융|은행|보험|캐피탈/, "증권·금융"], [/한한령|중국 소비|면세|여행|카지노/, "중국소비·여행"],
    [/SI|시스템통합/, "시스템통합(SI)"], [/^신규\s?(상장|주)/, "신규주"],
  ];
  const key = (t) => { const s = String(t || "").replace(/\s*(관련주|테마|관련)$/, "").trim(); return (ALIAS.find(([re]) => re.test(s)) || [0, s])[1]; };
  const PREF = { "로봇": 0, "양자암호/보안": 1, "반도체": 2, "원전": 3, "AI·소프트웨어": 4, "우주항공": 5, "2차전지": 6, "건설": 7, "바이오": 8, "전선/전력설비": 9, "신규주": 10, "방산": 11,
    "희토류/광물": 7, "수소": 8, "조선": 9, "자동차": 6, "광통신": 10, "창투사": 11, "스테이블코인": 5, "인터넷·게임": 11, "반도체 소부장": 9 };

  // order(앞이 먼저)의 앞 12개에 자리를 줌. mem(테마 → 자리)은 하루 동안 기억해 되도록 그대로
  function assign(order, mem) {
    const now = new Map(), held = new Set(), L = order.slice(0, N);
    for (const k of L) if (mem.has(k) && !held.has(mem.get(k))) { now.set(k, mem.get(k)); held.add(mem.get(k)); }
    const pick = (i) => i != null && !held.has(i);
    for (const k of L) {
      if (now.has(k)) continue;
      const all = [...Array(N).keys()].filter(pick), kept = new Set(mem.values()), wanted = new Set(L.filter((x) => !now.has(x) && x !== k).map((x) => PREF[x]));
      const i = pick(PREF[k]) ? PREF[k] : all.find((x) => !kept.has(x) && !wanted.has(x)) ?? all.find((x) => !wanted.has(x)) ?? all[0];
      now.set(k, i); held.add(i); mem.set(k, i);
    }
    return now;
  }

  const day = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), KEY = "sc:thColor";
  let mem = new Map(), memDay = "", now = new Map();
  const ids = new Map(), set = new Map(), scope = { card: [], view: [], more: [] };
  const id = (k) => { if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k); };
  function load() {
    if (memDay === day()) return;
    memDay = day(); mem = new Map();
    try { const j = JSON.parse(localStorage.getItem(KEY)); if (j?.d === memDay) mem = new Map(j.m.filter(([, i]) => i >= 0 && i < N)); } catch {}
  }
  // 화면에 보이는 테마 알림: { card: 카드 이름들 } · { view: 조회순위 테마들 } · { more: 비중 막대에만 있는 테마 }
  function show(part) {
    load();
    for (const s of Object.keys(part)) scope[s] = part[s].map(key);
    const order = [...new Set([...scope.card, ...scope.view, ...scope.more])], before = JSON.stringify([...mem]);
    now = assign(order, mem);
    const st = document.documentElement.style, put = (k, v) => { if (set.get(k) !== v) { set.set(k, v); st.setProperty(k, v); } }; // 같은 값이면 안 건드림(다시 쓰면 화면 전체 스타일을 다시 계산함)
    for (const k of new Set([...order, ...ids.keys()])) {
      const i = now.get(k);
      put(`--ths${id(k)}`, i == null ? "var(--line-strong)" : SOFT[i]);
      put(`--thd${id(k)}`, i == null ? "var(--line-strong)" : DEEP[i]);
    }
    if (JSON.stringify([...mem]) !== before) try { localStorage.setItem(KEY, JSON.stringify({ d: memDay, m: [...mem] })); } catch {}
  }
  window.addEventListener?.("storage", (e) => { if (e.key === KEY) memDay = ""; }); // 다른 탭(실시간 주도테마, 순간체결)이 색을 새로 정하면 다음에 그릴 때 따라감
  const has = (t) => now.has(key(t));
  window.ThemeColor = { key, assign, show, has, soft: (t) => `var(--ths${id(key(t))})`, deep: (t) => `var(--thd${id(key(t))})` };
})();
