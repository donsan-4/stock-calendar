// KIND 시장경보 주소 시험(임시)
const UA = { "User-Agent": "Mozilla/5.0", "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "Referer": "https://kind.krx.co.kr/" };
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const tries = [
  ["today", "https://kind.krx.co.kr/disclosure/todaydisclosure.do", `method=searchTodayDisclosureSub&currentPageSize=100&pageIndex=1&orderMode=0&orderStat=D&forward=todaydisclosure_sub&chose=S&todayFlag=Y&selDate=${today}`],
  ["warn2", "https://kind.krx.co.kr/investwarn/investattentwarnrisky.do", `method=investattentwarnriskySub&currentPageSize=100&pageIndex=1&orderMode=4&orderStat=D&menuIndex=2&forward=invstwarnisu_sub&marketType=&searchCorpName=&startDate=${today}&endDate=${today}`],
  ["warn1", "https://kind.krx.co.kr/investwarn/investattentwarnrisky.do", `method=investattentwarnriskySub&currentPageSize=100&pageIndex=1&orderMode=4&orderStat=D&menuIndex=1&forward=invstattnisu_sub&marketType=&searchCorpName=&startDate=${today}&endDate=${today}`],
  ["main", "https://kind.krx.co.kr/investwarn/investattentwarnrisky.do?method=investattentwarnriskyMain", null],
  ["overheat", "https://kind.krx.co.kr/investwarn/shorttermoverheat.do?method=shorttermoverheatMain", null],
];
for (const [k, u, body] of tries) {
  try {
    const r = await fetch(u, { method: body ? "POST" : "GET", headers: UA, body, signal: AbortSignal.timeout(20000) });
    const t = await r.text();
    const plain = t.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    console.log("=====", k, r.status, t.length);
    const hits = plain.match(/.{0,80}(투자경고|투자주의|투자위험|단기과열|지정예고).{0,80}/g) || [];
    console.log(hits.slice(0, 12).join("\n"));
    if (k === "main" || k === "overheat") console.log((t.match(/(method=[\w]+|forward[^"'&]{0,40}|menuIndex[^"'&]{0,20}|name="[\w]+")/g) || []).slice(0, 60).join(" "));
    if (k === "today") console.log(plain.slice(0, 1500));
  } catch (e) { console.log("=====", k, "ERR", e.message); }
}
