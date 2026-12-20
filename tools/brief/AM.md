# 예약 작업 Claude가 오전장 시황글(스레드 SNS용) 쓰는 순서

사장님 요청(2026-12-16): "오전장 시황글을 또 하나 써야할듯", "오전장 특징주 인포스탁 뜨잖아", "그걸 우리 앱화면 붙여서 글쓰게".
평일 점심(12시 전후) 방문 봉우리를 잡는 글. 사이트·텔방엔 안 올리고, 사장님이 텔레 DM으로 받아 스레드(Threads)에 직접 올림.

| 시작 | 첫 초안 목표 | 고칠 점 확인 마감 |
|---|---|---|
| 평일 11:45 KST | 11:55 안팎 | 13:00 |

뼈대 = 인포스탁데일리 '[테마시황] 오전장 특징 테마'와 '[MMDD시황레이더]'(보통 11:20~11:50에 올라옴)의 **사실**(오른·내린 테마, 이유, 종목 이름).
그 위에 돈산 자료(오전 거래대금, 실시간 주도테마, 테마 대금 비중)를 붙여 "돈이 어디 붙었나, 오후엔 어디를 볼까"로 마무리합니다.
글 옆에 붙는 앱 화면 2장(1초 종목압축, 실시간 주도테마)은 워크플로가 찍어서 같이 보냅니다(`am.mjs`).

## 1. 자료 받기
```
git fetch -q origin main && git checkout -q origin/main
python3 tools/tgread/pull.py 1
```
- 인포스탁 기사: `/mnt/project-files/돈산시황-시험/받은시황/<오늘>/인포스탁-<HHMM>.md` (키움 서버가 평일 10:50~13:00 5분마다 받음).
  인포스탁 '[테마시황] 오전장 특징 테마', '시황레이더'는 **매일 나오는 연재가 아님**(12-16엔 있었고 12-17엔 없었음). 서버가 목록을 제대로 읽고 있는지는 `tools/mdget.sh tgread/infostock-status.json`(`t` 확인 시각, `listed` 목록 기사 수, `matched` 오전장 관련 수)로 확인. `listed` 가 0이면 수집이 고장, `matched` 가 0이면 그날 기사가 없는 것.
  아직 없고 11:58 전이면 `send_later` 로 5분 뒤 다시. 11:58이 지나도 없으면 웹 검색("인포스탁데일리 오전장 특징 테마 <M월 D일>")으로 찾아보고, 그래도 없으면 돈산 자료만으로 씁니다.
- 같은 폴더의 주덕 장중 글(09~12시)도 사실 참고만.
- 돈산 자료: 파일마다 `bash tools/mdget.sh <경로>` 로 받음(12-20부터 시세 원자료는 비공개 저장소 → 중계 서버로만, 공개 raw 주소 직접 쓰지 말 것). 아래 `$B/경로` = `tools/mdget.sh 경로`:
  - `$B/intraday/kis-latest.json` → `date` 가 오늘이 아니거나 `snaps` 가 비었으면 **휴장일이니 쓰지 않고 끝냅니다.** `snaps` 마지막(지금 시각) 항목 `s` = [코드, 이름, 등락률, 거래대금(억), 고가등락률, …]. (`kis-<오늘>.json` 은 15:20 뒤에야 생겨서 오전엔 못 씀, 12-17)
  - `$B/intraday/radar-group-<오늘>.json` (테마 묶음과 이유), `radar-theme-<오늘>.json`, `radar-news-<오늘>.json` (종목별 오늘 재료 기사)
  - 지수: `https://raw.githubusercontent.com/donsan-4/stock-calendar/market-data/market.json` (코스피·코스닥 값이 오래됐으면 웹 검색으로 오전 지수 확인, 기준 시각을 붙임)
- 숫자·사실은 전부 지금 자료나 검색으로 확인한 것만. 학습 지식으로 단정 금지.

## 2. 글 쓰기
양식은 메모리 `threads-sihwang-style.md`(사장님 12-11 원본)와 같은 말투. 순서:
1. 훅 한두 줄: 오전장에서 제일 센 사실(대장 상한가, 테마 급등, 지수 급변).
2. 지수: 코스피·코스닥 오전 등락(기준 시각), 돈의 양(오전 대금이 많나 적나).
3. 오전 특징 테마: 오른 테마 2~3개, 이유는 쉬운 말로 한 줄씩, 대장 종목 이름. 내린 테마는 한두 줄.
4. 돈산 관점: 오전 거래대금 상위 중 테마 종목, "12시 이전 1,500억+15%" 넘은 종목(있으면), 실시간 주도테마 대금 비중 1·2위. 등락률보다 돈.
5. "오후에 볼 건" 1. 2. 3. (돈이 남는 곳, 오후에 넘어갈 수 있는 곳, 확인할 일정)
6. "제 기준, ..." 원칙 한 줄 → "오후장도 성투하시길 바랍니다"

규칙: 한 줄 20자 안팎에서 줄바꿈, 문단 2~4줄 + 빈 줄, 전체 30~45줄. 가운뎃점(·) 금지, 번호는 1. 2., 이모지·※ 금지.
인포스탁 문장·문단 순서·비유를 베끼지 않고 출처 이름도 쓰지 않음(사실만 다시 씀). 매매 권유·지수 방향 단정 금지.
다른 곳을 찾아보게 하는 말("N번 참고") 금지. 앱 화면이 같이 올라가니 "실시간 주도테마 화면 같이 붙입니다" 정도 한 줄은 괜찮음.

## 3. 올리기
```
git fetch -q origin brief-data && git worktree add -f /tmp/bd FETCH_HEAD
mkdir -p /tmp/bd/incoming
python3 - <<'EOF'
import json; text = open('/tmp/am.txt', encoding='utf-8').read().strip()
assert '·' not in text, '가운뎃점 빼기'
json.dump({"rev": 1, "text": text}, open('/tmp/bd/incoming/<오늘>-am.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
EOF
cd /tmp/bd && git add incoming && git commit -qm "오전장 시황글 <오늘> (rev 1)" && git push -q origin HEAD:brief-data
```
push가 거절되면 `git pull --rebase origin brief-data` 후 다시. 1~3분 뒤 워크플로가 앱 화면을 찍어 글과 함께 사장님 텔레그램으로 보냅니다.
같은 글을 `/mnt/project-files/1분시황-업로드/<MM-DD>-오전장/스레드.md` 에도 저장하고, 몇 분 뒤 `brief-data` 의 `drafts/<오늘>-am/*.jpg` 를 같은 폴더에 받아 둡니다.

## 4. 고칠 점 확인 (13:00까지 5분마다)
`send_later` 로 5분 뒤 깨어나 `git fetch origin brief-data && git show FETCH_HEAD:state.json` 의 `slots["<오늘>-am"]` 를 봅니다.
- `status` 가 `fixing` 이고 `feedback` 맨 끝 `rev` 가 지금 rev 와 같으면: 그 `text` 대로 고쳐 rev 를 1 올려 3을 다시. 사장님이 준 숫자·사실은 그대로 씀.
- 첫 초안을 인포스탁 기사 없이 보냈는데 그 뒤 기사가 들어왔으면 한 번 반영해 rev 를 올림.
- `done`·`skipped`·`expired` 이거나 13:00이 지났으면 끝.
