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
  "https://www.newspim.com/news/view/20261203001266": { hide: true, note: "사용자 12-08: 테슬라·스페이스X 합병 이미 결렬, 지난 기사라 지움" },
  "https://www.bloter.net/news/articleView.html?idxno=680080": { good: true, note: "사용자: 되게 좋았던 재료 (엑스게이트 × 앤트로픽 클로드, 12/3)" },
  "https://www.news1.kr/world/usa-canada/6380427": { f: 0, c: 0, p: 0, note: "12-09 장전 판단: 재료 아님(시장·정책·통계·추측) — 라벨 없음" },
  "https://www.news1.kr/world/international-economy/6380439": { f: 0, c: 0, p: 0, note: "12-09 장전 판단: 재료 아님(시장·정책·통계·추측) — 라벨 없음" },
  "https://www.news1.kr/world/europe/6380407": { f: 0, c: 0, p: 0, note: "12-09 장전 판단: 재료 아님(시장·정책·통계·추측) — 라벨 없음" },
  "https://www.news1.kr/world/usa-canada/6380404": { f: 0, c: 0, p: 0, note: "12-09 장전 판단: 재료 아님(시장·정책·통계·추측) — 라벨 없음" },
  "https://www.newsis.com/view/NISX20261208_0003900692": { f: 0, c: 0, p: 0, note: "12-09 장전 판단: 재료 아님(시장·정책·통계·추측) — 라벨 없음" },
  "https://www.mt.co.kr/world/2026/12/09/2026120905533417257": { f: 0, c: 0, p: 0, note: "12-09 장전 판단: 재료 아님(시장·정책·통계·추측) — 라벨 없음" },
  "https://biz.sbs.co.kr/article/20000351574": { f: 0, c: 0, p: 0, note: "12-09 장전 판단: 재료 아님(시장·정책·통계·추측) — 라벨 없음" },
  "https://www.yna.co.kr/view/AKR20261208171000002": { f: 0, c: 3, p: 3, note: "12-09 장전 판단: 은행권까지 PQC 도입 — 수요처가 넓어짐, 보안 테마로 이어짐" },
  "https://www.mk.co.kr/news/world/12229121": { f: 0, c: 3, p: 3, note: "12-09 장전 판단: 美기업 암호체계 교체 압박 — PQC 수요 이야기가 계속, 국내 보안주로 번짐" },
  "https://www.mk.co.kr/news/stock/12229304": { f: 3, c: 0, p: 3, note: "12-09 장전 판단: 법 통과라는 새 사실 — 지주사 테마로 번짐" },
  "https://n.news.naver.com/article/018/0006422405": { f: 0, c: 0, p: 0, note: "12-09 장전 판단: 재료 아님(시장·정책·통계·추측) — 라벨 없음" },
  "https://www.mk.co.kr/news/business/12229140": { f: 3, c: 3, p: 3, note: "12-09 장전 판단: 호남 팹 4기 단독 — 1월 광주행·소부장 유치로 이어짐" },
  "https://www.greened.kr/news/articleView.html?idxno=356849": { f: 0, c: 3, p: 0, note: "12-09 장전 판단: 호남 팹 후속 기사 — 같은 소식이 이어짐" },
  "https://v.daum.net/v/20261208143203641": { f: 3, c: 0, p: 3, note: "12-09 장전 판단: 글로벌 10여곳 NDA·샘플 — 공급 계약 뉴스로 이어질 수 있음" },
  "https://www.market-ink.co.kr/news/articleView.html?idxno=16612": { f: 3, c: 3, p: 3, note: "12-09 장전 판단: 엔비디아 6G 직접 지원 — 통신장비(RFHIC·KMW)로 번짐" },
  "https://www.thelec.kr/news/articleView.html?idxno=66511": { f: 3, c: 0, p: 3, note: "12-09 장전 판단: CPO 공급망 첫 진입 — 추가 공급 뉴스로 이어질 재료" },
  "https://n.news.naver.com/mnews/article/119/0003164018": { f: 0, c: 3, p: 0, note: "12-09 장전 판단: 2주째 이어지는 해킹 사고 — 보안 이야기가 계속 회자" },
  "https://www.thebell.co.kr/front/newsview.asp?code=0400&key=202612081558404960101865&sicode=01": { f: 3, c: 0, p: 0, note: "12-09 장전 판단: PQC 신제품 출시" },
  "https://n.news.naver.com/mnews/article/018/0006421677": { f: 0, c: 0, p: 0, note: "12-09 장전 판단: 재료 아님(시장·정책·통계·추측) — 라벨 없음" },
  "https://www.newsprime.co.kr/news/article/?no=758201": { f: 0, c: 0, p: 0, note: "12-09 장전 판단: 재료 아님(시장·정책·통계·추측) — 라벨 없음" },
  "https://www.etoday.co.kr/news/view/2658177": { f: 3, c: 0, p: 0, note: "12-09 장전 판단: 차량용 PQC 첫 적용" },
  "https://biz.chosun.com/it-science/ict/2026/12/08/BSTX4CQBCBCMDOSSPDY755AM4Y/": { f: 0, c: 0, p: 0, note: "12-09 장전 판단: 재료 아님(시장·정책·통계·추측) — 라벨 없음" },
  "https://www.datatooza.com/article/202612081420111020afd33d0cda_80": { f: 3, c: 0, p: 3, note: "12-09 장전 판단: 앤트로픽 미토스 대응 정부사업 수주 — 추가 수주로 이어질 수 있음" },
  "https://n.news.naver.com/mnews/article/018/0006422215?sid=101": { f: 3, c: 0, p: 0, note: "12-09 장전 판단: AI 데이터센터 발전설비 거점 — 회사 새 사업" },
  "https://n.news.naver.com/mnews/article/014/0005615759": { f: 0, c: 0, p: 0, note: "12-09 장전 판단: 재료 아님(시장·정책·통계·추측) — 라벨 없음" },
  "https://n.news.naver.com/mnews/article/092/0002448673": { f: 0, c: 0, p: 0, note: "12-09 장전 판단: 재료 아님(시장·정책·통계·추측) — 라벨 없음" },
  "http://m.newsprime.co.kr/section_view.html?no=758236&menu=index": { f: 3, c: 3, p: 3, note: "12-09 장전 판단: MS·아마존에 이어 빅테크 추가 확보 — 채택이 계속 늘어남" },
  "https://www.hani.co.kr/arti/economy/economy_general/1291047.html": { f: 0, c: 0, p: 0, note: "12-09 장전 판단: 재료 아님(시장·정책·통계·추측) — 라벨 없음" },
  "https://www.thelec.kr/news/articleView.html?idxno=66517": { f: 3, c: 0, p: 3, note: "12-09 장전 판단: 2조 원 첫 공급 — 이랜텍 단독 대형 재료" },
  "https://n.news.naver.com/mnews/article/015/0005363163": { f: 0, c: 0, p: 0, note: "12-09 장전 판단: 재료 아님(시장·정책·통계·추측) — 라벨 없음" },
  "https://www.datatooza.com/article/202612081038151304afd33d0cda_80": { f: 3, c: 0, p: 3, note: "12-09 장전 판단: 테슬라 6조 ESS 공급망 진입" },
  "https://www.mk.co.kr/news/business/12228794": { f: 0, c: 0, p: 0, note: "12-09 장전 판단: 재료 아님(시장·정책·통계·추측) — 라벨 없음" },
  "https://m.etnews.com/20261207000248": { f: 0, c: 0, p: 0, note: "12-09 장전 판단: 재료 아님(시장·정책·통계·추측) — 라벨 없음" },
  "https://n.news.naver.com/mnews/article/018/0006421777?sid=105": { f: 3, c: 0, p: 3, note: "12-09 장전 판단: 삼성중공업 휴머노이드 공급 — 조선 현장 로봇으로 번짐" },
  "https://www.datatooza.com/article/20261207172526672afd33d0cda_80": { f: 3, c: 3, p: 3, note: "12-09 장전 판단: 아틀라스에 이어 로봇손 — CES 데뷔로 이어짐" },
  "https://www.irobotnews.com/news/articleView.html?idxno=50003": { f: 3, c: 0, p: 0, note: "12-09 장전 판단: 엔비디아 로봇 칩 수출통제 검토 첫 보도" },
  "https://n.news.naver.com/mnews/article/018/0006421715": { f: 0, c: 0, p: 0, note: "12-09 장전 판단: 재료 아님(시장·정책·통계·추측) — 라벨 없음" },
  "https://www.financialpost.co.kr/news/articleView.html?idxno=305565": { f: 0, c: 0, p: 0, note: "12-09 장전 판단: 재료 아님(시장·정책·통계·추측) — 라벨 없음" },
  "https://signalm.sedaily.com/article/20124216?sicode=01": { f: 3, c: 0, p: 3, note: "12-09 장전 판단: 대동 매물 단독 — 인수자 따라 이어질 재료" },
};
