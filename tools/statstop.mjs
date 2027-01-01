// 어제 많이 본 칸·많이 누른 곳·종목·테마·이슈 상위(12-29 사용자 "사람들이 뭐뭐 많이 보는지"). 이름은 seen.js, hits.js 가 보내는 것
//   topOf: GoatCounter 목록 → 상위만. topLines: 텔레 문구 줄
const ACT = /(누름|펼침|바꿈|만짐|움직임|넘김|열림|입력|닫음|보임|크게 보기)$/; // seen- 중 '칸을 봤다'가 아니라 손으로 한 것
const ALWAYS = /^seen-(us-)?(tab-|market$|ticker$|quick$|footer$)/;            // 탭 열기, 늘 화면 위에 떠 있는 칸
export function topOf(hits, date) {
  const title = (h) => String(h.title || h.path).replace(/^(칸 노출|누름) · /, "").replace(/ · /g, " ").replace(/·/g, ", ");
  const pick = (re, n, cut) => hits.filter((h) => re.test(h.path) && h.count > 0).sort((a, b) => b.count - a.count).slice(0, n).map((h) => [cut(h), h.count]);
  const name = (p) => pick(new RegExp(`^${p}-`), 5, (h) => h.path.slice(p.length + 1));
  const cards = hits.filter((h) => h.path.startsWith("seen-") && !ALWAYS.test(h.path) && !ACT.test(h.title || ""));
  return { date, seen: cards.filter((h) => h.count > 0).sort((a, b) => b.count - a.count).slice(0, 5).map((h) => [title(h), h.count]),
    hit: pick(/^hit-/, 5, title), stock: pick(/^stock-(?!us-)/, 5, (h) => h.path.slice(6)), us: name("stock-us"), theme: name("theme"), issue: name("issue").slice(0, 3), kw: name("kw") };
}
export function topLines(t, date) {
  if (!t || t.date !== date) return [];
  const cut = (x) => (x.length > 22 ? x.slice(0, 21) + "…" : x);
  const L = [["많이 본 칸", t.seen], ["많이 누른 곳", t.hit], ["많이 누른 종목", t.stock], ["미국 종목", t.us], ["테마", t.theme], ["이슈", t.issue], ["뉴스 키워드", t.kw]].filter(([, a]) => a?.length);
  return L.length ? ["", ...L.map(([k, a]) => `${k}: ${a.map(([x, c]) => `${cut(x)} ${Number(c).toLocaleString("ko-KR")}`).join(", ")}`)] : [];
}
