#!/bin/bash
# 저장소 최신 코드 받기 → 작업 폴더에 스크립트 복사 → crontab 갱신. cron이 10분마다 부름(ubuntu 사용자).
set -uo pipefail
H=/opt/donsan; R=$H/repo; W=$H/kiwoom
B=$(cat $H/branch 2>/dev/null || echo main)
git -C $R fetch -q --depth 1 origin "$B" && git -C $R reset -q --hard FETCH_HEAD || { echo "[$(date '+%m-%d %H:%M')] git 받기 실패"; }
chmod +x $R/server/kiwoom/*.sh 2>/dev/null
mkdir -p $W/kiwoom_data
for f in $R/server/kiwoom/src/*.py $R/server/kiwoom/kwrun.py; do
  [ -f "$f" ] || continue
  cmp -s "$f" "$W/$(basename "$f")" || { cp "$f" "$W/"; echo "[$(date '+%m-%d %H:%M')] 갱신: $(basename "$f")"; }
done
crontab -l 2>/dev/null | cmp -s - $R/server/kiwoom/crontab.txt || { crontab $R/server/kiwoom/crontab.txt; echo "[$(date '+%m-%d %H:%M')] crontab 갱신"; }
