# 단위 시험(tests/)

```
node --test "tests/*.test.mjs"
```

- 외부 패키지 없이 Node 내장 `node:test`만 씀(Node 22). 네트워크·시크릿 없이 1초 안에 끝남. PR마다 `.github/workflows/unit.yml`이 돌림.
- 각 파일은 규칙마다 **맞는 경우(positive)와 걸러야 하는 경우(negative)·경계값**을 같이 봄.
- 브라우저 파일(app.js·race-page.js)은 즉시 실행 함수 안에 규칙이 있어 `_helpers.mjs`의 `pickFns`로 선언 하나만 잘라서 돌림. 운영 코드는 손대지 않음. 이름을 바꾸면 시험이 "선언을 못 찾음"으로 바로 실패하니, 그때 시험의 이름도 같이 바꿀 것.
- `tools/radarnews.mjs`는 import 하면 수집이 돌아서, 시험에선 `RADAR_NO_MAIN=1`을 먼저 넣고 불러옴.

| 파일 | 보는 것 |
|---|---|
| rules-lead.test.mjs | 주도주 문턱(2,000억 + 고가 15%), 테마별 대장·주도 순서, 1초 종목압축 대금 문턱(1,500→2,000억) |
| rules-race.test.mjs | 실시간 주도주 중계 단계(12시 전 15%+1,500억 결승 → 15:30 전 20%+2,000억 돌파), 표시 도우미 |
| market-rules.test.mjs | 시장 필터(20일선·전고점), 투자경고 예고·지정 요건, 종목→테마 우선순위 |
| disclosure.test.mjs | 공시 분류·수주 원문 금액 읽기·텔방 거르기·잡주·시장경보 기사 |
| news-select.test.mjs | 당일뉴스 묶기·언론사·시간창, 기사 유형, 텔방 재료 기준·🚨 시장 알림·같은 사건 거르기 |
| records-stats.test.mjs | 판정 장부 해시 사슬(위조 검사), 반응일, 뉴스 반응 통계, 테마 정정 이력, AI 비용 |
| us-parse.test.mjs | 미장 정규장 시간·특징 종목·롱숏 쏠림·ETF 통계, 매크로 속보 중복, 인포스탁·발행 시각·목록 파서, 레이더 재료 기사, 신연확 점수 |
| misc.test.mjs | 미장 뉴스, 텔방 알림 문구, 과거 테마, 지난 뉴욕 마감 기사 거르기, 매니저 학습 |
