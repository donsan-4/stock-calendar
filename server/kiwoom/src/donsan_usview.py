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
from donsan_movers import read_token, md_targets
from donsan_intraday import upload

KST = dt.timezone(dt.timedelta(hours=9))
DIR = os.path.join(C.OUT, "intraday")
URL = "/api/us/rkinfo"
TR, BODY = "usa01980", {"svc_type": "B281"}
# 등락률 순위(12-10 사용자 "미장에서도 단타", 한글 이름·1분): usa20910 전일대비 등락률상위(주식/업종), 같은 순위정보 주소
# 전체 거래소, 업종 전체, 상승률순, 주식만, 거래대금 $300만 이상(1만 USD 단위 300). $1 미만은 아래에서 뺌
GTR = "usa20910"
GBODY = {"stex_tp": "0", "inds_cd": "000", "inds_cls_tp": "0", "sort_tp": "1", "stk_tp": "1", "stk_cnd": "0",
         "pric_cnd": "0", "trde_prica_cnd": "300", "trde_qty_tp": "0"}
# 12-11 사용자 "너무 적은 거 아냐? 미장인데" → 정규장 $5천만↑(약 650억), 프리·애프터 $300만↑(약 39억), 낮춰서 채우기 없음
# 12-18 사용자 "잡주들만 있어서 대금기준 타이트하게" → 프리·애프터 $2천만↑(약 290억)로 올리고, 1분시황 '전일 미장'과 같이 주가 $5↑만
# (키움 등락률 순위엔 시총이 없어 주가+대금으로 거름)
# 12-18 사용자 "장중+애프터 합쳐서 거래대금 2000억 이상, 시총 4000억 이상" → 키움 거래량은 당일 누적(정규장+애프터)이라
# 정규장·애프터 모두 $1.37억↑(약 2천억 원). 프리장은 그날 거래가 막 시작돼 $2천만↑ 유지
# 12-18 사용자 "거래대금은 표기만 하고 등락률로 줄세우는거지" → 대금은 거르지 않고 표시만. 키움 요청엔 거래 없는 종목만 빼는 $300만 바닥
# 12-18 사용자 "4000억 때 사서 1조대 팔고 싶은 인베스터는?"(시총 4천억 유지) + 거래 얇은 종목(LIS 대금 60억에 +33%) 거르기 → 당일 누적 대금 약 100억↑
# 12-18 09:06 사용자 "대금필터 200억하자" → 09:17 "300억으로 하자"
GAIN_FLOOR = 20.5  # 백만 USD (약 300억 원)
MIN_PRICE = 5.0  # USD
# 12-18 사용자 "시총기준 4000억 하자" → 시총 $2.75억↑(약 4천억 원) (키움 순위엔 시총이 없어 GitHub가 만든 나스닥 시총표 us-mcap.json을 받아 12시간 보관)
MIN_MCAP = 275e6  # USD
MCAP_FILE = os.path.join(DIR, "us_mcap.json")
MCAP_URL = "https://api.github.com/repos/donsan-4/stock-calendar/contents/us-mcap.json?ref=market-data"


def mcap_map(now):
    """{티커: 시총 USD}. 12시간 안 받은 게 있으면 그대로, 실패하면 지난 파일, 그것도 없으면 {} (시총 조건 건너뜀)"""
    old = {}
    try:
        with open(MCAP_FILE, encoding="utf-8") as fp:
            old = json.load(fp)
        if old.get("mc") and now.timestamp() - old.get("at", 0) < 12 * 3600:
            return old["mc"]
        # 비어 있으면(지난번 실패) 10분 지나면 다시 받음 (12-18: 옛 코드의 실패 기록이 1시간 막던 것 고침)
        if not old.get("mc") and now.timestamp() - os.path.getmtime(MCAP_FILE) < 600:
            return {}
    except Exception:  # noqa: BLE001
        pass
    try:
        # 12-18: 서버에서 나스닥 직접 요청은 응답이 없어서, GitHub Actions(market 작업)가 올린 market-data/us-mcap.json 을 읽음
        import requests
        tok = read_token()
        h = {"Accept": "application/vnd.github.raw"}
        if tok:
            h["Authorization"] = f"Bearer {tok}"
        r = requests.get(MCAP_URL, timeout=30, headers=h)
        mc = (r.json() or {}).get("mc") or {}
        if len(mc) < 1000:
            raise RuntimeError(f"시총 {len(mc)}개뿐 (HTTP {r.status_code})")
        with open(MCAP_FILE, "w", encoding="utf-8") as fp:
            json.dump({"at": int(now.timestamp()), "mc": mc}, fp)
        log(f"시총 {len(mc)}개 받음 (market-data)")
        return mc
    except Exception as e:  # noqa: BLE001
        log(f"시총 받기 실패: {e} → 지난 자료 {len(old.get('mc') or {})}개, 10분 뒤 다시")
        try:  # 매분 기다리지 않게 10분 뒤에 다시 시도
            if not old.get("mc"):
                with open(MCAP_FILE, "w", encoding="utf-8") as fp:
                    json.dump({"at": 0, "mc": {}}, fp)
        except Exception:  # noqa: BLE001
            pass
        return old.get("mc") or {}


def us_regular(now):
    """미국 정규장(동부 09:30~16:00, 평일)인지. 서머타임은 zoneinfo가 알아서"""
    try:
        from zoneinfo import ZoneInfo
        et = now.astimezone(ZoneInfo("America/New_York"))
    except Exception:  # noqa: BLE001  tzdata 없으면 겨울 기준
        et = now.astimezone(dt.timezone(dt.timedelta(hours=-5)))
    m = et.hour * 60 + et.minute
    return et.weekday() < 5 and 570 <= m < 960


def us_pre(now):
    """미국 프리장(동부 09:30 전)인지. 정규장 뒤 애프터는 당일 누적이라 정규장 문턱을 씀"""
    try:
        from zoneinfo import ZoneInfo
        et = now.astimezone(ZoneInfo("America/New_York"))
    except Exception:  # noqa: BLE001
        et = now.astimezone(dt.timezone(dt.timedelta(hours=-5)))
    return et.hour * 60 + et.minute < 570


def us_et(now):
    try:
        from zoneinfo import ZoneInfo
        return now.astimezone(ZoneInfo("America/New_York"))
    except Exception:  # noqa: BLE001
        return now.astimezone(dt.timezone(dt.timedelta(hours=-5)))


def us_closed(now):
    """미국 애프터 끝(동부 20:00)~프리 시작(04:00) = 한국 낮 주간거래 시간.
    12-18 사용자(카드 '주간거래엔 어젯밤 목록 유지'): 이때 등락률 순위는 새로 안 올리고 어젯밤 마지막 목록을 둠"""
    m = us_et(now).hour * 60 + us_et(now).minute
    return m >= 1200 or m < 240


GAIN_FIX = os.path.join(DIR, "us_gain_restored")


def restore_gain(tok, now):
    """주간거래 때 올라간 목록(12-18 낮 앤트로픽 한 줄)을 어젯밤 마지막 목록으로 한 번 되돌림 (주간거래 시간마다 한 번)"""
    import requests
    et = us_et(now)
    end = et.replace(hour=20, minute=0, second=0, microsecond=0)
    if et.hour < 20:
        end -= dt.timedelta(days=1)
    key = end.strftime("%Y%m%d")
    try:
        if open(GAIN_FIX, encoding="utf-8").read().strip() == key:
            return
    except Exception:  # noqa: BLE001
        pass
    # 12-20: 기준 보관처(md-config primary — 공개 또는 비공개 저장소)에서 찾음
    _, repo, rtok = (md_targets(tok) or [("공개", "donsan-4/stock-calendar", tok)])[0]
    h = {"Accept": "application/vnd.github+json", "Authorization": f"Bearer {rtok}"}
    base = f"https://api.github.com/repos/{repo}"
    until = (end + dt.timedelta(minutes=5)).astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    try:
        cs = requests.get(f"{base}/commits", params={"sha": "movers-data", "path": "intraday/us-gain.json", "until": until, "per_page": 1},
                          headers=h, timeout=30).json()
        sha = cs[0]["sha"]
        r = requests.get(f"{base}/contents/intraday/us-gain.json", params={"ref": sha},
                         headers={**h, "Accept": "application/vnd.github.raw"}, timeout=30)
        g = r.json()
        if not g.get("rows"):
            raise RuntimeError("빈 목록")
        upload(tok, "intraday/us-gain.json", json.dumps(g, ensure_ascii=False, separators=(",", ":")),
               f"미국 등락률 어젯밤 목록으로 ({key})")
        log(f"등락률: 주간거래 시간 → 어젯밤 목록 {len(g['rows'])}줄로 되돌림")
    except Exception as e:  # noqa: BLE001
        log(f"등락률 되돌리기 실패: {e}")
    with open(GAIN_FIX, "w", encoding="utf-8") as fp:
        fp.write(key)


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


def num(x):
    try:
        return float(str(x).replace(",", "").replace("+", ""))
    except (TypeError, ValueError):
        return None


def gain_rows(d, cap=30):
    """[rank, tk, 한글명, 영문명, 가격, 등락률, 거래량, 거래대금(백만 USD), 거래소] — 주가 $5 이상만"""
    out = []
    for r in (d.get("result_list") or []):
        tk = (r.get("stk_cd") or "").strip()
        p, rt, q = num(r.get("cur_prc")), num(r.get("flu_rt")), num(r.get("trde_qty"))
        if not tk or p is None or abs(p) < MIN_PRICE or rt is None:
            continue
        if str(r.get("pred_pre_sig") or "") in ("4", "5") and rt > 0:
            rt = -rt
        p = abs(p)
        dv = round(p * q / 1e6, 1) if q else None
        out.append([len(out) + 1, tk, (r.get("stk_nm") or "").strip(), (r.get("stk_enm") or "").strip(), round(p, 2), round(rt, 2), int(q or 0), dv, r.get("stex_tp") or ""])
        if len(out) >= cap:
            break
    return out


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
    # 등락률 순위 (실패해도 조회순위는 올림)
    gsnap = None
    closed = us_closed(now) and not force
    try:
        if closed:
            raise StopIteration
        lim = GAIN_FLOOR
        mc = mcap_map(now)

        def keep(r):  # 대금 약 300억↑, 시총 약 4천억 원↑ (주가 $5↑는 gain_rows에서)
            return (r[7] or 0) >= lim and (not mc or mc.get(r[1].upper(), 0) >= MIN_MCAP)  # 12-18: 시총표에 없는 종목도 뺌

        def fetch(body):
            # 12-18: 키움은 한 번에 20여 줄만 줘서 시총·주가로 거르면 몇 개 안 남음 → 다음 쪽(cont-yn)까지 최대 15쪽, 50개 찰 때까지(12-18 사용자 "50위까지")
            got, seen, cont, nk = [], set(), "N", ""
            for _ in range(15):
                g, cont, nk = k.post(URL, GTR, body, cont, nk) if cont == "Y" else k.post(URL, GTR, body)
                for r in (gain_rows(g, 200) if isinstance(g, dict) else []):
                    if r[1] not in seen:
                        seen.add(r[1]); got.append(r)
                if cont != "Y" or not nk or sum(1 for r in got if keep(r)) >= 50:
                    break
            return g, got

        g, grows = fetch({**GBODY, "trde_prica_cnd": str(int(lim * 100))})  # 거래대금 1만 USD 단위, 상승률순
        grows = [r for r in grows if keep(r)][:50]
        for i, r in enumerate(grows):
            r[0] = i + 1
        if force:
            log(f"등락률: 대금 ${lim:g}백만↑(바닥) 시총표 {len(mc)}개 {len(grows)}줄")
        if grows:
            gsnap = {"at": snap["at"], "source": "kiwoom usa20910 (1분)",
                     "fields": ["rank", "tk", "name", "ename", "price", "rate", "qty", "dvM", "ex"], "rows": grows}
        else:
            log(f"등락률 0줄: return_code={g.get('return_code') if isinstance(g, dict) else '?'} {str(g.get('return_msg', '') if isinstance(g, dict) else '')[:80]}")
    except StopIteration:
        pass
    except Exception as e:  # noqa: BLE001
        log(f"등락률 실패: {e}")
    if force:
        log(f"시험: 조회순위 {len(rows)}줄, 등락률 {len(gsnap['rows']) if gsnap else 0}줄 (업로드 안 함)")
        if gsnap:
            log("등락률 앞 3줄: " + json.dumps(gsnap["rows"][:3], ensure_ascii=False))
        return
    tok = read_token()
    if not tok:
        log("GITHUB_TOKEN 없음"); return
    upload(tok, "intraday/us-view.json", json.dumps(snap, ensure_ascii=False, separators=(",", ":")), f"미국 조회순위 {now:%m-%d %H:%M}")
    if closed:
        restore_gain(tok, now)
    elif gsnap:
        upload(tok, "intraday/us-gain.json", json.dumps(gsnap, ensure_ascii=False, separators=(",", ":")), f"미국 등락률 {now:%m-%d %H:%M}")


if __name__ == "__main__":
    main()
