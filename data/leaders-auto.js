/* 자동 생성(tools/autolead.mjs) — 손으로 고치지 마세요. 사람 기록은 data/leaders.js (그날이 있으면 그게 우선)
 * 장마감 전 종목 목록(한투, 없으면 키움)에서 거래대금 2,000억↑ + 고가 +15%↑ 종목을 테마별로 묶은 것 */
(function () {
  var A = {
 "2026-12-15": {
  "auto": true,
  "src": "kis",
  "sectors": [
   {
    "name": "정보보안/양자암호",
    "reason": "'AI발 보안 공포'에 보안주 무더기 상한가…엔키화이트햇 2연... (자동)",
    "stocks": [
     {
      "name": "엔키화이트햇",
      "rate": 1.37,
      "high": 22.25,
      "amount": 8185
     }
    ]
   }
  ],
  "features": [
   {
    "name": "쿠콘",
    "rate": 29.96,
    "amount": 809,
    "reason": "쿠콘, 지역화폐·전자결제 매수세 유입에 강세...비즈니스 데이..."
   },
   {
    "name": "더즌",
    "rate": 29.91,
    "amount": 398
   },
   {
    "name": "코나아이",
    "rate": 21.75,
    "amount": 1217,
    "reason": "쿠콘, 지역화폐·전자결제 매수세 유입에 강세...비즈니스 데이..."
   },
   {
    "name": "인텔리빅스",
    "rate": 20.85,
    "amount": 952,
    "reason": "인텔리빅스, SKT와 피지컬 AI 순찰로봇 관제 실증 성공에 21%대..."
   },
   {
    "name": "매드업",
    "rate": 20.19,
    "amount": 1653
   },
   {
    "name": "갤럭시아머니트리",
    "rate": 17.46,
    "amount": 555
   },
   {
    "name": "에이엘로봇",
    "rate": 15.69,
    "amount": 947
   },
   {
    "name": "폴라리스AI",
    "rate": 13.92,
    "amount": 304,
    "reason": "폴라리스AI, AI 챗봇 테마 매수세 유입에 급등...공공 SI·AI융합..."
   },
   {
    "name": "케이씨텍",
    "rate": 12.7,
    "amount": 345
   },
   {
    "name": "헥토파이낸셜",
    "rate": 12.42,
    "amount": 520
   },
   {
    "name": "하이젠알앤엠",
    "rate": 11.3,
    "amount": 311
   },
   {
    "name": "엘리스",
    "rate": 10.3,
    "amount": 617,
    "reason": "AI에이전트주, '모두의AI' 공개 앞두고 '급등'"
   },
   {
    "name": "루닛",
    "rate": 10.23,
    "amount": 614
   }
  ]
 }
};
  var L = window.LEADERS || (window.LEADERS = {});
  for (var d in A) if (!L[d]) L[d] = A[d];
})();
