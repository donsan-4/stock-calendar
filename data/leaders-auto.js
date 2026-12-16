/* 자동 생성(tools/autolead.mjs) — 손으로 고치지 마세요. 사람 기록은 data/leaders.js (그날이 있으면 그게 우선)
 * 장마감 전 종목 목록(한투, 없으면 키움)에서 거래대금 2,000억↑ + 고가 +15%↑ 종목을 테마별로 묶은 것 */
(function () {
  var A = {
 "2026-12-16": {
  "auto": true,
  "src": "kis",
  "sectors": [
   {
    "name": "로봇",
    "reason": "빅웨이브로보틱스, 피지컬 AI·실적 성장 전망 부각에 17%대 급... (자동)",
    "stocks": [
     {
      "name": "빅웨이브로보틱스",
      "rate": 5.33,
      "high": 19,
      "amount": 2550
     },
     {
      "name": "한국피아이엠",
      "rate": 16.26,
      "high": 24.21,
      "amount": 1200
     }
    ]
   }
  ],
  "features": [
   {
    "name": "영광와이케이엠씨",
    "rate": 29.92,
    "amount": 1065
   },
   {
    "name": "KBI동양철관",
    "rate": 27.67,
    "amount": 700,
    "reason": "KBI동양철관, 트럼프 '알래스카 LNG' 재언급 속 강관주 강세에..."
   },
   {
    "name": "유수홀딩스",
    "rate": 20.68,
    "amount": 473,
    "reason": "유수홀딩스, 사흘째 급등세… 장 초반 20%대 강세"
   },
   {
    "name": "화성밸브",
    "rate": 17.91,
    "amount": 416
   },
   {
    "name": "동원파츠",
    "rate": 16.87,
    "amount": 345,
    "reason": "동원파츠, 반도체 대형주 반등 속 소부장 강세에 17%대 급등"
   },
   {
    "name": "한국피아이엠",
    "rate": 16.26,
    "amount": 1200
   },
   {
    "name": "SFA반도체",
    "rate": 15.45,
    "amount": 1286,
    "reason": "SFA반도체, AI·HBM 후공정 수요 확대 기대감에 19%대 급등"
   },
   {
    "name": "웹케시",
    "rate": 15.13,
    "amount": 1074,
    "reason": "웹케시, 지역화폐 예산 확대 기대감 속 전일 상한가 이어 18%대..."
   },
   {
    "name": "텔레칩스",
    "rate": 13.98,
    "amount": 307,
    "reason": "텔레칩스, 자율주행·온디바이스 AI·시스템반도체 동반 강세..."
   },
   {
    "name": "디아이",
    "rate": 11.79,
    "amount": 333,
    "reason": "디아이, AI·HBM 검사장비 수요 확대 기대감에 12%대 급등"
   },
   {
    "name": "세미파이브",
    "rate": 11.15,
    "amount": 803
   }
  ]
 }
};
  var L = window.LEADERS || (window.LEADERS = {});
  for (var d in A) if (!L[d]) L[d] = A[d];
})();
