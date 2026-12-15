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
 *    mood: "AI 성장 둔화 → 반도체 차익실현",  ← 1분 요약 '돈의 심리' 한 줄 (쓰면 자동 초안 대신 이 문장)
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
  "2026-12-15": {
    // 12-15 장마감(KRX, 대금은 하승훈 특징주 표 = KRX+NXT 합산 추정): 대금 2,000억↑+고가 +15%↑ = 코나아이(2,358억, 고가 +27.72%) 하나
    //  엔키화이트햇도 문턱은 넘음(KRX 8,402억, 고가 +22.25%)이지만 종가 -1.79%·보안 테마 급락 마감이라 주도에서 뺌. 매드업 고가 +29.93%는 대금 1,652억으로 미달
    sectors: [
      {
        name: "지역화폐/스테이블코인",
        reason: "지역화폐 예산 확대 기대에 결제·핀테크주로 돈 집중(쿠콘·웹케시·더즌 상한가). AI('모두의 AI')·로봇(CES 기대) 강세, 은행·보안은 급락",
        stocks: [
          { name: "코나아이", rate: 21.75, high: 27.72, amount: 2358, rank: 1 },
          { name: "쿠콘", rate: 29.96, high: 29.96, amount: 1622 },
          { name: "갤럭시아머니트리", rate: 17.46, amount: 555 },
          { name: "헥토파이낸셜", rate: 12.42, amount: 519 },
        ],
      },
    ],
    themes: [
      { name: "지역화폐/STO", reason: "지역화폐·온누리상품권 공급 확대와 설 연휴 3조5천억 집행 기대",
        stocks: [{ name: "웹케시", rate: 29.95 }, { name: "더즌", rate: 29.91 }, { name: "쿠콘", rate: 29.96 }, { name: "코나아이", rate: 21.75, lead: true }, { name: "갤럭시아머니트리", rate: 17.46 }] },
      { name: "인공지능AI", reason: "'모두의 AI' 정식 출시 소식에 AI주 동반 상승",
        stocks: [{ name: "네오사피엔스", rate: 29.90 }, { name: "인텔리빅스", rate: 20.85 }, { name: "래블업", rate: 20.63 }, { name: "매드업", rate: 20.19 }, { name: "폴라리스AI", rate: 13.92 }] },
      { name: "로봇", reason: "현대차그룹 미국 거점 로봇 투입 확대·로봇 육성 정책 기대",
        stocks: [{ name: "액스비스", rate: 19.48 }, { name: "에이엘로봇", rate: 15.69 }, { name: "하이젠알앤엠", rate: 11.30 }, { name: "원익홀딩스", rate: 8.75 }, { name: "레인보우로보틱스", rate: 7.98 }] },
      { name: "제약/바이오", reason: "미국 바이오시밀러 규제 완화 법안 상원 통과에 국내 수혜 기대",
        stocks: [{ name: "알지노믹스", rate: 16.84 }, { name: "안트로젠", rate: 14.56 }, { name: "케어젠", rate: 13.00 }, { name: "큐리언트", rate: 11.44 }, { name: "펩트론", rate: 11.36 }] },
      { name: "은행", reason: "경기 둔화 우려와 금융당국 자본규제 강화 부담에 급락",
        stocks: [{ name: "하나금융지주", rate: -7.77 }, { name: "신한지주", rate: -7.40 }, { name: "KB금융", rate: -7.14 }, { name: "JB금융지주", rate: -6.62 }, { name: "우리금융지주", rate: -6.57 }] },
      { name: "보안주(정보)", reason: "단기 급등 뒤 밸류에이션 부담 지적에 하락",
        stocks: [{ name: "에스피소프트", rate: -12.38 }, { name: "이글루", rate: -11.14 }, { name: "드림시큐리티", rate: -8.28 }, { name: "아톤", rate: -7.64 }, { name: "휴네시온", rate: -7.14 }] },
    ],
    features: [
      { name: "쿠콘", rate: 29.96, amount: 1622, reason: "AI 스테이블코인 사업 확대 기대에 상한가" },
      { name: "코나아이", rate: 21.75, amount: 2358, reason: "지역화폐 예산 확대 수혜 기대에 강세" },
      { name: "인텔리빅스", rate: 20.85, amount: 951, reason: "SKT와 AI 순찰로봇 산업안전 실증 성공에 강세" },
      { name: "매드업", rate: 20.19, amount: 1652, reason: "메타 최고 등급 파트너사 선정 소식에 강세" },
      { name: "갤럭시아머니트리", rate: 17.46, amount: 555, reason: "지역화폐 예산 확대 수혜 기대에 강세" },
      { name: "알지노믹스", rate: 16.84, amount: 540, reason: "국가신약개발사업 연구성과·사업화 기대에 강세" },
      { name: "에이엘로봇", rate: 15.69, amount: 944, reason: "CES 2027 기대 이어지며 로봇주 강세" },
      { name: "헥토파이낸셜", rate: 12.42, amount: 519, reason: "지역화폐 예산 확대 수혜 기대에 강세" },
      { name: "엘리스", rate: 10.30, amount: 616, reason: "'모두의 AI' 기대 속 강세" },
      { name: "루닛", rate: 10.23, amount: 1149, reason: "영국 정부 지원 대규모 유방암 검진 AI 임상 참여 소식에 강세" },
      { name: "원익홀딩스", rate: 8.75, amount: 1106, reason: "CES 2027 기대 이어지며 로봇주 강세" },
      { name: "서연이화", rate: 8.68, amount: 526, reason: "미국 중국차 판매 금지 법안 통과에 자동차 부품주 강세" },
      { name: "하나에어로", rate: 8.19, amount: 743, reason: "엔비디아·스페이스X 우주 데이터센터 기대에 강세" },
      { name: "레인보우로보틱스", rate: 7.98, amount: 3069, reason: "CES 2027 기대 이어지며 로봇주 강세" },
      { name: "노타", rate: 7.95, amount: 1281, reason: "'모두의 AI' 기대 속 강세" },
    ],
    highs: [
      { name: "에이엘로봇", rate: 15.69, amount: 944, reason: "CES 2027 기대 이어지며 로봇주 강세" },
      { name: "윈스테크넷", rate: 5.81, amount: 563, reason: "미국 기관 대규모 AI 해킹 소식에 보안주 강세" },
      { name: "삼현", rate: 4.76, amount: 2972, reason: "CES 2027 기대 이어지며 로봇주 강세" },
      { name: "안랩", rate: 3.19, amount: 2190, reason: "미국 기관 대규모 AI 해킹 소식에 보안주 강세" },
    ],
  },
  "2026-12-14": {
    // 12-14 장마감(KRX, 대금은 하승훈 특징주 표): 대금 2,000억↑+고가 +15%↑ = 엔키화이트햇(3,985억, 상한가 09:25)·안랩(3,056억, 고가 +29.77%) 둘 다 보안
    //  12-07 규칙: 그날 돈이 한 테마면 주도1·2 둘 다 그 테마, 상한가 먼저 간 종목이 주도1
    sectors: [
      {
        name: "정보보안/양자암호",
        reason: "AI 해킹 우려에 보안주로 돈 집중(엔키화이트햇 상한가 09:25, 한국전자인증·샌즈랩 상한가). 바이오·창투사(리벨리온 투자)·반도체도 강세",
        stocks: [
          { name: "엔키화이트햇", rate: 30.0, high: 30.0, amount: 3985, rank: 1 },
          { name: "안랩", rate: 23.95, high: 29.77, amount: 3056, rank: 2 },
          { name: "한국전자인증", rate: 29.88, amount: 1779 },
          { name: "지니언스", rate: 8.96, amount: 1731 },
        ],
      },
    ],
    themes: [
      { name: "정보보안/양자암호", reason: "글로벌 해킹 사태 여파 지속 속 정보보호 공시 의무화에 장기 수혜 기대",
        stocks: [{ name: "엔키화이트햇", rate: 30.0, lead: true }, { name: "휴네시온", rate: 30.0 }, { name: "샌즈랩", rate: 29.97 }, { name: "한국전자인증", rate: 29.88 }, { name: "안랩", rate: 23.95, lead: true }] },
      { name: "제약/바이오", reason: "美 바이오시밀러 규제완화 법안 상원 통과 소식 등에 상승",
        stocks: [{ name: "에이비엘바이오", rate: 22.52 }, { name: "지투지바이오", rate: 14.55 }, { name: "디앤디파마텍", rate: 14.54 }, { name: "리가켐바이오", rate: 14.19 }, { name: "삼양바이오팜", rate: 14.06 }] },
      { name: "퓨리오사AI/창투사", reason: "삼성전자, 리벨리온에 2억 달러 규모 투자 소식 등에 상승",
        stocks: [{ name: "SV인베스트먼트", rate: 21.37 }, { name: "포바이포", rate: 17.75 }, { name: "스톤브릿지벤처스", rate: 14.82 }, { name: "엑스페릭스", rate: 10.85 }, { name: "미래에셋벤처투자", rate: 8.85 }] },
      { name: "반도체", reason: "AI 투자 우려 완화 속 美 필라델피아 반도체지수 상승 영향",
        stocks: [{ name: "제이앤티씨", rate: 15.65 }, { name: "펨트론", rate: 13.01 }, { name: "오픈엣지테크놀로지", rate: 11.72 }, { name: "에이디테크놀로지", rate: 11.49 }, { name: "티이엠씨", rate: 10.64 }] },
      { name: "항공/저가항공사(LCC)", reason: "국제유가 폭락 영향 및 올해 한중 노선 이용객 역대 최대 소식",
        stocks: [{ name: "트리니티항공", rate: 17.41 }, { name: "에어부산", rate: 16.55 }, { name: "진에어", rate: 10.84 }, { name: "제주항공", rate: 8.38 }, { name: "대한항공", rate: 5.11 }] },
      { name: "전후 재건", reason: "미-이란 및 러-우 전쟁 종전 기대감 등에 상승",
        stocks: [{ name: "에스와이스틸", rate: 13.39 }, { name: "SG", rate: 12.82 }, { name: "에스와이", rate: 10.60 }, { name: "대모", rate: 9.26 }, { name: "HD건설기계", rate: 7.09 }] },
    ],
    features: [
      { name: "엔키화이트햇", rate: 30.0, amount: 3985, reason: "신규상장주(공격형 보안 기술 기반 정보보안 전문업체) 상한가" },
      { name: "샌즈랩", rate: 29.97, amount: 733, reason: "AI 해킹 우려에 보안주 상한가" },
      { name: "한국전자인증", rate: 29.88, amount: 1779, reason: "AI 해킹 우려에 보안주 상한가" },
      { name: "안랩", rate: 23.95, amount: 3056, reason: "AI 해킹 우려에 보안주 강세" },
      { name: "에이비엘바이오", rate: 22.52, amount: 1452, reason: "AI 신약개발 확산 속 관련주 강세" },
      { name: "SV인베스트먼트", rate: 21.37, amount: 756, reason: "삼성전자 '리벨리온 투자' 검토 소식에 관련주 강세" },
      { name: "화신정공", rate: 17.19, amount: 1554, reason: "2042년까지 中 자동차 판매 금지 법안 만장일치 통과 소식 등에 관련주 강세" },
      { name: "아주IB투자", rate: 17.04, amount: 772, reason: "삼성전자 '리벨리온 투자' 검토 소식에 관련주 강세" },
      { name: "라온시큐어", rate: 16.94, amount: 621, reason: "AI 해킹 우려에 보안주 강세" },
      { name: "나노신소재", rate: 15.29, amount: 516, reason: "양극재 내 CNT 적용 확대에 따른 성장세 지속 전망 등에 강세" },
      { name: "디앤디파마텍", rate: 14.54, amount: 633, reason: "AI 신약개발 확산 속 관련주 강세" },
      { name: "리가켐바이오", rate: 14.19, amount: 500, reason: "AI 신약개발 확산 속 관련주 강세" },
      { name: "에이디테크놀로지", rate: 11.49, amount: 1084, reason: "네덜란드 AI 가속기 기업과 273억 규모 반도체 개발계약 소식 등에 강세" },
      { name: "펩트론", rate: 11.16, amount: 559, reason: "AI 신약개발 확산 속 관련주 강세" },
      { name: "한국정보통신", rate: 10.85, amount: 1202, reason: "AI 해킹 우려에 보안주 강세" },
    ],
    highs: [
      { name: "엔키화이트햇", rate: 30.0, amount: 3985, reason: "신규상장주(공격형 보안 기술 기반 정보보안 전문업체) 상한가" },
      { name: "샌즈랩", rate: 29.97, amount: 733, reason: "AI 해킹 우려에 보안주 상한가" },
      { name: "한국전자인증", rate: 29.88, amount: 1779, reason: "AI 해킹 우려에 보안주 상한가" },
      { name: "안랩", rate: 23.95, amount: 3056, reason: "AI 해킹 우려에 보안주 강세" },
      { name: "라온시큐어", rate: 16.94, amount: 621, reason: "AI 해킹 우려에 보안주 강세" },
      { name: "지니언스", rate: 8.96, amount: 1731, reason: "AI 해킹 우려에 보안주 강세" },
    ],
  },
  "2026-12-11": {
    // 12-11 장마감(KRX, 대금은 하승훈 특징주 표): 대금 2,000억↑+고가 +15%↑ = 한국피아이엠(2,465억, 고가 +29.94%)·빅웨이브로보틱스(2,236억, 고가 +15.54% = 30,850/26,700) 둘 다 로봇
    // 12-11 사용자 지정: 주도1 엔키화이트햇(신규상장 첫날, 1.19조, 공모가 대비 +239%), 주도2 한국피아이엠. 한투 자동 자료는 이날 한국피아이엠 대금을 1,321억으로 적게 잡음
    sectors: [
      {
        name: "정보보안",
        reason: "공격형 보안 기술 기반 정보보안 전문업체 엔키화이트햇 신규상장 첫날 1.19조 몰리며 강세",
        stocks: [
          { name: "엔키화이트햇", rate: 239.39, amount: 11895, rank: 1 },
        ],
      },
      {
        name: "로봇",
        reason: "美 휴머노이드 로봇 양산 공급사 선정(한국피아이엠)·CES 2027 로봇 사업 공개 기대 지속에 로봇주로 돈 집중. 반도체·증권은 급락",
        stocks: [
          { name: "한국피아이엠", rate: 19.21, high: 29.94, amount: 2465, rank: 2 },
          { name: "빅웨이브로보틱스", rate: 8.05, high: 15.54, amount: 2236 },
          { name: "브릴스", rate: 28.64, amount: 640 },
          { name: "하이젠알앤엠", rate: 19.76, amount: 507 },
        ],
      },
    ],
    themes: [
      { name: "로봇", reason: "로봇 시장 급성장 전망 및 CES2027서 로봇 사업 공개 기대감 지속",
        stocks: [{ name: "인텔리빅스", rate: 29.96 }, { name: "브릴스", rate: 28.64 }, { name: "하이젠알앤엠", rate: 19.76 }, { name: "한국피아이엠", rate: 19.21, lead: true }, { name: "케이엔알시스템", rate: 17.88 }] },
      { name: "자동차/부품", reason: "美, 중국산 차량 규제에 따른 韓기업 반사이익 기대감 등에 일부 상승",
        stocks: [{ name: "화신정공", rate: 19.57 }, { name: "서연이화", rate: 9.98 }, { name: "평화산업", rate: 8.79 }, { name: "알멕", rate: 8.01 }, { name: "네오오토", rate: 5.69 }] },
      { name: "반도체", reason: "AI 자금난 및 추가 긴축 우려 속 美 필라델피아 반도체지수 폭락 영향",
        stocks: [{ name: "주성엔지니어링", rate: -9.33 }, { name: "SK스퀘어", rate: -8.60 }, { name: "삼성전기", rate: -8.21 }, { name: "SK하이닉스", rate: -8.12 }, { name: "삼성전자", rate: -5.89 }] },
      { name: "전선/전력설비", reason: "AI 자금난 및 추가 긴축 우려 속 美 필라델피아 반도체지수 폭락 영향",
        stocks: [{ name: "가온전선", rate: -9.98 }, { name: "LS마린솔루션", rate: -8.69 }, { name: "대원전선", rate: -7.43 }, { name: "LS ELECTRIC", rate: -6.91 }, { name: "효성중공업", rate: -6.26 }] },
      { name: "증권", reason: "국내증시 급락 등에 하락",
        stocks: [{ name: "신영증권", rate: -7.07 }, { name: "한국금융지주", rate: -6.84 }, { name: "미래에셋증권", rate: -6.32 }, { name: "한화투자증권", rate: -5.45 }, { name: "키움증권", rate: -5.04 }] },
      { name: "개별 이슈", reason: "",
        stocks: [{ name: "엔키화이트햇", rate: 239.39, lead: true }, { name: "웰킵스하이텍", rate: 27.02 }, { name: "TS트릴리온", rate: 17.54 }, { name: "드림어스컴퍼니", rate: 17.27 }, { name: "NHN KCP", rate: 11.27 }] },
    ],
    features: [
      { name: "엔키화이트햇", rate: 239.39, amount: 11895, reason: "신규상장주(공격형 보안 기술 기반 정보보안 전문업체) 첫날 강세" },
      { name: "브릴스", rate: 28.64, amount: 640, reason: "CES 2027 기대감 지속 등에 관련주 강세" },
      { name: "하이젠알앤엠", rate: 19.76, amount: 507, reason: "CES 2027 기대감 지속 등에 관련주 강세" },
      { name: "화신정공", rate: 19.57, amount: 778, reason: "2042년까지 中 자동차 판매 금지 법안 만장일치 통과 소식 등에 관련주 강세" },
      { name: "한국피아이엠", rate: 19.21, amount: 2465, reason: "CES 2027 기대감 지속 등에 관련주 강세" },
      { name: "솔트룩스", rate: 14.74, amount: 1158, reason: "글로벌 AI 에이전트 표준 논의 소식(12/8) 등에 관련주 강세" },
      { name: "NHN KCP", rate: 11.27, amount: 701, reason: "연말 소비, NFC 단말기 확대 기대감 등에 강세" },
      { name: "서연이화", rate: 9.98, amount: 540, reason: "2042년까지 中 자동차 판매 금지 법안 만장일치 통과 소식 등에 관련주 강세" },
      { name: "빅웨이브로보틱스", rate: 8.05, amount: 2236, reason: "CES 2027 기대감 지속 등에 관련주 강세" },
      { name: "RFHIC", rate: 4.59, amount: 1208, reason: "저궤도 위성통신과 글로벌 인터넷 서비스 시장 확대 기대감 등에 관련주 강세" },
    ],
  },
  "2026-12-10": {
    // 12-10 장마감(한투 전 종목, KRX 정규장): 대금 2,000억↑+고가 +15%↑ = 삼현·한라캐스트(로봇), 아톤·안랩(보안). 지니언스 4,358억이지만 고가 +14.5%라 주도 아님
    sectors: [
      {
        name: "로봇",
        reason: "휴머노이드 액추에이터 양산 기대(삼현), 탈중국 로봇 공급망 수혜(한라캐스트)에 로봇주로 돈 집중",
        stocks: [
          { name: "삼현", rate: 24.55, high: 26.95, amount: 3718 },
          { name: "한라캐스트", rate: 23.13, high: 23.71, amount: 2060 },
          { name: "레인보우로보틱스", rate: 4.35, high: 10.02, amount: 1955 },
          { name: "에스피지", rate: 7.81, high: 12.89, amount: 1413 },
        ],
      },
      {
        name: "양자암호/보안",
        reason: "양자내성암호·정보보안주 강세 이어짐 (아톤 장중 +19%, 안랩 +10%)",
        stocks: [
          { name: "아톤", rate: 5.89, high: 19.08, amount: 2519 },
          { name: "안랩", rate: 10.45, high: 18.21, amount: 2098 },
          { name: "지니언스", rate: 8.37, high: 14.5, amount: 4358 },
        ],
      },
    ],
  },
  "2026-12-09": {
    // 12-09 장마감: 돈은 로봇 한 테마 → 테마별 대장 1개 규칙(12-09 사용자)으로 주도는 에이엘로봇 하나. 보안(한국전자인증 1,273억)은 2,000억 못 채워 주도 아님
    sectors: [
      {
        name: "로봇",
        reason: "삼성전자 AI 통신망 로봇 실증 소식·CES 2027 휴머노이드 공개 기대에 로봇주로 돈 집중 (에이엘로봇 4,099억 신고가, 빅웨이브로보틱스 장중 +15% 넘게)",
        // 12-09 사용자 원칙: 주도주 = 거래대금 2,000억↑ + 고가 +15%↑ 둘 다(못 채우면 주도 아님) — high = 장중 고가 등락률
        stocks: [
          { name: "에이엘로봇", rate: 19.72, high: 29.84, amount: 4099, rank: 1 },
          { name: "빅웨이브로보틱스", rate: 5.28, high: 15.65, amount: 2271, rank: 2 },
          { name: "이랜시스", rate: 26.81, amount: 1142 },
          { name: "현대모비스", rate: 9.13, high: 11.59, amount: 4287 },
          { name: "삼현", rate: 9.33, amount: 2458 },
        ],
      },
    ],
    themes: [
      { name: "로봇", reason: "CES 2027서 주요 기업 로봇 사업 공개 기대감 지속 등에 상승",
        stocks: [{ name: "네오오토", rate: 26.91 }, { name: "이랜시스", rate: 26.81 }, { name: "에이엘로봇", rate: 19.72 }, { name: "씨메스로보틱스", rate: 13.00 }, { name: "삼현", rate: 9.33 }] },
      { name: "냉각시스템", reason: "삼성전자, 美 냉각업체 모덱서스 19조원 인수 결정에 상승",
        stocks: [{ name: "케이엔솔", rate: 13.27 }, { name: "삼성공조", rate: 10.79 }, { name: "이삭엔지니어링", rate: 9.11 }, { name: "워트", rate: 8.21 }, { name: "한온시스템", rate: 2.38 }] },
      { name: "AI안경/메타버스", reason: "삼성 'AI 안경' 출시를 앞두고 차세대 웨어러블 기기 시장 확대 기대감",
        stocks: [{ name: "자이언트스텝", rate: 30.00 }, { name: "바이브컴퍼니", rate: 12.80 }, { name: "알체라", rate: 12.41 }, { name: "소프트캠프", rate: 10.75 }, { name: "뉴프렉스", rate: 10.02 }] },
      { name: "정보보안", reason: "NHN페이코 대규모 개인정보 유출 속 사이버 보안 위협 우려 지속",
        stocks: [{ name: "에스투더블유", rate: 25.78 }, { name: "한국전자인증", rate: 19.50 }, { name: "인스피언", rate: 11.00 }, { name: "케이사인", rate: 9.11 }, { name: "한국정보통신", rate: 7.59 }] },
      { name: "자동차/부품", reason: "EU 의회, 메이드 인 유럽 적용 대상에 한국 등 자동차 부품 포함",
        stocks: [{ name: "네오오토", rate: 26.91 }, { name: "현대모비스", rate: 9.13 }, { name: "화신정공", rate: 4.73 }, { name: "현대글로비스", rate: 3.74 }, { name: "화신", rate: 3.44 }] },
      { name: "개별 이슈", reason: "",
        stocks: [{ name: "현대약품", rate: 29.92 }, { name: "깨끗한나라", rate: 27.86 }, { name: "코오롱티슈진", rate: 16.72 }, { name: "매드업", rate: 16.43 }, { name: "알서포트", rate: 9.02 }] },
    ],
    features: [
      { name: "현대약품", rate: 29.92, amount: 1677, reason: "먹는 임신중지약 '미프지미소정' 국내 허가 획득 소식에 상한가" },
      { name: "이랜시스", rate: 26.81, amount: 1142, reason: "삼성전자, AI 통신망으로 로봇 실증 소식 등에 관련주 강세" },
      { name: "에스투더블유", rate: 25.78, amount: 970, reason: "NHN페이코 개인정보 유출 여파 등에 보안 관련주 강세" },
      { name: "에이엘로봇", rate: 19.72, amount: 4099, reason: "삼성전자, AI 통신망으로 로봇 실증 소식 등에 관련주 강세" },
      { name: "한국전자인증", rate: 19.50, amount: 1273, reason: "NHN페이코 개인정보 유출 여파 등에 보안 관련주 강세" },
      { name: "코오롱티슈진", rate: 16.84, amount: 1778, reason: "1000억원 규모 제3자배정 유상증자 결정 소식 등에 강세" },
      { name: "매드업", rate: 16.43, amount: 690, reason: "메타, '에이전시 퍼스트 어워즈 2026' 개최 속 관련주 부각에 강세" },
      { name: "KH바텍", rate: 9.75, amount: 1069, reason: "삼성전자, AI 통신망으로 로봇 실증 소식 등에 관련주 강세" },
      { name: "삼현", rate: 9.33, amount: 2458, reason: "삼성전자, AI 통신망으로 로봇 실증 소식 등에 관련주 강세" },
      { name: "현대모비스", rate: 9.13, amount: 4287, reason: "휴머노이드 로봇손 CES 데뷔 소식 등에 강세" },
      { name: "나무가", rate: 7.99, amount: 626, reason: "삼성전자, AI 통신망으로 로봇 실증 소식 등에 관련주 강세" },
      { name: "한국정보통신", rate: 7.59, amount: 769, reason: "NHN페이코 개인정보 유출 여파 등에 보안 관련주 강세" },
      { name: "클로봇", rate: 6.42, amount: 1300, reason: "삼성전자, AI 통신망으로 로봇 실증 소식 등에 관련주 강세" },
      { name: "이글루", rate: 5.33, amount: 896, reason: "NHN페이코 개인정보 유출 여파 등에 보안 관련주 강세" },
      { name: "빅웨이브로보틱스", rate: 5.28, amount: 2271, reason: "삼성전자, AI 통신망으로 로봇 실증 소식 등에 관련주 강세" },
    ],
    highs: [
      { name: "에이엘로봇", rate: 19.72, amount: 4099, reason: "삼성전자, AI 통신망으로 로봇 실증 소식 등에 관련주 강세" },
      { name: "한국전자인증", rate: 19.50, amount: 1273, reason: "NHN페이코 개인정보 유출 여파 등에 보안 관련주 강세" },
      { name: "이글루", rate: 5.33, amount: 896, reason: "NHN페이코 개인정보 유출 여파 등에 보안 관련주 강세" },
    ],
  },
  "2026-12-08": {
    sectors: [
      {
        name: "양자암호/보안",
        reason: "사이버 보안 위협 우려 확대 속 양자내성암호 수혜 기대감에 보안주 나흘째 돈 집중 (에스피소프트 먼저 상한가, 이글루 뒤따라 상한가)",
        stocks: [
          { name: "에스피소프트", rate: 29.95, amount: 3389, rank: 1 },
          { name: "이글루", rate: 29.96, amount: 1145 },
        ],
      },
      // 12-08 사용자 "에이엘로봇이 주도2지": 주도2 = 로봇 에이엘로봇(사람 지정)
      {
        name: "로봇",
        reason: "삼성중공업에 피지컬AI 플랫폼 공급 소식(빅웨이브로보틱스)에 로봇주로 돈 이동",
        stocks: [
          { name: "에이엘로봇", rate: 22.02, amount: 2775, rank: 2 },
        ],
      },
    ],
    themes: [
      { name: "인공지능AI/챗봇", reason: "오픈AI·엔비디아·MS 등 AI 에이전트 표준 논의 소식에 상승",
        stocks: [{ name: "코난테크놀로지", rate: 29.96 }, { name: "카페24", rate: 29.77 }, { name: "에스피소프트", rate: 29.95 }, { name: "솔트룩스", rate: 27.47 }, { name: "셀바스AI", rate: 15.83 }] },
      { name: "로봇", reason: "CES 2027서 휴머노이드 공개 기대감 지속 및 개별 이슈 부각",
        stocks: [{ name: "빅웨이브로보틱스", rate: 29.95 }, { name: "버넥트", rate: 29.98 }, { name: "디아이씨", rate: 22.37 }, { name: "에이엘로봇", rate: 22.02 }, { name: "피앤에스로보틱스", rate: 12.00 }] },
      { name: "정보보안", reason: "사이버 보안 위협 우려 확대 속 일부 관련주 상승",
        stocks: [{ name: "인스피언", rate: 29.95 }, { name: "이글루", rate: 29.96 }, { name: "에스피소프트", rate: 29.95 }, { name: "휴네시온", rate: 24.21 }, { name: "파이오링크", rate: 16.23 }] },
      { name: "2차전지", reason: "글로벌 전기차용 배터리 양극재 적재량 성장 소식에 상승",
        stocks: [{ name: "이수스페셜티케미컬", rate: 19.67 }, { name: "에코프로비엠", rate: 11.83 }, { name: "한농화성", rate: 11.38 }, { name: "엘앤에프", rate: 10.04 }, { name: "삼성SDI", rate: 7.47 }] },
      { name: "철강/석유화학", reason: "글로벌 철강 수요 반등 전망 및 석유화학 업황 개선 기대감",
        stocks: [{ name: "휴스틸", rate: 13.64 }, { name: "현대제철", rate: 12.26 }, { name: "LG화학", rate: 10.00 }, { name: "롯데케미칼", rate: 9.23 }, { name: "POSCO홀딩스", rate: 8.43 }] },
      { name: "지주사", reason: "'주가 누르기 방지법' 통과에 따른 지주사 수혜 기대감 지속에 상승",
        stocks: [{ name: "서연", rate: 17.87 }, { name: "원익", rate: 12.59 }, { name: "세아제강지주", rate: 10.23 }, { name: "DL", rate: 9.68 }, { name: "HD현대", rate: 8.30 }] },
    ],
    features: [
      { name: "이글루", rate: 29.96, amount: 1145, reason: "암호체계 우려 확산…'양자내성암호' 수혜 기대감 등에 관련주 상한가" },
      { name: "에스피소프트", rate: 29.95, amount: 3389, reason: "암호체계 우려 확산…'양자내성암호' 수혜 기대감 등에 관련주 상한가" },
      { name: "카페24", rate: 29.77, amount: 1513, reason: "글로벌 AI 에이전트 표준 논의 소식 등에 관련주 상한가" },
      { name: "솔트룩스", rate: 27.47, amount: 862, reason: "글로벌 AI 에이전트 표준 논의 소식 등에 관련주 강세" },
      { name: "에이엘로봇", rate: 22.02, amount: 2775, reason: "빅웨이브로보틱스, 삼성중공업에 피지컬AI 플랫폼 공급 소식 등에 관련주 강세" },
      { name: "이수스페셜티케미컬", rate: 19.67, amount: 1390, reason: "차세대 배터리 상용화 기대감 등에 관련주 강세" },
      { name: "셀바스AI", rate: 15.83, amount: 1158, reason: "글로벌 AI 에이전트 표준 논의 소식 등에 관련주 강세" },
      { name: "하나에어로", rate: 12.81, amount: 1651, reason: "스페이스X 스타십 발사 규모 18배 확대 추진 소식 등에 관련주 강세" },
      { name: "현대제철", rate: 12.26, amount: 763, reason: "철강株 실적 회복 기대감 등에 강세" },
      { name: "에코프로비엠", rate: 11.83, amount: 710, reason: "차세대 배터리 상용화 기대감 등에 관련주 강세" },
      { name: "엘앤에프", rate: 10.04, amount: 526, reason: "차세대 배터리 상용화 기대감 등에 관련주 강세" },
      { name: "LG화학", rate: 10.00, amount: 846, reason: "한국머크 심혈관질환 치료제 '콩코르' 국내 독점판매 소식 속 강세" },
      { name: "에이비엘바이오", rate: 9.29, amount: 815, reason: "ABL103 비임상 논문 국제 학술지 게재 소식 등에 강세" },
      { name: "윈스테크넷", rate: 9.06, amount: 738, reason: "암호체계 우려 확산…'양자내성암호' 수혜 기대감 등에 관련주 강세" },
      { name: "포스코퓨처엠", rate: 8.99, amount: 940, reason: "차세대 배터리 상용화 기대감 등에 관련주 강세" },
    ],
    highs: [
      { name: "이글루", rate: 29.96, amount: 1145, reason: "암호체계 우려 확산…'양자내성암호' 수혜 기대감 등에 관련주 상한가" },
      { name: "에스피소프트", rate: 29.95, amount: 3389, reason: "암호체계 우려 확산…'양자내성암호' 수혜 기대감 등에 관련주 상한가" },
      { name: "윈스테크넷", rate: 9.06, amount: 738, reason: "암호체계 우려 확산…'양자내성암호' 수혜 기대감 등에 관련주 강세" },
    ],
  },
  "2026-12-07": {
    sectors: [
      {
        name: "양자암호/보안",
        reason: "사이버 보안 위협 우려 확대 속 美 양자내성암호 도입 촉구 모멘텀 지속, 보안주 사흘째 돈 집중 (한국정보인증 먼저 상한가, 지니언스 뒤따라 상한가)",
        stocks: [
          { name: "한국정보인증", rate: 29.93, amount: 2855, rank: 1 },
          { name: "지니언스", rate: 29.96, amount: 3760, rank: 2 },
        ],
      },
    ],
    themes: [
      { name: "정보보안/양자암호", reason: "사이버 보안 위협 우려 확대 속 美 양자내성암호 도입 촉구 모멘텀 지속",
        stocks: [{ name: "인스피언", rate: 29.88 }, { name: "파이오링크", rate: 30.00 }, { name: "한국정보인증", rate: 29.93, lead: true }, { name: "지니언스", rate: 29.96, lead: true }, { name: "이글루", rate: 29.93 }] },
      { name: "정보보안/양자암호", reason: "사이버 보안 위협 우려 확대 속 美 양자내성암호 도입 촉구 모멘텀 지속",
        stocks: [{ name: "아우토크립트", rate: 29.85 }, { name: "아톤", rate: 29.89 }, { name: "한국전자인증", rate: 27.97 }, { name: "한컴위드", rate: 24.24 }, { name: "라온시큐어", rate: 19.38 }] },
      { name: "시스템통합(SI)", reason: "사이버 보안 위협 우려 확대 속 시스템통합(SI) 관심",
        stocks: [{ name: "케이씨에스", rate: 19.10 }, { name: "SGA솔루션즈", rate: 12.50 }, { name: "롯데이노베이트", rate: 10.97 }, { name: "삼성에스디에스", rate: 10.08 }, { name: "대신정보통신", rate: 10.03 }] },
      { name: "지주사", reason: "지배구조 개선 기대감 지속 등에 상승",
        stocks: [{ name: "DL", rate: 16.83 }, { name: "하림지주", rate: 14.49 }, { name: "HD현대", rate: 11.77 }, { name: "GS", rate: 11.25 }, { name: "CJ", rate: 9.38 }] },
      { name: "항공주", reason: "국제유가 하락 및 中, 한국인 무비자 입국 2년 연장 소식 등에 상승",
        stocks: [{ name: "제주항공", rate: 13.73 }, { name: "진에어", rate: 8.47 }, { name: "에어부산", rate: 6.16 }, { name: "아시아나항공", rate: 4.97 }, { name: "대한항공", rate: 4.08 }] },
      { name: "남북경협", reason: "트럼프 대통령, '김정은과 아주 좋은 관계, 조만간 만날 것' 발언",
        stocks: [{ name: "인디에프", rate: 12.21 }, { name: "좋은사람들", rate: 8.92 }, { name: "코데즈컴바인", rate: 6.55 }, { name: "일신석재", rate: 4.75 }, { name: "대아티아이", rate: 3.08 }] },
    ],
    features: [
      { name: "지니언스", rate: 29.96, amount: 3760, reason: "암호체계 우려 확산…'양자내성암호' 수혜 기대감 등에 관련주 상한가" },
      { name: "한국정보인증", rate: 29.93, amount: 2855, reason: "암호체계 우려 확산…'양자내성암호' 수혜 기대감 등에 관련주 상한가" },
      { name: "아톤", rate: 29.89, amount: 2368, reason: "암호체계 우려 확산…'양자내성암호' 수혜 기대감 등에 관련주 강세" },
      { name: "한국전자인증", rate: 27.97, amount: 1050, reason: "암호체계 우려 확산…'양자내성암호' 수혜 기대감 등에 관련주 강세" },
      { name: "한컴위드", rate: 24.24, amount: 2415, reason: "암호체계 우려 확산…'양자내성암호' 수혜 기대감 등에 관련주 강세" },
      { name: "에스피소프트", rate: 23.67, amount: 1549, reason: "암호체계 우려 확산…'양자내성암호' 수혜 기대감 등에 관련주 강세" },
      { name: "라온시큐어", rate: 19.38, amount: 799, reason: "암호체계 우려 확산…'양자내성암호' 수혜 기대감 등에 관련주 강세" },
      { name: "케이씨에스", rate: 19.10, amount: 1089, reason: "암호체계 우려 확산…'양자내성암호' 수혜 기대감 등에 관련주 강세" },
      { name: "아이씨티케이", rate: 17.21, amount: 1352, reason: "암호체계 우려 확산…'양자내성암호' 수혜 기대감 등에 관련주 강세" },
      { name: "안랩", rate: 15.81, amount: 2639, reason: "암호체계 우려 확산…'양자내성암호' 수혜 기대감 등에 관련주 강세" },
      { name: "코나아이", rate: 14.14, amount: 1052, reason: "지역화폐 예산확대 소식 등에 관련주 강세" },
      { name: "고려아연", rate: 12.18, amount: 840, reason: "게르마늄 가격 상승 수혜 기대감 등에 강세" },
      { name: "GS", rate: 11.25, amount: 943, reason: "앤트로픽 동해 AI 데이터센터 입주 논의(12/1) 소식 등에 관련주 강세" },
      { name: "삼성에스디에스", rate: 10.08, amount: 5604, reason: "암호체계 우려 확산…'양자내성암호' 수혜 기대감 등에 관련주 강세" },
      { name: "에스피지", rate: 7.86, amount: 2053, reason: "美 빅테크 3사에 휴머노이드 액추에이터 샘플 공급 소식 등에 강세" },
    ],
    highs: [
      { name: "지니언스", rate: 29.96, amount: 3760, reason: "암호체계 우려 확산…'양자내성암호' 수혜 기대감 등에 관련주 상한가" },
      { name: "한국정보인증", rate: 29.93, amount: 2855, reason: "암호체계 우려 확산…'양자내성암호' 수혜 기대감 등에 관련주 상한가" },
      { name: "에스피소프트", rate: 23.67, amount: 1549, reason: "암호체계 우려 확산…'양자내성암호' 수혜 기대감 등에 관련주 강세" },
      { name: "라온시큐어", rate: 19.38, amount: 799, reason: "암호체계 우려 확산…'양자내성암호' 수혜 기대감 등에 관련주 강세" },
      { name: "엑스게이트", rate: 7.26, amount: 3906, reason: "암호체계 우려 확산…'양자내성암호' 수혜 기대감 등에 관련주 강세" },
    ],
  },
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

    comment:
      "오늘 장은 참 당혹스러운 분들이 많았을 것 같습니다\n뭐든 적당히가 없는 국장이네요.\n\n하이닉스는 고점 대비 12%나 반등없이 하락했고 삼성전자는 10%나 하락했네요.\n---\n오픈AI 매출 성장세 둔화가 이유라고 하지만 사실 급하게 반등나온 것에 대한 차익실현 성격이 더 강했다고 봅니다.\n\n지수가 저점대비 20% 넘게 올랐던 상황이니까요.\n\n그나마 강한 재료였던 양자보안 테마의 대장주 엑스게이트, 지니언스 정도 선방한 것 같네요.\n\n낙폭이 과했던 만큼 주말 중 뉴스와 미국장이 중요하겠고요, 오늘 고용동향보고서 발표도 잘 지켜봐야할 것 같습니다.\n\n갑작스런 장에 스트레스 많이 받으셨겠지만 뭐 어쩌겠습니까.. 또 대응해야죠.\n\n강했던 상승세의 첫 투매라 월요일은 강한 반등을 기대해봅니다.",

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
