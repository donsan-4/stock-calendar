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
      "rate": 25.86,
      "high": 28.82,
      "amount": 2499
     }
    ]
   }
  ],
  "features": [
   {
    "name": "AP위성",
    "rate": 29.97,
    "amount": 1417,
    "reason": "AP위성, 우주항공산업 성장 기대감.. 14%대 '급등'"
   },
   {
    "name": "한컴위드",
    "rate": 25.86,
    "amount": 2499,
    "reason": "한컴위드, 양자내성암호 핵심 기술 특허 등록에 22% ↑"
   },
   {
    "name": "하나에어로",
    "rate": 23.58,
    "amount": 1773
   },
   {
    "name": "넥스아이",
    "rate": 16.17,
    "amount": 830
   },
   {
    "name": "삼성에피스홀딩스",
    "rate": 14.16,
    "amount": 921,
    "reason": "삼성에피스홀딩스, 바이오시밀러 사업 부각·공매도 숏커버링..."
   },
   {
    "name": "마크로젠",
    "rate": 14.01,
    "amount": 645,
    "reason": "마크로젠, 비대면 진료 정식 시행 기대감 속 전일 상한가 이어..."
   },
   {
    "name": "엠비디",
    "rate": 12.34,
    "amount": 327
   },
   {
    "name": "펩트론",
    "rate": 10.93,
    "amount": 360,
    "reason": "펩트론, 비만치료제 기술이전·임상 기대감에 강세 지속...10%대..."
   }
  ]
 }
};
  var L = window.LEADERS || (window.LEADERS = {});
  for (var d in A) if (!L[d]) L[d] = A[d];
})();
