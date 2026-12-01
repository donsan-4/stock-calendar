/* ============================================================
 * 장전뉴스 데이터 (매일 아침 장 시작 전)
 * ------------------------------------------------------------
 * 가장 쉬운 방법: 스레드에 쓴 장전뉴스 원문을 프로젝트 채팅에 그대로 붙여넣으면
 * Claude가 아래 형식의 하루치 블록으로 바꿔서 PR을 올립니다. (README 참고)
 *
 * 직접 고칠 때는 PREMARKET 맨 위에 하루치 블록을 복사해서 붙여넣고 수정
 *
 *  "YYYY-MM-DD": {
 *    themes: [                       ← ✅ 이슈 + "테마 : 관련주, …" 한 묶음
 *      { name: "반도체",
 *        issues: ["✅ 뒤의 헤드라인", "두 번째 헤드라인(있으면)"],
 *        stocks: ["SK하이닉스", "삼성전자"],
 *        subs: [ { name: "SOFC", stocks: ["범한퓨얼셀"] } ] },   ← 하위 묶음(없으면 생략)
 *    ],
 *    news: [                         ← 뉴스는 제목 + 원문 링크만 (본문 복사·요약 금지)
 *      { title: "기사 제목", url: "https://...", src: "아시아경제" },  ← src 없으면 주소로 자동 표시
 *    ],
 *  },
 *
 * 종목명을 누르면 네이버증권으로 연결됩니다 (data/codes.js, 없으면 네이버 검색).
 * ============================================================ */

window.PREMARKET = {
  "2026-12-01": {
    themes: [
      {
        name: "반도체",
        issues: ["앤트로픽 15% 폭등에 반도체주 '훨훨'…나스닥 1.45%↑"],
        stocks: ["SK하이닉스", "삼성전자", "삼성전기", "주성엔지니어링", "피에스케이홀딩스", "SFA반도체", "두산테스나", "디아이", "와이씨", "심텍", "HPSP", "티엘비", "엑시콘", "제주반도체", "이수페타시스", "대덕전자", "엠케이전자", "티에스이", "한미반도체"],
      },
      {
        name: "양자컴퓨팅/보안",
        issues: ["앤트로픽, 양자내성암호 취약점 발견했나...연구 발표 임박"],
        stocks: ["아이씨티케이", "엑스게이트", "한국첨단소재", "파인텍", "아톤", "라온시큐어", "지니언스", "안랩", "한싹", "에스투더블유", "포톤", "케이씨에스", "한국정보통신", "소프트캠프", "드림시큐리티", "SGA솔루션스", "쏠리드", "우리로"],
      },
      {
        name: "광통신/통신장비",
        issues: ["스페이스X 美 이통시장 진출에 통신장비주 '들썩'"],
        stocks: ["빛과전자", "RFHIC", "케이엠더블유", "광전자", "빛샘전자", "기가레인", "대한광통신", "라이콤", "티엠씨", "이노인스트루먼트", "오이솔루션", "에치에프알", "우리로", "에이스테크", "쏠리드", "머큐리", "에프알텍", "기산텔레콤"],
      },
      {
        name: "2차전지",
        issues: ["국산 전기차 싸진다, 국회 세액공제 가닥…세부조건 막판 조율"],
        stocks: ["삼성SDI", "대주전자재료", "이수스페셜티케미컬", "에코프로", "에코프로비엠", "포스코퓨처엠", "LG에너지솔루션", "에스엠벡셀", "삼기에너지솔루션", "롯데에너지머티리얼즈", "엘앤에프", "엔켐", "에코프로머티", "애경케미칼", "대보마그네틱"],
      },
      {
        name: "우주항공",
        issues: ["테슬라·스페이스X 합병임박…테슬라 주주 20% 웃돈 챙길까?"],
        stocks: ["미래에셋벤처투자", "아주IB투자", "LK삼양", "에이치브이엠", "스피어", "이노스페이스", "비츠로넥스텍", "센서뷰", "나라스페이스", "세아베스틸지주", "켄코아에어로스페이스", "인텔리안테크", "쎄트렉아이", "컨텍", "AP위성"],
      },
      {
        name: "전력설비/전선",
        issues: [
          "블룸에너지, 스페이스X AI 데이터센터 전력 공급…장 막판 18% 급등",
          "'세계 점유율 1위' 앤트로픽, 동해 AIDC 입주 유력",
        ],
        stocks: ["LS ELECTRIC", "효성중공업", "HD현대일렉트릭", "산일전기", "가온전선", "지엔씨에너지", "대원전선", "KBI메탈", "대한전선", "LS에코에너지", "LS마린솔루션", "제룡전기", "일진전기", "서전기전", "제일일렉트릭", "제룡산업", "비츠로테크"],
        subs: [
          { name: "SOFC", stocks: ["범한퓨얼셀", "비나텍", "두산퓨얼셀", "코세스", "한선엔지니어링", "미코", "LS머트리얼즈", "덕양에너젠", "아모센스"] },
          { name: "GS그룹", stocks: ["자이에스앤디", "GS", "엘리스", "GS건설", "지엔씨에너지", "GS글로벌"] },
        ],
      },
    ],
    news: [
      { title: "AI주 강세에 일제히 상승 마감…나스닥 1.45% ↑[뉴욕증시]", url: "https://n.news.naver.com/mnews/article/277/0005849908", src: "아시아경제" },
      { title: "스페이스X, 텍사스 초대형 데이터센터에 블룸에너지의 전력 시스템 도입 예정", url: "https://www.bloomberg.com/news/articles/2026-11-30/spacex-to-use-bloom-energy-systems-at-massive-texas-data-center", src: "블룸버그" },
      { title: "앤트로픽, 양자내성암호 취약점 발견했나...연구 발표 임박", url: "https://www.aitimes.com/news/articleView.html?idxno=217957" },
      { title: "[단독] GS그룹 강원 동해시에 조성 중인 AI데이터센터에 임차인으로 클로드 개발사 앤트로픽 협상중", url: "https://www.hankyung.com/article/202611309282i" },
      { title: "증안펀드, 삼성자산운용이 맡는다", url: "https://n.news.naver.com/mnews/article/648/0000053116?sid=101" },
      { title: "대당 ‘2000억’인데 없어서 못 판다…美 데이터센터가 쓸어가는 K-터빈", url: "https://www.mk.co.kr/news/business/12221590" },
      { title: "애플, 아이메시지 넘어 맥 통신에도 'PQC 방패'", url: "https://n.news.naver.com/mnews/article/293/0000094049?sid=105" },
      { title: "[단독] 최태원의 승부수 … 美관세 피하고 현지 AI수요에 발빠른 대응", url: "https://n.news.naver.com/mnews/article/009/0005771157?sid=101" },
      { title: "[이슈 분석] RSA-2048 해독설에 글로벌 암호학계 긴장…국내 전문가들 “국가 양자보안 전략 서둘러야”", url: "https://www.dailysecu.com/news/articleView.html?idxno=209856" },
      { title: "[단독] 앤트로픽은 왜 강원도를 택했나…\"전기 남아돌고 주민 반발 적어\"", url: "https://n.news.naver.com/mnews/article/015/0005360129?rc=N&ntype=RANKING&sid=001" },
      { title: "[단독] 외교부 메일 첨부파일도 샜다… 주민번호·국외계좌번호 줄줄", url: "https://n.news.naver.com/mnews/article/009/0005771167?rc=N&ntype=RANKING&sid=001" },
      { title: "청약률 95.7% 달성으로 48억7000만원 실탄 장전…이렘, 반도체용 고순도 STS 강관 증산·원자재 선점 본격화", url: "https://www.thefairnews.co.kr/news/articleView.html?idxno=96004" },
      { title: "[소캠 관련주] AI 서버 메모리 수요 확대에 기판·검사장비주 주목", url: "https://yeouidonews.com/news/18?ref=p83f841fc12bfb&from=copy" },
      { title: "콩고 '수출 중단' 예고에 양극재 원료 코발트 30%↑…K-배터리 촉각", url: "https://n.news.naver.com/mnews/article/421/0009316586" },
      { title: "\"김용범에 자본시장 개혁 전권 주겠다\"", url: "https://n.news.naver.com/mnews/article/015/0005359627?sid=100" },
      { title: "폴더블만 성장…주름 잡기 나선 삼성·화웨이·애플, 승부처는 '힌지'", url: "https://www.g-enews.com/view.php?ud=20261130145259391227fa31d75c_1" },
      { title: "[단독] 자석부터 갈고리까지… 삼성전자, 로봇 손 기술 선점 속도", url: "https://v.daum.net/v/20261130161700159" },
      { title: "LG엔솔, ‘선택과 집중’으로 실적 개선…ESS 성장세 확대", url: "https://www.edaily.co.kr/News/Read?newsId=01108646645650968&mediaCodeNo=257" },
      { title: "배터리 통째로 갈아 끼운다…현대차, 中서 배터리 바꿔 타는 전기차 예고", url: "https://n.news.naver.com/article/029/0003061791" },
      { title: "삼현, 북미 최상위 휴머노이드 기업 핵심 액추에이터 모듈 단독 수주", url: "https://www.financialpost.co.kr/news/articleView.html?idxno=303856" },
      { title: "나이벡, ‘제노가이드’ 美FDA 판매 허가...조직재생 바이오소재 사업 확대", url: "https://www.paxetv.com/news/articleView.html?idxno=288183" },
      { title: "휴머노이드 '손 기술' 경쟁, 유니켐 전자피부 재조명", url: "https://www.thebell.co.kr/front/newsview.asp?code=0400&key=202611300850198520105361&sicode=01" },
      { title: "현대차·기아, 모바일 로봇 ‘모베드’ 양산 1호 인도…로봇 사업화 본격화", url: "https://www.etoday.co.kr/news/view/2654520" },
      { title: "배터리 핵심 원료 리튬만 골라낸다…GIST, 복합분리막 개발", url: "https://www.jnilbo.com/news/articleView.html?idxno=90000087901" },
      { title: "씨메스, 삼성 자회사 레인보우로보틱스와 휴머노이드 상용화 추진…'로봇 눈·두뇌' 공동 개발", url: "https://www.datatooza.com/article/202611301007247950661c44de84_80" },
      { title: "[단독] 한미반도체, 옵틱스 TC 본더 내년 출시…광패키징 시장 정조준", url: "https://www.bloter.net/news/articleView.html?idxno=679969" },
      { title: "한미약품, 비만치료제 '에페' 초도 물량 100억원어치 소진…처방 한 달 만", url: "https://thepharmanews.net/article/hanmiyakpum-bimanchiryoje-epe-chodo-mullyang-100eogwoneochi-sojin-cheobang-han" },
      { title: "증안펀드 규모 확대키로…기존 10.7조원 오늘부터 납입", url: "https://naver.me/xZKnDXkW" },
      { title: "구글 AI 수장 \"최근 성능 개선은 AI 스스로 이룬 것\"", url: "https://biz.sbs.co.kr/article/20000349630?division=NAVER" },
      { title: "에스피지, 삼성 휴머노이드 '하드웨어 양산 핵심' 등극…'국내 유일' 정밀감속기 3종 '주목'", url: "http://www.newsprime.co.kr/news/article.html?no=757017" },
      { title: "삼성, 美 테일러 2공장 양산 4년 앞당긴다…AI 반도체 수주에 증설 속도", url: "https://www.newspim.com/news/view/20261130000601" },
      { title: "테슬라 AI5 칩, 차량보다 옵티머스 먼저 간다…차량 탑재는 2028년 이후?", url: "https://www.digitaltoday.co.kr/news/articleView.html?idxno=719096" },
      { title: "빛과전자, KF-21 광부품 24개 시험 통과…6G 사양 충족", url: "https://www.bloter.net/news/articleView.html?idxno=680040" },
      { title: "최대주주 지분 78% 담보로 묶인 파버나인, 경영권 매각 추진", url: "https://n.news.naver.com/mnews/article/366/0001208285?sid=101" },
    ],
  },
};
