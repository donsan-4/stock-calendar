/* ============================================================
 * 주요일정 데이터
 * ------------------------------------------------------------
 * 새 일정 추가 방법: 아래 EVENTS 배열에 한 줄 추가
 *   { date: "2026-12-04", title: "美) 11월 고용동향보고서", mark: true, cat: "us" },
 *
 * cat(카테고리) 값
 *   us      : 美 경제지표
 *   fed     : 통화정책 (FOMC 등)
 *   kr      : 국내 지표·정책
 *   earn    : 실적발표
 *   conf    : 컨퍼런스·전시
 *   issue   : 기업·이슈
 *   ipo     : 상장·공모
 *   index   : 지수·리밸런싱
 *
 * 선택 항목
 *   hot: true      → 빨간색 핵심 일정 (상단 고정 + 강조)
 *   until: "날짜"  → 여러 날 이어지는 일정 (예: 공모청약)
 *   time: "22:30"  → 시간 표시 (한국 일정용)
 *   et: "14:00"    → 미국 동부시각. 화면에 '한국 12.10(목) 04:00'으로 자동 변환(서머타임 자동)
 *   et: "장전" / "장후" → 美 실적 개장 전·장마감 후 발표 (한국 시각 자동)
 *   mark: true     → 형광펜 강조 (월간 주요일정에 들어간 일정)
 * ============================================================ */

window.EVENT_CATEGORIES = {
  us:    { label: "美 경제지표",   color: "#3b82f6" },
  fed:   { label: "통화정책",      color: "#e11d48" },
  kr:    { label: "국내 지표·정책", color: "#0d9488" },
  earn:  { label: "실적발표",      color: "#16a34a" },
  conf:  { label: "컨퍼런스·전시",  color: "#8b5cf6" },
  issue: { label: "기업·이슈",     color: "#f59e0b" },
  ipo:   { label: "상장·공모",     color: "#ec4899" },
  index: { label: "지수·리밸런싱",  color: "#64748b" },
};

window.EVENTS = [
  // ── 11/30(월) ──
  { date: "2026-11-30", title: "美 사이버먼데이", cat: "issue" },
  { date: "2026-11-30", title: "MSCI 지수 재조정(리밸런싱)", cat: "index" },
  { date: "2026-11-30", title: "AWS re:Invent (세계 최대 규모 클라우드 컨퍼런스)", cat: "conf" },
  { date: "2026-11-30", title: "금융위원회, 금융권 시장안정 긴급 점검회의", cat: "kr", hot: true },
  { date: "2026-11-30", title: "유캐스트 신규 상장 (이동통신 장비 전문 제조업체)", cat: "ipo" },
  { date: "2026-11-30", title: "전국법관대표회의, 하반기 정기회의", cat: "kr" },
  { date: "2026-11-30", title: "방산 전시회 I/ITSEC", cat: "conf" },
  { date: "2026-11-30", title: "KB금융, 차기 국민은행장 결정", cat: "issue" },
  { date: "2026-11-30", title: "10월 산업활동동향", cat: "kr" },

  // ── 12/1(화) ──
  { date: "2026-12-01", title: "테슬라, 휴머노이드 서밋서 옵티머스(Optimus) 공개", mark: true, cat: "issue", hot: true },
  { date: "2026-12-01", title: "美) 11월 ISM 제조업지수", cat: "us" },
  { date: "2026-12-01", title: "젠슨 황 엔비디아 CEO, 美 하원 출석", mark: true, cat: "issue", hot: true },
  { date: "2026-12-01", title: "엔비디아 GTC 워싱턴", cat: "conf" },
  { date: "2026-12-01", title: "실리콘밸리 휴머노이드 서밋", mark: true, cat: "conf" },
  { date: "2026-12-01", title: "UBS 글로벌 테크놀로지 & AI 컨퍼런스", cat: "conf" },
  { date: "2026-12-01", title: "美) 마벨 테크놀로지 실적발표", cat: "earn" },
  { date: "2026-12-01", title: "유럽연합(EU), 하이브리드 자동차 관련 세이프가드 조치", cat: "issue" },
  { date: "2026-12-01", title: "11월 수출입동향", mark: true, cat: "kr", hot: true },
  { date: "2026-12-01", title: "10월 온라인쇼핑동향", cat: "kr" },
  { date: "2026-12-01", until: "2026-12-02", title: "엔키화이트햇 공모청약 (정보보안 전문업체)", cat: "ipo" },

  // ── 12/2(수) ──
  { date: "2026-12-02", title: "美) 11월 ADP 취업자 변동", cat: "us" },
  { date: "2026-12-02", title: "美) 주간 MBA 모기지 신청건수", cat: "us" },
  { date: "2026-12-02", title: "美) 주간 원유재고", cat: "us" },
  { date: "2026-12-02", title: "美) 메이시스, 세일즈포스, 스노우플레이크 실적발표", cat: "earn" },
  { date: "2026-12-02", title: "2026 상하이 오토메카니카 자동차 부품 박람회", cat: "conf" },
  { date: "2026-12-02", title: "유럽 반도체·전자산업 포럼 (EFECS 2026)", cat: "conf" },
  { date: "2026-12-02", title: "2027년도 정부 예산안 처리 시한", cat: "kr" },
  { date: "2026-12-02", title: "2026 대한민국 소프트웨어대전", cat: "conf" },
  { date: "2026-12-02", title: "제이알글로벌리츠, 사채권자집회 개최", cat: "issue" },
  { date: "2026-12-02", title: "11월 소비자물가동향", cat: "kr" },

  // ── 12/3(목) ──
  { date: "2026-12-03", title: "美) 11월 ISM 비제조업지수", cat: "us" },
  { date: "2026-12-03", title: "美) 주간 신규 실업수당 청구건수", cat: "us" },
  { date: "2026-12-03", title: "젠슨 황 엔비디아 CEO, 美 상원 청문회 출석", cat: "issue", hot: true },
  { date: "2026-12-03", title: "테슬라 연례 주주총회", cat: "issue" },
  { date: "2026-12-03", title: "2026 기후테크·기후에너지환경 R&D 컨퍼런스", cat: "conf" },
  { date: "2026-12-03", title: "상해 에너지 저장기술 박람회 (ES Shanghai 2026)", cat: "conf" },
  { date: "2026-12-03", title: "2026 중국 조선해양산업 전시회", cat: "conf" },
  { date: "2026-12-03", title: "2026 베트남 호치민 세미콘 박람회", cat: "conf" },
  { date: "2026-12-03", title: "BTS 월드투어 Arirang 방콕", cat: "issue" },
  { date: "2026-12-03", title: "조이시티, '프리스타일 풋볼2' 글로벌 정식 출시", cat: "issue" },
  { date: "2026-12-03", title: "'Sh수협은행, 상상인증권 인수 추진' 관련 재공시 기한", cat: "issue" },

  // ── 12월 주요일정 ──
  { date: "2026-12-04", title: "美) 11월 고용동향보고서", mark: true, cat: "us" },
  { date: "2026-12-04", title: "美 반도체·태양광 핵심 원료 폴리실리콘 파생상품 15% 관세 부과", mark: true, cat: "issue" },
  { date: "2026-12-07", title: "휴머노이드 로봇 국제학술대회 IEEE-RAS", mark: true, cat: "conf" },
  { date: "2026-12-07", title: "美 D램 담합 집단소송, 답변서 제출 기한", cat: "issue" },
  { date: "2026-12-07", title: "중국 주하이 에어쇼", cat: "conf" },
  { date: "2026-12-07", title: "美) 3년물 국채 입찰", cat: "us" },
  { date: "2026-12-08", title: "美) 10년물 국채 입찰", et: "13:00", cat: "us" },
  { date: "2026-12-08", title: "美) 에어로바이런먼트(드론) 실적발표", et: "장후", cat: "earn" },
  { date: "2026-12-08", title: "스페이스X 상장 후 180일 보호예수 해제", cat: "issue", hot: true },
  { date: "2026-12-08", title: "마이크로소프트 연례 주주총회", cat: "issue" },
  { date: "2026-12-08", title: "Q2B26 × 시카고 퀀텀 서밋(양자)", cat: "conf" },
  { date: "2026-12-08", title: "국제지상군방위산업전시회", cat: "conf" },
  { date: "2026-12-08", title: "SK하이닉스 중국 충칭공장 지분매각 관련 재공시 기한", cat: "issue" },
  { date: "2026-12-08", until: "2026-12-09", title: "마더스제약 공모청약 (완제의약품 제조)", cat: "ipo" },
  { date: "2026-12-09", title: "美) FOMC 회의 발표", et: "14:00", mark: true, cat: "fed" },
  { date: "2026-12-09", title: "美) 브로드컴 실적발표", et: "장후", mark: true, cat: "earn" },
  { date: "2026-12-09", title: "美) 어도비 실적발표", et: "장후", mark: true, cat: "earn" },
  { date: "2026-12-09", title: "바클레이스 글로벌 테크놀로지 컨퍼런스", until: "2026-12-10", cat: "conf" },
  { date: "2026-12-09", title: "2026 일본 세미콘 반도체 전시회", cat: "conf" },
  { date: "2026-12-09", title: "정부 제2우주센터 입지 의결", cat: "kr" },
  { date: "2026-12-09", title: "금융위, 자본시장법 하위법규 개정안 시행", cat: "kr" },
  { date: "2026-12-09", title: "한화에어로스페이스·한화, 호주 오스탈 美 사업부 인수 재공시 기한", cat: "issue" },
  { date: "2026-12-09", until: "2026-12-11", title: "2026 코리아 테크 페스티벌", cat: "conf" },
  { date: "2026-12-09", until: "2026-12-10", title: "다비오 공모청약", cat: "ipo" },
  { date: "2026-12-10", title: "인터엑스 공모청약", cat: "ipo" },
  { date: "2026-12-10", title: "대만) TSMC 11월 매출", mark: true, cat: "earn" },
  { date: "2026-12-10", title: "美) 11월 소비자물가지수(CPI)", et: "08:30", mark: true, cat: "us" },
  { date: "2026-12-10", title: "美) 시에나(광통신) 실적발표", et: "장전", cat: "earn" },
  { date: "2026-12-10", title: "美) 코스트코 실적발표", et: "장후", cat: "earn" },
  { date: "2026-12-10", title: "美) 30년물 국채 입찰", et: "13:00", cat: "us" },
  { date: "2026-12-10", title: "삼성전자, 첫 AI 스마트안경 '인텔리전트 아이웨어' 출시", mark: true, cat: "issue" },
  { date: "2026-12-10", title: "선물·옵션 동시만기일", mark: true, cat: "index", hot: true },
  { date: "2026-12-10", title: "美 텍사스 전력망(ERCOT), 데이터센터 영향 검토 보고서 발표", cat: "issue" },
  { date: "2026-12-10", title: "체코 부총리 방한 (신규 원전 시공사 선정·원전 협력)", cat: "issue" },
  { date: "2026-12-11", title: "코스피200·코스닥150 정기변경 리밸런싱", mark: true, cat: "index" },
  { date: "2026-12-11", title: "美) 연방정부 임시예산안 만료일", cat: "us", hot: true },
  { date: "2026-12-11", title: "12월 1~10일 수출입동향", cat: "kr" },
  { date: "2026-12-11", title: "엔키화이트햇 신규 상장 (정보보안)", cat: "ipo" },
  { date: "2026-12-11", until: "2026-12-14", title: "데스틴파워 공모청약 (전력변환장치)", cat: "ipo" },
  { date: "2026-12-12", title: "미국 혈액학회(ASH 2026)", mark: true, cat: "conf" },
  { date: "2026-12-16", title: "IEEE 국제 로봇 및 생체모방 학회(ROBIO)", mark: true, cat: "conf" },
  { date: "2026-12-17", title: "美) 마이크론테크놀로지 실적발표", et: "장후", mark: true, cat: "earn" },
  { date: "2026-12-12", title: "카카오게임즈, '패스 오브 엑자일 2' 출시", cat: "issue" },
  { date: "2026-12-13", until: "2026-12-14", title: "李 대통령 G20 정상회의 참석·페루 공식방문", cat: "kr" },
  { date: "2026-12-14", title: "OPEC 월간 보고서", cat: "issue" },
  { date: "2026-12-14", title: "美) 오라클 실적발표", et: "장후", mark: true, cat: "earn" },
  { date: "2026-12-14", until: "2026-12-15", title: "제논 공모청약 (기업용 생성형 AI)", cat: "ipo" },
  { date: "2026-12-15", title: "美) 11월 생산자물가지수(PPI)", et: "08:30", mark: true, cat: "us" },
  { date: "2026-12-15", title: "美) 12월 S&P 제조업·서비스업 PMI 예비치", et: "09:45", cat: "us" },
  { date: "2026-12-15", title: "정부 대국민 AI 서비스 '모두의 AI' 정식 서비스 (SKT·KT·카카오)", mark: true, cat: "kr" },
  { date: "2026-12-15", title: "한컴, AI 업무 플랫폼 '노마디안' 美 오픈 베타", cat: "issue" },
  { date: "2026-12-16", title: "美) 11월 소매판매", et: "08:30", mark: true, cat: "us" },
  { date: "2026-12-16", title: "KT, KT클라우드 조단위 투자유치 보도 재공시 기한", cat: "issue" },
  { date: "2026-12-17", title: "유로존) ECB 기준금리 결정", time: "22:15", cat: "fed" },
  { date: "2026-12-17", title: "英) 영란은행(BOE) 기준금리 결정", time: "21:00", cat: "fed" },
  { date: "2026-12-17", title: "美) 나이키 실적발표", et: "장후", cat: "earn" },
  { date: "2026-12-17", title: "러트닉 美 상무장관 상원 은행위 청문회 (엔비디아 대중 우회 수출·메가스피드)", mark: true, cat: "issue" },
  { date: "2026-12-17", title: "美 텍사스 공공사업위원회(PUCT), 데이터센터 검토 결과 논의", cat: "issue" },
  { date: "2026-12-17", title: "북극항로 특별법 시행", mark: true, cat: "kr" },
  { date: "2026-12-17", title: "'통합 대한항공' 출범", cat: "issue" },
  { date: "2026-12-17", title: "SK하이닉스 일본 반도체 공장 보도 재공시 기한", cat: "issue" },
  { date: "2026-12-17", title: "HD현대중공업 美 조선소 인수 후보 압축 보도 재공시 기한", cat: "issue" },
  { date: "2026-12-17", title: "한미사이언스 최대주주 지분 매각 추진 보도 재공시 기한", cat: "issue" },
  { date: "2026-12-17", until: "2026-12-18", title: "피지티 공모청약 (이차전지 전해질)", cat: "ipo" },
  { date: "2026-12-18", title: "日) 일본은행(BOJ) 기준금리 결정", mark: true, cat: "fed" },
  { date: "2026-12-18", title: "美) 선물·옵션 동시만기일(쿼드러플 위칭)", mark: true, cat: "index" },
  { date: "2026-12-18", title: "다비오 신규 상장 (AI 공간데이터)", cat: "ipo" },
  { date: "2026-12-14", title: "삼성전자, 4나노 CPO(공동광학패키징)용 통합 광엔진 연구 성과 발표", mark: true, cat: "issue" },
  { date: "2026-12-14", until: "2026-12-15", title: "엠디에스코리아 공모청약 (간편식 제조)", cat: "ipo" },
  { date: "2026-12-14", title: "아시아나항공 거래정지 (대한항공 흡수합병)", cat: "issue" },
  { date: "2026-12-15", title: "SK하이닉스 20조원 자사주 매입 종료 예정", mark: true, cat: "issue" },
  { date: "2026-12-15", title: "국가별 ESS 설치량 데이터", cat: "issue" },
  { date: "2026-12-16", title: "삼성전자 하반기 글로벌 전략회의", cat: "issue" },
  { date: "2026-12-16", title: "분산에너지 활성화 특별법 개정 시행", cat: "kr" },
  { date: "2026-12-16", title: "2026 인공지능 반도체 미래기술 컨퍼런스", cat: "conf" },
  { date: "2026-12-16", title: "에스투더블유, AI 모의해킹 플랫폼 '아트라' 출시", cat: "issue" },
  { date: "2026-12-18", title: "S&P500·나스닥100 정기 리밸런싱 (장마감 반영)", mark: true, cat: "index" },
  { date: "2026-12-18", title: "美) 생물보안법 우려 바이오기업 명단 발표 시한", mark: true, cat: "issue" },
  { date: "2026-12-21", title: "앤트로픽 나스닥100 편입", mark: true, cat: "index" },
  { date: "2026-12-15", title: "앤트로픽 첫 보호예수 해제 (약 3억주)", mark: true, cat: "issue" },
  { date: "2026-12-15", title: "G20 미중 정상 만찬 (무역휴전 연장 여부)", mark: true, cat: "issue" },
  { date: "2026-12-15", title: "11월 수출입물가지수·무역지수(잠정)", cat: "kr" },
  { date: "2026-12-16", title: "대한항공·아시아나 합병기일", cat: "issue" },
  { date: "2026-12-22", title: "美) 20년물 국채 입찰", et: "13:00", cat: "us" },
  { date: "2026-12-28", title: "美) 2년물·5년물 국채 입찰", cat: "us" },
  { date: "2026-12-23", title: "美) 11월 개인소득·개인소비지출(PCE)", et: "08:30", mark: true, cat: "us" },
  { date: "2026-12-29", title: "中, 로봇 핵심 부품·기술 수출통제", mark: true, cat: "issue" },
  { date: "2026-12-29", title: "美) 7년물 국채 입찰", et: "13:00", cat: "us" },
  { date: "2026-12-30", title: "美) FOMC 의사록 공개", et: "14:00", mark: true, cat: "fed" },
  { date: "2027-01-06", until: "2027-01-09", title: "CES 2027", mark: true, cat: "conf" },
  { date: "2027-01-11", until: "2027-01-14", title: "JP모건 헬스케어 컨퍼런스", mark: true, cat: "conf" },
];
