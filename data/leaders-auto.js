/* 자동 생성(tools/autolead.mjs) — 손으로 고치지 마세요. 사람 기록은 data/leaders.js (그날이 있으면 그게 우선)
 * 장마감 전 종목 목록(한투, 없으면 키움)에서 거래대금 2,000억↑ + 고가 +15%↑ 종목을 테마별로 묶은 것 */
(function () {
  var A = {
 "2026-12-18": {
  "auto": true,
  "src": "kis",
  "sectors": [
   {
    "name": "정보보안/양자암호",
    "reason": "윈스테크넷, 국내 1위 IPS 기술력 부각…보안주 매수세 유입에... (자동)",
    "stocks": [
     {
      "name": "안랩",
      "rate": 5.52,
      "high": 9.58,
      "amount": 3280
     },
     {
      "name": "윈스테크넷",
      "rate": 6.12,
      "high": 16.24,
      "amount": 1408
     },
     {
      "name": "다우데이타",
      "rate": 29.85,
      "high": 29.85,
      "amount": 731
     },
     {
      "name": "한컴위드",
      "rate": 7.36,
      "high": 10.28,
      "amount": 614
     }
    ]
   },
   {
    "name": "자사주 매입",
    "reason": "현대모비스, 1.6조 매수청구 물량 소각 기대에 7% 급등 (자동)",
    "stocks": [
     {
      "name": "현대모비스",
      "rate": 5.64,
      "high": 8.21,
      "amount": 3165
     }
    ]
   }
  ],
  "features": [
   {
    "name": "페스카로",
    "rate": 29.93,
    "amount": 466,
    "reason": "페스카로, 완성차 사이버보안 프로젝트 논의·보안주 강세에 ..."
   },
   {
    "name": "다우데이타",
    "rate": 29.85,
    "amount": 731,
    "reason": "다우데이타, 양자보안 사업 협력 보도에 상한가"
   },
   {
    "name": "우리넷",
    "rate": 22.18,
    "amount": 950,
    "reason": "우리넷, 증권가 양자암호통신 수혜 전망·테마 강세에 13%대 급..."
   },
   {
    "name": "삼미금속",
    "rate": 17.38,
    "amount": 581,
    "reason": "삼미금속, 원전 테마 수급 집중에 강세…발전설비 단조품 생산..."
   },
   {
    "name": "넥스아이",
    "rate": 16.74,
    "amount": 726,
    "reason": "넥스아이, 면역항암제 테마 강세·국가신약개발 우수과제 부각..."
   },
   {
    "name": "한국첨단소재",
    "rate": 16.03,
    "amount": 464
   },
   {
    "name": "지투지바이오",
    "rate": 14.99,
    "amount": 427,
    "reason": "지투지바이오, 1326억원 규모 치매치료제 유럽 기술수출에 11%..."
   },
   {
    "name": "에이엘로봇",
    "rate": 13.38,
    "amount": 932
   }
  ]
 }
};
  var L = window.LEADERS || (window.LEADERS = {});
  for (var d in A) if (!L[d]) L[d] = A[d];
})();
