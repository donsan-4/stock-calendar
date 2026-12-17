/* 자동 생성(tools/autolead.mjs) — 손으로 고치지 마세요. 사람 기록은 data/leaders.js (그날이 있으면 그게 우선)
 * 장마감 전 종목 목록(한투, 없으면 키움)에서 거래대금 2,000억↑ + 고가 +15%↑ 종목을 테마별로 묶은 것 */
(function () {
  var A = {
 "2026-12-17": {
  "auto": true,
  "src": "kis",
  "sectors": [
   {
    "name": "보안주(정보)",
    "reason": "안랩·엔키화이트햇 10%대 급반등…보안주, 하루 만에 낙폭 만... (자동)",
    "stocks": [
     {
      "name": "엔키화이트햇",
      "rate": 23.34,
      "high": 29.98,
      "amount": 9834
     },
     {
      "name": "안랩",
      "rate": 25.71,
      "high": 26.33,
      "amount": 3805
     },
     {
      "name": "지니언스",
      "rate": 6.94,
      "high": 15.54,
      "amount": 2039
     },
     {
      "name": "LG씨엔에스",
      "rate": 6.72,
      "high": 7.26,
      "amount": 2956
     }
    ]
   }
  ],
  "features": [
   {
    "name": "윈스테크넷",
    "rate": 26.6,
    "amount": 1586,
    "reason": "윈스테크넷, 앤트로픽 AI 보안 검증 통과·보안주 강세에 22%대..."
   },
   {
    "name": "안랩",
    "rate": 25.71,
    "amount": 3805,
    "reason": "안랩, 해킹 사고에 따른 보안 수요 확대 기대감에 상승세"
   },
   {
    "name": "엔키화이트햇",
    "rate": 23.34,
    "amount": 9834,
    "reason": "안랩·엔키화이트햇 10%대 급반등…보안주, 하루 만에 낙폭 만..."
   },
   {
    "name": "예스티",
    "rate": 19.49,
    "amount": 314,
    "reason": "예스티, 반도체 장비 매수세 유입에 급등...고압 어닐링·가압..."
   },
   {
    "name": "미코",
    "rate": 18.97,
    "amount": 655,
    "reason": "삼성전자·SK하이닉스, 美 반도체주 급등 여파에 2~3%대 강세"
   },
   {
    "name": "래블업",
    "rate": 17.88,
    "amount": 666
   },
   {
    "name": "한국정보통신",
    "rate": 15.62,
    "amount": 1241
   },
   {
    "name": "현대해상",
    "rate": 15.14,
    "amount": 652,
    "reason": "현대해상, 해약환금급준비금 제도 완화 관측 +16%대 상승"
   },
   {
    "name": "테스",
    "rate": 13.22,
    "amount": 366,
    "reason": "테스, 국내 고객사 퀄 완료·미국 반도체 훈풍에 9만8000원선 돌..."
   },
   {
    "name": "라온시큐어",
    "rate": 13.04,
    "amount": 620,
    "reason": "해킹 피해 속출에 보안주 주목…안랩, 21%대 상승"
   },
   {
    "name": "엑시콘",
    "rate": 11.95,
    "amount": 661,
    "reason": "엑시콘, 반도체 테마 매수세 유입에 후속 상승 지속...메모리 ..."
   },
   {
    "name": "하나에어로",
    "rate": 11.36,
    "amount": 858
   },
   {
    "name": "아이씨티케이",
    "rate": 10.99,
    "amount": 457
   },
   {
    "name": "디앤디파마텍",
    "rate": 10.18,
    "amount": 496
   }
  ]
 }
};
  var L = window.LEADERS || (window.LEADERS = {});
  for (var d in A) if (!L[d]) L[d] = A[d];
})();
