/* ============================================================
 * 장전뉴스 데이터 (매일 아침 장 시작 전)
 * ------------------------------------------------------------
 * 가장 쉬운 방법: 아침에 모은 뉴스(제목 + 링크)를 프로젝트 채팅에 그대로 붙여넣으면
 * Claude가 뉴스마다 테마·섹터를 붙여(모르면 "미분류") 아래 형식으로 바꾸고 PR을 올립니다.
 *
 * 직접 고칠 때는 PREMARKET 맨 위에 하루치 블록을 복사해서 붙여넣고 수정
 *
 *  "YYYY-MM-DD": {
 *    news: [                         ← 제목 + 원문 링크만 (본문 복사·요약 금지)
 *      { theme: "반도체", title: "기사 제목", url: "https://...", src: "아시아경제" },
 *    ],                                 theme 없으면 미분류, src 없으면 주소로 자동 표시
 *  },
 *
 * 화면에서는 같은 theme끼리 묶어서, 기사 많은 테마부터 보여줍니다 (미분류는 맨 아래).
 * ============================================================ */

window.PREMARKET = {
  "2026-12-02": {
    news: [
      { theme: "증시·정책", title: "뉴욕증시, AI주 강세에 상승…나스닥 1.31% ↑", url: "https://www.newsis.com/view/NISX20261202_0003891569" },
      { theme: "증시·정책", title: "블랙록, 7주 만에 美 주식 '비중 확대'…AI 기술주 급락에 매수 기회", url: "https://www.news1.kr/world/international-economy/6372665" },
      { theme: "반도체", title: "美 AI주 5000억달러 랠리…필라델피아 반도체지수 4.71% 급등", url: "https://www.news1.kr/world/international-economy/6372660" },
      { theme: "전력·에너지", title: "블룸에너지 또 폭등…스페이스X 데이터센터 전력공급자에 선정", url: "https://www.mediapen.com/news/view/1141626", src: "미디어펜" },
      { theme: "지정학·유가", title: "국제유가 5% 급등…호르무즈 유조선 3척 기뢰 충돌·수요 회복", url: "https://www.news1.kr/world/international-economy/6372653" },
      { theme: "금리·환율", title: "미 국채 10년물 금리 5% 재돌파…고용·제조업 호조에 추가 긴축 베팅", url: "https://www.news1.kr/world/international-economy/6372655" },
      { theme: "반도체", title: "젠슨 황 \"앨리스 황, 스파이라 생각 안 해\"…美하원 \"유출 규명\"(종합)", url: "https://www.news1.kr/world/usa-canada/6372630" },
      { theme: "반도체", title: "트럼프 \"'불륜녀 中첩자인줄 몰랐다' 젠슨황 발언 진실해보여\"", url: "https://www.yna.co.kr/view/AKR20261202005100071?input=1195m" },
      { theme: "관세·통상", title: "트럼프 \"日·韓서 만들면 엄청난 관세…관세 없으면 美 웃음거리\"", url: "https://www.news1.kr/world/usa-canada/6372664" },
      { theme: "미분류", title: "상원 56석 美민주당도 척 슈머가 이끈다…\"트럼프 해악 맞설것\"(종합)", url: "https://www.newsis.com/view/NISX20261202_0003891550" },
      { theme: "지정학·유가", title: "트럼프, 이스라엘 새 총리 후보와 첫 통화…'이란 전쟁' 시계 멈추나", url: "https://www.mt.co.kr/world/2026/12/01/2026120123401310223" },
      { theme: "반도체", title: "인텔 다음은 엔비디아?…트럼프 \"정부 지분 인수 검토\"", url: "https://n.news.naver.com/article/015/0005360692" },
      { theme: "증시·정책", title: "증권금융 \"PBR 0.85배 증안펀드 가동, 사실 아냐\"", url: "https://www.news1.kr/finance/general-stock/6372580" },
      { theme: "반도체", title: "SK하이닉스 “美 D램 공장 연내 착공 추진 사실 없어”", url: "https://www.edaily.co.kr/News/Read?newsId=04106566645674256" },
      { theme: "반도체", title: "[단독] SK하이닉스 美 IPO 겨냥 증권집단소송 본격화", url: "https://www.the-today.com/news/articleView.html?idxno=94426", src: "더투데이" },
      { theme: "반도체", title: "\"추세 반등 시작?\"…삼전닉스 4일 연속 상승에 투심 '꿈틀'", url: "https://www.hankyung.com/article/2026120123066" },
      { theme: "지정학·유가", title: "김정은 \"북중관계 발전, 제1전략사업\"…시진핑 \"北 확고히 지지\"", url: "https://www.yna.co.kr/view/AKR20261201190400083?input=1195m" },
      { theme: "미분류", title: "'예산안 처리 D-1' 심야 회동에도 여야 협상 최종 불발…2일 재협상", url: "https://www.news1.kr/politics/assembly/6372644" },
      { theme: "미분류", title: "[단독] AI가 못 읽게 수능 시험지에 워터마크 삽입…내년 모평 적용", url: "https://v.daum.net/v/20261202050310415?sicode=01" },
    ],
  },
  "2026-12-01": {
    news: [
      { theme: "지정학·유가", title: "11월 유가 20% 급락…중동 원유 공급 회복에 OPEC+ 내부 균열", url: "https://www.news1.kr/world/usa-canada/6371167" },
      { theme: "지정학·유가", title: "이란 안보수장 \"美 공격시 역내 데이터센터 보복…대공황 파국\"(종합)", url: "https://www.news1.kr/world/middleeast-africa/6371190" },
      { theme: "반도체", title: "젠슨황 美하원 청문회 정보委 제외…여야 4명만 비공개 질의", url: "https://www.yna.co.kr/view/AKR20261201003000071?input=1195m" },
      { theme: "반도체", title: "엔비디아, 신설 준법감시 책임자도 젠슨 황에 직보…지배구조 논란", url: "https://www.news1.kr/world/usa-canada/6371171" },
      { theme: "증시·정책", title: "MSCI 변경에 코스피200 급등…파생상품 투자자 '501배 잭팟'", url: "https://www.hankyung.com/article/2026113002411" },
      { theme: "증시·정책", title: "증시 구원투수 '증안펀드' 20조 실탄 확대…곳간 부담 고민하는 증권사", url: "https://www.news1.kr/finance/general-stock/6371118" },
      { theme: "반도체", title: "11월 D램 가격 1.8% 상승…낸드는 23개월 만에 하락 전환", url: "https://www.yna.co.kr/view/AKR20261130168000003?input=copy" },
      { theme: "증시·정책", title: "외국인 2.9조 ‘폭풍 매수’에 코스피 6% 급등…SK하이닉스 11%↑", url: "https://biz.heraldcorp.com/article/10954336?ref=naver" },
      { theme: "AI·데이터센터", title: "[단독] 앤트로픽은 왜 강원도를 택했나…\"전기 남아돌고 주민 반발 적어\"", url: "https://www.hankyung.com/article/2026113098371" },
      { theme: "미분류", title: "법관대표회의 \"재판 독립 뿌리째 흔드는 부당한 탄핵 반대\"(종합2보)", url: "https://www.news1.kr/society/court-prosecution/6371138" },
      { theme: "2차전지·전기차", title: "전기차 생산세액공제·종부세 실거주 차등…세법 개정안 與 주도 통과", url: "https://www.news1.kr/politics/assembly/6371037" },
      { theme: "지정학·유가", title: "김정은, 리설주와 전용열차로 방중…조용원·최선희 수행", url: "https://www.yna.co.kr/view/AKR20261201010300504?input=1195m" },
      { theme: "증시·정책", title: "AI주 강세에 일제히 상승 마감…나스닥 1.45% ↑[뉴욕증시]", url: "https://n.news.naver.com/mnews/article/277/0005849908", src: "아시아경제" },
      { theme: "전력·에너지", title: "스페이스X, 텍사스 초대형 데이터센터에 블룸에너지의 전력 시스템 도입 예정", url: "https://www.bloomberg.com/news/articles/2026-11-30/spacex-to-use-bloom-energy-systems-at-massive-texas-data-center", src: "블룸버그" },
      { theme: "양자·보안", title: "앤트로픽, 양자내성암호 취약점 발견했나...연구 발표 임박", url: "https://www.aitimes.com/news/articleView.html?idxno=217957" },
      { theme: "AI·데이터센터", title: "[단독] GS그룹 강원 동해시에 조성 중인 AI데이터센터에 임차인으로 클로드 개발사 앤트로픽 협상중", url: "https://www.hankyung.com/article/202611309282i" },
      { theme: "증시·정책", title: "증안펀드, 삼성자산운용이 맡는다", url: "https://n.news.naver.com/mnews/article/648/0000053116?sid=101" },
      { theme: "전력·에너지", title: "대당 ‘2000억’인데 없어서 못 판다…美 데이터센터가 쓸어가는 K-터빈", url: "https://www.mk.co.kr/news/business/12221590" },
      { theme: "양자·보안", title: "애플, 아이메시지 넘어 맥 통신에도 'PQC 방패'", url: "https://n.news.naver.com/mnews/article/293/0000094049?sid=105" },
      { theme: "AI·데이터센터", title: "[단독] 최태원의 승부수 … 美관세 피하고 현지 AI수요에 발빠른 대응", url: "https://n.news.naver.com/mnews/article/009/0005771157?sid=101" },
      { theme: "양자·보안", title: "[이슈 분석] RSA-2048 해독설에 글로벌 암호학계 긴장…국내 전문가들 “국가 양자보안 전략 서둘러야”", url: "https://www.dailysecu.com/news/articleView.html?idxno=209856" },
      { theme: "양자·보안", title: "[단독] 외교부 메일 첨부파일도 샜다… 주민번호·국외계좌번호 줄줄", url: "https://n.news.naver.com/mnews/article/009/0005771167?rc=N&ntype=RANKING&sid=001" },
      { theme: "반도체", title: "청약률 95.7% 달성으로 48억7000만원 실탄 장전…이렘, 반도체용 고순도 STS 강관 증산·원자재 선점 본격화", url: "https://www.thefairnews.co.kr/news/articleView.html?idxno=96004" },
      { theme: "반도체", title: "[소캠 관련주] AI 서버 메모리 수요 확대에 기판·검사장비주 주목", url: "https://yeouidonews.com/news/18?ref=p83f841fc12bfb&from=copy" },
      { theme: "2차전지·전기차", title: "콩고 '수출 중단' 예고에 양극재 원료 코발트 30%↑…K-배터리 촉각", url: "https://n.news.naver.com/mnews/article/421/0009316586" },
      { theme: "증시·정책", title: "\"김용범에 자본시장 개혁 전권 주겠다\"", url: "https://n.news.naver.com/mnews/article/015/0005359627?sid=100" },
      { theme: "미분류", title: "폴더블만 성장…주름 잡기 나선 삼성·화웨이·애플, 승부처는 '힌지'", url: "https://www.g-enews.com/view.php?ud=20261130145259391227fa31d75c_1" },
      { theme: "로봇", title: "[단독] 자석부터 갈고리까지… 삼성전자, 로봇 손 기술 선점 속도", url: "https://v.daum.net/v/20261130161700159" },
      { theme: "2차전지·전기차", title: "LG엔솔, ‘선택과 집중’으로 실적 개선…ESS 성장세 확대", url: "https://www.edaily.co.kr/News/Read?newsId=01108646645650968&mediaCodeNo=257" },
      { theme: "2차전지·전기차", title: "배터리 통째로 갈아 끼운다…현대차, 中서 배터리 바꿔 타는 전기차 예고", url: "https://n.news.naver.com/article/029/0003061791" },
      { theme: "로봇", title: "삼현, 북미 최상위 휴머노이드 기업 핵심 액추에이터 모듈 단독 수주", url: "https://www.financialpost.co.kr/news/articleView.html?idxno=303856" },
      { theme: "바이오", title: "나이벡, ‘제노가이드’ 美FDA 판매 허가...조직재생 바이오소재 사업 확대", url: "https://www.paxetv.com/news/articleView.html?idxno=288183" },
      { theme: "로봇", title: "휴머노이드 '손 기술' 경쟁, 유니켐 전자피부 재조명", url: "https://www.thebell.co.kr/front/newsview.asp?code=0400&key=202611300850198520105361&sicode=01" },
      { theme: "로봇", title: "현대차·기아, 모바일 로봇 ‘모베드’ 양산 1호 인도…로봇 사업화 본격화", url: "https://www.etoday.co.kr/news/view/2654520" },
      { theme: "2차전지·전기차", title: "배터리 핵심 원료 리튬만 골라낸다…GIST, 복합분리막 개발", url: "https://www.jnilbo.com/news/articleView.html?idxno=90000087901" },
      { theme: "로봇", title: "씨메스, 삼성 자회사 레인보우로보틱스와 휴머노이드 상용화 추진…'로봇 눈·두뇌' 공동 개발", url: "https://www.datatooza.com/article/202611301007247950661c44de84_80" },
      { theme: "반도체", title: "[단독] 한미반도체, 옵틱스 TC 본더 내년 출시…광패키징 시장 정조준", url: "https://www.bloter.net/news/articleView.html?idxno=679969" },
      { theme: "바이오", title: "한미약품, 비만치료제 '에페' 초도 물량 100억원어치 소진…처방 한 달 만", url: "https://thepharmanews.net/article/hanmiyakpum-bimanchiryoje-epe-chodo-mullyang-100eogwoneochi-sojin-cheobang-han" },
      { theme: "증시·정책", title: "증안펀드 규모 확대키로…기존 10.7조원 오늘부터 납입", url: "https://naver.me/xZKnDXkW" },
      { theme: "AI·데이터센터", title: "구글 AI 수장 \"최근 성능 개선은 AI 스스로 이룬 것\"", url: "https://biz.sbs.co.kr/article/20000349630?division=NAVER" },
      { theme: "로봇", title: "에스피지, 삼성 휴머노이드 '하드웨어 양산 핵심' 등극…'국내 유일' 정밀감속기 3종 '주목'", url: "http://www.newsprime.co.kr/news/article.html?no=757017" },
      { theme: "반도체", title: "삼성, 美 테일러 2공장 양산 4년 앞당긴다…AI 반도체 수주에 증설 속도", url: "https://www.newspim.com/news/view/20261130000601" },
      { theme: "로봇", title: "테슬라 AI5 칩, 차량보다 옵티머스 먼저 간다…차량 탑재는 2028년 이후?", url: "https://www.digitaltoday.co.kr/news/articleView.html?idxno=719096" },
      { theme: "통신장비", title: "빛과전자, KF-21 광부품 24개 시험 통과…6G 사양 충족", url: "https://www.bloter.net/news/articleView.html?idxno=680040" },
      { theme: "미분류", title: "최대주주 지분 78% 담보로 묶인 파버나인, 경영권 매각 추진", url: "https://n.news.naver.com/mnews/article/366/0001208285?sid=101" },
    ],
  },
};
