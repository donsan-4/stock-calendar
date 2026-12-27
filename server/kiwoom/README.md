# 키움 수집 서버 (AWS Lightsail 서울)

노트북에서 돌던 키움 REST 수집(조회순위·거래대금 상위 `donsan_intraday`, 장마감 상위 `donsan_movers` → 테마 `donsan_themes`)을
고정 IP 서버로 옮긴 것. 키움은 등록한 IP에서만 되므로 서버 IP를 openapi.kiwoom.com에 등록해 둔다. 한투(GitHub Actions) 백업은 그대로.

| 파일 | 하는 일 |
|---|---|
| `src/*.py` | 노트북 스크립트 원본 그대로(12-09). 고칠 땐 여기서 고치고 PR 머지 → 10분 안에 서버 반영 |
| `kwrun.py` | 실행 입구. 토큰을 `kiwoom_data/intraday/token_cache.json` 한 파일로 같이 씀(파일 잠금) → 작업끼리 토큰을 서로 무효(8005)로 만들지 않음 |
| `run.sh` | cron이 부르는 한 번 실행. `PAUSED` 있으면 안 돎, 같은 작업 겹치면 건너뜀, 시간 제한 |
| `crontab.txt` | 평일 07:25~23:59 매분 intraday, 15:50·17:50·21:50 movers. `update.sh`가 이대로 덮어씀 |
| `update.sh` | 10분마다 저장소 받기 → 스크립트 복사 → crontab 갱신 |
| `src/donsan_tgread.py` | 남의 시황 텔방(시황맨·주덕) 공개 미리보기(t.me/s)를 5분마다 읽어 새 글이 있으면 `tgread_pub.pem`으로 암호화해 movers-data `tgread/<날짜>.enc`. 키움 안 씀. 푸는 건 `tools/tgread/pull.py`(개인키는 프로젝트 비공개 폴더) |
| `src/donsan_tickcnt.py` | 관심순위 시험용 지난 날짜 1분 체결 횟수(ka10079 틱차트) 소급 받기. 밤·주말에만 한 번 돌고 비공개 저장소 `intraday/tickcnt-<날짜>-<번호>.json`. 화면에는 안 씀 |
| `src/donsan_tick.py` | 순간체결 급증: 키움 웹소켓 0B(체결)를 1초·매수/매도별로 합쳐 1억 넘는 것만 중계 서버 `/v1/tick`(잠김)으로 보냄. 평일 07:50~20:00 계속 켜 둠. 화면은 `tick.html`(사장님 DM 링크로만 열림). 키움 자료라 공개 금지. 다시보기용 30분 조각도 같은 잠긴 칸에 올림 |
| `src/donsan_breadth.py` | 1분시황 시장 체력: 전 종목 일봉으로 20일선 위 종목 비율(코스피·코스닥), 넥장까지 끝난 종가로 평일 20:10 |
| `src/donsan_thememoney.py` | 스윙용 돈 들어온 테마(swing.html): 테마사전 종목의 통합 일봉으로 테마 대금이 평소의 몇 배인지, 평일 20:40 |
| `src/donsan_tickback.py` | 순간체결 다시보기: 수집 전이던 12-24 장중을 1틱봉(ka10079)으로 되받기, 밤·주말에 한 번만 |
| `src/donsan_ticktest.py` | 10초 대금 기준값 12월 15거래일 시험(30틱봉), 밤·주말에 한 번만. 결과는 비공개 저장소에만 |
| `src/donsan_tickwide.py` | 위 시험을 10월부터로 넓힘(일봉으로 종목 고름). ticktest 가 끝나면 이어서 돌고, 결과는 비공개 저장소에만 |
| `setup.sh` | 처음 한 번 설치(KST, 파이썬 venv, 스왑 1GB, cron). `PAUSED` 상태로 끝남 |

서버 안 위치: `/opt/donsan/kiwoom` (= 노트북 `키움데이터` 폴더 모양: 스크립트 + `keys.txt` + `kiwoom_data/`).
`keys.txt`(APPKEY·SECRETKEY·GITHUB_TOKEN)는 저장소에 절대 넣지 않음 — 노트북에서 scp로만 옮김.
12-20부터 `DATA_TOKEN=` 줄(시세 원자료 비공개 저장소 donsan-4/stock-data 의 Contents 읽기·쓰기 토큰)을 넣으면 movers-data 를 공개·비공개 두 곳에 올림(`tools/md-config.json` 단계대로, `donsan_movers.upload`). 없으면 예전처럼 공개만.

## 같은 키는 한 곳에서만

노트북과 서버가 같은 키로 동시에 돌면 서로 토큰을 무효로 만든다. 전환 순서:

1. 서버 설치 후 `PAUSED` 상태에서 `keys.txt`·자료 옮기기
2. 노트북 예약 작업 `donsan_intraday`·`donsan_movers` **사용 안 함**
3. 서버 `rm /opt/donsan/PAUSED; touch /opt/donsan/STARTED` → 1~2분 뒤 `kiwoom_data/intraday/intraday_cron.txt` 확인
4. 되돌릴 땐 반대로: 서버 `touch /opt/donsan/PAUSED` → 노트북 작업 다시 사용

## 접속

노트북 `%USERPROFILE%\.ssh\donsan_server` 키로 `ssh -i ... ubuntu@<서버 IP>`.
