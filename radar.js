/* ============================================================
 * 실시간 주도테마 레이더 (radar.html, 12-07 사용자 "실시간으로 종목들 테마로 분류 — 우리도 가능할 것 같지 않냐")
 * ------------------------------------------------------------
 * 숨김 미리보기: 메인 화면엔 아직 안 붙임. 하승훈 자료(leaders.js)와 매일 비교해 정확해지면 공개(12-07 사용자 결정)
 *
 * 1) 종목 = 한투 1분 수집(kis-latest.json)의 거래대금 상위 60(시장별 30) 중 오른 종목 + 등락률 상위 중 대금 300억↑
 *    (12-07 사용자 "작은 애들은 다 꺼져도 돼" → 대금 상위 위주)
 * 2) 종목마다 테마 후보 = 사람 정정(SECTOR_FIX, 확정) · 오늘 뉴스 제목의 테마 단어 · 최근 30일 장마감 기록 · 과거 5년 표(THEME_HIST, 여러 개) · 업종 표 · 뉴스 자동 · 이름 단서
 * 3) 여러 테마에 걸친 종목의 '오늘 테마' = 후보 중 오늘 돈(거래대금)이 가장 많이 몰린 테마 (몇 번 되풀이해 굳힘)
 *    → 같은 날 같은 테마 종목이 같이 오르면 서로 끌어당겨 한 카드로 묶임
 * 4) 카드 순서 = 테마 거래대금 합, 카드 안 = 상한가 먼저(먼저 간 순, 사용자 주도주 규칙) → 거래대금 순
 *    2종목 이상 묶인 테마만 카드, 혼자인 종목은 '개별이슈', 대금 3,000억↑인데 5% 미만 오른 대형주는 '대형주' 칸(지수 따라 움직인 돈이 테마 순위를 덮지 않게)
 * 엔진(Radar.build·Radar.compare)은 node에서도 돌아감 → 지난 날 하승훈 자료와 비교 시험
 * ============================================================ */
(function (G) {
  // 같은 테마의 여러 이름을 하나로 (앞에 있을수록 우선)
  //  12-29 사용자 "태양광/신재생 으로 다 묶어": 태양광, 풍력, 신재생에너지는 모두 이 이름 하나
  const CANON = [
    [/양자|보안|해킹|인증|PQC|시큐/i, "양자암호/보안"], [/광통신|광모듈|광트랜시버/, "광통신"], [/전선|전력|변압기|송전|배전/, "전선/전력설비"],
    [/원전|원자력|SMR/i, "원전"], [/핵융합/, "핵융합"], [/초전도/, "초전도"], [/로봇|휴머노이드|액추에이터/, "로봇"],
    [/유리기판/, "유리기판"], [/소부장/, "반도체 소부장"], [/HBM|반도체|파운드리|웨이퍼|후공정|전공정/i, "반도체"], [/2차전지|이차전지|배터리|리튬|양극재|음극재|전고체/, "2차전지"],
    [/조선|LNG선|선박|해운/, "조선"], [/방산|방위|미사일|탄약/, "방산"], [/우주|위성|발사체|항공우주/, "우주항공"], [/항공주|항공사|(?<!M)LCC|저비용항공/, "항공"],
    [/의료\s?AI|의료\s?인공지능|AI\s?진단|AI\s?판독/i, "의료AI"], // 12-15 사용자 "루닛은 의료AI": '의료'가 바이오 규칙에 먼저 걸려 바이오로 가던 것
    [/바이오|제약|신약|임상|치료제|비만|GLP|헬스케어|의료/i, "바이오"], [/스테이블|원화코인|지역화폐|전자결제|간편결제|핀테크/, "스테이블코인"], [/가상자산|비트코인|코인|블록체인|STO/i, "가상자산"],
    [/자율주행|전기차|자동차|완성차|SDV/i, "자동차"], [/게임|인터넷|플랫폼/, "인터넷·게임"], [/엔터|K팝|미디어|드라마|콘텐츠/i, "엔터·미디어"],
    [/화장품|뷰티|소비재/, "화장품·소비재"], [/재건|건설|SOC/i, "건설"], [/희토류|광물|게르마늄|구리|아연/, "희토류/광물"], [/남북|대북|북한/, "남북경협"],
    [/수소|연료전지/, "수소"], [/태양광|풍력|신재생/, "태양광/신재생"], [/데이터센터|AI|인공지능|GPU|소프트웨어|클라우드/i, "AI·소프트웨어"],
    [/지주|지배구조|밸류업|자사주/, "지주사/밸류업"], [/증권|금융|은행|보험|캐피탈/, "증권·금융"], [/한한령|중국 소비|면세|여행|카지노/, "중국소비·여행"],
    [/SI|시스템통합/, "시스템통합(SI)"],
  ];
  // 12-08 최적화: 같은 테마 이름을 수만 번 정규식에 돌리던 것 → 한 번 본 이름은 기억
  const CANON_C = new Map();
  const canon = (t) => {
    if (!t) return null;
    let v = CANON_C.get(t);
    if (v !== undefined) return v;
    const s = String(t).replace(/\s*(관련주|테마|관련)$/, "").trim();
    const hit = CANON.find(([re]) => re.test(s));
    v = hit ? hit[1] : s;
    if (CANON_C.size < 5000) CANON_C.set(t, v);
    return v;
  };
  // 회사 이름 단서 (표·기록 어디에도 없을 때만)
  const NAME_HINT = [[/전선/, "전선"], [/광통신/, "광통신"], [/로봇|로보틱스/, "로봇"], [/시큐|보안|양자/, "보안"], [/반도체/, "반도체"],
    [/바이오|제약|헬스케어|파마/, "바이오"], [/증권|금융지주|은행|캐피탈/, "증권"], [/엔터|미디어/, "엔터"], [/게임/, "게임"],
    [/에어로스페이스|항공우주|위성/, "우주"], [/화장품|코스메|뷰티|콜마/, "화장품"], [/건설/, "건설"], [/조선/, "조선"], [/지주$/, "지주"]];
  const ETF = /^(KODEX|TIGER|ACE|RISE|SOL|PLUS|HANARO|KIWOOM|KOSEF|ARIRANG|TIMEFOLIO|TIME|1Q|BNK|WON|KCGI|UNICORN|TRUSTON|FOCUS|VITA|HK|마이다스|에셋플러스|파워|히어로즈)\b|ETN|레버리지|인버스|스팩/;
  const LIMIT = 29.5, PM_IN = 500, PM_T = "14:00";
  const TINY = 100; // 대금 100억 미만(12-10 사용자 잡주)
  const CARD_MIN = 200; // 테마 카드에 넣는 대금 하한(12-14 사용자 "잡주는 빼")
  const HOT_IN = 300; // '30분 돈 1위' 표시 하한(억)
  const MAIN_AMT = 300; // 카드 안 앞줄 대금 하한(12-14 사용자 "테마 카드가 너무 잡주야")
  const NEWS_MIN = 30; // [특징주] 기사 난 종목은 대금 30억↑(상한가는 대금 상관없이)면 레이더 목록에(보통은 등락률 상위 300억↑)
  const FLOWT = /외국인 ['‘]|기관 ['‘]|순매[수도]/;
  const toMin = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  const base = (n) => n.replace(/\d?우[B-C]?$/, "");

  // 테마 사전 만들기: d(그날) 이전 30일 장마감 기록만(그날 하승훈 자료가 답안이라 미리 보면 안 됨)
  // 12-08 최적화: 사전은 build 때마다 새로 만들던 것 → 날짜·원본 표가 같으면 다시 씀(되감기·알림에서 수백 번 불림)
  let DICT_C = null;
  /* 한 번 테마 합계에 센 종목은 그날 마이너스로 가기 전까지 그 테마에 남김(12-25 사용자 "현차 5% 밑으로 간다고 통째로 빼면 어떻게 하냐", "돈들어온건 팩튼데",
     "마이너스로 가는것만 아니면 내비둬"). 12-24 현대차가 4.5%를 오갈 때마다 로봇 합계가 1.5조 → 9,651억 → 1.8조 → 1.2조로 출렁이던 일.
     스냅샷마다 '그때까지 센 종목'(테마 → 코드 → [이름, 대금])을 적어 두고 다음 스냅샷이 이어받음. 열쇠 = 그 시각까지의 스냅샷 내용이라 같은 날 파일을 새로 받아도 다시 안 셈 */
  const KEEP_C = new WeakMap(), SIG_C = new WeakMap();
  let KEEP_FILL = 0;
  const sigOf = (sp) => { let v = SIG_C.get(sp); if (v == null) { v = sp.s.length; for (const k of ["s", "up", "vw", "view", "nws", "w"]) (sp[k] || []).forEach((r, i) => { v += (r[3] || 0) + (r[2] || 0) * (i + 1); }); SIG_C.set(sp, v); } return v; };
  function dict(W, d) {
    const k = [d, W.LEADERS, W.SECTOR_MAP, W.SECTOR_FIX, W.SECTOR_TODAY, W.SECTOR_TODAY_W, W.THEME_HIST, W.AUTO_TH, W.THEME_RECENT, W.THEME_LONG, W.THEME_OWN, W.RADAR_GROUP];
    if (DICT_C && DICT_C.k.every((x, i) => x === k[i])) return DICT_C.v;
    const v = dict0(W, d);
    DICT_C = { k, v };
    return v;
  }
  function dict0(W, d) {
    const lead = new Map(); // 이름 → [최근 테마부터]
    const since = new Date(Date.parse(d) - 30 * 864e5).toISOString().slice(0, 10);
    const dates = Object.keys(W.LEADERS || {}).filter((x) => x >= since && x < d).sort().reverse();
    for (const x of dates) {
      const D = W.LEADERS[x];
      for (const t of [...(D.sectors || []), ...(D.themes || [])]) for (const s of t.stocks || []) {
        if (!s?.name || /개별/.test(t.name || "")) continue; // 12-15 매드업: 장마감 '개별 이슈' 묶음이 테마 후보 1순위로 들어가 곁가지(로봇)로 끌려간 일 → 개별은 테마 아님
        const a = lead.get(s.name) || [];
        const c = canon(t.name);
        if (!a.includes(c)) a.push(c);
        lead.set(s.name, a);
      }
    }
    // 9개월 특징테마 기록(data/themes-recent.js, 12-08): 그날 이전 것만, 최근 테마부터 대표 이름으로
    const recent = new Map(), dd = d.slice(2).replace(/-/g, "");
    for (const [n, arr] of Object.entries(W.THEME_RECENT || {})) {
      const a = [];
      for (const [x, t] of arr) { if (x >= dd) continue; const c = canon(t); if (c && !a.includes(c)) a.push(c); }
      if (a.length) recent.set(n, a);
    }
    // 3년 4개월 긴 이력(data/themes-long.js, 12-12): 그날 이전 것만, 자주·최근에 묶인 테마부터 — 기존 후보 뒤에 '더하기'만 함(cands)
    const long = new Map();
    for (const [n, arr] of Object.entries(W.THEME_LONG || {})) {
      const a = [];
      for (const [x, t] of arr) { if (x >= dd) continue; const c = canon(t); if (c && !a.includes(c)) a.push(c); }
      if (a.length) long.set(n, a);
    }
    // 우리 기록(data/themes-own.js, 12-28): 매일 장마감 뒤 남의 자료 없이 우리가 묶은 테마. 그날 이전 것만, 최근부터.
    //  근거가 있던 날(셋째 칸 1)이 있거나 두 날 넘게 묶인 테마만 씀(하루 잘못 묶인 게 굳지 않게)
    const own = new Map();
    for (const [n, arr] of Object.entries(W.THEME_OWN || {})) {
      const m = new Map();
      for (const [x, t, k] of arr) { if (x >= dd) continue; const c = canon(t); if (c) { const v = m.get(c) || { n: 0, k: 0, x: "" }; v.n++; v.k += k ? 1 : 0; v.x = x; m.set(c, v); } }
      const a = [...m].filter(([, v]) => v.k || v.n >= 2).sort((p, q) => q[1].x.localeCompare(p[1].x) || q[1].n - p[1].n).map(([c]) => c);
      if (a.length) own.set(n, a);
    }
    const sec = new Map();
    for (const [t, names] of Object.entries(W.SECTOR_MAP || {})) for (const n of names) if (!sec.has(n)) sec.set(n, canon(t));
    const group = new Map(), gw = new Map();
    // 12-15 '스테이블코인/지역화폐/핀테크'처럼 Claude가 붙인 긴 이름이 카드를 밀어냄 → 묶음 이름도 대표 이름으로(지역화폐/핀테크 → 스테이블코인, PR 574 사용자 결정)
    for (const g of W.RADAR_GROUP?.groups || []) { const nm = canon(g.name) || g.name; if (!gw.get(nm)) gw.set(nm, g.w || ""); for (const x of g.stocks || []) group.set(x, nm); }
    // 장중 Claude 카드 검사(12-15 사용자 "이러면 내가 장중 계속 봐야돼잖아", tools/radarnews.mjs cardCheck): 오늘 재료가 카드 재료와 안 맞는 종목 → 다른 카드(to) 또는 개별(null)
    // 자동 점검 고침(12-15 사용자 "니가 자체적으로 한번씩 점검하게 못하니", radarnews.mjs audit, 5분마다): 카드 검사보다 나중이고 더 꼼꼼하니 같은 종목이면 점검이 이김
    // 12-16 미래에셋벤처투자(사람 고정 '창투사')를 점검이 AI·소프트웨어로 옮긴 일 → 사람이 테마를 정한 종목은 점검이 다른 카드로 못 옮김(개별로 빼기만 가능)
    const fixOf = (n) => W.SECTOR_FIX?.[n] || W.SECTOR_FIX?.[base(n)];
    const kick = new Map([...Object.entries(W.RADAR_GROUP?.out || {}), ...Object.entries(W.RADAR_GROUP?.audit || {}).filter(([n, v]) => !(v?.to && fixOf(n) && canon(v.to) !== canon(fixOf(n)))).map(([n, v]) => [n, v?.to || null])]);
    // 자동 점검이 고친 카드 재료 줄(12-16 사용자 "카드재료줄도 고치게해"): 테마 → 한 줄(빈 줄이면 공통 재료 없음)
    const aw = new Map(Object.entries(W.RADAR_GROUP?.auditW || {}).map(([k, v]) => [canon(k) || k, typeof v?.w === "string" ? v.w : ""]));
    const awm = new Map(Object.entries(W.RADAR_GROUP?.auditW || {}).map(([k, v]) => [canon(k) || k, v || {}]));
    return { group, gw, aw, awm, kick, today: W.SECTOR_TODAY?.[d] || {}, todayW: W.SECTOR_TODAY_W?.[d] || {}, fix: W.SECTOR_FIX || {}, hist: W.THEME_HIST || {}, auto: W.AUTO_TH || {}, lead, recent, own, sec, long };
  }

  // 종목 하나의 테마 후보 [{th, w}] — w = 처음 기울기(같은 돈이면 어느 후보를 먼저 볼지)
  // 시장이 최근 그 종목을 실제로 사고판 테마(12-15 사용자 "테마분류는 시장따라 가야된다고"):
  //  사람 고정·확인분, 30일 장마감 기록, 9개월 특징테마 기록, 자동 [특징주] 분류, 5년 표 첫 칸, 오늘 기사 테마.
  //  5년 표 둘째 칸 뒤·3년 긴 이력·업종 표·이름 단서는 '옛 곁가지'라 여기 없음 → 오늘 돈이 몰린 테마로 끌려가는 근거가 못 됨
  //  (12-15 RFHIC 통신장비가 5년 표 둘째 칸 'AI·소프트웨어'로, 매드업이 3년 이력 한 줄 '로봇'으로 끌려간 일)
  function market(name, D, nw) {
    const n = D.fix[name] ? name : base(name), m = new Set();
    const add = (t) => { const c = canon(t); if (c) m.add(c); };
    add(D.fix[n]); add(D.auto[name]?.th || D.auto[n]?.th);
    (D.lead.get(n) || []).forEach(add);
    (D.recent.get(n) || []).slice(0, 3).forEach(add);
    (D.own?.get(n) || []).slice(0, 3).forEach(add);
    const h = D.hist[n]; add(Array.isArray(h) ? h[0] : h);
    if (nw?.[name]?.th && !/공격|피해|유출|침해|털고|악재|우려/.test(nw[name].title || "") && !FLOWT.test(nw[name].title || "") && !(canon(nw[name].th) === "바이오" && m.has("의료AI"))) add(nw[name].th);
    return m;
  }
  function cands(name, D, nw) {
    const mk = market(name, D, nw);
    const r = cands0(name, D, nw, mk);
    r.mk = mk;
    return r;
  }
  function cands0(name, D, nw, mk) {
    const n = D.fix[name] ? name : base(name);
    // 그날 사용자가 직접 지정(SECTOR_TODAY)이 맨 먼저
    const td = D.today?.[name] || D.today?.[n]; if (td) return { lock: canon(td), list: [canon(td)], fix: 1 };
    // 12-15 사용자 "키움 오전장 특징주 그게 키가 될 듯, 바로 재분류": 인포스탁 오전장 특징주(radar-is 파일 → 뉴스 is:1)에 테마가 있으면 그게 정답, 사람 고정표(SECTOR_FIX) 종목이 아니면 다른 모든 후보보다 먼저(사람 기록이 늘 우선)
    if (nw?.[name]?.is && nw[name].th && !D.fix[n]) { const c = canon(nw[name].th); return { lock: c, list: [c], is: 1 }; }
    // Claude 카드 검사에서 '오늘 재료가 이 카드와 안 맞음'으로 빠진 종목: 옮길 카드가 있으면 거기, 없으면 개별
    if (D.kick?.has(name)) { const to = D.kick.get(name); return to ? { lock: canon(to), list: [canon(to)], grp: 1 } : { lock: null, list: [], kick: 1 }; }
    // 12-14 사용자 "뭐가 더 적합한지를 생각해야돼, 시장 상황에 맞춰서"(미래에셋벤처 = 우주항공·리벨리온·창투사 후보):
    //  고정 기록 순서가 아니라 Claude가 오늘 돈·재료를 보고 후보 중 고른 그날 묶음(radar-group 파일)이 맨 먼저. 사람 고정표·정정은 그 후보이자 Claude가 안 돌 때의 기본값
    let gp = D.group?.get(name) || D.group?.get(n);
    // 그날 묶음이라도 오늘 자기 기사가 없고 시장 기록에도 없는 테마면 안 받음(옛 곁가지 후보로 묶인 것) → 아래 원래 후보로
    if (gp && !nw?.[name]?.title && mk.size && !mk.has(canon(gp)) && !(D.fix[n] && canon(D.fix[n]) === canon(gp))) gp = null;
    // 12-25 사용자 "삼성에스디에스는 보안 아니냐"(12-24 그날 묶음이 현대오토에버·현대차 얘기인 새만금 AI 데이터센터 기사로 삼성에스디에스를 AI·소프트웨어에 넣음,
    //  자기 기사는 '보안 급부상'): 사람이 고정한 종목(SECTOR_FIX)은 오늘 자기 기사가 있을 때만 그날 묶음이 다른 테마로 옮길 수 있음
    //  12-29 제논(기본값 AI·소프트웨어)이 '상장 사흘째 상승세' 기사가 있다는 이유만으로 이틀 연속 보안으로 감 → 자기 기사 테마가 그날 묶음과 같을 때만 옮김
    if (gp && D.fix[n]) {
      const a = canon(D.fix[n]) || D.fix[n], b = canon(gp) || gp, o = nw?.[name]?.title && nw[name].th ? canon(nw[name].th) : null;
      if (o !== b && a !== b && !a.includes(b) && !b.includes(a) && (o || [...D.group.values()].includes(a))) gp = null;
    } // 정한 테마가 오늘 살아 있을 때만 막음. 같은 갈래(반도체 소부장과 반도체)는 그날 묶음을 따름
    if (gp) return { lock: gp, list: [gp], grp: 1, fix: D.fix[n] && canon(D.fix[n]) === canon(gp) ? 1 : 0 };
    // 12-14 사용자 "에이디테크놀로지 뉴스 한번 봐봐"(사람 고정 '리벨리온'이 오늘 273억 반도체 계약을 덮음):
    //  오늘 자기 이름이 제목에 있는 기사를 Claude가 핵심 재료(fit 3)로 판정했으면 사람 고정표보다 오늘 재료가 먼저
    const tn = nw?.[name];
    // 12-30 사용자 "안랩이왜 로봇이고"('안랩, 로봇 전용 보안 솔루션 출시' fit 3 기사가 보안 기본값을 덮음): 제목이 기본값 테마 낱말(보안 등)도 말하면 기본값 그대로
    const fxW = D.fix[n] ? String(D.fix[n]).split(/[\/·,\s]+/).filter((w) => w.length >= 2) : [];
    if (tn?.ai && tn.fit >= 3 && tn.th && !tn.via && !tn.hub && (tn.title || "").includes(n) && !/공격|피해|유출|침해|털고|악재|우려/.test(tn.title || "") && !fxW.some((w) => (tn.title || "").includes(w))) { const c = canon(tn.th); return { lock: c, list: [c] }; }
    if (D.fix[n]) return { lock: canon(D.fix[n]), list: [canon(D.fix[n])], fix: 1 };
    const af = D.auto[name]?.fix ? D.auto[name] : D.auto[n]?.fix ? D.auto[n] : null; // 머지 없이 넣은 사람 확인분(themes-auto fix:true)
    if (af?.th) return { lock: canon(af.th), list: [canon(af.th)] };
    const out = new Map();
    const add = (t, w) => { const c = canon(t); if (c) out.set(c, Math.max(out.get(c) || 0, w)); };
    let newsTh = nw?.[name]?.th && !FLOWT.test(nw[name].title || "") ? canon(nw[name].th) : null; // 수급 나열 기사('외국인 '루닛·카카오'…')는 재료가 아님(12-15 루닛이 증권·금융으로 간 일)
    // 12-15 사용자 "루닛은 의료AI": 기사 규칙이 'AI 임상'을 바이오로 붙여도, 시장이 의료AI로 사 온 종목이고 제목이 AI를 말하면 의료AI
    if (newsTh === "바이오" && mk?.has("의료AI") && /AI|인공지능/i.test(nw[name].title || "")) newsTh = "의료AI";
    (D.lead.get(n) || []).forEach((t, i) => add(t, 1.3 - i * 0.1));
    // 9개월 특징테마 기록: 30일 장마감 다음, 5년 표보다 앞(시장이 최근 그 종목을 산 테마)
    (D.recent.get(n) || []).slice(0, 3).forEach((t, i) => add(t, 1.22 - i * 0.06));
    // 우리 기록: 9개월 기록 다음, 5년 표보다 앞
    (D.own?.get(n) || []).slice(0, 3).forEach((t, i) => add(t, 1.2 - i * 0.06));
    const h = D.hist[n];
    // 5년 표의 뒤쪽 테마는 옛 기사로 붙은 게 많아 앞 2개만
    (Array.isArray(h) ? h : h ? [h] : []).slice(0, 2).forEach((t, i) => add(t, 1.15 - i * 0.1));
    // 업종 표는 맨 뒤 예비(12-08 사용자 "현대차라고 그냥 자동차로 하면 안되지, 시장의 테마대로")
    if (D.sec.has(n)) add(D.sec.get(n), 0.95);
    if (D.auto[n]?.th) add(D.auto[n].th, 1.0);
    // 긴 이력: 종목 테마는 하나가 아님(12-12 사용자 "뭐가 맞고 틀린 게 아니라 그 데이터들의 집합") → 위 후보에 없는 테마만 맨 뒤에 더함.
    //  기존 후보의 순서·무게는 안 건드림(업종 표 0.95보다 아래). 그날 그 테마에 돈이 몰리면 아래 '오늘 테마별 돈'에서 그쪽으로 묶임
    (D.long?.get(n) || []).slice(0, 4).forEach((t, i) => { if (!out.has(t)) out.set(t, 0.92 - i * 0.02); });
    if (!out.size) { const k = NAME_HINT.find(([re]) => re.test(n)); if (k) add(k[1], 0.9); }
    // 오늘 뉴스 제목이 말하는 테마가 후보에 있으면 그게 오늘 테마(확정), 후보가 없을 때도 씀
    // 뉴스 테마는 원래 그 종목의 주 테마 후보(가중치 1.15↑)일 때만 확정 — 12-08 LG에너지솔루션 '사이버 공격 충격 털고'가 보안으로 묶인 일
    //  12-08 사용자 "오늘 특징주 뉴스 테마 > 장마감 기록 > 과거 표 > 업종 표": 피해·악재 제목이 아니면 오늘 뉴스 테마가 확정
    //  단 '왜 오르나'를 말하는 [특징주] 제목일 때만(일반 기사 'LG화학-한국머크 치료제 협력'이 바이오로 끌고 가지 않게), 피해·악재 제목은 후보에도 안 넣음
    const nt = nw?.[name]?.title || "", neg = /공격|피해|유출|침해|털고|악재|우려/.test(nt), why = /특징주/.test(nt);
    //  12-08 사용자 "시장의 맥락을 봐야함"(에스피소프트 특징주 제목은 'AI'지만 오늘 돈은 보안에서 같이 움직임):
    //  [특징주] 뉴스 테마는 확정이 아니라 첫 후보(1.35)로만 — 5%↑ 종목은 아래 '오늘 테마별 돈'으로 다시 굳혀서, 원래 테마에 돈이 크게 몰려 있으면 그쪽으로 감
    if (newsTh && !neg && !out.size && !(nw?.[name]?.ai && !(nw[name].fit >= 2))) return { lock: newsTh, list: [newsTh] };
    // 12-14 사용자 "급등 종목은 그날 뉴스를 찾아 재료와 테마를 바로 붙이는 거 진짜 중요": 기사 제목·요약이 'OO 관련주'라고 부르는 오늘 재료(hub, tools/radarnews.mjs)는
    //  옛 기록 테마보다 우선(확정) — 리벨리온 3000억 투자에 에이디테크가 반도체로, 아주IB가 바이오로 흩어지던 일
    //  Claude가 기사를 읽고 '오늘 이 종목이 오르는 이유 + 그 재료의 테마'로 판정한 것(ai, fit 2↑)도 확정
    // 12-29 사용자 "스피어가 왜 의료ai냐 우주항공이지": '디지털 헬스케어' 동향 기사에 이름만 나온 것(hub, Claude 판정 fit 1)이 우주항공을 덮음
    //  → Claude가 읽고 약하다(fit 1↓)고 본 기사는 hub여도 확정 못 함(후보로만)
    const weak = !!nw?.[name]?.ai && !(nw[name].fit >= 2);
    if (newsTh && !neg && !weak && (nw[name].hub || (nw[name].ai && nw[name].fit >= 2))) return { lock: newsTh, list: [newsTh] };
    if (newsTh && !neg && weak) { const list = [...out.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t); return { lock: list.length === 1 ? list[0] : null, list, w: out }; } // 약한 기사 테마는 아예 안 씀(다른 기록 없으면 개별이슈)
    if (newsTh && !neg) out.set(newsTh, why ? 1.35 : Math.max(out.get(newsTh) || 0, (out.get(newsTh) || 0) >= 1.15 ? 1.35 : 1.0));
    const list = [...out.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
    return { lock: list.length === 1 ? list[0] : null, list, w: out };
  }

  // file = 장중 파일 {date, snaps:[{t, s:[[code,name,rate,억,high]], up:[...]}]}, W = window(표들), nw = 그날 레이더 뉴스, at = 'HH:MM'(그 시각까지 다시 보기)
  // 12-08 최적화: 스냅샷마다 만드는 '종목→대금' 표·상한가 종목 목록을 스냅샷 하나당 한 번만(알림은 시각마다 build를 다시 부름)
  const AMT_C = new WeakMap(), LIM_C = new WeakMap();
  const amtMap = (sn) => { let m = AMT_C.get(sn); if (!m) { m = new Map([...(sn.w || []), ...(sn.vw || []), ...(sn.view || []), ...(sn.s || []), ...(sn.up || []), ...(sn.nws || [])].map((r) => [r[0], r[3]])); AMT_C.set(sn, m); } return m; };
  const limits = (sn) => { let a = LIM_C.get(sn); if (!a) { a = [...(sn.s || []), ...(sn.up || []), ...(sn.nws || []), ...(sn.view || []), ...(sn.vw || [])].filter((r) => r[2] >= LIMIT && r[2] <= 30.5).map((r) => r[0]); LIM_C.set(sn, a); } return a; };
  // 반도체 대형주(12-18): 늘 '반도체 대형주' 카드로 따로 묶는 종목
  const MEGA = new Set(["삼성전자", "삼성전자우", "SK하이닉스", "SK스퀘어"]);
  // 종목 하나의 테마 목록(12-18 사용자 "빨간 삼각 누르면 테마분류 나오게, 여러 테마가 있잖아 종목마다"):
  //  오늘 카드 테마(cur) → 사람 고정 → 30일 장마감 → 9개월 특징테마 → 5년 표 → 긴 이력 → 자동 분류 → 업종 표, 같은 이름은 한 번만
  function themesOf(name, W, d, cur) {
    const D = dict(W, d), n = D.fix[name] ? name : base(name), out = [];
    const add = (t) => { const c = canon(t); if (c && !out.includes(c) && !/개별|^신규|대형주/.test(c)) out.push(c); };
    add(cur); add(D.fix[n]);
    (D.lead.get(n) || []).forEach(add);
    (D.recent.get(n) || []).forEach(add);
    (D.own?.get(n) || []).forEach(add);
    const h = D.hist[n]; (Array.isArray(h) ? h : h ? [h] : []).forEach(add);
    (D.long?.get(n) || []).forEach(add);
    add(D.auto[name]?.th || D.auto[n]?.th);
    add(D.sec.get(n));
    return out.slice(0, 10);
  }
  const keysOf = (file, snaps) => { const keys = []; let h = 0; for (const sp of snaps) { h = (h * 33 + sigOf(sp)) % 1e15; keys.push(`${file.date}|${sp.t}|${h}`); } return keys; };
  // 12-31 속도: 화면을 처음 열면 아래 build가 하루치 앞 스냅샷을 한 번에 다시 세느라 느린 폰에서 약 2초 멈췄음(12-25 '한 번 센 종목은 남김'부터).
  //  → 앱(radar-live.js)이 build 전에 이걸 조각내 먼저 돌려 둠. build가 하던 것과 같은 순서로 같은 계산이라 결과는 똑같고, 안 돌려도 build가 알아서 채움
  function* prime(file, W, nw, at) {
    if (W.KR_CAL?.off(file?.date)) file = { ...file, date: W.KR_CAL.last(file.date) };
    let snaps = (file?.snaps || []).filter((x) => x.s?.length && (!at || x.t <= at));
    const cur = snaps[snaps.length - 1];
    if (!cur) return;
    if (cur.t >= "09:00") snaps = snaps.filter((x) => x.t >= "09:00");
    const keys = keysOf(file, snaps), KK = W.SECTOR_FIX || W.SECTOR_MAP || dict(W, file.date), memo = {};
    let j = snaps.length - 2;
    while (j >= 0 && !KEEP_C.get(KK)?.has(keys[j])) j--;
    for (let i = j + 1; i < snaps.length - 1; i++) {
      KEEP_FILL++; try { build(file, W, nw, snaps[i].t, memo); } finally { KEEP_FILL--; }
      yield;
    }
  }
  // memo = 알림 계산(alertsGen)이 스냅샷마다 build를 부를 때만 넘기는 기억: 종목 후보(cd)와 앞 스냅샷의 카드 묶음(sp). 표(dict)가 바뀌면 비움(12-22 속도)
  function build(file, W, nw, at, memo) {
    // 휴장일 날짜로 쌓인 파일은 직전 거래일 값(12-25 사용자 "아주가 왜 창투사로되있냐": 25일로 읽어 24일에 정한 우주항공이 안 걸림) → 그날 테마로
    if (W.KR_CAL?.off(file?.date)) file = { ...file, date: W.KR_CAL.last(file.date) };
    let snaps = (file?.snaps || []).filter((x) => x.s?.length && (!at || x.t <= at));
    const cur = snaps[snaps.length - 1];
    if (!cur) return null;
    // 12-24 되감기 08:00부터: 앞에 붙인 NXT 프리(withPre)는 09:00 전 시각을 볼 때만 씀. 정규장 계산(상한가 시각·30분 유입·돈 흐름)은 예전 그대로
    if (cur.t >= "09:00") snaps = snaps.filter((x) => x.t >= "09:00");
    const D = dict(W, file.date);
    if (memo && memo.D !== D) { memo.D = D; memo.cd = new Map(); memo.sp = new Map(); }
    const candsOf = !memo ? (n) => cands(n, D, nw) : (n) => { let c = memo.cd.get(n); if (!c) memo.cd.set(n, (c = cands(n, D, nw))); return c; };
    // 앞 스냅샷까지 테마 합계에 센 종목 이어받기(위 KEEP_C). 아직 안 센 앞 스냅샷이 있으면 차례로 먼저 셈
    //  기억은 고정 테마 표(SECTOR_FIX)에 묶음: 화면이 몇 분마다 새로 받는 표(RADAR_GROUP 등) 때문에 하루치를 매번 다시 세지 않게
    const KK = W.SECTOR_FIX || W.SECTOR_MAP || D;
    let KD = KEEP_C.get(KK); if (!KD) KEEP_C.set(KK, (KD = new Map()));
    if (KD.size > 4000) KD.clear();
    const keys = keysOf(file, snaps);
    let kept0 = new Map();
    if (snaps.length > 1) {
      let j = snaps.length - 2;
      while (j >= 0 && !KD.has(keys[j])) j--;
      if (!KEEP_FILL && j < snaps.length - 2) { KEEP_FILL++; try { const m = memo || {}; for (let i = j + 1; i < snaps.length - 1; i++) build(file, W, nw, snaps[i].t, m); } finally { KEEP_FILL--; } }
      kept0 = KD.get(keys[snaps.length - 2]) || kept0;
    }
    const stayOf = new Map(); // 코드 → 앞에서 센 테마
    for (const [t, m] of kept0) for (const c of m.keys()) stayOf.set(c, t);
    // 상한가 도달 시각 · 12시 이전 1,500억+15% · 30분 전 대금
    const upT = new Map();
    for (const sn of snaps) for (const c of limits(sn)) if (!upT.has(c)) upT.set(c, sn.t);
    const noon = snaps.filter((x) => x.t <= "12:00").pop();
    const am = new Set(noon ? noon.s.filter((r) => r[3] >= 1500 && (r[4] ?? r[2]) >= 15).map((r) => r[0]) : []);
    // 초반 돈 몰림(12-10 사용자 "그날그날 강한 거, 당일매매하는 사람한테 중요", 밑줄): 9:15까지 누적 대금 800억↑ + 고가 +15%↑ — 걸리는 순간부터 그날 계속 표시(크레온 5분봉 5년 558건 중 96%가 그날 마감 2,000억+15% 주도주. 매수 신호 아님: 그 시점 진입은 평균 마이너스)
    //  (대금은 쌓이기만 하고 고가도 내려가지 않으니 9:15 전엔 지금 값, 그 뒤엔 9:15 값으로 판단 = '9:15 전 아무 때나 넘으면'과 같음). 프리마켓 파일은 안 봄
    const e10s = file.src === "pre" ? null : snaps.filter((x) => x.t >= "09:00" && x.t <= "09:15").pop();
    const e930 = new Set(e10s ? [...(e10s.s || []), ...(e10s.up || []), ...(e10s.nws || [])].filter((r) => r[3] >= 800 && (r[4] ?? r[2]) >= 15).map((r) => r[0]) : []);
    const past = snaps.filter((x) => toMin(x.t) <= toMin(cur.t) - 28).pop() || null;
    const pm = past ? amtMap(past) : null;
    const pmMin = past ? Math.min(...past.s.map((r) => r[3])) : 0;
    // 오후 유입(12-07 사용자 "오전장·오후장 돈 들어온 종목 나눠서, 오후장 000억 이상 유입",
    //  "8시~20시 장이니 반인 14시부터"): 14:00 대금과의 차이.
    //  14시에 대금 상위에 없던 종목은 그때 대금을 목록 맨 끝 값으로 봄(오후 유입을 부풀리지 않게)
    const half = snaps.filter((x) => x.t <= PM_T).pop();
    const isPm = !!half && cur.t > PM_T;
    const nm = isPm ? amtMap(half) : null;
    const nmMin = isPm ? Math.min(...half.s.map((r) => r[3])) : 0;
    // 종목 고르기
    const pool = new Map();
    // NXT 프리마켓(08:00~09:00)은 등락폭·대금이 작아서 기준을 낮춤(12-09 사용자 "프리마켓은 기준 낮춰주라"): 편입 1%↑, 카드 대장 3%↑
    const PRE = file.src === "pre" || /프리마켓/.test(file.market || "") || cur.t < "09:00";
    const UP_MIN = PRE ? 1 : 2, HOT = PRE ? 3 : 5;
    for (const r of cur.s) if (r[2] >= UP_MIN) pool.set(r[0], r); // 2% 미만은 '오르는 테마'라 보기 어려워 뺌
    // 12-18 사용자 "1번도 하고"(티마 '반도체대형주' 카드): 삼성전자·SK하이닉스 같은 반도체 대형주는 오르든 내리든 따로 한 카드로 → 테마 카드가 대형주 대금에 안 묻힘
    for (const r of cur.s) if (MEGA.has(r[1]) && !pool.has(r[0])) pool.set(r[0], r);
    // 12-23 사용자 "다 신규상장주로 묶어버려": 그날 사람이 신규상장(오늘 상장)이나 신규주(며칠 된 종목, 12-28 이름 바꿈)로 적은 종목은 덜 오르거나 내려도 카드에서 안 빠지게
    const NEWB = (n) => /^신규(상장|주)/.test(D.today?.[n] || "");
    for (const r of [...cur.s, ...(cur.view || [])]) if (NEWB(r[1]) && r[2] != null && r[3] > 0 && !pool.has(r[0])) pool.set(r[0], r);
    for (const r of cur.up || []) if (!pool.has(r[0]) && r[2] >= 5 && r[3] >= 300) pool.set(r[0], r);
    // 오늘 [특징주] 기사가 난 종목은 5%↑ + 대금 30억↑(상한가는 대금 상관없이, 코난테크 점상 2.5억처럼)면 넣음(12-08 사용자 "코난테크·솔트룩스·셀바스AI 얘넨 재료 이슈에도 있을텐데?")
    //  kis.mjs snap이 radar-news의 sw 종목을 멀티시세로 붙인 줄(nws) + 등락률 상위 중 뉴스 있는 종목
    for (const r of [...(cur.nws || []), ...(cur.up || [])]) if (!pool.has(r[0]) && r[2] >= 5 && (r[3] >= NEWS_MIN || r[2] >= LIMIT) && nw?.[r[1]]?.title) pool.set(r[0], r);
    // 조회순위 종목(12-10 사용자 "뭉터기로 한번에 다 움직이는 애들은 유의미하니까 테마카드에 넣어버려", 키움 조회순위 우주항공 4개):
    //  한투 조회순위(view) + 키움에만 있는 조회순위(vw, kis.mjs가 멀티시세로 붙임) 중 2%↑·대금 30억↑. 같은 테마로 묶일 때만 의미 → 혼자면 개별이슈에 안 띄움
    const VW = new Set();
    const pName = new Set([...pool.values()].map((r) => r[1])); // 넣을 때마다 이름도 더함(12-22: 줄마다 새로 만들던 것)
    const putVw = (r) => { pool.set(r[0], r); pName.add(r[1]); VW.add(r[0]); };
    // 장전(NXT)은 대금이 정규장의 몇 분의 일이라 조회순위 대금 하한도 10억(12-29 08:29 제이에스링크 28억이 빠져 희토류가 주도 카드가 못 됨)
    const VIEW_MIN = PRE ? 10 : NEWS_MIN;
    for (const r of [...(cur.view || []), ...(cur.vw || [])]) if (!pool.has(r[0]) && !pName.has(r[1]) && r[1] && r[2] >= UP_MIN && r[3] >= VIEW_MIN) putVw(r);
    // 12-29 사용자 "실시간 조회순위에 있으면 대금 좀 적어도 카드에 반영하는거 로직에 넣어", "다 들어가야된다고 원래.. 그래야 시장을 제대로 반영하지":
    //  조회순위 종목은 카드 대금 하한(cardMin) 아래여도 대금 30억↑이면 자기 테마 카드에(아래 xs). 이미 다른 줄로 들어온 종목도 조회순위면 표시
    const VIEWC = new Set([...(cur.view || []), ...(cur.vw || [])].filter((r) => r[1] && r[2] >= UP_MIN && r[3] >= VIEW_MIN).map((r) => r[0]));
    // 작은 종목 묶음(12-10 하승훈 비교에서 우주항공·광통신 통째로 놓침 → 사용자 "셋 다 하자", "돈 작아도 같이 움직이는 게 힌트가 되기도 해"):
    //  등락률 상위(up·5~10% up2)·키움 상위(vw) 중 5%↑·대금 30억↑도 넣음. 같은 테마 2종목↑으로 묶일 때만 보이고 혼자면 안 띄움(300억↑은 개별이슈로)
    for (const r of [...(cur.up || []), ...(cur.up2 || []), ...(cur.vw || [])]) if (!pool.has(r[0]) && !pName.has(r[1]) && r[1] && r[2] >= HOT && r[3] >= NEWS_MIN) putVw(r);
    // 순위표 밖 종목(w, 12-29 전 종목 수집): 2%↑ 30억↑은 다른 작은 종목처럼(혼자면 안 띄움). 그 밖은 '같이 오르는 테마'(co)에 든 종목만
    //  12-29 사용자 "근본적인 원인을 알아야 돼": 에코프로비엠·피노·신성이엔지는 순위표에 없어 자료에 아예 안 들어왔고, 한화솔루션·OCI홀딩스는 들어와도 하나씩 판단해 흩어졌음
    //  co = 테마사전 갈래에서 절반 넘게 같이 오른 종목(tools/cothemes.mjs). 코드 뒤 * = 시장이 그 테마로 자주 산 종목
    const CO = new Map();
    for (const [t, l] of Object.entries(cur.co || {})) for (const c of l) CO.set(c.replace("*", ""), { t: canon(t), star: c.endsWith("*") });
    for (const r of cur.w || []) if (!pool.has(r[0]) && !pName.has(r[1]) && r[1] && r[2] >= UP_MIN && (r[3] >= NEWS_MIN || CO.has(r[0]))) putVw(r);
    for (const k of ["up", "up2", "nws"]) for (const r of cur[k] || []) if (CO.has(r[0]) && !pool.has(r[0]) && !pName.has(r[1]) && r[1] && r[2] >= UP_MIN) putVw(r);
    const stocks = [];
    const bigMin = Math.max(1000, Math.min(3000, 3000 * (toMin(cur.t) - 540) / 300));
    // 12-14 사용자 "대금 작은 잡주는 빼는 식으로?"(티마 화면 참고): 테마 카드엔 대금 CARD_MIN억↑만. 장 초반엔 대금이 덜 쌓였으니 09:00 30%에서 11:00 100%로
    const cardMin = W.RADAR_CARD_MIN != null ? W.RADAR_CARD_MIN : Math.round(CARD_MIN * Math.max(0.3, Math.min(1, (toMin(cur.t) - 540) / 120)));
    // 12-24 사용자 "무조건 재료 있을 필요 없으니까 테마나 잘 묶어", "시장 흐름을 보여주는 게 중요": 2%에 못 미쳐도 1%↑로 같이 오른 종목(대금 순위 줄, 카드 하한↑)은
    //  같은 테마에 2%↑ 종목이 하나라도 있으면 그 카드에 같이 묶음(전력설비 HD현대일렉트릭 +2.6%에 효성중공업 +1.2%, LS ELECTRIC +1.5%). 혼자서는 카드도 개별이슈도 안 만듦, 대형주(bigMin↑)는 지수 돈이라 뺌
    const WEAK = new Set(), WEAK_MIN = PRE ? UP_MIN : 1;
    // 앞에서 테마에 센 종목은 0% 이상이면 덜 올라도 그대로 둠(마이너스면 뺌)
    const rowOf = new Map();
    for (const r of [...(cur.w || []), ...(cur.nws || []), ...(cur.vw || []), ...(cur.view || []), ...(cur.up2 || []), ...(cur.up || []), ...cur.s]) if (r[0] && r[2] != null) rowOf.set(r[0], r);
    for (const c of stayOf.keys()) { const r = rowOf.get(c); if (r && r[1] && r[2] >= 0 && !pool.has(c) && !pName.has(r[1])) { pool.set(c, r); pName.add(r[1]); } }
    for (const r of [...cur.s, ...(cur.w || [])]) if (!pool.has(r[0]) && !pName.has(r[1]) && r[1] && !ETF.test(r[1]) && !MEGA.has(r[1]) && r[2] >= WEAK_MIN && r[2] < UP_MIN && r[3] >= cardMin && r[3] < bigMin) { pool.set(r[0], r); pName.add(r[1]); WEAK.add(r[0]); }
    // 12-29 사용자 "바이오로 루닛 뷰노 알테오젠 삼천당 다 묶여야 된다고": 그날 사용자가 직접 묶은 종목은 오르고만 있으면(0%↑) 대금, 등락률 하한 없이 같이 셈(혼자서는 카드 안 만듦)
    for (const r of rowOf.values()) if (r[1] && D.today?.[r[1]] && !pool.has(r[0]) && !pName.has(r[1]) && r[2] > 0 && r[2] <= 31 && !ETF.test(r[1])) { pool.set(r[0], r); pName.add(r[1]); WEAK.add(r[0]); }
    for (const [code, name, rate, amt, high, open, low, price] of pool.values()) {
      if (ETF.test(name)) continue;
      // 12-11 사용자 "조회순위랑 실시간 주도테마 로봇 괴리": 상장 첫날 종목(엔키화이트햇 +217%, 5,000억)은 공모가 대비라 가격제한 ±30%를 넘음
      //   → 테마 돈으로 치면 보안이 로봇을 제치는 착시 → 테마 없이 개별(신규상장)로
      const day1 = rate > 31 || D.today?.[name] === "신규상장"; // 오늘 상장한 종목(종목 옆 '신규상장' 표시)
      const ipo = day1 || NEWB(name);
      const c = ipo ? { lock: null, list: [], w: new Map() } : candsOf(name);
      const aft = isPm ? Math.max(0, amt - (nm.has(code) ? nm.get(code) : Math.min(nmMin, amt))) : null;
      const inflow = pm ? Math.max(0, amt - (pm.has(code) ? pm.get(code) : Math.min(pmMin, amt))) : null;
      // 대형주(대금 3,000억↑인데 5% 미만): 지수 따라 움직인 돈이라 테마 카드·테마 끌어당김에서 빼고 '대형주' 칸으로
      //   (장 초반엔 대금이 덜 쌓였으니 기준을 시각에 맞춰 낮춤: 9시 30분 1,000억 → 오후 3,000억)
      //  단 오늘 고가 10%↑를 찍은 종목은 5% 아래로 밀려도 지수 돈이 아니라 테마 돈이라 합계에 남김(12-24 엔키화이트햇이 4.86%로 밀리는 순간 7,000억이 빠져
      //   보안이 2위에서 4위로 떨어진 일, 사용자 카드 승인. 현대차처럼 10%를 못 간 대형주는 예전대로 뺌).
      //   5% 턱에서 4.83%, 5.17%로 오가며 합계가 수천억씩 들락날락하던 것(삼성에스디에스, 17:05 우주항공이 튀어 올랐다 내려간 까닭)은 5%를 넘은 뒤 4.5%까지는 그대로 둠
      const big = !ipo && rate < 5 && amt >= bigMin && !((high ?? rate) >= 10 && rate >= UP_MIN) && !((high ?? rate) >= 5 && rate >= 4.5);
      const stay = !ipo && stayOf.has(code) && (!c.lock || c.lock === stayOf.get(code)) ? stayOf.get(code) : null;
      stocks.push({ big, stay, code, name, rate, amt, high: high ?? null, open: open ?? null, low: low ?? null, price: price || null, upT: upT.get(code) || null, am: am.has(code), e930: e930.has(code), inflow, aft, c, ipo, day1, th: c.lock || stay || c.list[0] || null, news: (() => { const h = W.STOCK_TODAY_W?.[file.date]?.[name]; return h?.w ? { ...(nw?.[name] || {}), title: h.title || h.w, w: h.w, link: h.link || "", fix: true, via: undefined, hub: undefined } : nw?.[name]?.title ? nw[name] : null; })() });
    }
    // 같이 오르는 테마로 모으기: 사람이 정한 종목과 오늘 자기 재료가 다른 테마인 종목은 그대로.
    //  이미 다른 테마로 묶였거나 점검이 개별로 뺀 종목은 시장이 자주 그 테마로 산 종목(*)일 때만 옮김
    for (const x of stocks) {
      const o = CO.get(x.code); if (!o || x.ipo) continue;
      if (x.th === o.t) { if (!x.c.lock) x.c = { lock: o.t, list: [o.t], co: 1 }; continue; } // 앞에서 옮긴 종목이 다음 번에 옛 테마로 되돌아가지 않게(12-24 GS건설이 원전과 건설을 매번 오감)
      const n = D.fix[x.name] ? x.name : base(x.name), nx = nw?.[x.name];
      if (D.today[x.name] || D.today[n] || (D.fix[n] && canon(D.fix[n]) !== o.t) || D.auto[x.name]?.fix || D.auto[n]?.fix || x.c.is) continue;
      if (nx?.title && nx.th && canon(nx.th) !== o.t && !nx.via && (!nx.ai || nx.fit >= 2) && !FLOWT.test(nx.title)) continue;
      if (!o.star && (x.th || x.c.kick)) continue;
      x.th = o.t; x.c = { lock: o.t, list: [o.t], co: 1 }; if (x.stay && x.stay !== o.t) x.stay = null;
    }
    // 다른 테마와 같이 움직이면 그쪽으로(data/sectormap.js SECTOR_WITH, 12-24 사용자 "우주애들움직이면 우주로묶어"):
    //  그 테마 종목이 오늘 고가 3%↑ 찍은 게 2개↑이고 기본 테마(창투사) 친구보다 적지 않을 때만. 고가로 봐서 장중에 들락날락이 적음
    //  (사용자가 정한 12-24 09:05 = AP위성 4.2, 하나에어로 3.4, 에이치브이엠 3.2).
    //  그날 사람이 정했거나 오늘 자기 재료가 다른 테마면 그대로
    for (const x of stocks) {
      const to = W.SECTOR_WITH?.[x.name], own = canon(D.fix[x.name]);
      if (!to || x.ipo || D.today[x.name] || (x.th && x.th !== own)) continue; // 점검이 개별로 뺀 종목(테마 없음)도 우주가 움직이면 옮김(12-29 한화시스템)
      const hot = new Map([...cur.s, ...(cur.up || []), ...(cur.view || []), ...(cur.vw || [])].filter((r) => r[1] && r[2] <= 31 && (r[4] ?? r[2]) >= 3 && r[3] >= NEWS_MIN && !W.SECTOR_WITH[r[1]] && !ETF.test(r[1])).map((r) => [r[1], candsOf(r[1])]));
      const cnt = (t) => [...hot.values()].filter((c) => (c.lock || c.list[0]) === t).length, n = cnt(to);
      if (n >= 2 && n >= cnt(own)) { x.th = to; x.c = { lock: to, list: [to] }; }
    }
    // 반도체 대형주 카드(12-18): MEGA 종목 + 5% 미만 대형주(3,000억↑) 중 테마가 반도체인 것(삼성전기 등) → 테마 돈·카드·대형주 칸에서 빼고 따로
    const mega = [];
    for (let i = stocks.length - 1; i >= 0; i--) { const x = stocks[i]; if (!x.ipo && (MEGA.has(x.name) || (x.big && !x.stay && canon(x.th) === "반도체"))) { mega.unshift(x); stocks.splice(i, 1); } }
    mega.sort((a, b) => b.amt - a.amt);
    // 여러 후보 종목: 오늘 테마별 돈(확정 종목 + 지금 배정)으로 되풀이해 굳힘
    for (let it = 0; it < 4; it++) {
      const money = new Map();
      for (const x of stocks) if (x.th && (!x.big || x.stay === x.th)) money.set(x.th, (money.get(x.th) || 0) + x.amt);
      let moved = 0;
      for (const x of stocks) {
        if (x.big || x.c.lock || x.c.list.length < 2) continue;
        // 5% 미만으로 조금 오른 종목은 뜨거운 테마에 끌려가지 않게 첫 후보 그대로(예: LG에너지솔루션 +2%가 보안 카드로 가는 것)
        if (x.rate < HOT) continue;
        // 자기 돈은 빼고 비교(혼자 큰 종목이 제 테마를 끌고 가지 않게), 같은 돈이면 기울기 큰 후보
        //  첫 후보에서 다른 후보로 옮기려면: 그 테마에 오늘 1,000억↑ + 첫 후보 테마 돈의 2배↑가 몰려 있어야 함(옛 기사로 붙은 곁가지 후보에 쉽게 안 끌려가게)
        const mo = (t) => (money.get(t) || 0) - (t === x.th ? x.amt : 0);
        const first = x.stay || x.c.list[0]; // 앞에서 센 테마가 있으면 거기가 기준
        let best = first;
        for (const t of x.c.list.filter((y) => y !== first)) if ((!x.c.mk?.size || x.c.mk.has(t)) && mo(t) >= Math.max(1000, 2 * mo(first)) && mo(t) * (x.c.w.get(t) || 1) > mo(best) * (x.c.w.get(best) || 1)) best = t;
        if (best !== x.th) { x.th = best; moved++; }
      }
      if (!moved) break;
    }
    // 테마별 묶기
    const g = new Map();
    const ipo = [];
    for (const x of stocks) {
      // 12-11 사용자 "신규주가 주도주인데 아예 빠지는 게 맞나": 테마 돈엔 안 넣고 '신규상장' 칸으로 따로
      if (x.ipo) { x.th = "신규주"; ipo.push(x); continue; }
      const k = x.th || "";
      if (!g.has(k)) g.set(k, []);
      g.get(k).push(x);
    }
    const CARD_N = 6; // 앱 카드에 보이는 종목 수(radar-live.js MAXS와 같게)
    const rankSort = (xs) => {
      // 카드 안 순서(대장 순). 12-14 사용자 "테마 카드가 너무 잡주야": 등락률만으로 줄 세우니 휴네시온 191억·넥스아이 129억이 맨 앞 → 돈 먼저
      //  1층 대금 300억↑+5%↑(대금 순위+등락률 순위 합, 12-09 주도주 기준) → 2층 300억↑인데 5% 미만(셀트리온 +4% 같은 덜 오른 큰 종목) → 3층 300억 미만(상한가여도 잡주, 12-10 "잡주가 한 화면 차지") → 대형주
      // 12-14 티마처럼 상한가는 맨 위, 먼저 간 순(12-07 사용자 '상한가에 먼저 간 종목이 주도1')
      // 12-28 사용자 "양자암호에 엔키가 왜 안보이냐 돈은 겁나 터졌는데": 테마 합계에 센 종목(stay)은 5% 아래로 밀려 '대형주'가 돼도 맨 뒤로 안 보내고 2층에.
      //  장 초반엔 대형주 기준이 1,000억이라 엔키화이트햇(+4.26%, 1,336억)이 카드 돈 1위인데 7번째로 밀려 화면(최대 CARD_N개)에서 사라졌음
      const tier = (x) => (x.big && !x.stay ? 4 : x.rate >= LIMIT && x.amt >= MAIN_AMT ? 0 : x.amt < MAIN_AMT ? 3 : x.rate < HOT ? 2 : 1);
      const upk = (x) => (tier(x) === 0 ? x.upT || "99:99" : "");
      const ra = new Map([...xs].sort((a, b) => b.amt - a.amt).map((x, i) => [x, i]));
      const rr = new Map([...xs].sort((a, b) => b.rate - a.rate).map((x, i) => [x, i]));
      xs.sort((a, b) => tier(a) - tier(b) || upk(a).localeCompare(upk(b)) || (ra.get(a) + rr.get(a)) - (ra.get(b) + rr.get(b)) || b.amt - a.amt);
      // 카드 대금 1, 2위(300억↑)가 화면에 보이는 개수 밖이면 보이는 마지막 줄로(12-24 현대차 7,663억, 12-21 안랩 1.1조가 합계엔 있는데 카드엔 안 보이던 일)
      const hid = xs.slice(CARD_N).filter((x) => ra.get(x) < 2 && x.amt >= MAIN_AMT && !(x.big && !x.stay));
      if (hid.length) { const rest = xs.filter((x) => !hid.includes(x)); xs.splice(0, xs.length, ...rest.slice(0, CARD_N - hid.length), ...hid, ...rest.slice(CARD_N - hid.length)); }
    };
    const order = (a, b) => (a.upT && b.upT ? a.upT.localeCompare(b.upT) : a.upT ? -1 : b.upT ? 1 : 0) || b.amt - a.amt;
    const themes = [], solo = [], minor = [], bigs = stocks.filter((x) => x.big);
    // 아침 카드 유지(12-16 하승훈 싱크: 미래에셋벤처투자가 10시엔 창투사 카드(SV인베·아주IB)였다가 동료가 식자 마감엔 개별이슈로 빠짐):
    //  오늘 앞 스냅샷(10분 간격)에서 카드 조건(카드 하한↑ 2종목↑, 하나는 5%↑)을 30분↑(3번↑) 넘은 테마는
    //  그때 카드에 있던 종목 하나만 남아도(5%↑·500억↑) 카드 유지(잠깐 겹친 묶음·작은 종목 하나짜리 카드는 안 만듦).
    //  테마는 종목 첫 후보(사람 고정표·그날 묶음 반영)로 셈
    const wasCard = new Map(), wasIn = new Map();
    if (!PRE) {
      const cc = new Map(), thOf = (n) => { if (!cc.has(n)) { const c = candsOf(n); cc.set(n, c.lock || c.list[0] || ""); } return cc.get(n); };
      let lastM = -99;
      for (const sp of snaps) {
        const m = toMin(sp.t);
        if (m < 540 || m >= toMin(cur.t) || m - lastM < 10) continue;
        lastM = m;
        let hit = memo?.sp.get(sp); // 이 스냅샷에서 카드 조건을 넘은 묶음 [[테마, 줄들], …]
        if (!hit) {
          const cm = Math.round(CARD_MIN * Math.max(0.3, Math.min(1, (m - 540) / 120))), tg = new Map(), seenN = new Set();
          for (const r of [...(sp.s || []), ...(sp.up || [])]) {
            if (!r[1] || seenN.has(r[1]) || ETF.test(r[1]) || r[2] < UP_MIN || r[2] > 31 || r[3] < cm) continue;
            seenN.add(r[1]);
            const t = thOf(r[1]); if (!t) continue;
            if (!tg.has(t)) tg.set(t, []); tg.get(t).push(r);
          }
          hit = [...tg].filter(([, rs]) => rs.length >= 2 && rs.some((x) => x[2] >= HOT));
          memo?.sp.set(sp, hit);
        }
        for (const [t, rs] of hit) { wasCard.set(t, (wasCard.get(t) || 0) + 1); for (const x of rs) wasIn.set(x[1], (wasIn.get(x[1]) || 0) + 1); }
      }
    }
    for (const [k, all] of g) {
      const on = (x) => !!k && x.stay === k; // 앞에서 이 테마에 센 종목: 대형주가 되거나 카드 하한이 올라가도 그대로 셈
      // 12-29 사용자 "바이오로 루닛 뷰노 알테오젠 삼천당 다 묶여야 된다고": 그날 사용자가 직접 묶은 종목(SECTOR_TODAY)은 대금 하한과 상관없이 그 카드에
      const mine = (x) => !!k && canon(D.today?.[x.name] || "") === k;
      let xs = all.filter((x) => on(x) || mine(x) || (!x.big && (x.amt >= cardMin || VIEWC.has(x.code) || CO.get(x.code)?.t === k)));
      if (!xs.some((x) => !WEAK.has(x.code))) continue; // 1%대만 모인 테마는 안 띄움
      if (!k) xs = xs.filter((x) => !WEAK.has(x.code));
      // 소형주 동반 급등(12-16 사용자 동의, 자율주행 퓨런티어·스마트레이더·넥스트칩이 대금 하한 아래라 카드 없음):
      //  같은 테마 +15%↑ 3종목↑(대금 30억↑, 상한가는 대금 무관)이고 그중 하나는 100억↑이면 대금 하한 아래여도 카드로
      const surge = all.filter((x) => !x.big && x.rate >= 15 && (x.amt >= NEWS_MIN || x.rate >= LIMIT));
      if (k && xs.length < 2 && surge.length >= 3 && surge.some((x) => x.amt >= 100)) xs = [...new Set([...xs, ...surge])];
      if (!xs.length) continue;
      // 2종목 이상이고 그중 하나는 5%↑ 올라야 테마 카드(약하게 같이 오른 대형주 묶음 거르기)
      const keep = k && xs.length === 1 && (wasCard.get(k) || 0) >= 3 && (wasIn.get(xs[0].name) || 0) >= 3 && xs[0].rate >= HOT && xs[0].amt >= 500;
      if (!k || (xs.length < 2 && !keep)) { solo.push(...xs.filter((x) => (!VW.has(x.code) || x.amt >= 300) && !WEAK.has(x.code))); continue; }
      rankSort(xs);
      // 12-14 사용자 "2차전지 재료는 LG화학 비만신약 인수? 이게 말이 되냐": 카드 재료 줄은 그 테마와 맞는 기사만.
      //  다른 테마로 잡힌 기사(LG화학 비만신약=바이오)는 안 붙임. 테마 단어가 없는 [특징주] 기사만 예비로(현대모비스 주식매수청구 같은 개별 사유)
      //  12-14 사용자 "그 테마 관련주 중 가장 타당하다고 생각되는 걸 붙이라고": 테마가 맞는 기사들 중 [특징주]('왜 오르나')·'OO 관련주'(시장이 부르는 이름)·
      //  재료 낱말(계약·수주·투자·승인…)이 있는 기사 먼저, 같으면 카드 대장 순(xs는 이미 대장 순)
      const whyScore = (x) => (/특징주/.test(x.news.title) ? 4 : 0) + (x.news.hub ? 3 : 0) + (/계약|수주|공급|투자|인수|승인|허가|임상|선정|MOU|협력|개발|최초|돌파/.test(x.news.title) ? 2 : 0) + (x.news.via === "d" ? -1 : 0) + (x.news.ai ? 2 + 3 * (x.news.fit || 1) : 0); // Claude가 고른 재료(fit 3=핵심) 먼저
      const fit = xs.filter((x) => x.news && x.news.hub && !/\d[\d,]*억.{0,12}(계약|수주|공급)/.test(x.news.w || x.news.title || "")); // 사람이 테마를 고정한 종목은 그 종목 오늘 기사가 곧 카드 재료(창투사 ← 리벨리온 3000억 투자)
      // 12-14 사용자 "로봇은 다들 튀어오르니까 CES 기대감이 낫지 않냐": 여러 종목이 같이 오르는 카드는 Claude가 고른 테마 공통 재료(radar-theme 파일)가 먼저
      const gwk = D.gw.get(k) && !xs.some((x) => D.gw.get(k).includes(base(x.name))) && !/\d[\d,]*억.{0,12}(계약|수주|공급)/.test(D.gw.get(k)) ? D.gw.get(k) : ""; // 그날 재료 묶음 이유가 있으면 그게 카드 재료 줄(종목 이름이 든 이유는 개별 재료라 안 씀)
      // 12-30 로봇: 09:17 점검 줄("CES 이후")이 두 시간 넘게 남아 10:46에 새로 찾은 기사 재료("CES 앞둔")를 가림 → 점검 줄보다 30분 넘게 새로운 기사 재료가 있으면 그걸 씀.
      //  점검이 줄을 쓸 때의 대장이 다른 카드로 옮겨 갔으면(안랩) 그 줄은 안 씀
      const am = D.awm?.get(k), nt = (W.RADAR_THEME || {})[k], m2 = (t) => (/^\d\d:\d\d/.test(t || "") ? toMin(t) : null);
      const old = !!am && ((nt?.w && nt.link && m2(am.t) != null && m2(nt.t) - m2(am.t) >= 30) || (am.m || []).some((n) => stocks.some((x) => x.name === n && x.th && x.th !== k)));
      const tw0 = old && nt?.w && nt.link ? nt : (W.RADAR_THEME || {})[k]?.fix ? W.RADAR_THEME[k] : D.aw?.has(k) && !old ? (D.aw.get(k) ? { w: D.aw.get(k), link: "" } : null) : gwk ? { w: gwk, link: "" } : (W.RADAR_THEME || {})[k]; // 사람이 고정한 줄(fix, 12-17 사용자 "카드재료에 4대은행 해킹 써줘") > 점검이 고친 줄
      const twH = D.todayW?.[k]?.w ? D.todayW[k] : null; // 그날 사람이 정한 재료 줄(SECTOR_TODAY_W)이 맨 먼저
      const tw = twH || (tw0?.w && !/약함|없음|뚜렷하지|불분명/.test(tw0.w) && !/\d[\d,]*억.{0,12}(계약|수주|공급)/.test(tw0.w) && !xs.some((x) => tw0.w.includes(base(x.name))) ? tw0 : null); // 종목 하나 계약·종목 이름 든 줄은 개별 재료 // '공통 재료 약함' 같은 말은 안 보임
      // 12-14 사용자 "자동차에 오리엔트정공 상한가 재료가 붙었는데": 공통 재료가 없을 때 종목 기사로 채우는 건 '관련주'로 부르는 묶음 기사(hub)나 Claude가 그 테마 핵심(fit 3)이라 본 것만. 개별 [특징주]는 종목 줄에만
      const why = (tw?.w ? { name: "", news: { title: tw.w, w: tw.w, link: tw.link } } : null) || (fit.length ? fit.reduce((a, b) => (whyScore(b) > whyScore(a) ? b : a)) : null);
      // 12-08 사용자 "개별이슈로 하나하나 말고 묶어": 5%↑ 없는 같은 테마 2종목↑은 '함께 오른 테마'(minor)로 — 주도 카드·알림·비교엔 안 씀
      //  오늘 한 번 섰던 카드는 대장이 5% 아래로 밀려도 2%↑ 종목이 남아 있으면 유지(12-24 AI·소프트웨어 5,000억 카드가 대장이 5%를 오갈 때마다
      //   3위에 나왔다 사라졌다 함. 12-25 사용자 "갑자기 대금이 빠지면서 순위가 바뀌거나하면 매수근거가 사라진거잖아")
      if (!xs.some((x) => x.rate >= HOT || (kept0.has(k) && x.rate >= UP_MIN))) { minor.push({ name: k, sum: xs.reduce((t, x) => t + x.amt, 0), stocks: xs, why: why ? { title: why.news.w || clean(why.news.title), link: why.news.link, from: why.name } : null }); continue; }
      // 12-10 사용자 "삼성전자·하이닉스 둘 다 넣을 거면 둘 다 넣지": 5% 미만 대형주(대금 3,000억↑)도 자기 테마 카드가 서 있으면 그 카드에 넣음(대형주 칸엔 카드 없는 것만)
      const bg = all.filter((x) => x.big && !xs.includes(x));
      if (bg.length) { xs.push(...bg); for (const x of bg) bigs.splice(bigs.indexOf(x), 1); }
      // 카드 안 순서 = 대장 순(12-10 사용자 "대금 기준이라 한라캐스트 +18.7%가 밀리고 현대모비스 +2%가 잡힘", "누가 1등인지 되게 중요"):
      //  12-14부터 위 rankSort(300억↑+5%↑ 먼저, 그 안은 대금+등락률 순위 합). 대형주(5% 미만 3,000억↑)는 맨 뒤
      rankSort(xs);
      // 같이 세게 오르는 테마 표시(together): 같이 오른 종목 3개↑, 그 대금 합 500억↑, 대금으로 무게 둔 평균 5%↑ → 돈 순위 밖이어도 앱이 카드로 보여 줌(12-29 태양광: 돈은 11위인데 네 종목이 다 오름)
      const tg = xs.filter((x) => CO.get(x.code)?.t === k), tgA = tg.reduce((t, x) => t + x.amt, 0);
      const together = tg.length >= 3 && tgA >= 500 && tg.reduce((t, x) => t + x.amt * x.rate, 0) / tgA >= HOT;
      themes.push({ name: k, together, sum: xs.reduce((t, x) => t + (x.big && !on(x) ? 0 : x.amt), 0), // 순위·합계는 대형주 빼고(앞에서 센 종목은 대형주가 돼도 남김)(12-10: 작은 반도체 묶음이 서자 삼성전자·하이닉스 대금으로 반도체가 10조 1위가 됨)
         inflow: pm ? xs.reduce((t, x) => t + (x.inflow || 0), 0) : null, aft: isPm ? xs.reduce((t, x) => t + (x.aft || 0), 0) : null, stocks: xs, why: why ? { title: why.news.w || clean(why.news.title), link: why.news.link, from: why.name } : null });
    }
    // 이번에 센 종목 적어 두기. 앞에서 센 종목 중 이번에 어느 카드에도 안 들어간 것:
    //  목록에서 사라져 값을 모르면 마지막 대금 그대로 합계에 남김, 마이너스거나 다른 테마로 갔으면 뺌, 테마 카드가 잠깐 안 섰으면 기억만 이어 감
    const kept = new Map(), cnt = new Set(), inSt = new Map(stocks.map((x) => [x.code, x]));
    for (const g2 of themes) { const m = new Map(); for (const x of g2.stocks) if (!x.big || x.stay === g2.name) { m.set(x.code, [x.name, x.amt]); cnt.add(x.code); } kept.set(g2.name, m); }
    for (const [t, m0] of kept0) for (const [c, v] of m0) {
      if (cnt.has(c)) continue;
      const r = rowOf.get(c), x = inSt.get(c), g2 = themes.find((y) => y.name === t);
      if (r ? r[2] < 0 || (x && x.th !== t) : false) continue;
      if (!kept.has(t)) kept.set(t, new Map());
      kept.get(t).set(c, v); cnt.add(c);
      if (g2 && !x) g2.sum += v[1];
    }
    KD.set(keys[keys.length - 1], kept);
    themes.sort((a, b) => b.sum - a.sum);
    // 최근 30분 돈 1위(12-24 사용자 "로봇->보안+우주항공->로봇 이런 느낌인데", 카드 승인): 순서는 하루 누적 그대로 두고 지금 돈이 가장 많이 들어오는 테마에 표시만.
    //  합계처럼 대형주는 빼고, 300억 미만이면 안 붙임(장 마감 뒤나 한산할 때 의미 없는 1위가 안 뜨게)
    const inOf = (g) => g.stocks.reduce((t, x) => t + (x.big && x.stay !== g.name ? 0 : x.inflow || 0), 0);
    const hotG = pm && cur.t >= "09:30" && cur.t <= "15:30" ? themes.slice().sort((a, b) => inOf(b) - inOf(a))[0] : null;
    if (hotG && inOf(hotG) >= HOT_IN) hotG.hot30 = true;
    minor.sort((a, b) => b.sum - a.sum);
    // 종가 고가권(12-07 사용자: 종가베팅은 주도주에서, 종가=고가 좋아함): 상위 3개 테마 카드 안,
    //  5%↑ 오르고 지금가가 그날 고가에서 1%p 안쪽(상한가 제외). 고가는 대금 상위 목록에만 있음
    const nearHigh = themes.slice(0, 3).flatMap((g) => g.stocks.filter((x) => x.rate < LIMIT && x.rate >= 5 && x.high != null && x.high - x.rate <= 1).map((x) => ({ ...x, th: g.name })))
      .sort((a, b) => b.amt - a.amt);
    // 돈 흐름: 카드 종목들의 대금 합을 15분 간격으로(화면은 차이 = 15분마다 새로 들어온 돈 막대, 12-09 사용자 "누적 선은 의미 없음" → 15분 막대 선택)
    const marks = snaps.filter((x, i) => i === snaps.length - 1 || toMin(x.t) % 15 === 0);
    // 같은 시각 대금 찾기(대금 상위에 없던 시각은 0으로 보지 않고 다음 값까지 이어서)
    const amtAt = marks.map((sn) => amtMap(sn));
    for (const g of themes) {
      let last = new Map();
      g.spark = amtAt.map((m) => g.stocks.reduce((a, x) => { const v = m.get(x.code); if (v != null) last.set(x.code, v); return a + (last.get(x.code) || 0); }, 0));
      // 최근 30분 유입이 그 전 30분의 1/4도 안 되면 '돈 빠지는 중'(식는 중)
      const prev = past ? snaps.filter((x) => toMin(x.t) <= toMin(past.t) - 28).pop() : null;
      if (prev && g.inflow != null) {
        const pm2 = amtMap(prev);
        const before = g.stocks.reduce((a, x) => a + Math.max(0, (pm?.get(x.code) ?? 0) - (pm2.get(x.code) ?? pm?.get(x.code) ?? 0)), 0);
        g.cooling = cur.t < "15:20" && before >= 500 && g.inflow < before / 4; // 15:20 뒤(동시호가·마감)엔 안 봄
      }
      // N일째: 그날 이전 장마감 기록(하승훈 주도섹터·특징테마)에 같은 테마가 연속으로 있었던 날 수 + 오늘
      g.streak = 1;
      const ds = Object.keys(W.LEADERS || {}).filter((x) => x < file.date).sort().reverse();
      for (const d of ds) {
        const D = W.LEADERS[d];
        if ([...(D.sectors || []), ...(D.themes || [])].some((t) => canon(t.name) === g.name)) g.streak++; else break;
      }
    }
    solo.sort(order);
    // 14시 뒤 500억↑ 유입 종목(2%↑ 오른 것만, 대형주는 지수 돈이라 뺌)
    const thOf = new Map(themes.flatMap((g) => g.stocks.map((x) => [x.code, g.name])));
    const pmIn = isPm ? stocks.filter((x) => !x.big && x.aft >= PM_IN).map((x) => ({ ...x, th: thOf.get(x.code) || "개별이슈" })).sort((a, b) => b.aft - a.aft) : [];
    bigs.sort((a, b) => b.amt - a.amt);
    ipo.sort((a, b) => b.amt - a.amt);
    solo.push(...ipo);
    // 12-15 사용자 "실시간조회순위에서는 분류가 돼야지": 카드 대금 하한(cardMin)에 걸려 카드엔 안 뜨는 작은 종목도 엔진이 정한 오늘 테마를 앱 조회순위·카드 검사에 넘김
    //  (위메이드맥스 106억·마크로젠 86억이 카드에서 빠져 조회순위는 옛 기록 테마로 가던 일). 검사로 빠진 종목(kick)은 null
    const all = Object.fromEntries([...stocks, ...mega].filter((x) => !x.ipo).map((x) => [x.name, x.c.kick ? null : x.th || null]));
    const amtOf = Object.fromEntries([...stocks, ...mega].map((x) => [x.name, x.amt]));
    // 12-21 사용자 "이런 카드들은 뭐라도 재료 못 붙이겠니": 반도체 대형주 카드도 재료 줄 = 그날 사람이 정한 줄 > 대형주 자기 기사 > 점검 줄(장비주 얘기일 때가 많아 뒤로)
    const megaWhy = () => {
      const h = D.todayW?.["반도체 대형주"] || D.todayW?.["반도체"];
      if (h?.w) return { title: h.w, link: h.link || "" };
      const x = mega.find((y) => y.news?.title && !y.news.via && y.news.title.includes(base(y.name)) && !/VI|주가\s*\d|\d+%대?\s*(급등|상승|강세)/.test(y.news.title));
      if (x) return { title: clean(x.news.title), link: x.news.link };
      // 12-24: 간밤 미장 반도체가 근거인 줄(엔진 u)은 대형주에도 그대로 맞음
      const rt = W.RADAR_THEME?.["반도체"];
      if (rt?.u && rt.w) return { title: rt.w, link: rt.link || "" };
      const a = D.aw?.get("반도체");
      return a && !/약함|없음|뚜렷하지|불분명/.test(a) ? { title: a, link: "" } : null;
    };
    const megaCard = mega.length ? { name: "반도체 대형주", mega: true, sum: mega.reduce((t, x) => t + x.amt, 0), stocks: mega, why: megaWhy() } : null;
    return { date: file.date, t: cur.t, past: past?.t || null, themes, minor, solo, bigs, ipo, mega: megaCard, all, amtOf, nearHigh, pmIn, isPm, times: (file.snaps || []).filter((x) => x.s?.length).map((x) => x.t) };
  }
  const clean = (t) => String(t || "").replace(/^(\s*[\[【(〈<][^\]】)〉>]{1,24}[\]】)〉>]\s*)+/, "").replace(/^\s*특징주\s*[:\-·]?\s*/, "").trim();

  // 하승훈 자료와 비교 (이름이 달라도 되게 '같이 묶였나'로 셈)
  //  - 짝 맞힘: 하승훈 같은 테마 두 종목이 레이더에서도 같은 카드면 맞음 (레이더에 둘 다 있을 때만)
  //  - 주도 일치: 하승훈 주도 섹터 1위 종목이 레이더 1위 카드에 있나
  function compare(R, L) {
    if (!R || !L) return null;
    const where = new Map();
    R.themes.forEach((t, i) => t.stocks.forEach((x) => where.set(base(x.name), i)));
    R.solo.forEach((x) => where.set(base(x.name), -1));
    const groups = new Map();
    for (const t of [...(L.sectors || []), ...(L.themes || [])]) {
      const k = canon(t.name);
      const s = groups.get(k) || new Set();
      for (const x of t.stocks || []) if (x?.name) s.add(base(x.name));
      groups.set(k, s);
    }
    let pairs = 0, hit = 0, seen = 0, total = 0;
    const rows = [];
    for (const [k, s] of groups) {
      const names = [...s], inR = names.filter((n) => where.has(n));
      total += names.length; seen += inR.length;
      let p = 0, h = 0;
      for (let i = 0; i < inR.length; i++) for (let j = i + 1; j < inR.length; j++) { p++; if (where.get(inR[i]) >= 0 && where.get(inR[i]) === where.get(inR[j])) h++; }
      pairs += p; hit += h;
      const cards = [...new Set(inR.map((n) => where.get(n)))].map((i) => (i >= 0 ? R.themes[i].name : "개별이슈"));
      rows.push({ name: k, n: names.length, inR: inR.length, p, h, cards, miss: names.filter((n) => !where.has(n)) });
    }
    const lead = L.sectors?.[0]?.stocks?.[0]?.name;
    const leadIn = lead ? where.get(base(lead)) : undefined;
    return { pairs, hit, seen, total, lead, leadTop: leadIn === 0, leadCard: leadIn == null ? null : leadIn >= 0 ? R.themes[leadIn].name : "개별이슈", rows };
  }

  // 테마 알림(12-07 사용자 "종목 말고 테마로 알림") — 그날 스냅샷을 처음부터 다시 돌려 조건을 넘은 순간을 기록
  //  ① 30분 새 유입 1,000억↑이면서 테마 대금의 20%↑(갑자기 몰림)  ② 새 테마가 1위로  ③ 같은 테마 두 번째·세 번째… 상한가(종목마다 한 번).  ①②는 같은 테마·같은 종류 60분에 한 번만
  // 12-08 사용자 OK: 12시 이후엔 돈이 덜 돌아서 유입 기준 500억, 2위 바뀜도 기록
  const ALERT_IN = 1000, ALERT_IN_PM = 500, ALERT_GAP = 60;
  // 12-17 속도 점검: 스냅샷마다 build를 다시 돌려 폰에서 1분마다 약 1초 멈춤 → 같은 계산을 조각내 돌릴 수 있게 generator로(결과는 똑같음)
  //  alerts()는 예전처럼 한 번에 끝까지, 앱(radar-live.js)은 alertsGen으로 25ms씩 나눠 돌림
  function alerts(file, W, nw, at) {
    const g = alertsGen(file, W, nw, at); let r;
    do r = g.next(); while (!r.done);
    return r.value;
  }
  function* alertsGen(file, W, nw, at) {
    const times = (file?.snaps || []).filter((x) => x.s?.length && x.t >= "09:05" && (!at || x.t <= at)).map((x) => x.t);
    const out = [], last = new Map();
    let prevTop = null, c2 = null, n2 = 0, rep2 = null, last2 = null;
    const upSeen = new Map(), memo = {};
    for (const t of times) {
      const R = build(file, W, nw, t, memo);
      yield;
      if (!R) continue;
      const fire = (th, kind, text) => {
        const k = th + "|" + kind, l = last.get(k);
        if (l && toMin(t) - toMin(l) < ALERT_GAP) return;
        last.set(k, t);
        out.push({ t, th, kind, text });
      };
      const top = R.themes[0];
      // 1위 바뀜은 2위보다 20%↑ 앞설 때만(엎치락뒤치락 알림 막기)
      if (top && prevTop && top.name !== prevTop && t >= "09:10" && (!R.themes[1] || top.sum >= R.themes[1].sum * 1.2)) fire(top.name, "top", `${top.name} 1위로 (테마 대금 ${Math.round(top.sum).toLocaleString()}억)`);
      // 2위 바뀜(1위는 그대로): 새 2위가 3분 이어서 2위를 지킬 때만(엎치락뒤치락 알림 막기, 12:22·12:23 2차전지↔로봇)
      const sec = R.themes[1];
      if (sec && sec.name === c2) n2++; else { c2 = sec?.name || null; n2 = 1; }
      const old2 = rep2 ? R.themes.find((x) => x.name === rep2) : null;
      if (c2 && n2 >= 3 && rep2 && c2 !== rep2 && top && top.name !== rep2 && t >= "09:12" && (!old2 || sec.sum >= old2.sum * 1.03)
        && !(last2 && toMin(t) - toMin(last2) < 30)) { // 3%↑ 앞서고, 2위 알림끼리 30분 간격
        last2 = t; rep2 = c2;
        fire(c2, "second", `${c2} 2위로${old2 && old2 !== top ? `, ${old2.name} 제침` : ""} (테마 대금 ${Math.round(sec.sum).toLocaleString()}억)`);
      }
      // 처음 정해질 때·예전 2위가 1위로 올라간 경우는 알림 없이 기준만 바꿈(1위 바뀜은 따로 알림)
      if (c2 && n2 >= 3 && (!rep2 || (top && rep2 === top.name))) rep2 = c2;
      const inMin = t >= "12:00" ? ALERT_IN_PM : ALERT_IN;
      for (const g of R.themes) {
        //  테마 대금 대비 비율도 오후엔 20% → 7%(이미 큰 테마에 더 붙는 돈도 보이게, 예: 보안 7,730억에 30분 622억)
        if (g.inflow != null && g.inflow >= inMin && g.inflow >= g.sum * (t >= "12:00" ? 0.07 : 0.2)) fire(g.name, "in", `${g.name} 30분 새 ${Math.round(g.inflow).toLocaleString()}억 유입 · ${g.stocks[0].name} 선두`);
        // 테마 안에서 새로 상한가 간 종목: 그날 그 테마 두 번째부터 알림(종목마다 한 번)
        const seen = upSeen.get(g.name) || [];
        for (const x of g.stocks.filter((y) => y.upT && y.upT <= t).sort((a, b) => a.upT.localeCompare(b.upT))) {
          if (seen.includes(x.name)) continue;
          seen.push(x.name);
          if (seen.length >= 2) out.push({ t, th: g.name, kind: "up", text: `${g.name} ${seen.length}번째 상한가 ${x.name} (첫 상한가 ${seen[0]})` });
        }
        upSeen.set(g.name, seen);
      }
      prevTop = top?.name || null;
    }
    return out;
  }

  // 정규장 자료(f) 앞에 같은 날 NXT 프리(08:00~09:00) 스냅샷을 붙임(12-24 사용자 "8시부터 되게"). 정규장 자료가 아직 없으면 프리만
  function withPre(f, pre) {
    const P = (pre?.snaps || []).filter((x) => x.t < "09:00" && x.s?.length);
    if (!P.length || f?.src === "pre" || (f && f.date !== pre.date)) return f || null;
    if (!f) return { ...pre, src: "pre" };
    return { ...f, snaps: [...P, ...(f.snaps || []).filter((x) => x.t >= "09:00")] };
  }

  G.Radar = { withPre, build, prime, compare, canon, alerts, alertsGen, dict, cands, clean, themesOf, MEGA };
})(typeof window !== "undefined" ? window : globalThis);
