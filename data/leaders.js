/* ============================================================
 * 일별 주도섹터 · 주도주 데이터
 * ------------------------------------------------------------
 * 새 날짜 추가 방법: LEADERS 맨 위에 하루치 블록을 복사해서 붙여넣고 수정
 *
 *  "YYYY-MM-DD": {
 *    sectors: [                      ← 내가 고른 주도섹터 (캘린더에 표시)
 *      { name: "로봇", reason: "상승 이유",
 *        stocks: [ { name: "삼현", rate: 13.72, amount: 4253 } ] }
 *    ],
 *    comment: "스레드에 쓴 코멘트",   ← 중간에 "---" 한 줄을 넣으면 그 아래는 '더 보기'로 접힘
 *    themes:   [ { name, reason, stocks: [ { name, rate } ] } ],  ← 오늘의 핫한 특징테마
 *    features: [ { name, rate, amount, reason } ],               ← 오늘의 특징주
 *    highs:    [ { name, rate, amount, reason, ath } ],          ← 오늘의 신고가 (ath: true = 사상최고)
 *  },
 *
 * rate = 등락률(%), amount = 거래대금(억). 모르면 빼도 됩니다.
 * sectors 종목에 rank: 1 처럼 넣으면 주도1·주도2 순서를 직접 정함(없으면 거래대금 순).
 * stocks에 lead: true 를 넣으면 특징테마 표에서 주도주로 강조됩니다.
 * ============================================================ */

window.LEADERS = {
  "2026-12-04": {
    sectors: [
      {
        name: "양자암호/보안",
        reason: "美 NSA·백악관 'AI 암호해독' 경고, 양자내성암호 체계 전환 촉구 성명에 이틀째 보안주로 돈 집중 (반도체·로봇 급락장 속 홀로 강세)",
        stocks: [
          { name: "엑스게이트", rate: 22.63, amount: 5547, rank: 1 },
        ],
      },
      {
        name: "초전도체",
        reason: "벡트로보틱스, 美 초전도체 기업 출신 영입 소식에 상승",
        stocks: [
          { name: "신성델타테크", rate: 29.97, amount: 1330, rank: 2 },
        ],
      },
    ],

    themes: [
      {
        name: "양자암호/보안",
        reason: "美 NSA, '양자내성암호'체계로 전환 촉구 성명 발표 속 관련주 급등",
        stocks: [
          { name: "라닉스", rate: 29.99 },
          { name: "파인텍", rate: 29.98 },
          { name: "한국정보인증", rate: 29.94 },
          { name: "엑스게이트", rate: 22.63, lead: true },
          { name: "한컴위드", rate: 22.03 },
        ],
      },
      {
        name: "초전도체",
        reason: "벡트로보틱스, 美 초전도체 기업 출신 영입소식에 상승",
        stocks: [
          { name: "신성델타테크", rate: 29.97, lead: true },
          { name: "파워로직스", rate: 29.93 },
          { name: "그린리소스", rate: 17.92 },
          { name: "신성에스티", rate: 10.48 },
          { name: "서남", rate: 7.27 },
        ],
      },
      {
        name: "일부 핵융합",
        reason: "AI 전력난에 핵융합 株 주목받으며 일부 상승",
        stocks: [
          { name: "비츠로시스", rate: 29.93 },
          { name: "고려제강", rate: 13.01 },
          { name: "서남", rate: 7.27 },
          { name: "모비스", rate: 3.05 },
          { name: "비츠로넥스텍", rate: 0.75 },
        ],
      },
      {
        name: "반도체 관련주",
        reason: "오픈 AI, 연환산 매출 내부 전망치 미달 소식 등에 하락",
        stocks: [
          { name: "ISC", rate: -13.05 },
          { name: "코리아써키트", rate: -12.80 },
          { name: "태성", rate: -12.63 },
          { name: "삼성전기", rate: -8.96 },
          { name: "SK하이닉스", rate: -6.28 },
        ],
      },
      {
        name: "로봇 관련주",
        reason: "시장 하락과 함께 최근 급등에 따른 차익 실현 매물 출회되며 하락",
        stocks: [
          { name: "레인보우로보틱스", rate: -14.09 },
          { name: "빅웨이브로보틱스", rate: -14.09 },
          { name: "디케이티", rate: -13.89 },
          { name: "삼현", rate: -12.98 },
          { name: "로보티즈", rate: -11.94 },
        ],
      },
      {
        name: "우주항공",
        reason: "테슬라 주총서 테슬라-스페이스X 합병 관련 구체적 설명 미언급 소식",
        stocks: [
          { name: "스피어", rate: -17.62 },
          { name: "이노스페이스", rate: -14.50 },
          { name: "쎄트렉아이", rate: -10.89 },
          { name: "알멕", rate: -10.14 },
          { name: "미래에셋벤처투자", rate: -9.75 },
        ],
      },
    ],

    features: [
      { name: "한국정보인증", rate: 29.94, amount: 758, reason: "EU 양자내성암호 의무화 추진(11/30) 소식 등에 관련주 상한가" },
      { name: "엑스게이트", rate: 22.63, amount: 5547, reason: "EU 양자내성암호 의무화 추진(11/30) 소식 등에 관련주 강세" },
      { name: "한컴위드", rate: 22.03, amount: 1133, reason: "EU 양자내성암호 의무화 추진(11/30) 소식 등에 관련주 강세" },
      { name: "파수AI", rate: 18.43, amount: 516, reason: "EU 양자내성암호 의무화 추진(11/30) 소식 등에 관련주 강세" },
      { name: "지니언스", rate: 9.79, amount: 3195, reason: "EU 양자내성암호 의무화 추진(11/30) 소식 등에 관련주 강세" },
      { name: "동양고속", rate: 9.53, amount: 1029, reason: "서울 고속터미널 재개발 수혜 기대감 등에 관련주 강세" },
      { name: "하나에어로", rate: 7.56, amount: 2368, reason: "젠슨 황 우주 데이터센터 언급 속 관련주 강세" },
      { name: "한빛레이저", rate: 5.06, amount: 579, reason: "美반도체 지수 상승 및 증안펀드 기대감 등에 관련주 강세" },
      { name: "브이엠", rate: 4.98, amount: 1714, reason: "美반도체 지수 상승 및 증안펀드 기대감 등에 관련주 강세" },
      { name: "드림시큐리티", rate: 4.05, amount: 1845, reason: "EU 양자내성암호 의무화 추진(11/30) 소식 등에 관련주 강세" },
    ],

    highs: [
      { name: "한국정보인증", rate: 29.94, amount: 758, reason: "EU 양자내성암호 의무화 추진(11/30) 소식 등에 관련주 상한가" },
      { name: "엑스게이트", rate: 22.63, amount: 5547, reason: "EU 양자내성암호 의무화 추진(11/30) 소식 등에 관련주 강세" },
      { name: "파수AI", rate: 18.43, amount: 516, reason: "EU 양자내성암호 의무화 추진(11/30) 소식 등에 관련주 강세" },
      { name: "지니언스", rate: 9.79, amount: 3195, reason: "EU 양자내성암호 의무화 추진(11/30) 소식 등에 관련주 강세" },
    ],
  },

  "2026-12-03": {
    sectors: [
      {
        name: "양자암호/보안",
        reason: "엑스게이트, 앤트로픽 클로드 AI로 신규 보안 취약점 발굴 → 상한가 기점으로 보안주 확산 (EU 양자내성암호 의무화 추진, 美 NSA 전환 촉구)",
        stocks: [
          { name: "엑스게이트", rate: 29.90, amount: 3312, rank: 1 },
        ],
      },
      {
        name: "전선/전력설비",
        reason: "美 BAAJA 통과에 따른 불확실성 완화, 美 전력망 투자 확대 기대감에 전력기기·전선 대형주 동반 강세",
        stocks: [
          { name: "대한전선", rate: 17.28, amount: 3831, rank: 2 },
        ],
      },
    ],
    comment:
      "이번주 초부터 가파르게 오르던 시장이라\n많은 분들이 오늘은 조정을 예상했었죠?\n\n근데 반전으로 엄청난 상승이 나왔네요\n\n오전에 외인이 1000억정도 매수로 홀딩한 상태로\n기관만 3000~4000억대 매수가 들어왔었는데\n이후에 나스닥 선물이 말아올리면서\n---\n외인 매수세가 슬금슬금 오르더니\n결국 1조1300억으로 마감,\n기관은 8000억으로 마감했네요\n\n역시 이 악랄한 메이저들은\n우리 개미들이랑 버스 동승하는\n꼴을 못보는 것 같습니다\n\n최근에 힘드셨던 분들은\n그나마 한시름 놓으셨겠고\n\n올라도 급히 올라서 불안한 분들도\n계실 것 같습니다\n\n대금 기준으로 보면\n오전에 1500억+15% 상승했던 종목이\n대한전선, HD현대일렉, 엑스게이트 3종목이였고\n\n엑스게이트 상한가를 기점으로\n오후장에 양자암호/보안 테마에\n돈이 훅 들어왔네요\n\n오늘 주도주는 제 기준엔\n대한전선, 엑스게이트입니다\n\n한 가지 긍정적인 현상은\n종가 기준 거래대금 3000억 이상\n종목들이 꽤 많았네요\n\n대금 동반한 강하게 상승하는 종목들이 많아야\n눌림매매도, 종가베팅도, 돌파매매도 잘 먹힙니다\n\n앞으로도 대금이 많이 터져서\n매매하기 좋은 장이 되길 바래봅니다",

    themes: [
      {
        name: "양자암호/보안",
        reason: "李 대통령 '사이버 보안 장성 구축' 발언, 美 NSA 양자내성암호 전환 촉구",
        stocks: [
          { name: "엑스게이트", rate: 29.90, lead: true },
          { name: "케이씨에스", rate: 29.96 },
          { name: "우리넷", rate: 29.93 },
          { name: "케이사인", rate: 29.92 },
          { name: "아이씨티케이", rate: 29.96 },
        ],
      },
      {
        name: "전선/전력설비",
        reason: "美 BAAJA 통과에 따른 불확실성 완화 및 샌디스크 \"낸드수요 견조\" 언급",
        stocks: [
          { name: "HD현대일렉트릭", rate: 20.08 },
          { name: "대한전선", rate: 17.28, lead: true },
          { name: "효성중공업", rate: 13.61 },
          { name: "LS ELECTRIC", rate: 13.38 },
          { name: "티엠씨", rate: 10.43 },
        ],
      },
      {
        name: "지역화폐/핀테크",
        reason: "내년 지역화폐 예산 확대 소식 등에 상승",
        stocks: [
          { name: "코나아이", rate: 29.91 },
          { name: "아이티센피엔에스", rate: 29.81 },
          { name: "아톤", rate: 23.04 },
          { name: "쿠콘", rate: 19.76 },
          { name: "유라클", rate: 13.17 },
        ],
      },
      {
        name: "원전주",
        reason: "美 AI 데이터센터 수요 여전한 속 자체발전 가능한 SMR 유망 소식",
        stocks: [
          { name: "오르비텍", rate: 29.94 },
          { name: "지투파워", rate: 17.10 },
          { name: "한전기술", rate: 15.56 },
          { name: "태광", rate: 13.55 },
          { name: "두산에너빌리티", rate: 12.32 },
        ],
      },
      {
        name: "우주항공",
        reason: "젠슨 황, 우주 데이터센터 구상 재차 언급 속 관련 사업 기대감 확대",
        stocks: [
          { name: "알멕", rate: 17.86 },
          { name: "인텔리안테크", rate: 17.84 },
          { name: "하나에어로", rate: 16.94 },
          { name: "미래에셋벤처투자", rate: 12.06 },
          { name: "루미르", rate: 11.37 },
        ],
      },
      {
        name: "방산주",
        reason: "국방예산 통과 목적 美 국방장관 교체 검토 및 내년 국방예산 70조원 돌파",
        stocks: [
          { name: "대성하이텍", rate: 17.18 },
          { name: "현대로템", rate: 10.54 },
          { name: "한화시스템", rate: 9.97 },
          { name: "한화", rate: 9.74 },
          { name: "한화에어로스페이스", rate: 8.06 },
        ],
      },
    ],

    features: [
      { name: "에이엘로봇", rate: 29.99, amount: 902, reason: "글로벌 車부품사와 휴머노이드 관절 공동개발 소식 등에 상한가" },
      { name: "아이씨티케이", rate: 29.96, amount: 2418, reason: "EU 양자내성암호 의무화 추진(11/30) 소식 등에 관련주 상한가" },
      { name: "엑스게이트", rate: 29.90, amount: 3312, reason: "앤트로픽 클로드 AI 활용해 신규 보안 취약점 발굴 소식에 상한가" },
      { name: "드림시큐리티", rate: 24.91, amount: 1650, reason: "EU 양자내성암호 의무화 추진(11/30) 소식 등에 관련주 강세" },
      { name: "아톤", rate: 23.04, amount: 953, reason: "EU 양자내성암호 의무화 추진(11/30) 소식 등에 관련주 강세" },
      { name: "LG씨엔에스", rate: 20.58, amount: 3292, reason: "기업들의 AX 전환 본격화에 따른 대형 IT 프로젝트 수주 증가 전망 등에 강세" },
      { name: "HD현대일렉트릭", rate: 20.08, amount: 4255, reason: "美 전력망 투자 확대 기대감 등에 관련주 강세" },
      { name: "엘리스", rate: 18.10, amount: 1033, reason: "모듈형 AI PMDC 기술력 부각 등에 강세" },
      { name: "대한전선", rate: 17.28, amount: 3831, reason: "美 전력망 투자 확대 기대감 등에 관련주 강세" },
      { name: "하나에어로", rate: 16.94, amount: 1490, reason: "젠슨 황 우주 데이터센터 언급 속 관련주 강세" },
      { name: "효성중공업", rate: 13.61, amount: 4518, reason: "美 전력망 투자 확대 기대감 등에 관련주 강세" },
      { name: "LS ELECTRIC", rate: 13.38, amount: 4533, reason: "美 전력망 투자 확대 기대감 등에 관련주 강세" },
      { name: "고영", rate: 13.14, amount: 825, reason: "스타링크 공급망서 추가 수주 소식 등에 강세" },
      { name: "두산에너빌리티", rate: 12.32, amount: 4534, reason: "원전 해체 시장 개화 기대감 등에 관련주 강세" },
      { name: "두산퓨얼셀", rate: 12.07, amount: 754, reason: "안산그린솔루션과 310억원 규모 연료전지 시스템 공급 계약 소식 등에 강세" },
    ],

    highs: [
      { name: "지니언스", rate: 5.65, amount: 1465, reason: "EU 양자내성암호 의무화 추진(11/30) 소식 등에 관련주 강세" },
    ],
  },

  "2026-12-02": {
    sectors: [
      {
        name: "전선/전력설비",
        reason: "美 에너지 인프라 인허가 개혁법안(BAAJA) 하원 통과, 전선·전력기기 일제히 강세",
        stocks: [
          { name: "대원전선", rate: 29.95, amount: 2988 },
          { name: "산일전기", rate: 9.48, amount: 2096 },
        ],
      },
    ],
    comment:
      "오늘 국장 주도테마는 전력/전선\n주도주는 단연 대원전선이였습니다\n\n그 외에 대금 터진 애들은 좀 있으나\n아직은 2000억 짜리들도 몇 안되는\n유동성 말라있는 장입니다\n(상승장엔 5000억짜리 수두룩합니다)\n\n대금을 기준으로 본인만의\n상승, 하락, 횡보장 기준이 있어야합니다",

    themes: [
      {
        name: "전선/전력설비",
        reason: "美 BAAJA 법안 하원 통과 소식에 상승",
        stocks: [
          { name: "KBI메탈", rate: 29.85 },
          { name: "선도전기", rate: 30.00 },
          { name: "대원전선", rate: 29.95, lead: true },
          { name: "세명전기", rate: 13.96 },
          { name: "산일전기", rate: 9.48 },
        ],
      },
      {
        name: "핵융합/초전도체",
        reason: "엔비디아 '핵융합 가속 혁명' 청사진 공개 소식에 상승",
        stocks: [
          { name: "모비스", rate: 29.90 },
          { name: "비츠로테크", rate: 26.32 },
          { name: "서남", rate: 24.93 },
          { name: "고려제강", rate: 16.09 },
          { name: "비츠로넥스텍", rate: 14.60 },
        ],
      },
      {
        name: "SOFC/연료전지",
        reason: "블룸에너지, 스페이스X 데이터센터 공급 기대감 지속",
        stocks: [
          { name: "에이전트AI", rate: 29.85 },
          { name: "티앤이코리아", rate: 21.75 },
          { name: "미코", rate: 7.11 },
          { name: "비나텍", rate: 5.25 },
          { name: "LS머트리얼즈", rate: 4.20 },
        ],
      },
      {
        name: "반도체 관련주",
        reason: "젠슨 황 비공개 청문회 출석, 美 정부의 엔비디아 지분 확보 추진",
        stocks: [
          { name: "가온칩스", rate: 10.73 },
          { name: "케이씨텍", rate: 10.22 },
          { name: "세미파이브", rate: 9.53 },
          { name: "심텍홀딩스", rate: 6.25 },
          { name: "삼성전기", rate: 5.74 },
        ],
      },
      {
        name: "우주항공",
        reason: "테슬라·스페이스X 합병 기대감과 개별 이슈로 상승",
        stocks: [
          { name: "비츠로테크", rate: 26.32 },
          { name: "비츠로넥스텍", rate: 14.60 },
          { name: "LK삼양", rate: 7.02 },
          { name: "한양디지텍", rate: 6.05 },
          { name: "컨텍", rate: 5.81 },
        ],
      },
      {
        name: "중국 소비주",
        reason: "中, 한국 등 49개국 무비자 정책 2028년 말까지 연장",
        stocks: [
          { name: "석경에이티", rate: 30.00 },
          { name: "애니플러스", rate: 26.67 },
          { name: "본느", rate: 12.96 },
          { name: "CJ ENM", rate: 8.70 },
          { name: "한국화장품제조", rate: 8.11 },
        ],
      },
    ],

    features: [
      { name: "대원전선", rate: 29.95, amount: 2988, reason: "美 에너지 인프라 인허가 개혁법안 통과에 상한가" },
      { name: "비츠로테크", rate: 26.32, amount: 741, reason: "테슬라·스페이스X 합병 기대감에 강세" },
      { name: "티앤이코리아", rate: 21.75, amount: 587, reason: "스페이스X·블룸에너지 연료전지 도입 추진에 강세" },
      { name: "계양전기", rate: 16.61, amount: 569, reason: "美 에너지 인프라 인허가 개혁법안 통과에 강세" },
      { name: "LS", rate: 12.37, amount: 967, reason: "美 에너지 인프라 인허가 개혁법안 통과에 강세" },
      { name: "가온칩스", rate: 10.73, amount: 733, reason: "美 반도체지수 상승·증안펀드 기대감에 강세" },
      { name: "금호전기", rate: 10.70, amount: 692, reason: "美 에너지 인프라 인허가 개혁법안 통과에 강세" },
      { name: "케이씨텍", rate: 10.22, amount: 582, reason: "美 반도체지수 상승·증안펀드 기대감에 강세" },
      { name: "세미파이브", rate: 9.53, amount: 600, reason: "280억 규모 데이터센터 '인프라 칩' 개발 수주에 강세" },
      { name: "산일전기", rate: 9.48, amount: 2096, reason: "美 에너지 인프라 인허가 개혁법안 통과에 강세" },
      { name: "가온전선", rate: 8.48, amount: 2220, reason: "美 에너지 인프라 인허가 개혁법안 통과에 강세" },
      { name: "LS ELECTRIC", rate: 7.36, amount: 3052, reason: "美 에너지 인프라 인허가 개혁법안 통과에 강세" },
      { name: "노랑풍선", rate: 6.86, amount: 958, reason: "中 한한령 해제 기대감 속 강세 지속" },
      { name: "미래에셋생명", rate: 6.84, amount: 890, reason: "증안펀드 기대감에 관련주 강세" },
      { name: "효성중공업", rate: 6.60, amount: 2605, reason: "美 에너지 인프라 인허가 개혁법안 통과에 강세" },
    ],
  },

  "2026-12-01": {
    sectors: [
      {
        name: "SOFC/연료전지",
        reason: "스페이스X·블룸에너지 연료전지 도입 추진, 美 블룸에너지(+18.03%) 강세",
        stocks: [
          { name: "비나텍", rate: 24.05, amount: 2376 },
        ],
      },
      {
        name: "양자·보안",
        reason: "EU 양자내성암호 의무화 추진, 연이은 해킹 소식 (아이씨티케이는 오전·종가 대금 기준 미달)",
        stocks: [
          { name: "아이씨티케이", rate: 21.55, amount: 1742 },
        ],
      },
    ],

    themes: [
      {
        name: "SOFC/연료전지",
        reason: "美 블룸에너지(+18.03%), 스페이스X 우주 데이터센터에 전력 공급 소식",
        stocks: [
          { name: "아모센스", rate: 29.82 },
          { name: "비나텍", rate: 24.05, lead: true },
          { name: "티앤이코리아", rate: 17.87 },
          { name: "두산퓨얼셀", rate: 11.90 },
          { name: "미코", rate: 9.16 },
        ],
      },
      {
        name: "로봇 관련주",
        reason: "中 로봇 수출 통제 속 한국 로봇기업 반사이익 기대감 등에 상승",
        stocks: [
          { name: "아이로보틱스", rate: 29.76 },
          { name: "대성하이텍", rate: 15.80 },
          { name: "에이엘로봇", rate: 12.79 },
          { name: "코스모로보틱스", rate: 9.79 },
          { name: "해성에어로보틱스", rate: 9.02 },
        ],
      },
      {
        name: "정보 보안/양자컴",
        reason: "연이은 해킹 소식 및 EU 양자내성암호 의무화 추진 모멘텀 지속",
        stocks: [
          { name: "아이씨티케이", rate: 21.55, lead: true },
          { name: "케이씨에스", rate: 13.86 },
          { name: "에스피소프트", rate: 6.82 },
          { name: "엑스게이트", rate: 5.28 },
          { name: "안랩", rate: 3.65 },
        ],
      },
      {
        name: "전선/전력설비",
        reason: "11월 수출 호조 및 美 BAAJA 표결 앞두고 송전망 건설 속도 기대감",
        stocks: [
          { name: "산일전기", rate: 12.30 },
          { name: "LS ELECTRIC", rate: 7.37 },
          { name: "HD현대일렉트릭", rate: 5.96 },
          { name: "LS머트리얼즈", rate: 5.30 },
          { name: "효성중공업", rate: 4.75 },
        ],
      },
      {
        name: "우주항공",
        reason: "테슬라·스페이스X 합병 기대감 및 개별 이슈 부각되며 상승",
        stocks: [
          { name: "하나에어로", rate: 29.96 },
          { name: "한컴", rate: 19.29 },
          { name: "이노스페이스", rate: 8.45 },
          { name: "한화시스템", rate: 8.10 },
          { name: "OCI홀딩스", rate: 4.37 },
        ],
      },
      {
        name: "조선/기자재",
        reason: "K-조선 기자재, MASGA 협력 기대 및 개별 이슈 부각되며 상승",
        stocks: [
          { name: "에스엔시스", rate: 22.90 },
          { name: "한화시스템", rate: 8.10 },
          { name: "삼성중공업", rate: 6.82 },
          { name: "한화엔진", rate: 5.19 },
          { name: "한화오션", rate: 3.88 },
        ],
      },
    ],

    features: [
      { name: "비나텍", rate: 24.05, amount: 2376, reason: "스페이스X, 블룸에너지 연료전지 도입 추진 소식 등에 관련주 강세" },
      { name: "아이씨티케이", rate: 21.55, amount: 1742, reason: "EU 양자내성암호 의무화 추진 소식 등에 관련주 강세" },
      { name: "한컴", rate: 19.29, amount: 522, reason: "200억원 자사주 소각…주당 600원 배당 소식 등에 강세" },
      { name: "엘리스", rate: 18.45, amount: 667, reason: "모듈형 AI PMDC 기술력 부각 등에 강세" },
      { name: "에이엘로봇", rate: 12.79, amount: 2038, reason: "대기업 휴머노이드 공개 기대감 등에 관련주 강세" },
      { name: "산일전기", rate: 12.30, amount: 1432, reason: "블룸에너지, 스페이스X 데이터센터 전력 설비 공급 기대감 등에 관련주 강세" },
      { name: "두산퓨얼셀", rate: 11.90, amount: 1349, reason: "스페이스X, 블룸에너지 연료전지 도입 추진 소식 등에 관련주 강세" },
      { name: "코스모로보틱스", rate: 9.79, amount: 740, reason: "대기업 휴머노이드 공개 기대감 등에 관련주 강세" },
      { name: "빛과전자", rate: 9.35, amount: 772, reason: "KF-21 광부품 24개 시험 통과…6G 사양 충족 소식 등에 강세" },
      { name: "코세스", rate: 8.91, amount: 1326, reason: "스페이스X, 블룸에너지 연료전지 도입 추진 소식 등에 관련주 강세" },
      { name: "한화시스템", rate: 8.10, amount: 912, reason: "AI 기반 국방 지휘통제체계 기술 개발 사업 수주 소식 등에 강세" },
      { name: "LS ELECTRIC", rate: 7.37, amount: 2450, reason: "美 AI 데이터센터용 전력설비 주문 급증 소식 등에 관련주 강세" },
      { name: "에이피알", rate: 6.85, amount: 2420, reason: "브랜드·의료기기 사업 다각화 기대감 등에 강세" },
      { name: "삼성중공업", rate: 6.82, amount: 2658, reason: "LNG운반선·셔틀탱커 2척 수주 소식 등에 강세" },
      { name: "GS", rate: 6.43, amount: 1016, reason: "앤트로픽 동해 AI 데이터센터 입주 논의 소식 등에 관련주 강세" },
    ],

    highs: [
      { name: "안랩", rate: 3.65, amount: 3196, reason: "잇따르는 국내 연쇄 해킹 사태에 관련주 강세" },
    ],
  },

  "2026-11-30": {
    sectors: [
      {
        name: "로봇",
        reason: "삼성전자 'CES 2027'서 휴머노이드 로봇 공개 기대감 지속",
        stocks: [
          { name: "삼현", rate: 13.72, amount: 4253 },
          { name: "레인보우로보틱스" },
        ],
      },
      {
        name: "양자·보안",
        reason: "EU 양자내성암호 의무화 추진 모멘텀 지속, 연이은 해킹 소식",
        stocks: [
          { name: "엑스게이트", rate: 29.99, amount: 2144 },
          { name: "지니언스", rate: 16.73, amount: 2363 },
        ],
      },
    ],
    comment:
      "실시간조회순위 \"당일 누적\"만 봐도 바로 파악 가능하죠?\n거래대금 1000억도 안되는 잡주 매매하지 맙시다 (단기매매 한정)",

    themes: [
      {
        name: "반도체 관련주",
        reason: "美 필라델피아 반도체지수 상승 영향 및 증안펀드 가동 기대감",
        stocks: [
          { name: "엑시콘", rate: 18.13 },
          { name: "SK스퀘어", rate: 12.08 },
          { name: "삼성전기", rate: 11.45 },
          { name: "SK하이닉스", rate: 11.44 },
          { name: "삼성전자", rate: 7.04 },
        ],
      },
      {
        name: "로봇 관련주",
        reason: "삼성전자 'CES 2027'서 휴머노이드 로봇 공개 기대감 지속 등에 상승",
        stocks: [
          { name: "인탑스", rate: 29.94 },
          { name: "씨메스로보틱스", rate: 29.98 },
          { name: "KH바텍", rate: 17.63 },
          { name: "원익홀딩스", rate: 15.16 },
          { name: "삼현", rate: 13.72, lead: true },
        ],
      },
      {
        name: "양자컴/보안주",
        reason: "EU 양자내성암호 의무화 추진 모멘텀 지속. 연이은 해킹 소식",
        stocks: [
          { name: "아이씨티케이", rate: 29.97 },
          { name: "한국첨단소재", rate: 29.83 },
          { name: "엑스게이트", rate: 29.99, lead: true },
          { name: "아톤", rate: 26.68 },
          { name: "코위버", rate: 25.33 },
        ],
      },
      {
        name: "전선/전력설비",
        reason: "내년 변압기 공급난 현실화 우려 속 데이터센터 전력설비 주문폭주 소식",
        stocks: [
          { name: "가온전선", rate: 17.31 },
          { name: "산일전기", rate: 10.72 },
          { name: "효성중공업", rate: 9.92 },
          { name: "HD현대일렉트릭", rate: 8.24 },
          { name: "LS ELECTRIC", rate: 8.13 },
        ],
      },
      {
        name: "증권주",
        reason: "증안펀드 규모 추가 확대 및 자금 납입 즉각 개시 소식 영향",
        stocks: [
          { name: "한국금융지주", rate: 11.89 },
          { name: "키움증권", rate: 9.01 },
          { name: "삼성증권", rate: 8.57 },
          { name: "미래에셋증권", rate: 7.78 },
          { name: "DB증권", rate: 6.64 },
        ],
      },
      {
        name: "남북경협주",
        reason: "12월 초 북중정상회담 기대감 등에 상승",
        stocks: [
          { name: "형지엘리트", rate: 29.97 },
          { name: "인디에프", rate: 29.88 },
          { name: "좋은사람들", rate: 29.73 },
          { name: "일신석재", rate: 14.93 },
          { name: "코데즈컴바인", rate: 14.68 },
        ],
      },
    ],

    features: [
      { name: "엑스게이트", rate: 29.99, amount: 2144, reason: "EU 양자내성암호 의무화 추진 소식 등에 관련주 상한가" },
      { name: "아톤", rate: 26.68, amount: 663, reason: "EU 양자내성암호 의무화 추진 소식 등에 관련주 강세" },
      { name: "드림시큐리티", rate: 24.44, amount: 600, reason: "EU 양자내성암호 의무화 추진 소식 등에 관련주 강세" },
      { name: "KH바텍", rate: 17.63, amount: 1430, reason: "휴머노이드 관절용 독자 감속기 개발 완료 소식 등에 강세" },
      { name: "가온전선", rate: 17.31, amount: 1007, reason: "美 AI 데이터센터용 전력설비 주문 급증 소식 등에 관련주 강세" },
      { name: "지니언스", rate: 16.73, amount: 2363, reason: "EU 양자내성암호 의무화 추진 소식 등에 관련주 강세" },
      { name: "LG이노텍", rate: 15.97, amount: 1872, reason: "고부가 전자부품 및 패키징 기판 시장 확대 기대감 등에 강세" },
      { name: "원익홀딩스", rate: 15.16, amount: 2367, reason: "대기업 휴머노이드 공개 기대감 등에 관련주 강세" },
      { name: "삼현", rate: 13.72, amount: 4253, reason: "대기업 휴머노이드 공개 기대감 등에 관련주 강세" },
      { name: "라온시큐어", rate: 13.14, amount: 903, reason: "EU 양자내성암호 의무화 추진 소식 등에 관련주 강세" },
      { name: "대주전자재료", rate: 12.29, amount: 824, reason: "우주 데이터센터·재생에너지 확대 기대감(11/26) 등에 관련주 강세" },
      { name: "SK스퀘어", rate: 12.08, amount: 8116, reason: "美 반도체 지수 상승 및 증안펀드 기대감 등에 관련주 강세" },
      { name: "한국금융지주", rate: 11.89, amount: 869, reason: "증안펀드 확대·가동 기대감 등에 관련주 강세" },
      { name: "두산", rate: 11.64, amount: 1448, reason: "대기업 휴머노이드 공개 기대감 등에 관련주 강세" },
      { name: "삼성전기", rate: 11.45, amount: 16747, reason: "美 반도체 지수 상승 및 증안펀드 기대감 등에 관련주 강세" },
    ],

    highs: [
      { name: "지니언스", rate: 16.73, amount: 2363, reason: "EU 양자내성암호 의무화 추진 소식 등에 관련주 강세" },
      { name: "한진칼", rate: 9.11, amount: 1416, reason: "경영권 분쟁 및 中 한한령 해제 기대감 등에 관련주 강세" },
    ],
  },
};
