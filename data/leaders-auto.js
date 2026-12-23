/* 자동 생성(tools/autolead.mjs) — 손으로 고치지 마세요. 사람 기록은 data/leaders.js (그날이 있으면 그게 우선)
 * 장마감 전 종목 목록(한투, 없으면 키움)에서 거래대금 2,000억↑ + 고가 +15%↑ 종목을 테마별로 묶은 것 */
(function () {
  var A = {
 "2026-12-23": {
  "auto": true,
  "src": "kis",
  "sectors": [
   {
    "name": "정보보안/양자암호",
    "reason": "엑스게이트 주가 13% 급락…가비아·부사장 172만주 매도 계획 (자동)",
    "stocks": [
     {
      "name": "엔키화이트햇",
      "rate": 13.23,
      "high": 18.27,
      "amount": 8557
     }
    ]
   },
   {
    "name": "희토류",
    "reason": "엠디에스코리아 (자동)",
    "stocks": [
     {
      "name": "엠디에스코리아",
      "rate": 27.83,
      "high": 130.43,
      "amount": 8400
     }
    ]
   },
   {
    "name": "AI 데이터(신규상장)",
    "reason": "장마감 거래대금 기준 자동 정리",
    "stocks": [
     {
      "name": "다비오",
      "rate": 5.35,
      "high": 18.18,
      "amount": 2428
     }
    ]
   },
   {
    "name": "반도체",
    "reason": "삼성전자·SK하이닉스, 美 반도체주 급락에도 동반 '강세' (자동)",
    "stocks": [
     {
      "name": "인터엑스",
      "rate": 29.91,
      "high": 29.91,
      "amount": 2107
     }
    ]
   }
  ],
  "features": [
   {
    "name": "인터엑스",
    "rate": 29.91,
    "amount": 2107,
    "reason": "인터엑스"
   },
   {
    "name": "LS에코에너지",
    "rate": 29.8,
    "amount": 672,
    "reason": "LS에코에너지, 美 대중 반도체 규제 속 희토류주 동반 급등에..."
   },
   {
    "name": "엠디에스코리아",
    "rate": 27.83,
    "amount": 8400,
    "reason": "엠디에스코리아"
   },
   {
    "name": "삼표시멘트",
    "rate": 25.38,
    "amount": 1363
   },
   {
    "name": "제이에스링크",
    "rate": 24.72,
    "amount": 390,
    "reason": "제이에스링크, 북미 휴머노이드 시장 진출…15%대 급등"
   },
   {
    "name": "오르비텍",
    "rate": 13.29,
    "amount": 438,
    "reason": "오르비텍, 한미 원전 협력·해체 시장 기대감에 하루 만에 급반..."
   },
   {
    "name": "엔키화이트햇",
    "rate": 13.23,
    "amount": 8557
   },
   {
    "name": "라온시큐어",
    "rate": 11.29,
    "amount": 695
   },
   {
    "name": "포스코인터내셔널",
    "rate": 11.07,
    "amount": 585,
    "reason": "포스코인터내셔널"
   },
   {
    "name": "한전기술",
    "rate": 10.24,
    "amount": 487,
    "reason": "한전기술, 원전·풍력 테마 매수세 유입에 급등...원전 전주기..."
   }
  ]
 }
};
  var L = window.LEADERS || (window.LEADERS = {});
  for (var d in A) if (!L[d]) L[d] = A[d];
})();
