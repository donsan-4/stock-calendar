/* 자동 생성(tools/autolead.mjs) — 손으로 고치지 마세요. 사람 기록은 data/leaders.js (그날이 있으면 그게 우선)
 * 장마감 전 종목 목록(한투, 없으면 키움)에서 거래대금 2,000억↑ + 고가 +15%↑ 종목을 테마별로 묶은 것 */
(function () {
  var A = {
 "2026-12-22": {
  "auto": true,
  "src": "kis",
  "sectors": [
   {
    "name": "정보보안/양자암호",
    "reason": "한컴위드, 양자내성암호 핵심 기술 특허 등록에 22% ↑ (자동)",
    "stocks": [
     {
      "name": "한컴위드",
      "rate": 25.55,
      "high": 28.82,
      "amount": 2509
     }
    ]
   }
  ],
  "features": [
   {
    "name": "AP위성",
    "rate": 29.97,
    "amount": 1418,
    "reason": "AP위성, 우주항공산업 성장 기대감.. 14%대 '급등'"
   },
   {
    "name": "한컴위드",
    "rate": 25.55,
    "amount": 2509,
    "reason": "한컴위드, 양자내성암호 핵심 기술 특허 등록에 22% ↑"
   },
   {
    "name": "하나에어로",
    "rate": 24.15,
    "amount": 1795,
    "reason": "정부 지원·우주 데이터센터 기대에 우주항공株 'AP위성·루미..."
   },
   {
    "name": "넥스아이",
    "rate": 14.85,
    "amount": 831
   },
   {
    "name": "삼성에피스홀딩스",
    "rate": 13.46,
    "amount": 922,
    "reason": "삼성에피스홀딩스, 바이오시밀러 사업 부각·공매도 숏커버링..."
   },
   {
    "name": "엠비디",
    "rate": 12.34,
    "amount": 327
   },
   {
    "name": "마크로젠",
    "rate": 11.64,
    "amount": 646,
    "reason": "비대면 진료 6년 만에 제도권 진입…마크로젠 상한가·관련주..."
   },
   {
    "name": "파수AI",
    "rate": 10.33,
    "amount": 373
   }
  ]
 }
};
  var L = window.LEADERS || (window.LEADERS = {});
  for (var d in A) if (!L[d]) L[d] = A[d];
})();
