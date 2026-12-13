// 종목 → 테마 정하기 (autolead.mjs·themelog.mjs 공용, 12-13 autolead에서 떼어냄)
//  순서: 사람 정정(themes-auto fix·SECTOR_FIX) > 그날 [특징주] 뉴스 테마(radar-news) > 최근 30일 장마감 기록 > 과거 테마 표 > 뉴스 자동 > 업종 표 > 이름 단서
//  W = data/leaders.js·sectormap.js·themes-hist.js 를 돌린 window, AUTO = movers-data themes-auto.json, today = 'YYYY-MM-DD'
const THEME_SAME = [/양자|보안/, /초전도/, /로봇/, /2차전지|이차전지/, /원전|원자력|SMR/i, /핵융합/];
const NAME_THEME = [[/전선/, "전선/전력설비"], [/광통신/, "광통신"], [/로봇|로보틱스/, "로봇"], [/시큐|보안|양자/, "보안"], [/반도체/, "반도체"],
  [/바이오|제약|헬스케어|파마/, "바이오"], [/증권|금융지주|은행|캐피탈/, "증권·금융"], [/엔터|미디어/, "엔터·미디어"], [/게임/, "인터넷·게임"],
  [/에어로스페이스|항공우주|위성/, "우주항공"], [/화장품|코스메|뷰티|콜마/, "화장품·소비재"], [/건설/, "건설"], [/조선/, "조선"]];
export const NEWS_NEG = /공격|피해|유출|침해|털고|악재|우려/;
const first = (v) => (Array.isArray(v) ? v[0] : v) || null;

export function makeThemeOf(W, AUTO, today) {
  const LEADERS = W.LEADERS || {}, FIX = W.SECTOR_FIX || {}, HIST = W.THEME_HIST || {};
  const secMap = new Map();
  for (const [sec, names] of Object.entries(W.SECTOR_MAP || {})) for (const n of names) if (!secMap.has(n)) secMap.set(n, sec);
  const recent = new Map(); // 최근 30일 장마감 기록(오래된 날 → 최근 날 순으로 덮어씀)
  const since = new Date(Date.parse(today) - 30 * 864e5).toISOString().slice(0, 10);
  for (const d of Object.keys(LEADERS).sort()) if (d >= since) for (const t of [...(LEADERS[d].themes || []), ...(LEADERS[d].sectors || [])]) for (const s of t.stocks || []) if (s?.name) recent.set(s.name, t.name);
  // 앱(app.js flowTheme)과 같은 묶음: 이름이 갈리는 같은 테마는 가장 최근 장마감 기록 이름으로
  const canon = new Map();
  for (const d of Object.keys(LEADERS).sort()) for (const t of [...(LEADERS[d].themes || []), ...(LEADERS[d].sectors || [])]) { const i = THEME_SAME.findIndex((re) => re.test(t.name || "")); if (i >= 0) canon.set(i, t.name.replace(/\s*(관련주|테마|관련)$/, "").trim()); }
  // src: 어디서 정했는지(테마 일지에 같이 남김)
  function themeWhy(nm, news = {}) {
    const b = nm.replace(/\d?우[B-C]?$/, "");
    const nx = news[nm];
    const nt = nx?.th && /특징주/.test(nx.title || "") && !NEWS_NEG.test(nx.title) ? nx.th : null;
    const tries = [["fix", AUTO[nm]?.fix && AUTO[nm].th], ["fix", FIX[nm] || FIX[b]], ["news", nt], ["recent", recent.get(nm) || recent.get(b)], ["hist", first(HIST[nm]) || first(HIST[b])],
      ["auto", AUTO[nm]?.th], ["sector", secMap.get(nm) || secMap.get(b)], ["name", (NAME_THEME.find(([re]) => re.test(nm)) || [])[1]]];
    const hit = tries.find(([, v]) => v);
    if (!hit) return null;
    let t = hit[1].replace(/\s*(관련주|테마|관련)$/, "").trim();
    const i = THEME_SAME.findIndex((re) => re.test(t));
    if (i >= 0 && canon.has(i)) t = canon.get(i);
    return { th: t, src: hit[0] };
  }
  const themeOf = (nm, news) => themeWhy(nm, news)?.th || null;
  return { themeOf, themeWhy };
}
