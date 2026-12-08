/* ============================================================
 * 재료 점수(신선·연속·확장) — 사람이 고친 값 (자동 초안보다 언제나 우선)
 * ------------------------------------------------------------
 * 자동 점수(strength.js)가 틀렸다 싶으면 프로젝트 채팅에 "이 기사 확장 붙여 줘", "신선 빼 줘" 처럼 말하면
 * Claude가 여기에 넣고 PR을 올립니다. 직접 고칠 때는 기사 주소를 키로 필요한 칸만 넣으세요.
 *
 *   "https://기사주소": { f: 3, c: 2, p: 3, note: "스페이스X 첫 납품" },
 *
 *   f = 신선함, c = 연속성, p = 확장성 (각 0~3점)
 *   2점 이상인 항목에 라벨이 붙음 (붙이려면 3, 떼려면 0)
 *   hide  = true 면 자동 수집 기사(당일뉴스)에서 뺌 (사용자가 지우라고 한 기사)
 *   good  = 사용자가 "좋은 재료였다"고 직접 판단한 기사 (점수는 안 바꿈 · 재료 반응 기록에 human=good 으로 남아 '좋은 재료 기준' 다듬을 때 씀)
 *   note  = 왜 고쳤는지 한 줄 (화면 점수 툴팁에 보임, 나중에 '좋은 재료의 기준' 다듬을 때 씀)
 * 화면에서는 직접 고친 점수에 점선 밑줄이 생깁니다.
 * ============================================================ */
window.NEWS_LABELS = {
  "https://www.mk.co.kr/news/business/12229140": { f: 3, c: 3, p: 3, note: "12-09 장전: 호남 팹 4기 단독, 1월 7일 광주 입주협약·후공정·소부장 추가 유치로 이어짐" },
  "https://www.greened.kr/news/articleView.html?idxno=356849": { f: 0, c: 3, p: 2, note: "12-09 장전: 같은 날 호남 팹 소식의 후속 분석(변전소 착공)" },
  "https://www.market-ink.co.kr/news/articleView.html?idxno=16612": { f: 3, c: 2, p: 3, note: "12-09 장전: 엔비디아 6G·AI-RAN 500개 구축, 통신장비로 번질 재료" },
  "https://www.thelec.kr/news/articleView.html?idxno=66511": { f: 3, c: 1, p: 2, note: "12-09 장전: CPO 공급망 첫 진입" },
  "https://n.news.naver.com/mnews/article/119/0003164018": { f: 0, c: 3, p: 0, note: "12-09 장전: 2주째 이어지는 해킹 사고, 보안 테마 연속" },
  "https://www.thebell.co.kr/front/newsview.asp?code=0400&key=202612081558404960101865&sicode=01": { f: 3, c: 2, p: 0, note: "12-09 장전: PQC 전환 흐름 위 신제품" },
  "https://www.etoday.co.kr/news/view/2658177": { f: 3, c: 2, p: 0, note: "12-09 장전: PQC 전환 흐름 위 신기술" },
  "https://n.news.naver.com/mnews/article/018/0006421677": { f: 0, c: 3, p: 2, note: "12-09 장전: AI 암호 연구 규제 이어지는 소식(올트먼 발언 후속)" },
  "https://biz.chosun.com/it-science/ict/2026/12/08/BSTX4CQBCBCMDOSSPDY755AM4Y/": { f: 0, c: 2, p: 0, note: "12-09 장전: AI 해킹 위협 내러티브 연속" },
  "https://n.news.naver.com/mnews/article/014/0005615759": { f: 2, c: 3, p: 0, note: "12-09 장전: AI 투자 과잉 우려 내러티브, 확장 재료 아님" },
  "https://www.hani.co.kr/arti/economy/economy_general/1291047.html": { f: 0, c: 3, p: 2, note: "12-09 장전: 대미투자 1호 이어지는 소식, 원전 투자는 내년" },
  "https://n.news.naver.com/mnews/article/015/0005363163": { f: 0, c: 2, p: 0, note: "12-09 장전: 공장 멈춤 후속(재가동)" },
  "https://www.mk.co.kr/news/business/12228794": { f: 0, c: 3, p: 2, note: "12-09 장전: 국내생산세액공제 이어지는 정책, 배터리 소재로 번질 수 있음" },
  "https://m.etnews.com/20261207000248": { f: 0, c: 3, p: 0, note: "12-09 장전: 휴머노이드 시장 통계, 로봇 내러티브 연속" },
  "https://n.news.naver.com/mnews/article/018/0006421777?sid=105": { f: 3, c: 1, p: 2, note: "12-09 장전: 삼성중공업 공급" },
  "https://www.datatooza.com/article/20261207172526672afd33d0cda_80": { f: 3, c: 3, p: 2, note: "12-09 장전: 현대차 로봇 라인 이어짐, 1월 CES 데뷔" },
  "https://www.irobotnews.com/news/articleView.html?idxno=50003": { f: 3, c: 2, p: 0, note: "12-09 장전: 엔비디아 로봇 칩 수출통제 검토 첫 보도" },
  "https://n.news.naver.com/mnews/article/018/0006421715": { f: 0, c: 2, p: 0, note: "12-09 장전: 우주 시장 전망, 9일 제2우주센터 입지 의결과 이어짐" },
  "https://www.financialpost.co.kr/news/articleView.html?idxno=305565": { f: 0, c: 2, p: 0, note: "12-09 장전: 스타십 확대 계획 위 공급 '이력' 기사, 새 사실 아님" },
  "https://signalm.sedaily.com/article/20124216?sicode=01": { f: 3, c: 1, p: 2, note: "12-09 장전: 대동 매각 단독, 인수자 따라 이어질 재료" },
  "https://www.newspim.com/news/view/20261203001266": { hide: true, note: "사용자 12-08: 테슬라·스페이스X 합병 이미 결렬, 지난 기사라 지움" },
  "https://www.bloter.net/news/articleView.html?idxno=680080": { good: true, note: "사용자: 되게 좋았던 재료 (엑스게이트 × 앤트로픽 클로드, 12/3)" },
};
