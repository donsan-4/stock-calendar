#!/bin/bash
# 키움 수집 한 번 실행: run.sh intraday | movers | themes | usview | flow | watch | tgread | tickcnt | tick | tickback | ticktest | breadth | thememoney
# · /opt/donsan/PAUSED 가 있으면 아무것도 안 함(노트북과 동시 실행 방지)
# · 같은 작업이 아직 돌고 있으면 건너뜀(flock), 토큰은 kwrun.py가 한 파일로 같이 씀
H=/opt/donsan; W=$H/kiwoom; job=$1; shift
[ -f $H/PAUSED ] && exit 0
[ -f $W/keys.txt ] || exit 0
case "$job" in
  intraday) py=donsan_intraday; lim=170; log=intraday/intraday_cron.txt ;;
  movers)   py=donsan_movers;   lim=3600; log=movers_cron.txt ;;
  themes)   py=donsan_themes;   lim=1200; log=themes_cron.txt ;;
  usview)   py=donsan_usview;   lim=50;   log=intraday/usview_cron.txt ;;
  flow)     py=donsan_flow;     lim=35;   log=intraday/flow_cron.txt ;;
  flowhist) py=donsan_flowhist; lim=7200; log=flowhist_cron.txt ;;
  watch)    py=donsan_watch;    lim=600;  log=watch_cron.txt ;;
  tickcnt)  py=donsan_tickcnt;  lim=43200; log=tickcnt_cron.txt ;;
  tick)     py=donsan_tick;     lim=46800; log=tick_cron.txt ;;
  tickback) py=donsan_tickback; lim=43200; log=tickback_cron.txt ;;
  ticktest) py=donsan_ticktest; lim=43200; log=ticktest_cron.txt ;;
  breadth)  py=donsan_breadth;  lim=3000; log=breadth_cron.txt ;;
  thememoney) py=donsan_thememoney; lim=2400; log=thememoney_cron.txt ;;
  tgread)   py=donsan_tgread;   lim=120;  log=tgread/tgread_cron.txt ;;
  *) echo "모르는 작업: $job"; exit 1 ;;
esac
mkdir -p $W/kiwoom_data/intraday $W/kiwoom_data/tgread
cd $W && exec flock -n /tmp/donsan-$job.lock timeout $lim $H/venv/bin/python -u kwrun.py $py "$@" >> $W/kiwoom_data/$log 2>&1
