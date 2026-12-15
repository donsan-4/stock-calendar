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
      "rate": 7.62,
      "high": 8.87,
      "amount": 1627
     },
     {
      "name": "원익홀딩스",
      "rate": 9.43,
      "high": 11.45,
      "amount": 1300
     },
     {
      "name": "에스피지",
      "rate": 7.02,
      "high": 9.33,
      "amount": 1180
     },
     {
      "name": "인텔리빅스",
      "rate": 18.4,
      "high": 29.01,
      "amount": 961
     }
    ]
   },
   {
    "name": "스테이블코인",
    "reason": "쿠콘, 지역화폐·전자결제 매수세 유입에 강세...비즈니스 데이... (자동)",
    "stocks": [
     {
      "name": "코나아이",
      "rate": 21.58,
      "high": 27.72,
      "amount": 1252
     },
     {
      "name": "쿠콘",
      "rate": 29.96,
      "high": 29.96,
      "amount": 850
     },
     {
      "name": "NHN KCP",
      "rate": 8.19,
      "high": 13.71,
      "amount": 804
     },
     {
      "name": "갤럭시아머니트리",
      "rate": 16.27,
      "high": 21.23,
      "amount": 569
     }
    ]
   }
  ],
  "features": [
   {
    "name": "쿠콘",
    "rate": 29.96,
    "amount": 850,
    "reason": "쿠콘, 지역화폐·전자결제 매수세 유입에 강세...비즈니스 데이..."
   },
   {
    "name": "더즌",
    "rate": 29.91,
    "amount": 424
   },
   {
    "name": "코나아이",
    "rate": 21.58,
    "amount": 1252,
    "reason": "쿠콘, 지역화폐·전자결제 매수세 유입에 강세...비즈니스 데이..."
   },
   {
    "name": "매드업",
    "rate": 19.71,
    "amount": 1666
   },
   {
    "name": "인텔리빅스",
    "rate": 18.4,
    "amount": 961,
    "reason": "인텔리빅스, SKT와 피지컬 AI 순찰로봇 관제 실증 성공에 21%대..."
   },
   {
    "name": "갤럭시아머니트리",
    "rate": 16.27,
    "amount": 569
   },
   {
    "name": "에이엘로봇",
    "rate": 15.69,
    "amount": 948
   },
   {
    "name": "알지노믹스",
    "rate": 15.12,
    "amount": 301
   },
   {
    "name": "폴라리스AI",
    "rate": 13.49,
    "amount": 306,
    "reason": "폴라리스AI, AI 챗봇 테마 매수세 유입에 급등...공공 SI·AI융합..."
   },
   {
    "name": "케이씨텍",
    "rate": 13.21,
    "amount": 353
   },
   {
    "name": "헥토파이낸셜",
    "rate": 12.86,
    "amount": 546
   },
   {
    "name": "카카오페이",
    "rate": 12.15,
    "amount": 500
   },
   {
    "name": "하이젠알앤엠",
    "rate": 11.13,
    "amount": 318
   },
   {
    "name": "엘리스",
    "rate": 10.7,
    "amount": 631,
    "reason": "AI에이전트주, '모두의AI' 공개 앞두고 '급등'"
   },
   {
    "name": "루닛",
    "rate": 10.23,
    "amount": 624
   }
  ]
 }
};
  var L = window.LEADERS || (window.LEADERS = {});
  for (var d in A) if (!L[d]) L[d] = A[d];
})();
