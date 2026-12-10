# -*- coding: utf-8 -*-
"""미장노트 주도섹터 탭 '미국 실시간 조회순위' (12-10 사용자, 조회 전용, 주문 기능 없음, 키 출력 없음)

키움 REST API 미국주식 usa01980 '미국주식 실시간 종목 조회 순위' (svc_type B281 = 1분)
  → GitHub movers-data 브랜치 intraday/us-view.json 에 마지막 한 장만 올림 (화면 usnote.js 가 1분마다 읽음)
요청 주소 POST /api/us/rkinfo (키움 가이드, 호출 한도 초당 5회)
실행: python kwrun.py donsan_usview           (cron 1분마다, 미국 거래 시간대에만 일함)
      python kwrun.py donsan_usview --force   (시각 상관없이 한 번 시험, 결과 줄 수만 출력)
"""
import os, sys, json, datetime as dt
import collector as C
from donsan_movers import read_token
from donsan_intraday import upload

KST = dt.timezone(dt.timedelta(hours=9))
DIR = os.path.join(C.OUT, "intraday")
URL = "/api/us/rkinfo"
TR, BODY = "usa01980", {"svc_type": "B281"}


def log(msg):
    print(f"[{dt.datetime.now(KST):%m-%d %H:%M:%S}] {msg}", flush=True)


def working_hours(now):
    """키움 미국주식 주간거래(한국 오전)부터 프리·정규·애프터(다음 날 아침)까지 거의 하루 종일 → 주말만 쉼
    한국 토요일 오전 10시까지는 미국 금요일 장이라 돎, 월요일은 한국 08시부터(주간거래 전후)"""
    wd, h = now.weekday(), now.hour
    if wd == 5:
        return h < 10
    if wd == 6:
        return False
    if wd == 0:
        return h >= 8
    return True


def rows_of(d):
    lst = d.get("result_list") or []
    out = []
    for r in lst:
        tk = (r.get("stk_cd") or "").strip()
        if not tk:
            continue
        def num(x):
            try:
                return float(str(x).replace(",", ""))
            except ValueError:
                return None
        rate = num(r.get("diff_rate_for_gjga"))
        if rate is not None and (r.get("sign_for_gjga") == "-") and rate > 0:
            rate = -rate
        out.append([int(r.get("rank") or len(out) + 1), tk, (r.get("stk_nm") or "").strip(), num(r.get("curr_pric")), rate,
                    str(r.get("chg_val") or ""), r.get("stex_tp") or ""])
    return out, d.get("base_date"), d.get("base_time")


def main():
    force = "--force" in sys.argv
    now = dt.datetime.now(KST)
    if not force and not working_hours(now):
        return
    os.makedirs(DIR, exist_ok=True)
    k = C.Kiwoom()
    d, _, _ = k.post(URL, TR, BODY)
    rows, bd, bt = rows_of(d) if isinstance(d, dict) else ([], None, None)
    if not rows:
        log(f"줄 0: return_code={d.get('return_code')} {str(d.get('return_msg', ''))[:80]}")
    if not rows:
        return
    snap = {"at": int(now.timestamp() * 1000), "base": f"{bd or ''}{bt or ''}", "source": "kiwoom usa01980 (1분)",
            "fields": ["rank", "tk", "name", "price", "rate", "chg", "ex"], "rows": rows[:30]}
    if force:
        log(f"시험: {len(rows)}줄 받음 (업로드 안 함)")
        return
    tok = read_token()
    if not tok:
        log("GITHUB_TOKEN 없음"); return
    upload(tok, "intraday/us-view.json", json.dumps(snap, ensure_ascii=False, separators=(",", ":")), f"미국 조회순위 {now:%m-%d %H:%M}")


if __name__ == "__main__":
    main()
