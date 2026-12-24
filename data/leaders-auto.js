/* 자동 생성(tools/autolead.mjs) — 손으로 고치지 마세요. 사람 기록은 data/leaders.js (그날이 있으면 그게 우선)
 * 장마감 전 종목 목록(한투, 없으면 키움)에서 거래대금 2,000억↑ + 고가 +15%↑ 종목을 테마별로 묶은 것 */
(function () {
  var A = {
 "2026-12-24": {
  "auto": true,
  "src": "kis",
  "sectors": [
   {
    "name": "정보보안/양자암호",
    "reason": "엔키화이트햇, 정보보안 테마 매수세 유입에 급등...오펜시브... (자동)",
    "stocks": [
     {
      "name": "엔키화이트햇",
      "rate": 4.34,
      "high": 15.41,
      "amount": 7447
     },
     {
      "name": "LG씨엔에스",
      "rate": 7.05,
      "high": 7.97,
      "amount": 2652
     },
     {
      "name": "삼성에스디에스",
      "rate": 5.52,
      "high": 5.69,
      "amount": 2133
     },
     {
      "name": "지니언스",
      "rate": 13.98,
      "high": 19.15,
      "amount": 1884
     }
    ]
   },
   {
    "name": "창투사",
    "reason": "아주IB투자, 국민성장펀드 해외 확대·야놀자 상장 기대감에 ... (자동)",
    "stocks": [
     {
      "name": "아주IB투자",
      "rate": 25.24,
      "high": 28.4,
      "amount": 3152
     }
    ]
   }
  ],
  "features": [
   {
    "name": "아주IB투자",
    "rate": 25.24,
    "amount": 3152,
    "reason": "아주IB투자, 국민성장펀드 해외 확대·야놀자 상장 기대감에 ..."
   },
   {
    "name": "비에이치",
    "rate": 22.76,
    "amount": 1189,
    "reason": "비에이치"
   },
   {
    "name": "지니언스",
    "rate": 13.98,
    "amount": 1884,
    "reason": "엔키화이트햇, 정보보안 테마 매수세 유입에 급등...오펜시브..."
   },
   {
    "name": "그린광학",
    "rate": 13.26,
    "amount": 440
   },
   {
    "name": "미래에셋벤처투자",
    "rate": 12.47,
    "amount": 1898,
    "reason": "미래에셋벤처투자, 스페이스X 호재·국민성장펀드 기대감에 1..."
   },
   {
    "name": "이글루",
    "rate": 12.04,
    "amount": 413,
    "reason": "파수AI, 보안·클라우드 테마 매수세 유입에 강세...데이터 보..."
   },
   {
    "name": "화신정공",
    "rate": 11.25,
    "amount": 1011
   }
  ]
 }
};
  var L = window.LEADERS || (window.LEADERS = {});
  for (var d in A) if (!L[d]) L[d] = A[d];
})();
