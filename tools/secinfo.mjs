// 미국 회사 재무와 소개를 SEC(미국 증권거래위원회) 공시에서 직접 뽑음 (12-25 사용자 "유료전환 이후에도 유지 가능한 화면으로")
//  SEC 공시는 무료로 다시 써도 됨: sec.gov/about/webmaster-frequently-asked-questions. 초당 10번 넘지 않게(여기선 천천히)
//  재무: companyfacts → 최근 12개월 순이익, 매출, 자본, 주식 수 / 소개: 사업보고서(10-K, 20-F, 상장 서류)의 사업 설명 앞부분
const UA = process.env.SEC_UA || "us-company-info-reader/1.0";
const DAY = 864e5;
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
let last = 0;
export async function get(url, type = "json") {
  const w = last + 150 - Date.now();
  if (w > 0) await wait(w);
  last = Date.now();
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: type === "json" ? "application/json" : "text/html" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`SEC HTTP ${r.status}`);
  return type === "json" ? r.json() : r.text();
}

// ── 티커 → SEC 회사 번호 ── (cik 를 이미 알면 표를 다시 안 받음)
let cikMap = null;
export async function cikOf(sym, cik) {
  if (cik) return { cik };
  if (!cikMap) {
    const j = await get("https://www.sec.gov/files/company_tickers.json");
    cikMap = new Map(Object.values(j).map((x) => [String(x.ticker).toUpperCase(), { cik: String(x.cik_str).padStart(10, "0"), n: x.title }]));
  }
  return cikMap.get(sym) || cikMap.get(sym.replace(".", "-")) || null;
}

// ── 재무 숫자 ──
const ms = (d) => Date.parse(`${d}T00:00:00Z`), days = (x) => Math.round((ms(x.end) - ms(x.start)) / DAY);
// 같은 기간이 여러 번 나오면 가장 나중에 낸 값(정정 반영)
function uniq(rows) {
  const m = new Map();
  for (const x of rows || []) { const k = `${x.start || ""}|${x.end}`, o = m.get(k); if (!o || String(x.filed) >= String(o.filed)) m.set(k, x); }
  return [...m.values()].sort((a, b) => ms(a.end) - ms(b.end));
}
// 최근 12개월 합: 마지막 1년 치 + 올해 누적 - 작년 같은 기간 누적. 못 맞추면 null
export function ttm(rows) {
  const u = uniq((rows || []).filter((x) => x.start && x.end && Number.isFinite(x.val)));
  const yr = u.filter((x) => days(x) >= 350 && days(x) <= 380).at(-1);
  if (!yr) return null;
  const cur = u.filter((x) => ms(x.end) > ms(yr.end) && Math.abs(ms(x.start) - ms(yr.end) - DAY) <= 7 * DAY && days(x) < 350).at(-1);
  if (!cur) return u.some((x) => ms(x.end) > ms(yr.end) + 7 * DAY) ? null : { v: yr.val, end: yr.end }; // 더 새 분기가 있는데 누적이 없으면 못 셈
  const old = u.filter((x) => Math.abs(ms(x.end) - (ms(cur.end) - 365 * DAY)) <= 10 * DAY && Math.abs(days(x) - days(cur)) <= 10).at(-1);
  return old ? { v: yr.val + cur.val - old.val, end: cur.end } : null;
}
const latest = (rows) => uniq((rows || []).filter((x) => x.end && Number.isFinite(x.val))).at(-1) || null;
const NI = ["NetIncomeLossAvailableToCommonStockholdersBasic", "NetIncomeLoss", "ProfitLoss"];
const REV = ["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "RevenuesNetOfInterestExpense", "RevenueFromContractWithCustomerIncludingAssessedTax", "SalesRevenueNet"];
const FRESH = 220; // 이보다 오래된(일) 분기 값이면 안 씀

// companyfacts → { ni, rev, eq, sh, end } (달러, 주). 미국 회계 기준으로 달러 공시하는 회사만(해외 기업 20-F는 빈 값)
export function fundamentals(j, now = Date.now()) {
  const G = j?.facts?.["us-gaap"] || {}, D = j?.facts?.dei || {};
  const ok = (x) => x && now - ms(x.end) < FRESH * DAY;
  // 10-K, 10-Q만: 20-F 회사는 증권(ADS) 하나가 주식 몇 주인지 달라 주가와 바로 못 견줌
  const us = (rows) => (rows || []).filter((x) => /^10-/.test(x.form || ""));
  const best = (tags, fn) => tags.map((t) => fn(us(G[t]?.units?.USD))).filter(ok);
  // 매출은 태그를 바꿔 온 회사가 많아 가장 새 기간, 같은 기간이면 가장 큰 값(전체 매출)
  const ni = best(NI, ttm)[0] || null;
  const rv = best(REV, ttm).sort((a, b) => ms(b.end) - ms(a.end) || b.v - a.v)[0] || null;
  // 자본: 지배주주 몫. 합친 값만 내는 회사(XPLR 등)는 다른 주주 몫(MinorityInterest)을 뺌
  const all = best(["StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"], latest)[0], mi = best(["MinorityInterest"], latest)[0];
  const eq = best(["StockholdersEquity"], latest)[0] || (all ? { val: all.val - (mi?.end === all.end ? mi.val : 0) } : null);
  const dei = latest(us(D.EntityCommonStockSharesOutstanding?.units?.shares));
  const wtd = uniq(us(G.WeightedAverageNumberOfDilutedSharesOutstanding?.units?.shares).filter((x) => x.start && days(x) < 380)).at(-1) || null;
  // 표지 주식 수가 없으면(클래스가 여럿인 회사) 희석 평균 주식 수
  const sh = ok(dei) && dei.val > 0 ? dei.val : ok(wtd) && wtd.val > 0 ? wtd.val : null;
  return { ni: ni?.v ?? null, rev: rv?.v ?? null, eq: eq?.val ?? null, sh };
}

// 값 → PER, PBR, PSR(적자, 자본 잠식이면 빈칸), 시총(백만 달러)
export function ratios(f, price) {
  if (!f?.sh || !(price > 0)) return null;
  const cap = f.sh * price, r = (x) => (x > 0 ? Math.round((cap / x) * 100) / 100 : null);
  return { pe: r(f.ni), pb: r(f.eq), ps: r(f.rev), mc: Math.round(cap / 1e6) };
}
export async function secFacts(sym, cik) {
  const c = await cikOf(sym, cik);
  return c ? fundamentals(await get(`https://data.sec.gov/api/xbrl/companyfacts/CIK${c.cik}.json`)) : null;
}

// ── 회사 소개 원문 ──
export function plain(html) {
  return String(html || "").replace(/<(script|style|ix:header)[\s\S]*?<\/\1>/gi, " ").replace(/<\/(p|div|tr|h\d|li)>|<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;|&#xa0;/gi, " ").replace(/&amp;/g, "&").replace(/&#8217;|&rsquo;/g, "'").replace(/&#822[01];|&[lr]dquo;/g, '"').replace(/&#?\w+;/g, " ")
    .replace(/[ \t\u00a0]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
}
// 차례에도 같은 제목이 있어, 제목 뒤 글이 가장 긴 곳(다음 항목 전까지)을 고름
export function business(text, form) {
  const f = String(form), pat = /^10-K/.test(f) ? [/(?:^|\n)\s*(?:part i\W+)?item\s*1\s*[.:\-–—]*\s*(?:description of )?business\b[^\n]{0,40}(?=\n)/gi, /\bitem\s*1a\b|\brisk factors\b/i]
    : /^(20-F|40-F)/.test(f) ? [/(?:^|\n)[^\n]{0,12}business overview\b[^\n]{0,30}(?=\n)/gi, /\borganizational structure\b/i] : [/\n(?:our company|overview|company overview)\n/gi, /\nrisk factors\n/i];
  let best = "";
  for (const m of text.matchAll(pat[0])) {
    const rest = text.slice(m.index + m[0].length, m.index + m[0].length + 60000), e = rest.search(pat[1]);
    const t = (e < 0 ? rest : rest.slice(0, e)).trim();
    if (t.length > best.length) best = t;
  }
  if (best.length < 300 || /\bblank check company\b/i.test(best.slice(0, 2500))) return ""; // 합병 전 껍데기 회사(SPAC) 때 낸 보고서는 지금 사업이 아님
  // 앞에 붙는 '앞날에 대한 진술' 안내는 건너뜀
  const ov = best.slice(0, 12000).search(/\n(?:overview|general|our company|company overview|our business)\n/i);
  return best.slice(ov > 0 ? ov : 0).replace(/\s+/g, " ").trim().slice(0, 3000);
}
const FORMS = [/^10-K(405|T)?$/, /^20-F$/, /^40-F$/, /^424B[134]$/, /^S-1(\/A)?$/, /^F-1(\/A)?$/];
export function pickFiling(recent) {
  const F = recent?.form || [];
  for (const re of FORMS) { const i = F.findIndex((x) => re.test(x)); if (i >= 0 && recent.primaryDocument?.[i]) return { form: F[i], acc: recent.accessionNumber[i].replace(/-/g, ""), doc: recent.primaryDocument[i] }; }
  return null;
}
// { n 이름, c 나라(영문), sic 업종(영문), full 소개 원문 } 못 찾으면 null
export async function secProfile(sym, cik) {
  const c = await cikOf(sym, cik);
  if (!c) return null;
  const s = await get(`https://data.sec.gov/submissions/CIK${c.cik}.json`), f = pickFiling(s.filings?.recent);
  if (!f) return null;
  const text = plain(await get(`https://www.sec.gov/Archives/edgar/data/${+c.cik}/${f.acc}/${f.doc}`, "html")), full = business(text, f.form);
  if (!full) return null;
  const a = s.addresses?.business || {}, us = /^[A-Z]{2}$/.test(a.stateOrCountry || "") && a.stateOrCountry === a.stateOrCountryDescription;
  return { n: String(s.name || c.n || sym).slice(0, 60), c: us ? "United States" : a.country || a.stateOrCountryDescription || "", sic: s.sicDescription || "", full, form: f.form, cik: c.cik, ads: /american depositary shares/i.test(text.slice(0, 9000)) }; // ads: 표지에 ADS가 있으면 PER을 안 셈
}
