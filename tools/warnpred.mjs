// 내일 투자경고 지정 후보 계산(12-09 사용자 "투경 걸릴만한 애들 종베 못하게끔 텔레방으로", "기사로 판단하면 안되지", "그럼 투경만하자")
// 거래소 시장경보 기준(지정예고 → 10거래일 안에 지정 요건 충족 시 다음 날 투자경고)을 종가로 그대로 계산합니다.
// 확인한 기준(케이워치 정리, 12-09): https://kwatch.kr/blog/investment-warning-stock-conditions
//  지정예고(그날 종가가 최근 15일 종가 중 최고일 때): 3일 전 대비 +100% / 5일 전 대비 +60% / 15일 전 대비 +100%
//                                                   / 5일 +45%·15일 +75%(불건전 요건이 붙을 때)
//  지정(예고 뒤 10거래일 안, 그날 종가가 15일 최고): 3일 +100%·지수 상승률 5배 / 5일 +60%·지수 5배 / 15일 +100%·지수 3배
//                                                   / 5일 +45%·15일 +75%(불건전 요건이 붙을 때)
// 불건전 요건(특정 계좌 관여율)과 투자주의 반복 사유는 공개 자료로 못 봐서, 45%·75% 사유는 '불건전 요건 붙으면'으로 따로 표시.
// 거래소 발표가 아니라 요건을 계산한 참고 자료입니다.

const pct = (a, b) => (b > 0 ? (a / b - 1) * 100 : null);

// S: 종가 배열(과거→오늘). j 날의 15일 최고가 여부
const isTop15 = (S, j) => j >= 1 && S[j] >= Math.max(...S.slice(Math.max(0, j - 14), j + 1));

// j 날 지정예고 사유(없으면 null). strict = 불건전 요건 없는 사유만
export function yegoAt(S, j) {
  if (!isTop15(S, j)) return null;
  const r3 = j >= 3 ? pct(S[j], S[j - 3]) : null, r5 = j >= 5 ? pct(S[j], S[j - 5]) : null, r15 = j >= 15 ? pct(S[j], S[j - 15]) : null;
  if (r3 != null && r3 >= 100) return { why: "초단기", strict: true };
  if (r5 != null && r5 >= 60) return { why: "단기", strict: true };
  if (r15 != null && r15 >= 100) return { why: "중장기", strict: true };
  if (r5 != null && r5 >= 45) return { why: "단기+불건전", strict: false };
  if (r15 != null && r15 >= 75) return { why: "중장기+불건전", strict: false };
  return null;
}

// 지수 조건: 종목 상승률이 같은 기간 지수 상승률의 k배 이상(지수가 내렸으면 늘 충족)
const beatIdx = (r, ir, k) => ir == null || ir <= 0 || r >= ir * k;

// 오늘(S 마지막 날) 투자경고 지정 요건. I = 지수 종가 배열(S와 같은 날짜 순서, 없으면 null)
export function warnToday(S, I) {
  const i = S.length - 1;
  if (!isTop15(S, i)) return null;
  // 예고 상태: 지난 10거래일(i-10 ~ i-1) 중 예고 사유가 생긴 날이 있으면
  let yego = null;
  // 불건전 사유(45%·75%)는 공개 자료로 확인이 안 돼 예고 상태 판단엔 안 씀(12-03 되짚기: 넣으면 큐리언트처럼 하루 일찍 예고로 잡혀 오탐)
  for (let j = Math.max(1, i - 10); j < i; j++) { const y = yegoAt(S, j); if (y?.strict) yego = { ...y, j }; }
  // 오늘 예고 사유가 생기면 오늘 '예고'(지정은 그 뒤) → 지정 후보는 이미 예고 중인 종목만
  if (!yego) return null;
  const ir = (k) => (I && i >= k && I[i - k] ? pct(I[i], I[i - k]) : null);
  const r3 = i >= 3 ? pct(S[i], S[i - 3]) : null, r5 = i >= 5 ? pct(S[i], S[i - 5]) : null, r15 = i >= 15 ? pct(S[i], S[i - 15]) : null;
  const hits = [];
  if (r3 != null && r3 >= 100 && beatIdx(r3, ir(3), 5)) hits.push({ why: `3일 +${Math.round(r3)}%`, strict: true });
  if (r5 != null && r5 >= 60 && beatIdx(r5, ir(5), 5)) hits.push({ why: `5일 +${Math.round(r5)}%`, strict: true });
  if (r15 != null && r15 >= 100 && beatIdx(r15, ir(15), 3)) hits.push({ why: `15일 +${Math.round(r15)}%`, strict: true });
  if (!hits.length) {
    if (r5 != null && r5 >= 45) hits.push({ why: `5일 +${Math.round(r5)}%`, strict: false });
    else if (r15 != null && r15 >= 75) hits.push({ why: `15일 +${Math.round(r15)}%`, strict: false });
  }
  if (!hits.length) return null;
  return { strict: hits[0].strict, why: hits[0].why, yegoDaysAgo: i - yego.j, r3, r5, r15 };
}

// 15:10 미리 거르기: 오늘 상한가(+30%)로 끝나도 요건에 못 닿는 종목은 현재가를 안 받음
export function maybe(C) {
  const S = [...C, C.at(-1) * 1.3];
  return warnToday(S, null) != null;
}
