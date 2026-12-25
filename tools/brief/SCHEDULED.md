# 예약 작업 Claude가 1분 시황 대본 쓰는 순서

사장님 결정(2026-12-06): API 비용을 쓰지 않으려고, 대본은 이 프로젝트의 예약 작업 Claude가 정해진 시간에 직접 씁니다.
그리기·텔레그램 미리보기·공개는 GitHub 워크플로(`brief.yml` → `run.mjs`)가 합니다.
사장님이 이 작업을 위해 `brief-data` 브랜치의 `incoming/` 폴더에 대본을 올리는 것을 허락했습니다(그 밖의 브랜치·파일은 건드리지 않음).

| 회차 | 시작 | 고칠 점 확인 마감 |
|---|---|---|
| 장전 `pre` (월~금, 토요일은 주말 시황) | 06:52 KST | 08:45 |
| 장후 `post` (월~금, 장 열린 날만) | 15:55 KST | 20:45 |

## 0. 이미 올라가 있는지 먼저 확인 (12-18 사장님 "기본은 정한 시간, 내가 일어나서 먼저 요청하면 즉시")
기본은 위 표의 시간에 씁니다. 다만 사장님이 그보다 먼저 프로젝트 스레드에서 "지금 바로 올려"처럼 요청하면, 그 스레드가 즉시 대본을 써서 올립니다.
그래서 시작하자마자 확인합니다:
```
git fetch -q origin brief-data && git show FETCH_HEAD:incoming/<slot>.json >/dev/null 2>&1 && echo 이미있음
```
이미 있으면 새로 쓰지 않습니다(덮어쓰면 사장님이 먼저 받은 초안이 바뀜). 그 대본의 rev 를 이어받아 바로 '4. 고칠 점 확인'부터 합니다. 새 사실을 반영할 때만 rev 를 올립니다.

## 1. 자료·지시문 받기
```
git fetch -q origin main && git checkout -q origin/main
node tools/brief/write.mjs <pre|post> - --dry > /tmp/brief-prompt.txt
```
`=== SYSTEM ===` 은 작성 규칙과 사장님 말투 샘플, `=== USER ===` 는 오늘 자료와 출력 형식입니다. 둘 다 끝까지 읽고 그대로 따릅니다.
- 장후: 자료의 "국장 거래대금 상위" 날짜가 오늘이 아니면 휴장일이니 쓰지 않고 끝냅니다. 그 칸이 아예 없으면 휴장일이 아니라 자료를 못 받은 것이니, `bash tools/mdget.sh movers/kis-latest.json` 의 `date` 로 다시 확인합니다.
- 장전: 웹 검색으로 밤사이 미국장 마감 이유와 한국 관련 뉴스를 확인합니다. 숫자는 market.json 값을 우선합니다.

### 1-1. 다른 시황 글 (사장님이 보내 준 것 + 텔방 자동 수집)
먼저 서버가 모아 둔 시황맨·주덕 텔방 새 글을 풉니다(키움 서버가 5분마다 공개 미리보기를 읽어 암호화해 올림, 12-16):
```
python3 tools/tgread/pull.py 3
```
그다음 프로젝트 폴더 `/mnt/project-files/돈산시황-시험/받은시황/<오늘 날짜>/` (장전이면 전날 날짜 폴더의 15시 이후 글도)를 읽습니다.
사장님이 시황맨 장전 글을 보내 주기를 기다리지 않습니다. 안 왔으면 서버가 06시대에 받은 시황맨 장전 글(`시황맨-06xx.md`)로 씁니다. 07:10이 지나도 사장님 글이 없으면 `pull.py` 가 그 긴 장전 시황 글(07시 모닝 브리핑 말고)을 `시황맨-장전.md` 로도 채웁니다(12-17 사장님 "7시 10분으로").
자동 수집 글은 `<출처>-<HHMM>.md` (글 시각 KST)입니다. 미장 요약·밤사이 뉴스처럼 이번 회차와 상관있는 글만 씁니다.
`style.md` 의 "다른 시황 글을 받았을 때" 대로: 좋은 재료·숫자만 사실로 골라 쓰고(큐레이션) 돈산 관점을 덧붙입니다. 문장·구성은 베끼지 않습니다.
이 글들은 비공개 자료라 저장소·brief-data 에 올리지 않습니다.

## 2. 대본 쓰기·검사
지시문의 JSON 형식대로 `/tmp/<날짜>-<pre|post>.json` 에 쓰고 `"rev": 1` 을 넣습니다.
장전, 장후 모두 `audio`(브리핑 듣기 대본, 3분 안팎)도 같이 씁니다(12-17 사장님, 장후도 같은 날 추가). 규칙은 `style.md` '브리핑 듣기 대본'. 올리면 워크플로가 여성 목소리 음성·자막을 만들어 초안과 같이 텔레로 보내고, 'ㅇㅋ' 때 사이트 1분시황 맨 위 '브리핑 듣기'로 올라갑니다. 고칠 점 반영할 때 audio 도 같이 고칩니다.
```
node tools/brief/write.mjs <pre|post> - --check /tmp/<날짜>-<pre|post>.json   # "형식 OK" 가 나올 때까지 고침
```

## 3. 올리기
```
git fetch -q origin brief-data && git worktree add -f /tmp/bd FETCH_HEAD
mkdir -p /tmp/bd/incoming && cp /tmp/<slot>.json /tmp/bd/incoming/
cd /tmp/bd && git add incoming && git commit -qm "1분 시황 대본 <slot> (rev 1)" && git push -q origin HEAD:brief-data
```
push가 거절되면 `git pull --rebase origin brief-data` 후 다시. 몇 분 뒤 워크플로가 그려서 사장님 텔레그램으로 보냅니다.

## 4. 고칠 점 확인 (마감까지 15분마다)
`send_later` 로 15분 뒤 다시 깨어나 `git fetch origin brief-data && git show FETCH_HEAD:state.json` 의 `slots["<slot>"]` 를 봅니다.
- `status` 가 `fixing` 이고 `feedback` 맨 끝 항목의 `rev` 가 지금 대본 rev 와 같으면: 그 `text` 를 반영해 대본을 고치고 `rev` 를 1 올려 2~3을 다시 합니다. 사장님이 준 숫자·사실은 그대로 씁니다.
- `draft` 인 동안 `python3 tools/tgread/pull.py 1` 을 다시 돌려 대본 뒤에 올라온 시황맨·주덕 글이 있고, 대본에 없는 중요한 사실(지수 숫자 정정, 밤사이 큰 뉴스 등)이 있으면 반영해 `rev` 를 1 올려 2~3을 다시 합니다(문장은 베끼지 않음).
- 같은 때 `받은시황/<오늘 날짜>/` 에 사장님이 대본 뒤에 보낸 파일(시황맨 장전 글, 야간선물 캡처 등)이 새로 생겼으면 그것도 반영해 `rev` 를 올립니다. 야간선물이 "확인 중"이었는데 캡처가 왔으면 꼭 숫자를 채웁니다.
- `published`·`skipped`·`expired` 이거나 마감이 지났으면 끝냅니다.
- 아직 `draft` 면 다시 15분 뒤로 예약합니다.
