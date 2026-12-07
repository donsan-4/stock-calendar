# 돈산 안드로이드 앱 (플레이스토어용, TWA)

donsan.kr 을 그대로 감싼 앱이에요. 사이트를 고치면 앱도 바로 바뀌어서, 앱을 다시 올릴 일은 거의 없어요.

- 패키지: `kr.donsan.app` · 홈 아이콘 이름 `돈산` · 스토어 제목은 플레이 콘솔에서 `돈산 - 주도주·주도테마 국장노트`
- 처음 여는 주소: `https://donsan.kr/?ref=android` (방문 통계 출처에 `android` 로 잡힘)
- 주소창 없이 뜨려면 사이트의 `/.well-known/assetlinks.json` 에 서명 지문이 있어야 함
  - 지금 들어 있는 것: 업로드 키 지문 (폰에 바로 깐 테스트 APK용)
  - 플레이 콘솔 → 앱 무결성 → '앱 서명 키 인증서 SHA-256' 을 받으면 같은 목록에 추가해야 스토어에서 받은 앱도 주소창이 안 뜸
- 빌드: Actions → '안드로이드 앱 파일 만들기' → Run workflow → 끝나면 Artifacts 의 `donsan-android` (donsan.aab = 플레이 콘솔용, donsan.apk = 폰 테스트용)
- 서명 키(.jks)는 저장소에 없음. 시크릿 `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`
- 새 버전: `app/build.gradle` 의 `versionCode` +1, `versionName` 올리기 (twa-manifest.json 의 appVersionCode 도 같이)
- 처음 만든 도구: @bubblewrap/core 1.28.1 (targetSdk 36)
