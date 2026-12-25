// 과거 종목→테마 표(themes-hist)의 첫 칸 바로잡기 (12-25)
//  [특징주] 제목 낱말만 세다 보니 첫 칸이 그 종목의 테마가 아닌 일이 많음: 한화엔진 'AI 데이터센터용 엔진' → AI, LG화학 '석유화학' → 석유/가스,
//  자화전자 '증권사 호평' → 증권, 대한항공 '유가 급락' → 석유/가스. 레이더는 앞 2칸만 후보로 쓰니 순서가 곧 분류
//  1) 우리 업종 표(SECTOR_MAP)의 테마가 뒤 칸에 이미 있으면 그걸 맨 앞으로
//  2) 두루뭉술한 테마(VAGUE)는 구체적인 테마 뒤로
//  3) '증권·금융'은 진짜 금융주가 아니면 뺌(증권가, 증권사 전망 기사에서 붙은 것)
//  4) 구체적인 테마가 하나도 없고 업종 표에 있으면 업종을 맨 앞에(AI·소프트웨어만 있는 종목은 그대로: NAVER, SK텔레콤)
export const VAGUE = new Set(["AI·소프트웨어", "지주사/밸류업", "증권·금융"]);
const EVENT = new Set([...VAGUE, "석유/가스"]); // 유가 기사로 붙기 쉬운 칸(대한항공, LG화학). 도시가스·정유주는 진짜라 뒤로 보내지는 않고, 업종 표가 있을 때만 업종을 앞에
const FIN = /증권|금융|은행|보험|화재|생명|해상|카드|캐피탈|지주|투자|인베스트|벤처|파트너스|저축/;
const NO_SEC = /^(지주·대형|유통·운송|디스플레이·전자|통신·네트워크)$/; // 테마가 아니라 업종 이름일 뿐인 칸
export function tidy(hist, sectorMap, canon) {
  const sec = new Map();
  for (const [t, names] of Object.entries(sectorMap || {})) if (!NO_SEC.test(t)) for (const n of names) if (!sec.has(n)) sec.set(n, t);
  const out = {};
  for (const [n, v] of Object.entries(hist)) {
    const s = sec.get(n), same = (a, b) => canon(a) === canon(b);
    let a = [].concat(v).filter((t) => t !== "증권·금융" || FIN.test(n) || (s && same(s, t)));
    a = [...a.filter((t) => !VAGUE.has(t)), ...a.filter((t) => VAGUE.has(t))];
    if (s) {
      const hit = a.find((t) => same(t, s));
      if (hit) a = [hit, ...a.filter((t) => t !== hit)];
      else if (!a.length || (EVENT.has(a[0]) && !/정유/.test(s) && a[0] !== "AI·소프트웨어")) a = [s, ...a];
    }
    if (a.length) out[n] = a.length > 1 ? a : a[0];
  }
  return out;
}
