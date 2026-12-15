/* 자동 생성(tools/autolead.mjs) — 손으로 고치지 마세요. 사람 기록은 data/leaders.js (그날이 있으면 그게 우선)
 * 장마감 전 종목 목록(한투, 없으면 키움)에서 거래대금 2,000억↑ + 고가 +15%↑ 종목을 테마별로 묶은 것 */
(function () {
  var A = {
 "2026-12-15": {
  "auto": true,
  "src": "kis",
  "sectors": [
   {
    "name": "로봇",
    "reason": "인텔리빅스, SKT와 피지컬 AI 순찰로봇 관제 실증 성공에 21%대... (자동)",
    "stocks": [
     {
      "name": "레인보우로보틱스",
      "rate": 8.16,
      "high": 8.87,
      "amount": 1608
     },
     {
      "name": "원익홀딩스",
      "rate": 9.93,
      "high": 11.45,
      "amount": 1262
     },
     {
      "name": "삼현",
      "rate": 5,
      "high": 6.95,
      "amount": 1245
     },
     {
      "name": "에스피지",
      "rate": 7.29,
      "high": 9.33,
      "amount": 1176
     }
    ]
   },
   {
    "name": "스테이블코인",
    "reason": "쿠콘, 지역화폐·전자결제 매수세 유입에 강세...비즈니스 데이... (자동)",
    "stocks": [
     {
      "name": "코나아이",
      "rate": 20.53,
      "high": 27.72,
      "amount": 1242
     },
     {
      "name": "쿠콘",
      "rate": 27.57,
      "high": 29.96,
      "amount": 834
     },
     {
      "name": "갤럭시아머니트리",
      "rate": 16.07,
      "high": 21.23,
      "amount": 564
     },
     {
      "name": "헥토파이낸셜",
      "rate": 10.86,
      "high": 16.85,
      "amount": 535
     }
    ]
   }
  ],
  "features": [
   {
    "name": "더즌",
    "rate": 28.79,
    "amount": 418
   },
   {
    "name": "쿠콘",
    "rate": 27.57,
    "amount": 834,
    "reason": "쿠콘, 지역화폐·전자결제 매수세 유입에 강세...비즈니스 데이..."
   },
   {
    "name": "코나아이",
    "rate": 20.53,
    "amount": 1242,
    "reason": "쿠콘, 지역화폐·전자결제 매수세 유입에 강세...비즈니스 데이..."
   },
   {
    "name": "매드업",
    "rate": 19.87,
    "amount": 1662
   },
   {
    "name": "인텔리빅스",
    "rate": 19.34,
    "amount": 959,
    "reason": "인텔리빅스, SKT와 피지컬 AI 순찰로봇 관제 실증 성공에 21%대..."
   },
   {
    "name": "갤럭시아머니트리",
    "rate": 16.07,
    "amount": 564
   },
   {
    "name": "에이엘로봇",
    "rate": 15.69,
    "amount": 948
   },
   {
    "name": "케이씨텍",
    "rate": 14.42,
    "amount": 350
   },
   {
    "name": "폴라리스AI",
    "rate": 13.49,
    "amount": 306,
    "reason": "폴라리스AI, AI 챗봇 테마 매수세 유입에 급등...공공 SI·AI융합..."
   },
   {
    "name": "하이젠알앤엠",
    "rate": 11.65,
    "amount": 317
   },
   {
    "name": "카카오페이",
    "rate": 11.49,
    "amount": 359
   },
   {
    "name": "엘리스",
    "rate": 10.91,
    "amount": 628,
    "reason": "AI에이전트주, '모두의AI' 공개 앞두고 '급등'"
   },
   {
    "name": "헥토파이낸셜",
    "rate": 10.86,
    "amount": 535
   },
   {
    "name": "루닛",
    "rate": 10.47,
    "amount": 621
   }
  ]
 }
};
  var L = window.LEADERS || (window.LEADERS = {});
  for (var d in A) if (!L[d]) L[d] = A[d];
})();
