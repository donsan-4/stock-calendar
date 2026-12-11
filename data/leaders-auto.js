/* 자동 생성(tools/autolead.mjs) — 손으로 고치지 마세요. 사람 기록은 data/leaders.js (그날이 있으면 그게 우선)
 * 장마감 전 종목 목록(한투, 없으면 키움)에서 거래대금 2,000억↑ + 고가 +15%↑ 종목을 테마별로 묶은 것 */
(function () {
  var A = {
 "2026-12-11": {
  "auto": true,
  "src": "kis",
  "sectors": [
   {
    "name": "로봇",
    "reason": "한국피아이엠, 美 로봇 공급에 상한가 근접 (자동)",
    "stocks": [
     {
      "name": "한국피아이엠",
      "rate": 18.22,
      "high": 29.94,
      "amount": 1321
     },
     {
      "name": "브릴스",
      "rate": 29.49,
      "high": 29.95,
      "amount": 655
     },
     {
      "name": "하이젠알앤엠",
      "rate": 20.55,
      "high": 23.72,
      "amount": 515
     }
    ]
   },
   {
    "name": "자동차/부품",
    "reason": "장마감 거래대금 기준 자동 정리",
    "stocks": [
     {
      "name": "화신정공",
      "rate": 18.59,
      "high": 25.82,
      "amount": 784
     }
    ]
   }
  ],
  "features": [
   {
    "name": "브릴스",
    "rate": 29.49,
    "amount": 655,
    "reason": "브릴스, 로봇 테마 동반 강세에 급등…모듈화 플랫폼 전문기업..."
   },
   {
    "name": "하이젠알앤엠",
    "rate": 20.55,
    "amount": 515,
    "reason": "CES發 로봇주 기대감…하이젠알앤엠 20%↑"
   },
   {
    "name": "화신정공",
    "rate": 18.59,
    "amount": 784
   },
   {
    "name": "솔트룩스",
    "rate": 18.57,
    "amount": 517
   },
   {
    "name": "한국피아이엠",
    "rate": 18.22,
    "amount": 1321,
    "reason": "한국피아이엠, 美 로봇 공급에 상한가 근접"
   },
   {
    "name": "유비벨록스",
    "rate": 13.74,
    "amount": 302,
    "reason": "유비벨록스, 차세대 PQC 보안칩 출시 계획·전장 테마 흐름 속..."
   },
   {
    "name": "NHN KCP",
    "rate": 10.83,
    "amount": 709,
    "reason": "NHN KCP, 연말 소비·NFC 단말기 확대 기대감에 1만5000원 돌파"
   }
  ]
 }
};
  var L = window.LEADERS || (window.LEADERS = {});
  for (var d in A) if (!L[d]) L[d] = A[d];
})();
