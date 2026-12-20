# 돈산 중계 서버 (Cloudflare Workers)

앱이 실시간 자료(movers-data 등 `*-data` 브랜치)의 **최신 번호(sha)** 를 GitHub API 대신 여기서 받습니다.
방문자가 늘어도 GitHub 한도(IP당 시간 60번)에 안 걸리고, 파일은 `raw.githubusercontent.com/<sha>/…` 고정 주소(한도 없음)에서 받습니다.

- 코드: `src/index.js` · 설정: `wrangler.toml`
- 배포: main 에 머지되면 `.github/workflows/relay.yml` 이 자동 배포 → `/v1/head` 점검 → `data/relay-config.js` 에 주소 기록
- 폴백: 주소가 비었거나 3초 안에 답이 없으면 앱(`relay.js`)이 2분간 예전 방식(GitHub API → 브랜치 raw)
- 비용: 무료 하루 10만 요청(화면 켠 1명 = 분당 1번). 넘으면 무료 플랜은 오류 → 앱이 자동 폴백. 더 필요하면 Workers Paid($5/월, 월 1천만 요청), 코드 그대로
- 주소 옮기기(api.donsan.kr): donsan.kr DNS 가 Cloudflare 에 있을 때 `wrangler.toml` 의 routes 주석 풀고, 저장소 변수 `RELAY_URL=https://api.donsan.kr`
- 확장 자리: `/v1/push/…`(푸시 알림), `/v1/me`(회원), `/v1/sub`(유료 확인). 저장소가 필요하면 D1/KV/R2 를 wrangler.toml 에 붙임
- 시세 원자료 비공개 중계(12-20, `src/md.js`): 수집기가 비공개 저장소(donsan-4/stock-data)에도 올리고, 화면은 `/v1/head` 의 `p` 번호로 `/v1/md/<sha>/경로` 에서 받음(donsan.kr 에서 온 요청만, 화면용 경로만). 켜고 끄기·동기화는 Actions "시세 원자료 비공개 동기화"(`mdsync.yml`: sync·check·on·off). 끄면 화면은 바로 공개 브랜치로
