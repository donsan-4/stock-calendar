# -*- coding: utf-8 -*-
"""지수·수급 탭용 투자자별 순매수 'KRX+NXT 통합' 1분 수집 (조회 전용, 키 출력 없음)

왜(12-11 사용자 "왜케 갭이 있지?"): 한투 FHPTJ04030000(시장별 투자자 매매동향)은 KRX 정규장만 셈.
증권앱 당일추이는 NXT(프리 08:00~, 메인, 애프터 ~20:00)까지 합친 값이라 11:55 개인 +15,544억 vs +20,627억처럼 벌어짐.
한투엔 시장 단위 NXT 수급이 없고, 키움 ka10051(업종별투자자순매수)은 stex_tp 3(통합)을 줌 → 여기서 받음.

하는 일 (평일 08:00~20:00, 1분마다)
  ka10051 코스피(0)·코스닥(1) × 통합(3)·KRX(1) — 종합 업종 줄의 개인·외국인·기관계 순매수(억원)
  → kiwoom_data/intraday/flow-날짜.json 에 쌓고 GitHub movers-data intraday/kw-flow.json 으로 올림
  snaps: [{t:"HH:MM", u:{KOSPI:[개인,외인,기관], KOSDAQ:[...]}, k:{...KRX만, 한투와 맞춰 보기용}}]
"""
import os, re, sys, json, datetime as dt
import collector as C
from donsan_intraday import kiwoom, upload, log, num, DIR
from donsan_movers import read_token

KST = dt.timezone(dt.timedelta(hours=9))
START, END = dt.time(8, 0), dt.time(20, 1)
MK = {"KOSPI": ("0", "001"), "KOSDAQ": ("1", "101")}


def total_row(rows, code):
    for r in rows:
        if str(r.get("inds_cd", "")).strip() == code:
            return r
    for r in rows:
        if "종합" in str(r.get("inds_nm", "")):
            return r
    return rows[0] if rows else None


def get(k, mrkt, stex, code):
    d, _, _ = k.post("/api/dostk/sect", "ka10051", {"mrkt_tp": mrkt, "amt_qty_tp": "0", "stex_tp": stex}, "N", "")
    dbg = os.path.join(DIR, "debug_ka10051.json")
    if not os.path.exists(dbg):
        with open(dbg, "w", encoding="utf-8") as f:
            json.dump(d, f, ensure_ascii=False, indent=1)
    if str(d.get("return_code", "0")) != "0":
        raise RuntimeError(f"ka10051 실패: {d.get('return_msg')}")
    r = total_row(d.get("inds_netprps") or C.first_list(d) or [], code)
    if not r:
        return None
    # 억원. 앞 3개 = 개인·외국인·기관계, 뒤 3개 = 기관 세부 금투·투신·연기금(텔방 수급표용, 12-11)
    return [round(num(r.get(f))) for f in ("ind_netprps", "frgnr_netprps", "orgn_netprps", "sc_netprps", "invtrt_netprps", "endw_netprps")]


def prev_day(names, day):
    """flow-날짜.json 이름들 중 오늘보다 앞선 가장 최근 날짜."""
    ds = [m.group(1) for m in (re.fullmatch(r"flow-(\d{4}-\d{2}-\d{2})\.json", n) for n in names) if m]
    return max((d for d in ds if d < day), default=None)


def upload_prev(token, day):
    """12-24: 장전엔 화면이 전 거래일 수급을 보여주는데 kw-flow.json은 08:00부터 오늘 것 → 전 거래일 파일을 하루 한 번 따로 올림(invest.js kwPair)."""
    p = prev_day(os.listdir(DIR), day)
    mark = os.path.join(DIR, "flow-prev.done")
    done = open(mark, encoding="utf-8").read().strip() if os.path.exists(mark) else ""
    if not p or done == p:
        return
    with open(os.path.join(DIR, f"flow-{p}.json"), encoding="utf-8") as f:
        upload(token, "intraday/kw-flow-prev.json", f.read(), f"키움 투자자 순매수(통합) 전 거래일 {p}")
    with open(mark, "w", encoding="utf-8") as f:
        f.write(p)
    log(f"전 거래일 수급 {p} 올림")


def main():
    os.makedirs(DIR, exist_ok=True)
    now = dt.datetime.now(KST)
    force = "--force" in sys.argv
    if not force and (now.weekday() >= 5 or not (START <= now.time() <= END)):
        return
    k = kiwoom()
    u, kr = {}, {}
    for mkt, (mrkt, code) in MK.items():
        u[mkt] = get(k, mrkt, "3", code)
        kr[mkt] = get(k, mrkt, "1", code)
    if not any(u.values()):
        raise RuntimeError("ka10051 종합 줄 없음 (debug_ka10051.json 확인)")
    day, hm = now.strftime("%Y-%m-%d"), now.strftime("%H:%M")
    path = os.path.join(DIR, f"flow-{day}.json")
    try:
        data = json.load(open(path, encoding="utf-8"))
    except Exception:
        data = {"date": day, "source": "kiwoom ka10051 (u=KRX+NXT 통합, k=KRX)", "unit": "억", "fields": ["개인", "외국인", "기관계", "금투", "투신", "연기금"], "snaps": []}
    data["snaps"] = [s for s in data["snaps"] if s["t"] != hm] + [{"t": hm, "u": u, "k": kr}]
    data["made"] = now.strftime("%Y-%m-%dT%H:%M:%S")
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)
    log(f"{hm} 수급 통합 코스피 {u.get('KOSPI')} (KRX {kr.get('KOSPI')}) · 코스닥 {u.get('KOSDAQ')}")
    token = read_token()
    if token:
        try:
            upload_prev(token, day)
        except Exception as e:  # noqa: BLE001 — 전날 파일은 되는 만큼만, 오늘 수급은 꼭 올림
            log(f"전 거래일 수급 올리기 실패: {e}")
        upload(token, "intraday/kw-flow.json", text, f"키움 투자자 순매수(통합) {day} {hm}")


if __name__ == "__main__":
    try:
        main()
    except SystemExit as e:
        log(f"수급 중단: {e}")
    except Exception as e:
        log(f"수급 실패: {e}")
