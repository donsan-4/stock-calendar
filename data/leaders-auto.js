/* 자동 생성(tools/autolead.mjs) — 손으로 고치지 마세요. 사람 기록은 data/leaders.js (그날이 있으면 그게 우선)
 * 장마감 전 종목 목록(한투, 없으면 키움)에서 거래대금 2,000억↑ + 고가 +15%↑ 종목을 테마별로 묶은 것 */
(function () {
  var A = {
 "2026-12-28": {
  "auto": true,
  "src": "kis",
  "sectors": [
   {
    "name": "정보 보안",
    "reason": "장마감 거래대금 기준 자동 정리",
    "stocks": [
     {
      "name": "안랩",
      "rate": 14.53,
      "high": 15.92,
      "amount": 5031,
      "rank": 1
     }
    ]
   },
   {
    "name": "희토류/광물",
    "reason": "트럼프, 대중 반도체 수출통제법 서명 없이 발효 허용, 中 희토류 보복 우려에 강세",
    "stocks": [
     {
      "name": "LS에코에너지",
      "rate": 21.78,
      "high": 25.11,
      "amount": 4222,
      "rank": 2
     }
    ]
   },
   {
    "name": "신규주",
    "reason": "인터엑스, 새내기주 매수세 유입에 급등…제조 AX 솔루션 기술... (자동)",
    "stocks": [
     {
      "name": "제논",
      "rate": 29.98,
      "high": 29.98,
      "amount": 2365
     },
     {
      "name": "인터엑스",
      "rate": 9.17,
      "high": 18.98,
      "amount": 1600
     },
     {
      "name": "다비오",
      "rate": 9.58,
      "high": 21.32,
      "amount": 1086
     }
    ]
   }
  ],
  "features": [
   {
    "name": "제논",
    "rate": 29.98,
    "amount": 2365
   },
   {
    "name": "마크로젠",
    "rate": 27.44,
    "amount": 613,
    "reason": "마크로젠, 美 모더나 암백신 상용화 기대감에 27% 급등"
   },
   {
    "name": "페스카로",
    "rate": 23.33,
    "amount": 857
   },
   {
    "name": "LS에코에너지",
    "rate": 21.78,
    "amount": 4222,
    "reason": "LS에코에너지, 15%대↑... 희토류 관련주 강세"
   },
   {
    "name": "현대비앤지스틸",
    "rate": 19.7,
    "amount": 434,
    "reason": "현대비앤지스틸, 미·중 반도체·희토류 갈등 우려 확산에 장..."
   },
   {
    "name": "큐리옥스바이오시스템즈",
    "rate": 18.69,
    "amount": 582
   },
   {
    "name": "메쥬",
    "rate": 17.07,
    "amount": 353
   },
   {
    "name": "쓰리빌리언",
    "rate": 15.79,
    "amount": 349,
    "reason": "쓰리빌리언, 의료AI 테마 매수세 유입에 급등…희귀질환 유전..."
   },
   {
    "name": "큐리오시스",
    "rate": 15.67,
    "amount": 382
   },
   {
    "name": "이글루",
    "rate": 15.63,
    "amount": 496
   },
   {
    "name": "KH바텍",
    "rate": 15.12,
    "amount": 1714,
    "reason": "KH바텍, CES 2027 휴머노이드 기대감 속 로봇주 강세에 16%대 급..."
   },
   {
    "name": "안랩",
    "rate": 14.53,
    "amount": 5031
   },
   {
    "name": "프로티나",
    "rate": 13.21,
    "amount": 1192
   },
   {
    "name": "나노신소재",
    "rate": 12.9,
    "amount": 457
   },
   {
    "name": "GC메디아이",
    "rate": 12.68,
    "amount": 983
   }
  ]
 }
};
  var L = window.LEADERS || (window.LEADERS = {});
  for (var d in A) if (!L[d]) L[d] = A[d];
})();
