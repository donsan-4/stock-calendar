/* 자동 생성(tools/autolead.mjs) — 손으로 고치지 마세요. 사람 기록은 data/leaders.js (그날이 있으면 그게 우선)
 * 장마감 전 종목 목록(한투, 없으면 키움)에서 거래대금 2,000억↑ + 고가 +15%↑ 종목을 테마별로 묶은 것 */
(function () {
  var A = {
 "2026-12-21": {
  "auto": true,
  "src": "kis",
  "sectors": [
   {
    "name": "5G/통신장비/양자컴",
    "reason": "안랩, 해킹 사고에 보안 투자 기대.. 17%대 '급등' (자동)",
    "stocks": [
     {
      "name": "엔키화이트햇",
      "rate": 2.13,
      "high": 21.55,
      "amount": 7337
     },
     {
      "name": "안랩",
      "rate": 1.54,
      "high": 21.54,
      "amount": 4967
     },
     {
      "name": "드림시큐리티",
      "rate": 6.69,
      "high": 29.94,
      "amount": 2271
     },
     {
      "name": "엑스게이트",
      "rate": 10.94,
      "high": 13.64,
      "amount": 1433
     }
    ]
   },
   {
    "name": "로봇",
    "reason": "현대차 12% 급등⋯내년 CES 앞두고 피지컬 AI 기대↑ (자동)",
    "stocks": [
     {
      "name": "현대차",
      "rate": 15.23,
      "high": 15.23,
      "amount": 6671
     },
     {
      "name": "현대모비스",
      "rate": 8.5,
      "high": 8.86,
      "amount": 3320
     },
     {
      "name": "현대오토에버",
      "rate": 13.69,
      "high": 18.85,
      "amount": 1542
     },
     {
      "name": "기아",
      "rate": 7.17,
      "high": 8.41,
      "amount": 1004
     }
    ]
   }
  ],
  "features": [
   {
    "name": "지씨지놈",
    "rate": 29.96,
    "amount": 842,
    "reason": "지씨지놈"
   },
   {
    "name": "쓰리빌리언",
    "rate": 20.73,
    "amount": 386
   },
   {
    "name": "삼미금속",
    "rate": 19.27,
    "amount": 1310
   },
   {
    "name": "프로티나",
    "rate": 18.51,
    "amount": 1040
   },
   {
    "name": "메타바이오메드",
    "rate": 17.67,
    "amount": 437
   },
   {
    "name": "현대차",
    "rate": 15.23,
    "amount": 6671,
    "reason": "현대차 12% 급등⋯내년 CES 앞두고 피지컬 AI 기대↑"
   },
   {
    "name": "현대오토에버",
    "rate": 13.69,
    "amount": 1542,
    "reason": "현대차 12% 급등⋯내년 CES 앞두고 피지컬 AI 기대↑"
   },
   {
    "name": "피에스케이홀딩스",
    "rate": 13.18,
    "amount": 428
   },
   {
    "name": "신성델타테크",
    "rate": 12.88,
    "amount": 337
   },
   {
    "name": "한화에어로스페이스",
    "rate": 11.48,
    "amount": 1342
   },
   {
    "name": "엑스게이트",
    "rate": 10.94,
    "amount": 1433
   },
   {
    "name": "페스카로",
    "rate": 10.43,
    "amount": 1346
   },
   {
    "name": "우리넷",
    "rate": 10.37,
    "amount": 938
   }
  ]
 }
};
  var L = window.LEADERS || (window.LEADERS = {});
  for (var d in A) if (!L[d]) L[d] = A[d];
})();
