#!/usr/bin/env bash
# 시세 원자료(movers-data) 파일 하나 받기 — 예약 작업(Claude 세션)용 (12-20, 비공개 전환)
#   tools/mdget.sh intraday/kis-latest.json > /tmp/x.json
#   1) 중계 서버가 비공개 사본을 내주면(/v1/head 의 p) 그걸로  2) 아니면 공개 브랜치(공개 쪽에 아직 올리는 동안만)
#   중계 서버가 내주는 경로만 됨: intraday/*.json, movers/*.json, themes-auto.json, themes-hist.json, tgread/*
set -u
P="$1"; R="${DS_RELAY:-https://donsan-relay.donsan.workers.dev}"; O="Origin: https://donsan.kr"
S=$(curl -sf -m 15 -H "$O" "$R/v1/head" | python3 -c 'import sys,json; print((json.load(sys.stdin).get("p") or {}).get("movers-data",""))' 2>/dev/null)
if [ -n "$S" ] && curl -sf -m 30 -H "$O" "$R/v1/md/$S/$P"; then exit 0; fi
curl -sf -m 30 "https://raw.githubusercontent.com/donsan-4/stock-calendar/movers-data/$P"
