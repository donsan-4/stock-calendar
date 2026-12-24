#!/bin/bash
# 저장소 최신 코드 받기 → 작업 폴더에 스크립트 복사 → crontab 갱신. cron이 10분마다 부름(ubuntu 사용자).
set -uo pipefail
H=/opt/donsan; R=$H/repo; W=$H/kiwoom
B=$(cat $H/branch 2>/dev/null || echo main)
# 12-20: 시세 원자료 보관 단계 설정(tools/md-config.json)도 받기 — donsan_movers.md_config 가 읽음
git -C $R sparse-checkout list 2>/dev/null | grep -qx tools || git -C $R sparse-checkout add tools 2>/dev/null
git -C $R fetch -q --depth 1 origin "$B" && git -C $R reset -q --hard FETCH_HEAD || { echo "[$(date '+%m-%d %H:%M')] git 받기 실패"; }
chmod +x $R/server/kiwoom/*.sh 2>/dev/null
mkdir -p $W/kiwoom_data
for f in $R/server/kiwoom/src/*.py $R/server/kiwoom/kwrun.py; do
  [ -f "$f" ] || continue
  cmp -s "$f" "$W/$(basename "$f")" || { cp "$f" "$W/"; echo "[$(date '+%m-%d %H:%M')] 갱신: $(basename "$f")"; }
done
# 파이썬 패키지 목록이 바뀌었으면 설치(스크립트보다 늦게 깔려도 다음 분 실행 때 됨)
cmp -s $R/server/kiwoom/requirements.txt $W/requirements.txt || { $H/venv/bin/pip install -q -r $R/server/kiwoom/requirements.txt && cp $R/server/kiwoom/requirements.txt $W/ && echo "[$(date '+%m-%d %H:%M')] 패키지 설치"; }
crontab -l 2>/dev/null | cmp -s - $R/server/kiwoom/crontab.txt || { crontab $R/server/kiwoom/crontab.txt; echo "[$(date '+%m-%d %H:%M')] crontab 갱신"; }
