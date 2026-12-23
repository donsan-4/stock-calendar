#!/usr/bin/env bash
# 재료 판정 장부·테마 일지(ledger-data), 뉴스 반응 기록(reaction-log)을 커밋 기록째 비공개 저장소로 복사 (12-23, mdsync.yml)
#   logmove.sh check : 두 곳 상태만 봄(안 바꿈)
#   logmove.sh move  : 비공개에 없으면 복사. 브랜치가 생기면 쓰는 쪽(tools/logrepo.mjs)이 다음 차례부터 비공개로 씀
# 강제 push 안 함(이미 쌓인 비공개 기록을 덮지 않음). 공개 쪽은 안 지움.
# 16:00~16:30(반응 기록), 19:25~19:45(테마 일지)는 피해서 돌릴 것.
set -euo pipefail
MODE=${1:-check}
PUB_URL=${PUB_URL:-https://github.com/$PUB.git}
PRIV_URL=${PRIV_URL:-https://x-access-token:$DATA_TOKEN@github.com/$PRIV.git}
SETTLE=${SETTLE:-100}   # 공개로 쓰던 차례(장부는 90초 제한)가 끝나길 기다리는 초
W=$(mktemp -d); git init -q "$W"; cd "$W"
head_of() { local o; o=$(git ls-remote "$1" "refs/heads/$2"); echo "${o%%[[:space:]]*}"; }   # 없으면 빈 글, 접속 실패면 멈춤
bad=0
for b in ledger-data reaction-log; do
  a=$(head_of "$PUB_URL" "$b"); p=$(head_of "$PRIV_URL" "$b")
  [ -n "$a" ] || { echo "::error::$b 가 공개 저장소에 없음"; bad=1; continue; }
  if [ -z "$p" ]; then
    if [ "$MODE" != move ]; then echo "$b: 아직 안 옮김(공개 ${a:0:7})"; continue; fi
    git -c http.postBuffer=524288000 fetch -q "$PUB_URL" "+refs/heads/$b:refs/heads/pub-$b"
    git -c http.postBuffer=524288000 push -q "$PRIV_URL" "refs/heads/pub-$b:refs/heads/$b"
    echo "$b: 커밋 $(git rev-list --count "pub-$b")개 복사"
    sleep "$SETTLE"
  fi
  # 비공개 기록이 공개의 마지막 기록까지 품고 있나. 복사하는 사이 공개에 늦게 붙은 게 있고 비공개가 그대로면 이어 붙임
  git fetch -q "$PUB_URL" "+refs/heads/$b:refs/heads/pub-$b"
  git fetch -q "$PRIV_URL" "+refs/heads/$b:refs/heads/priv-$b"
  if [ "$MODE" = move ] && ! git merge-base --is-ancestor "pub-$b" "priv-$b" && git merge-base --is-ancestor "priv-$b" "pub-$b"; then
    git push -q "$PRIV_URL" "refs/heads/pub-$b:refs/heads/$b" && git fetch -q "$PRIV_URL" "+refs/heads/$b:refs/heads/priv-$b" && echo "$b: 늦게 붙은 기록까지 이어 붙임"
  fi
  if git merge-base --is-ancestor "pub-$b" "priv-$b"; then
    echo "$b: 공개 기록 전부 비공개에 있음 · 비공개에만 새로 쌓인 커밋 $(git rev-list --count "pub-$b..priv-$b")개"
  else
    echo "::error::$b 공개에만 있는 커밋 $(git rev-list --count "priv-$b..pub-$b")개 — 공개 쪽에 아직 쓰는 작업이 있는지 확인"; bad=1
  fi
done
exit $bad
