# 돈산 아이폰 앱 (ios/)

donsan.kr 화면 + 앱에서만 되는 것(푸시 알림·알림 종류 설정·투자 참고 고지·당겨서 새로고침·오프라인 화면·바깥 링크는 사파리 창).
맥 없이 깃허브 맥 서버에서 빌드·업로드한다(`.github/workflows/ios.yml`). 프로젝트 파일은 `project.yml`(XcodeGen)에서 매번 만든다.

- 번들 ID `kr.donsan.app`, 홈 이름 `돈산`, 아이폰만, iOS 16+
- 시작 주소 `https://donsan.kr/?ref=ios` (방문 통계에서 ios 로 구분)
- 사이트는 `window.DS_NATIVE` 가 있으면 헤더 '앱 설치' 자리를 '알림'(앱 설정 열기)으로 바꿈(app.js)
- 푸시: 앱이 APNs 토큰을 중계 서버 `/v1/push/register` 에 등록 → 보낼 땐 `tools/push.mjs`(relay/src/push.js 설명)
- 아이콘: `node tools/build.mjs --ios-icon` 으로 다시 만들 수 있음(투명 X 필수)

## 처음 한 번 사용자가 할 일 (순서대로)
1. 애플 개발자 프로그램 가입(연 99달러, 원화 금액은 가입 화면에 표시, 자동 갱신): 아이폰 Apple Developer 앱에서 가입하면 신분증 촬영으로 빠름. 이중 인증 켜진 Apple 계정 필요. 개인으로 가입하면 스토어 판매자 이름이 본인 실명
2. 앱스토어 커넥트 → 앱 → 새 앱: 플랫폼 iOS, 이름, 기본 언어 한국어, 번들 ID `kr.donsan.app`, SKU `donsan-ios`
3. 앱스토어 커넥트 → 사용자 및 액세스 → 통합 → App Store Connect API → 팀 키 만들기(권한 **관리**) → .p8 받기(한 번만 받아짐)
4. developer.apple.com → Certificates, IDs & Profiles → Keys → + → Apple Push Notifications service(APNs) 체크 → .p8 받기
5. 깃허브 저장소 Settings → Secrets and variables → Actions 에 넣기
   - `APPLE_TEAM_ID` (멤버십 페이지의 팀 ID 10자리)
   - `ASC_KEY_ID` · `ASC_ISSUER_ID` · `ASC_KEY_P8` (3번 키, p8 은 파일 내용 통째로)
   - `APNS_KEY_ID` · `APNS_KEY_P8` (4번 키)
6. Actions → '아이폰 앱 만들기' → Run workflow → 10~30분 뒤 TestFlight 에 빌드가 보임. Actions → '중계 서버 배포'도 한 번 실행(푸시 열쇠 넣기)

## 심사 제출 때 '심사 메모'에 붙일 글
This app is a Korean stock market information service (not a brokerage, no trading).
Native features beyond the website: push notifications with per-topic settings (1-minute market brief, market alerts, key economic events), native settings screen, investment-information disclaimer on first launch, pull-to-refresh, offline screen, external links in Safari View Controller.
No login is required. Tap the bell (알림) at the top right to open the native settings.
