#!/usr/bin/env bash
# 주간 "이번 주 돈의 흐름" 사이트에 올리기 — 사장님이 시안을 보고 올리라고 한 뒤에만
#   tools/brief/weekly/publish.sh <토요일 날짜> <대본.json> <올릴 파일 폴더>
#   폴더: render.mjs 결과(01.webp…, video.mp4, poster.webp, meta.json) + audio.mp3, audio.srt
# 텔방 알림은 안 보냄(state.json 을 건드리지 않음). 같은 날 주말 시황보다 나중에 돌리면 주간판이 맨 위에 섬
set -euo pipefail
D="$1"; SC="$(realpath "$2")"; SRC="$(realpath "$3")"; S="$D-week"; R=donsan-4/stock-calendar; W="$(mktemp -d)/bd"
for f in 01.webp video.mp4 poster.webp meta.json audio.mp3 audio.srt; do [ -s "$SRC/$f" ] || { echo "없음: $f"; exit 1; }; done
git fetch -q origin brief-data; git worktree add -q --detach "$W" origin/brief-data
trap 'git worktree remove --force "$W"' EXIT
T=$'\n\n'"${TRAILER:-}"
push() { for _ in 1 2 3 4; do git -C "$W" push -q origin HEAD:brief-data && return 0; git -C "$W" fetch -q origin brief-data; git -C "$W" rebase -q FETCH_HEAD; sleep 2; done; return 1; }
mkdir -p "$W/content/$S"; cp "$SRC"/[0-9][0-9].webp "$SRC"/{video.mp4,poster.webp,audio.mp3,audio.srt} "$W/content/$S/"
git -C "$W" add "content/$S"; git -C "$W" diff --cached --quiet || git -C "$W" commit -qm "이번 주 돈의 흐름 파일 $S$T"; push
SHA=$(git -C "$W" log -1 --format=%H -- "content/$S"); DIR="https://cdn.jsdelivr.net/gh/$R@$SHA/content/$S/"
# 올린 직후 jsDelivr 가 403/429 를 잠깐 냄 → 전부 받아질 때까지 기다린 뒤에 목록에 넣음
for n in $(seq 1 12); do bad=0; for f in "$W/content/$S"/*; do b=$(basename "$f"); curl -sf -o /tmp/wk.bin "$DIR$b" && cmp -s /tmp/wk.bin "$f" || { bad=1; echo "$n 아직: $b"; }; done; [ $bad = 0 ] && break; sleep 20; done
[ $bad = 0 ] || { echo "파일이 아직 안 받아짐, 목록에는 안 넣음"; exit 1; }
LEN=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$SRC/audio.mp3")
git -C "$W" fetch -q origin brief-data; git -C "$W" rebase -q FETCH_HEAD
D="$D" S="$S" DIR="$DIR" SC="$SC" META="$SRC/meta.json" LEN="$LEN" CF="$W/content.json" node -e '
const fs=require("fs"),{D,S,DIR,SC,META,LEN,CF}=process.env,l=JSON.parse(fs.readFileSync(CF)),m=JSON.parse(fs.readFileSync(META)),sc=JSON.parse(fs.readFileSync(SC)),t=Math.round(+LEN),d=new Date(D+"T00:00:00Z");
const e={date:D,slot:S,ord:1,label:`${d.getUTCMonth()+1}.${d.getUTCDate()}(${"일월화수목금토"[d.getUTCDay()]}) 주간`,title:sc.title,dir:DIR,cards:m.cards,video:"video.mp4",poster:"poster.webp",videoLen:m.videoLen,alts:m.alts,audio:"audio.mp3",audioSrt:"audio.srt",audioLen:`${Math.floor(t/60)}분 ${t%60}초`};
fs.writeFileSync(CF,JSON.stringify([e,...l.filter((c)=>c.slot!==S)],null,1));'
git -C "$W" commit -qam "이번 주 돈의 흐름 공개 $S$T"; push; echo "올림 $S $DIR"
