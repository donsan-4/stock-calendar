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
      "amount": 5034
     }
    ]
   },
   {
    "name": "AI·소프트웨어",
    "reason": "제논 (자동)",
    "stocks": [
     {
      "name": "제논",
      "rate": 29.98,
      "high": 29.98,
      "amount": 2371
     },
     {
      "name": "인터엑스",
      "rate": 9.17,
      "high": 18.98,
      "amount": 1675
     }
    ]
   }
  ],
  "features": [
   {
    "name": "제논",
    "rate": 29.98,
    "amount": 2371,
    "reason": "제논"
   },
   {
    "name": "마크로젠",
    "rate": 27.44,
    "amount": 626,
    "reason": "마크로젠, 美 모더나 암백신 상용화 기대감에 27% 급등"
   },
   {
    "name": "페스카로",
    "rate": 23.33,
    "amount": 901
   },
   {
    "name": "LS에코에너지",
    "rate": 21.78,
    "amount": 1546,
    "reason": "LS에코에너지, 미중 희토류 갈등 다시 부각에 17% 오름세…1월..."
   },
   {
    "name": "현대비앤지스틸",
    "rate": 19.7,
    "amount": 449,
    "reason": "현대비앤지스틸, 미·중 반도체·희토류 갈등 우려 확산에 장..."
   },
   {
    "name": "큐리옥스바이오시스템즈",
    "rate": 18.69,
    "amount": 329,
    "reason": "생명과학도구株, 美 암 조기진단 시장 기대.. '불기둥'"
   },
   {
    "name": "메쥬",
    "rate": 17.07,
    "amount": 366
   },
   {
    "name": "이글루",
    "rate": 15.63,
    "amount": 503
   },
   {
    "name": "KH바텍",
    "rate": 15.12,
    "amount": 1764,
    "reason": "KH바텍, CES 2027 휴머노이드 기대감 속 로봇주 강세에 16%대 급..."
   },
   {
    "name": "안랩",
    "rate": 14.53,
    "amount": 5034
   },
   {
    "name": "프로티나",
    "rate": 13.21,
    "amount": 717
   },
   {
    "name": "나노신소재",
    "rate": 12.9,
    "amount": 316
   },
   {
    "name": "GC메디아이",
    "rate": 12.68,
    "amount": 1005
   }
  ]
 }
};
  var L = window.LEADERS || (window.LEADERS = {});
  for (var d in A) if (!L[d]) L[d] = A[d];
})();
