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
      "rate": 27.88,
      "high": 28.97,
      "amount": 2590
     },
     {
      "name": "엔키화이트햇",
      "rate": 5.77,
      "high": 11.53,
      "amount": 5489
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
    "rate": 27.88,
    "amount": 2590,
    "reason": "한컴위드, 양자내성암호 핵심 기술 특허 등록에 22% ↑"
   },
   {
    "name": "하나에어로",
    "rate": 23.01,
    "amount": 1826
   },
   {
    "name": "넥스아이",
    "rate": 14.47,
    "amount": 836
   },
   {
    "name": "삼성에피스홀딩스",
    "rate": 13.46,
    "amount": 927,
    "reason": "삼성에피스홀딩스, 美 바이오시밀러 규제 완화 기대에 14.16% 올..."
   },
   {
    "name": "엠비디",
    "rate": 12.34,
    "amount": 327
   },
   {
    "name": "마크로젠",
    "rate": 11.64,
    "amount": 648,
    "reason": "비대면 진료 6년 만에 제도권 진입…마크로젠 상한가·관련주..."
   },
   {
    "name": "펩트론",
    "rate": 10.82,
    "amount": 361,
    "reason": "펩트론, 비만치료제 기술이전·임상 기대감에 강세 지속...10%대..."
   }
  ]
 }
};
  var L = window.LEADERS || (window.LEADERS = {});
  for (var d in A) if (!L[d]) L[d] = A[d];
})();
