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
      "rate": 3.01,
      "high": 21.55,
      "amount": 7390
     },
     {
      "name": "안랩",
      "rate": 1.85,
      "high": 21.54,
      "amount": 4999
     },
     {
      "name": "드림시큐리티",
      "rate": 8.22,
      "high": 29.94,
      "amount": 2332
     },
     {
      "name": "엑스게이트",
      "rate": 10.94,
      "high": 13.64,
      "amount": 1435
     }
    ]
   },
   {
    "name": "로봇",
    "reason": "현대차, CES 앞두고 15.23% 급등…'피지컬 AI' 기대에 그룹주 동... (자동)",
    "stocks": [
     {
      "name": "현대차",
      "rate": 15.23,
      "high": 15.78,
      "amount": 6722
     },
     {
      "name": "현대모비스",
      "rate": 8.13,
      "high": 8.86,
      "amount": 3326
     },
     {
      "name": "현대오토에버",
      "rate": 14.29,
      "high": 18.85,
      "amount": 1549
     }
    ]
   }
  ],
  "features": [
   {
    "name": "지씨지놈",
    "rate": 29.96,
    "amount": 843,
    "reason": "지씨지놈"
   },
   {
    "name": "쓰리빌리언",
    "rate": 20.64,
    "amount": 388
   },
   {
    "name": "프로티나",
    "rate": 19.23,
    "amount": 1046
   },
   {
    "name": "삼미금속",
    "rate": 19.15,
    "amount": 1323
   },
   {
    "name": "메타바이오메드",
    "rate": 18.37,
    "amount": 489
   },
   {
    "name": "현대차",
    "rate": 15.23,
    "amount": 6722,
    "reason": "현대차, CES 앞두고 15.23% 급등…'피지컬 AI' 기대에 그룹주 동..."
   },
   {
    "name": "현대오토에버",
    "rate": 14.29,
    "amount": 1549,
    "reason": "현대차 12% 급등⋯내년 CES 앞두고 피지컬 AI 기대↑"
   },
   {
    "name": "피에스케이홀딩스",
    "rate": 13.52,
    "amount": 430
   },
   {
    "name": "신성델타테크",
    "rate": 12.16,
    "amount": 343
   },
   {
    "name": "페스카로",
    "rate": 12.13,
    "amount": 1380
   },
   {
    "name": "한화에어로스페이스",
    "rate": 11.16,
    "amount": 1346
   },
   {
    "name": "엑스게이트",
    "rate": 10.94,
    "amount": 1435
   },
   {
    "name": "우리넷",
    "rate": 10.66,
    "amount": 949
   }
  ]
 }
};
  var L = window.LEADERS || (window.LEADERS = {});
  for (var d in A) if (!L[d]) L[d] = A[d];
})();
