#!/bin/bash
# 돈산 키움 수집 서버 설치 (AWS Lightsail 서울, Ubuntu 24.04) — 노트북 키움 수집을 옮겨 온 것(12-09)
# 한 번 실행하면: 시간대 KST, 파이썬 가상환경, 저장소 코드 받기, cron 등록까지.
# 다시 실행해도 안전함(이미 된 건 건너뜀). 키(keys.txt)는 이 스크립트가 만들지 않음 — 노트북에서 scp로 옮김.
#   실행: curl -fsSL https://raw.githubusercontent.com/donsan-4/stock-calendar/main/server/kiwoom/setup.sh | sudo bash
set -euo pipefail
BRANCH="${DONSAN_BRANCH:-main}"
HOME_DIR=/opt/donsan
REPO_DIR=$HOME_DIR/repo
WORK=$HOME_DIR/kiwoom          # 노트북 '키움데이터' 폴더와 같은 모양 (스크립트 + keys.txt + kiwoom_data/)
RUN_USER=ubuntu

timedatectl set-timezone Asia/Seoul
apt-get update -qq
DEBIAN_FRONTEND=noninteractive apt-get install -y -qq git python3-venv python3-pip cron util-linux >/dev/null

# 메모리 1GB라 pandas 돌릴 때 여유용 스왑 1GB
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q /swapfile /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

mkdir -p "$HOME_DIR" "$WORK/kiwoom_data"
if [ ! -d "$REPO_DIR/.git" ]; then
  git clone -q --depth 1 --filter=blob:none --sparse -b "$BRANCH" https://github.com/donsan-4/stock-calendar.git "$REPO_DIR"
  git -C "$REPO_DIR" sparse-checkout set server/kiwoom
fi
echo "$BRANCH" > "$HOME_DIR/branch"

if [ ! -x "$HOME_DIR/venv/bin/python" ]; then
  python3 -m venv "$HOME_DIR/venv"
fi
"$HOME_DIR/venv/bin/pip" install -q --upgrade pip
"$HOME_DIR/venv/bin/pip" install -q -r "$REPO_DIR/server/kiwoom/requirements.txt"

chown -R "$RUN_USER:$RUN_USER" "$HOME_DIR"
# 처음엔 '멈춤' 상태로 설치 — 노트북과 같은 키로 동시에 돌면 토큰이 서로 무효(8005)가 되므로,
# 노트북 예약 작업을 끈 뒤에 rm /opt/donsan/PAUSED 로 켭니다.
[ -f "$HOME_DIR/STARTED" ] || touch "$HOME_DIR/PAUSED"
chown -R "$RUN_USER:$RUN_USER" "$HOME_DIR"
sudo -u "$RUN_USER" bash "$REPO_DIR/server/kiwoom/update.sh"   # 스크립트 복사 + cron 등록

echo "설치 끝. keys.txt 가 $WORK 에 있고 $HOME_DIR/PAUSED 가 없어야 수집이 돕니다."
