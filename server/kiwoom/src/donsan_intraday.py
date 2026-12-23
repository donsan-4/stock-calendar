# -*- coding: utf-8 -*-
"""돈산 국장 캘린더용 '장중 거래대금 상위' 5분 스냅샷 (조회 전용, 주문 기능 없음, 키 출력 없음)

하는 일 (평일 08:59~15:35 에만, 그 밖의 시각엔 바로 끝)
  1) 키움 ka10032(거래대금상위) 로 지금 거래대금 상위 종목을 받는다 (호출 1~2번)
  2) ETF·ETN·스팩 등을 빼고 상위 60 종목을 kiwoom_data/intraday/YYYY-MM-DD.json 에 시각별로 쌓는다
  3) GitHub movers-data 브랜치 intraday/latest.json 에 올린다 (장 끝 무렵엔 intraday/날짜.json 도)

실행: python donsan_intraday.py         (작업 스케줄러가 장중 5분마다)
      python donsan_intraday.py --force (시각 상관없이 한 번 시험)
"""
import os, sys, json, time, datetime as dt
import requests
import collector as C
from donsan_movers import upload as _upload, read_token, BAD


def upload(token, path, text, msg):
    """12-09: 같은 브랜치에 다른 커밋이 끼면 409 → 잠깐 쉬고 최대 4번 다시 시도"""
    for i in range(4):
        try:
            return _upload(token, path, text, msg)
        except RuntimeError as e:
            if "409" not in str(e) or i == 3:
                raise
            time.sleep(2 + 2 * i)

import re

KST = dt.timezone(dt.timedelta(hours=9))
TOP_N = 60
DIR = os.path.join(C.OUT, "intraday")
TOKEN_CACHE = os.path.join(DIR, "token_cache.json")  # 10분마다 새 토큰을 받지 않도록 이 PC에만 보관
START, END = dt.time(8, 59), dt.time(20, 0)  # 12-07 KRX 애프터마켓(NXT) 20시까지 조회순위 계속 (사용자 "20개가 다 나와야 돼")
PRE_START = dt.time(7, 30)  # 2026-12-08: 장전 07:30~08:59 조회순위만 → intraday/kw-pre.json
VIEW_END = dt.time(23, 59)  # 2026-12-07 밤 사용자: 조회순위는 밤에도 바뀜 → 20시 이후엔 조회순위만 자정까지


def log(msg):
    line = f"[{dt.datetime.now(KST):%m-%d %H:%M:%S}] {msg}"
    print(line, flush=True)
    with open(os.path.join(DIR, "intraday_log.txt"), "a", encoding="utf-8") as f:
        f.write(line + "\n")


def kiwoom():
    """토큰을 파일에 저장해 두고 재사용 (만료 1시간 전까지)."""
    k = C.Kiwoom()
    try:
        c = json.load(open(TOKEN_CACHE, encoding="utf-8"))
        if c.get("exp", 0) > time.time() + 3600:
            k.token, k.exp = c["token"], c["exp"]
    except Exception:
        pass
    k.get_token()
    save = lambda: _save_token(k)
    save()
    # 12-09: 다른 프로그램이 새 토큰을 받으면 캐시 토큰이 8005(Token이 유효하지 않습니다)로 죽음 → 새로 받아 한 번 다시 시도
    orig = k.post

    def post(*a, **kw):
        d, c, nk = orig(*a, **kw)
        if "8005" in str(d.get("return_msg", "")):
            log("토큰 무효(8005) → 새 토큰 발급 후 재시도")
            k.token, k.exp = None, 0
            k.get_token(); save()
            d, c, nk = orig(*a, **kw)
        return d, c, nk
    k.post = post
    return k


def _save_token(k):
    try:
        with open(TOKEN_CACHE, "w", encoding="utf-8") as f:
            json.dump({"token": k.token, "exp": k.exp}, f)
    except Exception:
        pass


def num(v):
    s = str(v or "").replace(",", "").strip()
    if not s:
        return 0.0
    try:
        return float(s)
    except ValueError:
        return 0.0


def stk_code(v):
    """키움 stk_cd → 6자리 종목코드. 12-20 E2E 자료 만들다 찾음: 숫자만 남기던 탓에 영문 섞인 새 코드(다비오 0012G0, 페스카로 0015S0)가
    '00120'·'00150'으로 잘려 네이버 차트 링크·코드 짝짓기가 틀렸음 → 영문 대문자는 살리고 'A' 머리·'_AL/_NX' 꼬리만 뗌"""
    s = str(v or "").strip().upper().split("_")[0]
    if len(s) == 7 and s[0] == "A":
        s = s[1:]
    return re.sub(r"[^0-9A-Z]", "", s)[:6]


def pick(row, *names):
    for n in names:
        if n in row and str(row[n]).strip() != "":
            return row[n]
    return ""


def fetch(k):
    rows, cont, key = [], "N", ""
    for page in range(3):
        d, cont, key = k.post("/api/dostk/rkinfo", "ka10032",
                              {"mrkt_tp": "000", "mang_stk_incls": "0", "stex_tp": "3"}, cont, key)
        if page == 0 and not os.path.exists(os.path.join(DIR, "debug_ka10032.json")):
            with open(os.path.join(DIR, "debug_ka10032.json"), "w", encoding="utf-8") as f:
                json.dump(d, f, ensure_ascii=False, indent=1)
        if str(d.get("return_code", "0")) != "0":
            raise RuntimeError(f"ka10032 실패: {d.get('return_msg')}")
        rows += C.first_list(d) or []
        if cont != "Y" or len(rows) >= 150:
            break
    return rows


def extra(k, api_id, body, name, path="/api/dostk/rkinfo", px=None):
    """보조 순위(등락률 상위·하위, 실시간 조회순위). 실패해도 본 수집은 계속. px(목록)를 주면 [코드, 현재가, 등락률]을 같이 담음."""
    try:
        d, _, _ = k.post(path, api_id, body, "N", "")
        dbg = os.path.join(DIR, f"debug_{api_id}_{name}_{path.rsplit('/', 1)[-1]}.json")
        if not os.path.exists(dbg):
            with open(dbg, "w", encoding="utf-8") as f:
                json.dump(d, f, ensure_ascii=False, indent=1)
        if str(d.get("return_code", "0")) != "0":
            log(f"{name} 실패: {d.get('return_msg')}"); return []
        out = []
        for r in C.first_list(d) or []:
            nm = str(pick(r, "stk_nm")).strip()
            code = stk_code(pick(r, "stk_cd"))
            if not nm or not code or re.search(BAD, nm):
                continue
            price = abs(num(pick(r, "cur_prc", "past_curr_prc")))
            qty = abs(num(pick(r, "now_trde_qty", "trde_qty")))
            amt = abs(num(pick(r, "trde_prica"))) / 100 if pick(r, "trde_prica") != "" else price * qty / 1e8
            out.append([code, nm, round(num(pick(r, "flu_rt", "base_comp_chgr")), 2), round(amt, 1)])
            if px is not None and price > 0:
                px.append([code, int(price), out[-1][2]])
        return out
    except Exception as e:
        log(f"{name} 실패: {e}"); return []


def view_rank(k):
    """실시간 조회순위(ka00198) 30초 간격. 20개가 안 오면(12-18 08:01 NXT 프리 첫 1분에 12개만 와서 13~20위가 빈칸) 1분 간격 순위로 뒤를 채움.
    → (순위, 주가). 주가 vpx = [[코드, 현재가, 등락률]] — 순위와 같은 응답의 값이라 등락률과 시각·시장(KRX·NXT)이 같음(12-23 사용자 "주가를 모르네")"""
    px = []
    view = extra(k, "ka00198", {"qry_tp": "5"}, "view", "/api/dostk/stkinfo", px)[:30]  # 5 = 30초 간격(사용자 HTS 실시간조회순위 화면 설정과 같음, 12-07). 1=1분, 2=10분, 3=1시간, 4=당일
    if len(view) < 20:
        seen = {v[0] for v in view}
        px1 = []
        more = [v for v in extra(k, "ka00198", {"qry_tp": "1"}, "view1", "/api/dostk/stkinfo", px1) if v[0] not in seen]
        px += [p for p in px1 if p[0] not in seen]
        if more:
            log(f"조회순위 30초 {len(view)}개뿐 → 1분 순위로 {min(len(more), 20 - len(view))}개 채움")
        view = (view + more)[:30]
    on = {v[0] for v in view}
    return view, [p for p in px if p[0] in on]


HIGH_MIN_AMT = 900  # 이 거래대금(억) 이상 종목만 고가 조회 (화면 조건 최소 1,000억대)


def add_high(k, rows):
    """거래대금 큰 종목만 ka10001(주식기본정보)로 오늘 고가 → 고가 등락률을 5번째 칸에 붙임."""
    for r in rows:
        if r[3] < HIGH_MIN_AMT:
            continue
        try:
            d, _, _ = k.post("/api/dostk/stkinfo", "ka10001", {"stk_cd": r[0]}, "N", "")
            dbg = os.path.join(DIR, "debug_ka10001.json")
            if not os.path.exists(dbg):
                with open(dbg, "w", encoding="utf-8") as f:
                    json.dump(d, f, ensure_ascii=False, indent=1)
            high = abs(num(d.get("high_pric")))
            base = abs(num(d.get("base_pric"))) or abs(num(d.get("cur_prc"))) / (1 + r[2] / 100)
            if high and base:
                r.append(round((high / base - 1) * 100, 2))
        except Exception as e:
            log(f"고가 조회 실패 {r[1]}: {e}")


def main():
    os.makedirs(DIR, exist_ok=True)
    now = dt.datetime.now(KST)
    force = "--force" in sys.argv
    pre = (not force) and now.weekday() < 5 and PRE_START <= now.time() < START  # 12-08 장전 07:30~08:59
    if not force and not pre and (now.weekday() >= 5 or not (START <= now.time() <= VIEW_END)):
        return
    if pre or (not force and now.time() > END):
        # 20시 뒤 / 장전: 조회순위(ka00198)만 받아 view(pre)-날짜.json에 쌓고 intraday/kw-view.json(kw-pre.json)으로 올림
        tag, fname, label = ("pre", "kw-pre.json", "장전") if pre else ("view", "kw-view.json", "20시 뒤")
        k = kiwoom()
        view, vpx = view_rank(k)
        if not view:
            log(f"{now.strftime('%H:%M')} {label} 조회순위 비어 있음")
            return
        day, hm = now.strftime("%Y-%m-%d"), now.strftime("%H:%M")
        vp = os.path.join(DIR, f"{tag}-{day}.json")
        try:
            vd = json.load(open(vp, encoding="utf-8"))
        except Exception:
            vd = {"date": day, "source": f"kiwoom ka00198 ({label})", "fields": ["code", "name", "rate", "amt"], "snaps": []}
        vd["snaps"] = ([s for s in vd["snaps"] if s["t"] != hm] + [{"t": hm, "view": view, "vpx": vpx}])[-60:]
        vd["made"] = now.strftime("%Y-%m-%dT%H:%M:%S")
        text = json.dumps(vd, ensure_ascii=False, separators=(",", ":"))
        with open(vp, "w", encoding="utf-8") as f:
            f.write(text)
        log(f"{hm} {label} 조회순위 {len(view)}종목 저장 · 앞 5: " + ", ".join(f"{v[1]} {v[2]:+.2f}%" for v in view[:5]))
        token = read_token()
        if token:
            upload(token, f"intraday/{fname}", text, f"키움 조회순위({label}) {day} {hm}")
            log(f"GitHub intraday/{fname} 업로드 완료")
        return
    k = kiwoom()
    raw = fetch(k)
    out = []
    for r in raw:
        name = str(pick(r, "stk_nm")).strip()
        code = stk_code(pick(r, "stk_cd"))
        if not name or not code or re.search(BAD, name):
            continue
        amt_m = abs(num(pick(r, "trde_prica", "trde_amt", "acc_trde_prica")))  # 백만원
        out.append([code, name, round(num(pick(r, "flu_rt")), 2), round(amt_m / 100, 1)])
        if len(out) >= TOP_N:
            break
    if not out:
        raise RuntimeError("거래대금 상위가 비어 있음 (debug_ka10032.json 확인)")
    out.sort(key=lambda x: -x[3])
    add_high(k, out)
    # 등락률 상위·하위(새로 뜨는 테마·약한 쪽), 실시간 조회순위(관심) — 각 30개
    rb = {"mrkt_tp": "000", "sort_tp": "1", "trde_qty_cnd": "0000", "stk_cnd": "1", "crd_cnd": "0",
          "updown_incls": "1", "pric_cnd": "0", "trde_prica_cnd": "0", "stex_tp": "3"}
    up = [r for r in extra(k, "ka10027", rb, "up") if r[3] >= 30][:30]
    dn = [r for r in extra(k, "ka10027", {**rb, "sort_tp": "3"}, "down") if r[3] >= 30][:30]
    view, vpx = view_rank(k)
    day, hm = now.strftime("%Y-%m-%d"), now.strftime("%H:%M")
    path = os.path.join(DIR, f"{day}.json")
    try:
        data = json.load(open(path, encoding="utf-8"))
    except Exception:
        data = {"date": day, "source": "kiwoom-rest ka10032", "unit": "억", "fields": ["code", "name", "rate", "amt", "high_rate"], "snaps": []}
    data["snaps"] = [s for s in data["snaps"] if s["t"] != hm] + [{"t": hm, "s": out, "up": up, "dn": dn, "view": view, "vpx": vpx}]
    # 12-07 1분 수집 → 파일이 커지지 않게 최근 60분만 1분 간격, 그 전은 5분 간격(+12:00)만 남김
    mm = lambda t: int(t[:2]) * 60 + int(t[3:5])
    data["snaps"] = [s for s in data["snaps"] if mm(hm) - mm(s["t"]) <= 60 or mm(s["t"]) % 5 == 0]
    data["made"] = now.strftime("%Y-%m-%dT%H:%M:%S")
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)
    log(f"{hm} 상위 {len(out)}종목 저장 (1위 {out[0][1]} {out[0][3]:,.0f}억) · 등락 상위 {len(up)} · 하위 {len(dn)} · 조회 {len(view)}")
    token = read_token()
    if token:
        upload(token, "intraday/latest.json", text, f"장중 거래대금 {day} {hm}")
        # 12-16 앱 최적화(사용자 "키움 파일만 꼬리 방식으로"): 앱이 매분 latest.json 전체(약 1MB)를 받던 것 → 최근 3분만 담은 kw-tail.json을 같이 올림(한투 kis-tail과 같은 방식)
        try:
            tail = json.dumps({**data, "snaps": data["snaps"][-3:]}, ensure_ascii=False, separators=(",", ":"))
            upload(token, "intraday/kw-tail.json", tail, f"장중 거래대금 꼬리 {day} {hm}")
        except Exception as e:
            log(f"꼬리 업로드 실패: {e}")
        # 날짜 파일: 15:20~15:35는 매분, 그 뒤(애프터마켓)는 10분마다만 올려 커밋 수를 줄임
        if force or (dt.time(15, 20) <= now.time() <= dt.time(15, 35)) or (now.time() > dt.time(15, 35) and now.minute % 10 == 0):
            upload(token, f"intraday/{day}.json", text, f"장중 거래대금 {day}")
        log("GitHub 업로드 완료")


if __name__ == "__main__":
    try:
        os.makedirs(DIR, exist_ok=True)
        main()
    except SystemExit as e:
        log(f"중단: {e}")
    except Exception as e:
        log(f"실패: {e}")
