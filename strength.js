/* 신연확 — 당일뉴스 재료 점수 자동 초안 (참고용 통계, 투자 권유 아님)
 * ------------------------------------------------------------
 *  신선 = 신선함  처음 나온 재료인가? (최근 7일 안에 같은 소식·같은 종목 기사가 없었으면 높음)        → f
 *  연속 = 연속성  앞으로 계속 회자될 재료인가? (단발성이 아닌가)                                    → c
 *           이어지는 재료 유형(수주·납품·빅테크 협력·실적 서프라이즈·긍정 레포트·증설·합병), 빅네임,
 *           같은 날 여러 언론사·테마 뉴스 관심도, 추가·2차 같은 말, 이미 이어지는 소식, 며칠 뒤 실제 후속 기사(기록 확인)
 *  확장 = 확장성  추가 뉴스로 커질 재료인가? (계약 금액, 빅네임 상대방, 수주·M&A·실적 서프라이즈·긍정 레포트, 이날 관련 종목 주가 반응) → p
 * 항목마다 0~3점, 합계 0~9점
 *  화면 '재료 점수' 칸: 신선·연속·확장 탭마다 그 항목 2점 이상(합계 4점 이상)인 기사를 점수순으로
 *    (한 기사가 여러 탭에 나올 수 있음). 세 가지 모두 2점 이상(top)이면 탭 위에 따로.
 *  pick(분석 기록용): 합계 5점 이상
 *  시황 기사(지수 마감·출발, 환율·금리 숫자 기사)는 재료가 아니라서 올리지 않음
 *
 * 사람이 고친 값이 언제나 우선: data/labels.js 의 NEWS_LABELS[기사 주소] = { f, c, p, note }
 *   (필요한 칸만 넣으면 됨. 2점 이상이면 화면 라벨)
 *
 * 브라우저(app.js)와 tools/autonews.mjs(분석 기록)가 이 파일 하나를 같이 씁니다.
 * ============================================================ */
(function (root) {
  "use strict";

  // 빅네임 상대방 (제목에 나오면 확장성 +1)
  const BIG = ["스페이스X", "스페이스엑스", "엔비디아", "테슬라", "애플", "구글", "알파벳", "마이크로소프트", "MS", "아마존", "AWS", "메타", "오픈AI", "OpenAI",
    "앤트로픽", "TSMC", "브로드컴", "AMD", "인텔", "퀄컴", "마이크론", "ASML", "보잉", "에어버스", "록히드", "록히드마틴", "GE", "지멘스", "일라이릴리", "릴리",
    "노보노디스크", "화이자", "머크", "J&J", "존슨앤드존슨", "사우디", "아람코", "미 국방부", "펜타곤", "미 해군", "NASA", "나사", "xAI", "오라클", "블룸에너지"];
  // 연속성·확장성 판단에 쓰는 핵심 키워드 (같은 키워드가 며칠째 나오면 연속성)
  const TERMS = ["HBM", "D램", "낸드", "파운드리", "유리기판", "MLCC", "기판", "데이터센터", "GPU", "전력", "변압기", "전선", "원전", "SMR", "연료전지", "SOFC", "ESS",
    "태양광", "2차전지", "배터리", "전고체", "리튬", "휴머노이드", "로봇", "비만", "기술수출", "임상", "FDA", "조선", "LNG선", "방산", "잠수함", "우주", "위성",
    "발사체", "양자", "보안", "해킹", "스테이블코인", "비트코인", "관세", "희토류", "구리", "유가", "호르무즈", "밸류업", "자사주"];
  // 시황 기사 (재료가 아님 — 등급 없음)
  const MARKET = /(코스피|코스닥|뉴욕증시|다우|나스닥|S&P|닛케이|증시)[^…]{0,24}(마감|출발|상승|하락|강세|약세|반등|급등|급락|장종료|거래 마쳐)|\d+(\.\d+)?p\(|\(장종료\)|프리뷰|마감 시황|\[마감|\[시황|\d{3,}선 (반납|회복|돌파|붕괴)|환율[^…]{0,6}\d{3,4}원|환율[^…]{0,12}(마감|출발|원 오른|원 내린)|국채[^…]{0,16}(금리|수익률)[^…]{0,10}(상승|하락|돌파)/;
  const AMOUNT_CTX = /규모|계약|수주|투자|공급|매출|인수|유치|결성|수출|기술료|기술이전|발주|납품|증설|영업익|영업이익/;
  const CONTINUE = /연속|잇단|잇따|또 |또…|추가 |2차|3차|확대|후속|장기|다년|연이어|재차/;
  // 말도 안 되는 실적 · 엄청 긍정적인 레포트
  const EARN = /어닝\s*서프라이즈|깜짝\s*실적|사상\s*최대|역대\s*최대|최대\s*실적|흑자\s*전환|(영업익|영업이익|순이익|매출)[^…]{0,10}(두 배|2배|\d+배|급증|폭증|퀀텀)|실적\s*(급증|폭증|퀀텀|서프라이즈)/;
  const REPORT = /목표\s*(주)?가[^…]{0,8}(상향|올려|올린|↑|\d+%)|커버리지\s*개시|투자의견[^…]{0,6}상향|증권사\s*(호평|극찬)|강력\s*매수|탑픽|최선호주/;
  // 단발로 끝나지 않고 이어지기 쉬운 재료 (연속성)
  const CHAIN = /수주|납품|공급\s*계약|공급사|공급망|선정|채택|퀄\s*테스트|협력|파트너|MOU|증설|양산|착공|합병|인수|기술수출|임상|승인|법안|정책|추가 |2차|3차/;
  // 재료 낱말(라벨을 붙일 만한 기사인지): 이어지는 재료·강한 재료·실적·레포트 + 개발·출시·허가 같은 회사 단위 사건
  const MATERIAL = /수주|납품|공급|계약|선정|채택|퀄|협력|파트너|MOU|증설|양산|착공|합병|인수|M&A|지분|기술수출|기술이전|임상|승인|허가|인증|특허|개발(?!자)|출시|상용화|국산화|탑재|진입|최초|흑자|실적|영업익|영업이익|매출|목표\s*(주)?가|투자의견|유치|투자|샘플|NDA|패스트트랙|매물|최대주주/;
  // 기자 추측(좋은 재료가 아님 — 사용자 원칙 '보는 순간 기대감이 드는 사실 ≠ 기자의 기대·수혜 추측')
  // 12-21 사용자 "이거 이렇게 라벨링하는게 맞냐": '수주전'(따낸 게 아니라 경쟁 중)·'~할까'·'~터지나' 같은 물음꼴, '주목'도 추측
  const SPEC = /기대감?|수혜|가능성|전망|\?|주목|관심 ?집중|들썩|뜯어보니|이유는|수주전|수주 경쟁|까[\s:…"'”’]|[까나]["'”’]?\s*$/;
  // 주가 반응 기사(12-09 사용자 원칙 '업황·시장·주가 반응 기사는 라벨 없음', 12-21 마이크론 '장중 11%↓…메모리주 약세'에 신연확 셋 다 붙은 사고)
  //  등락률·장중·시간외·약세·급락·상한가·'O만원선 올라서' 같은 시세 꼴, [증시키워드]·[특징주] 같은 모음 기사
  const REACT = /\d+(\.\d+)?\s*%\s*(↓|↑|급락|급등|하락|상승|폭락|폭등|약세|강세|올라|내려|떨어|뛰|빠)|장중|시간외|장 ?초반|약세|강세|급락|폭락|하락 ?전환|상한가|하한가|신고가|신저가|주가[^…]{0,6}(급등|급락|상승|하락|폭락|폭등|뛰|빠|↑|↓)|\d[\d,]*(만\s*[\d,]*)?원(선)?\s*(…|\.\.\.|올라|돌파|회복|찍|터치|넘|붕괴|반납)|\[(증시키워드|특징주|주가|마감|시황)/;
  // 나쁜 소식(해지·철회·유찰·거부·중단 등): '좋은 재료' 라벨 대상 아님(12-21)
  const NEG = /해지|철회|무산|유찰|거부|중단|좌초|불발|실패|소송|적자\s*(전환|확대|지속)|하향|감소|부진|쇼크/;
  const STRONG_TYPES = /수주|납품|공급\s*계약|공급사|단독 공급|낙찰|선정|채택|퀄\s*테스트|퀄 통과|최종 승인|인수|합병|M&A|기술수출|FDA[^…]{0,6}(승인|허가)|세계 최초|독점/;

  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const core = (t) => String(t || "").replace(/\[[^\]]{1,12}\]|\([^)]{0,8}\)|【[^】]*】/g, " ").replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();
  // 12-19 속도: 같은 제목을 날마다 다시 쪼개지 않게 기억(제목만으로 정해지는 값)
  const GRAMS = new Map();
  const grams = (t) => { const k = String(t || ""); let s = GRAMS.get(k); if (s) return s; const c = core(k); s = new Set(); for (let i = 0; i < c.length - 1; i++) s.add(c.slice(i, i + 2)); if (GRAMS.size > 20000) GRAMS.clear(); GRAMS.set(k, s); return s; };
  const sim = (A, B) => { if (!A.size || !B.size) return 0; if (A.size > B.size) [A, B] = [B, A]; let n = 0; for (const g of A) if (B.has(g)) n++; return n / A.size; }; // 작은 쪽만 돌림(결과 같음, 12-19)
  const SAME_STORY = 0.5;
  // 12-08 최적화: 영문 키워드 정규식을 부를 때마다 새로 만들던 것 → 단어마다 한 번만
  const HAS_RE = new Map();
  const has = (title, w) => {
    let re = HAS_RE.get(w);
    if (re === undefined) { re = /^[A-Za-z0-9&]+$/.test(w) ? new RegExp(`(^|[^A-Za-z])${esc(w)}([^A-Za-z]|$)`) : null; HAS_RE.set(w, re); }
    return re ? re.test(title) : title.includes(w);
  };

  // 계약·투자 금액(억 원 단위로 환산). 달러는 1억달러 ≈ 1,400억 원으로 대충 환산
  function amountOf(title) {
    let best = 0;
    if (!AMOUNT_CTX.test(title)) return 0; // 계약·투자 같은 금액 문맥이 없으면(시가총액·랠리 등) 무시
    const re = /(\d[\d,]*(?:\.\d+)?)\s*(조|억)\s*(\d[\d,]*\s*억)?\s*(원|달러|불|엔)?/g;
    let m;
    while ((m = re.exec(title))) {
      let v = parseFloat(m[1].replace(/,/g, "")) * (m[2] === "조" ? 10000 : 1);
      if (m[3]) v += parseFloat(m[3].replace(/[^\d.]/g, "")) || 0;
      if (m[4] === "달러" || m[4] === "불") v *= 1400;
      if (m[4] === "엔") v *= 9.3;
      best = Math.max(best, v);
    }
    return best;
  }

  // 제목 맨 앞 "회사명, ~" 꼴의 주어 (종목 사전에 없는 회사도 잡으려고). 사람·나라·기관은 뺌
  const NOT_CO = /^(美|中|日|韓|北|英|EU|미국|중국|일본|한국|북한|정부|당국|여야|국회|트럼프|머스크|젠슨|시진핑|김정은|파월|대통령|외교|국방|산업부|금융위|금감원|한은|기재부|증권가|업계|외신|전문가)|(시|군|구|도|부|청|처|위|원|당|대|팀|국|단체|협회|노조|조합)$/;
  function subjectOf(title) {
    const m = String(title).replace(/^\s*(\[[^\]]{1,10}\]\s*)+/, "").match(/^([A-Za-z0-9가-힣&·.\- ]{2,15}?)\s*[,，]\s/);
    if (!m) return null;
    const s = m[1].trim();
    return s.length >= 2 && !NOT_CO.test(s) && !/\s.*\s/.test(s) ? s : null;
  }

  // 제목에서 키워드 뽑기: 종목명 + 빅네임 + 핵심 키워드
  // 12-19 속도: 종목 이름(수천 개)을 기사마다 전부 includes 하던 것 → 이름 앞 두 글자 색인으로 제목에 있을 수 있는 이름만 골라 같은 순서로 검사(결과 같음)
  const NAME_IX = new WeakMap();
  function nameIx(names) {
    let ix = NAME_IX.get(names);
    if (!ix) {
      ix = { by: new Map(), short: [] };
      names.forEach((n, i) => { if (n.length < 2) ix.short.push(i); else { const k = n.slice(0, 2); if (!ix.by.has(k)) ix.by.set(k, []); ix.by.get(k).push(i); } });
      NAME_IX.set(names, ix);
    }
    return ix;
  }
  // 12-20 속도(성능 테스트에서 2위 병목): 빅네임·핵심 키워드는 제목만으로 정해짐 → 제목마다 한 번만 검사해 기억(결과·순서 같음)
  const FIXED = new Map();
  function fixedKeys(title) {
    let a = FIXED.get(title);
    if (a) return a;
    a = [];
    for (const w of BIG) if (has(title, w)) a.push(w);
    for (const w of TERMS) if (has(title, w)) a.push(w);
    if (FIXED.size > 20000) FIXED.clear();
    FIXED.set(title, a);
    return a;
  }
  // 12-20 속도(1위 병목 sim): 지난 기사와 '같은 소식' 비교를 기사×기사 전부 대신, 두 글자 조각 색인으로 겹치는 조각 수만 셈(결과 같음)
  function gramIndex(ctx) {
    const H = ctx.history || [];
    if (ctx._gi && ctx._gi.h === H && ctx._gi.n === H.length) return ctx._gi;
    const by = new Map();
    H.forEach((h, i) => { const G = h.g || (h.g = grams(h.title)); for (const x of G) { let l = by.get(x); if (!l) by.set(x, (l = [])); l.push(i); } });
    return (ctx._gi = { h: H, n: H.length, by });
  }
  function keysOf(title, names) {
    const keys = new Set();
    let rest = title;
    const ix = nameIx(names), cand = new Set(ix.short);
    for (let i = 0; i < title.length - 1; i++) { const l = ix.by.get(title.slice(i, i + 2)); if (l) for (const j of l) cand.add(j); }
    for (const j of [...cand].sort((a, b) => a - b)) { const n = names[j]; if (rest.includes(n)) { keys.add(n); rest = rest.split(n).join(" "); } }
    for (const w of fixedKeys(title)) keys.add(w);
    return keys;
  }

  /* 기사 하나 점수 매기기
   *  n: { title, url, theme, outlets?, exclusive? }
   *  ctx: {
   *    day: "YYYY-MM-DD",
   *    history: [{ day, title, url }]   // 그날 이전 며칠치 당일뉴스(사람 + 자동)
   *    names: ["종목명", ...]            // 종목 이름 사전 (긴 것부터)
   *    interest: { 테마: 배수 }          // 테마 뉴스 관심도 (최근 24시간 ÷ 7일 평균)
   *    moves: { 종목명: 등락률 }         // 이날 주가 반응 (주도주 기록·키움 상위 종목)
   *    labels: { url: {f,c,p,grade,note} } // 사람이 고친 값
   *  }
   */
  function score(n, ctx) {
    const title = String(n.title || "");
    const why = { f: [], c: [], p: [] };
    const market = MARKET.test(title);
    const g = grams(title);
    const names = ctx.names || [];
    const keys = keysOf(title, names);
    const companies = names.filter((x) => keys.has(x));
    const subj = subjectOf(title);
    // 12-21: 제목 주어가 해외 빅네임(마이크론·엔비디아 등)이면 국내 종목으로 치지 않음 — 빅네임 자체 소식(실적·주가)에 라벨이 붙던 원인
    const bigSubj = subj && BIG.some((w) => subj === w || subj.startsWith(w));
    if (subj && !bigSubj && !companies.some((x) => subj.includes(x) || x.includes(subj))) { companies.unshift(subj); keys.add(subj); }

    // 이전 기사 중 같은 소식 / 같은 키워드
    const sameDays = new Set(), keyDays = new Set(), coDays = new Set();
    const specific = [...keys].filter((k) => !TERMS.includes(k) || companies.length === 0);
    const gi = gramIndex(ctx), common = new Map();
    for (const x of g) { const l = gi.by.get(x); if (l) for (const i of l) common.set(i, (common.get(i) || 0) + 1); }
    (ctx.history || []).forEach((h, i) => {
      if (h.url === n.url || h.day >= ctx.day) return;
      const m = Math.min(g.size, h.g.size); // sim(): 겹친 조각 수 ÷ 작은 쪽 조각 수
      if (m && (common.get(i) || 0) / m >= SAME_STORY) { sameDays.add(h.day); return; }
      const hk = h.k || (h.k = keysOf(h.title, names));
      if (specific.some((k) => hk.has(k))) keyDays.add(h.day);
      // 연속성용: 같은 회사(종목·제목 주어)가 전에도 나왔나 — 테마 낱말(로봇·보안 등)만 같은 건 안 셈(2026-12-09 사용자)
      if (companies.some((k) => hk.has(k) || (h.title || "").includes(k))) coDays.add(h.day);
    });

    // 신선함
    let f;
    if (sameDays.size >= 2) { f = 0; why.f.push(`같은 소식 ${sameDays.size}일째`); }
    else if (sameDays.size === 1) { f = 1; why.f.push("전에 나온 소식"); }
    else if (keyDays.size) { f = 2; why.f.push("새 소식 (관련 기사는 전에도 있음)"); }
    else { f = 3; why.f.push("최근 7일 안에 없던 첫 재료"); }
    if (/\[단독\]|단독\]/.test(title) || n.exclusive) { f = Math.max(f, 2); why.f.push("단독"); }
    if (market) f = Math.min(f, 1);

    // 연속성: 앞으로 계속 회자될까 (뒤를 보지 않고 앞을 봄 — '갑자기' 나온 새 재료도 높을 수 있음)
    const big0 = BIG.filter((w) => keys.has(w));
    const material = !market && (companies.length > 0 || big0.length > 0);
    let c = 0;
    if (material && (CHAIN.test(title) || EARN.test(title) || REPORT.test(title))) { c += 1; why.c.push("이어지기 쉬운 재료 유형"); }
    if (material && big0.length && (companies.length || STRONG_TYPES.test(title))) { c += 1; why.c.push(`빅네임 ${big0.slice(0, 2).join("·")}`); }
    // 2026-12-09 사용자 "아무 뉴스에나 신연확 라벨 쓰면 안 됨", "테마가 연속적이라서 연속이냐?" → 테마 뉴스 관심도·테마 낱말 며칠째는 연속성에서 뺌.
    // 연속 = 이 기사의 재료(같은 회사·같은 소식)가 이어질 때만
    if ((n.outlets || 0) >= 8) { c += 1; why.c.push(`같은 날 언론사 ${n.outlets}곳`); }
    const days = new Set([...sameDays, ...coDays]).size;
    if (days >= 2) { c += 1; why.c.push(`같은 회사 소식 ${days}일째 이어짐`); }
    else if (CONTINUE.test(title)) { c += 1; why.c.push("추가·연속 재료"); }
    // 기록 확인: 며칠 뒤 같은 종목·키워드 후속 기사가 실제로 나왔으면
    const laterDays = new Set();
    for (const h of ctx.later || []) {
      if (h.day <= ctx.day) continue;
      const hk = h.k || (h.k = keysOf(h.title, names));
      if (companies.some((k) => hk.has(k)) || (!companies.length && big0.some((k) => hk.has(k)))) laterDays.add(h.day);
    }
    if (laterDays.size) { c += 1; why.c.push(`이후 ${laterDays.size}일 후속 기사`); }
    c = Math.min(c, 3);

    // 확장성
    let p = 0;
    const amt = amountOf(title);
    if (amt >= 10000) { p += 2; why.p.push(`금액 ${fmtAmt(amt)}`); } else if (amt >= 1000) { p += 1; why.p.push(`금액 ${fmtAmt(amt)}`); }
    // 빅네임은 국내 종목과 함께 나오거나 수주·공급 같은 재료일 때만 (빅네임 자체 소식은 제외)
    const big = BIG.filter((w) => keys.has(w));
    if (big.length && (companies.length || STRONG_TYPES.test(title))) { p += 1; why.p.push(`빅네임 ${big.slice(0, 2).join("·")}`); }
    if (STRONG_TYPES.test(title)) { p += 1; why.p.push("수주·공급·인수 재료"); }
    if (EARN.test(title)) { p += 1; why.p.push("실적 서프라이즈"); }
    if (REPORT.test(title)) { p += 1; why.p.push("긍정 레포트"); }
    let react = null;
    for (const name of companies) {
      const r = ctx.moves?.[name];
      if (r != null && (react == null || r > react.rate)) react = { name, rate: r };
    }
    if (react && react.rate >= 15) { p += 2; why.p.push(`이날 ${react.name} ${sign(react.rate)}%`); }
    else if (react && react.rate >= 5) { p += 1; why.p.push(`이날 ${react.name} ${sign(react.rate)}%`); }
    else if (react) why.p.push(`이날 ${react.name} ${sign(react.rate)}% (반응 약함)`);
    if ((n.outlets || 0) >= 20) { p += 1; why.p.push(`언론사 ${n.outlets}곳`); }
    if (market) p = Math.min(p, 1);
    p = Math.min(p, 3);

    // 사람이 고친 값
    const L = ctx.labels?.[n.url] || n.label || null;
    const manual = !!L;
    if (L) { if (L.f != null) f = +L.f; if (L.c != null) c = +L.c; if (L.p != null) p = +L.p; }
    const total = f + c + p;
    let pick = !market && total >= 5;
    if (L?.pick != null) pick = !!L.pick;
    const top = !market && pick !== false && f >= 2 && c >= 2 && p >= 2;
    // 가장 높은 항목 (같으면 확장 > 연속 > 신선)
    const main = p >= c && p >= f ? "p" : c >= f ? "c" : "f";
    // 화면 라벨: 2점 이상인 항목. 단 '신선'은 종목·재료가 있는 기사만 (정치·사건 기사가 '처음 나온 소식'이라고 다 붙지 않게)
    // 라벨은 '진짜 재료'에만(2026-12-09 사용자): 종목(또는 빅네임+수주·공급 같은 강한 재료)이 있고, 재료 낱말이 있고, 기자 추측(수혜·기대·가능성·?)이 아닐 때.
    // 업황 통계·시장 기사·정책·사건 기사엔 안 붙임. 사람이 labels.js 에 적은 값은 그대로
    // 12-21: 주가 반응 꼴(REACT)·나쁜 소식(NEG)도 라벨 없음
    const reactNews = REACT.test(title), bad = NEG.test(title);
    const isMaterial = !market && !reactNews && !bad && (companies.length > 0 || (big0.length > 0 && STRONG_TYPES.test(title))) && MATERIAL.test(title) && !SPEC.test(title);
    const tags = (market || (!isMaterial && !manual)) ? [] : ["f", "c", "p"].filter((k) => (L?.[k] != null ? +L[k] >= 2 : k === "f" ? f >= 2 && (p >= 1 || companies.length > 0) : (k === "c" ? c : p) >= 2));
    return { f, c, p, total, pick, top, main, tags, market, react_news: reactNews, bad, material: isMaterial, manual, note: L?.note || "", why, react, companies };
  }
  const sign = (r) => (r > 0 ? "+" : "") + (+r).toFixed(1);
  const fmtAmt = (v) => v >= 10000 ? `${+(v / 10000).toFixed(1)}조 원` : `${Math.round(v).toLocaleString("ko-KR")}억 원`;

  root.SNP = { score, amountOf, EARN, REPORT, CHAIN, REACT, NEG, SPEC, keysOf, subjectOf, BIG, TERMS, MARKET, NAMES: { f: "신선", c: "연속", p: "확장" }, LONG: { f: "신선함", c: "연속성", p: "확장성" } };
})(typeof window !== "undefined" ? window : globalThis);
