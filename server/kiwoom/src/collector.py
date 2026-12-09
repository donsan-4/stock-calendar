# -*- coding: utf-8 -*-
"""
키움 REST API 데이터 수집기 (조회 전용, 주문 기능 없음)

하는 일
  1) 코스피·코스닥 전 종목 목록 저장
  2) 전 종목 일봉 (기본 5년) 저장
  3) 일봉에서 '주도주 후보'(거래대금·상승률 기준)를 뽑아 30분봉·60분봉 저장
  4) 코스피·코스닥 지수 일봉·30분봉·60분봉 저장 (가능한 경우)

준비
  - 같은 폴더에 keys.txt 파일을 만들고 아래 두 줄을 적는다 (따옴표 없이)
        APPKEY=발급받은앱키
        SECRETKEY=발급받은시크릿키
  - pip install requests pandas
  - python collector.py

중간에 끊겨도 다시 실행하면 이미 받은 종목은 건너뛰고 이어서 받는다.
키는 화면이나 로그에 출력하지 않는다. keys.txt는 절대 다른 사람에게 보내지 말 것.
"""
import os, sys, time, json, datetime as dt
import requests
import pandas as pd

BASE = "https://api.kiwoom.com"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "kiwoom_data")
YEARS = 5                 # 일봉 수집 기간
SLEEP = 0.25              # 호출 간격(초). 429 오류가 자주 나면 0.4~0.5로 올릴 것
CAND_AMT = 1000 * 100     # 후보 기준: 일 거래대금 1,000억 원 (일봉 거래대금 단위 = 백만 원)
CAND_RET = 0.10           # 후보 기준: 당일 등락률 +10% 이상 (나중에 15%로 좁혀 검증)
MIN_SCOPES = ["30", "60"]


def log(msg):
    line = f"[{dt.datetime.now():%H:%M:%S}] {msg}"
    print(line, flush=True)
    with open(os.path.join(OUT, "log.txt"), "a", encoding="utf-8") as f:
        f.write(line + "\n")


def read_keys():
    p = os.path.join(os.path.dirname(os.path.abspath(__file__)), "keys.txt")
    if not os.path.exists(p):
        sys.exit("keys.txt 파일이 없습니다. 같은 폴더에 APPKEY=..., SECRETKEY=... 두 줄로 만들어 주세요.")
    k = {}
    for ln in open(p, encoding="utf-8-sig"):
        if "=" in ln:
            a, b = ln.strip().split("=", 1)
            k[a.strip().upper()] = b.strip()
    if not k.get("APPKEY") or not k.get("SECRETKEY"):
        sys.exit("keys.txt에 APPKEY, SECRETKEY가 모두 있어야 합니다.")
    return k["APPKEY"], k["SECRETKEY"]


class Kiwoom:
    def __init__(self):
        self.appkey, self.secret = read_keys()
        self.token, self.exp = None, 0

    def get_token(self):
        if self.token and time.time() < self.exp - 300:
            return self.token
        r = requests.post(BASE + "/oauth2/token",
                          json={"grant_type": "client_credentials", "appkey": self.appkey, "secretkey": self.secret},
                          headers={"Content-Type": "application/json;charset=UTF-8"}, timeout=15)
        d = r.json()
        if str(d.get("return_code", "0")) != "0" or "token" not in d:
            msg = d.get("return_msg", d)
            hint = ""
            if "8010" in str(d): hint = " → 등록한 IP와 지금 PC의 공인 IP가 다릅니다. openapi.kiwoom.com에서 IP를 다시 등록하세요."
            if "8031" in str(d): hint = " → 모의투자 키를 실전 서버에 쓰고 있습니다."
            sys.exit(f"토큰 발급 실패: {msg}{hint}")
        self.token = d["token"]
        self.exp = time.time() + 6 * 3600  # 넉넉하게 6시간마다 갱신
        log("토큰 발급 완료")
        return self.token

    def post(self, path, api_id, body, cont_yn="N", next_key=""):
        for attempt in range(5):
            h = {"Content-Type": "application/json;charset=UTF-8",
                 "authorization": f"Bearer {self.get_token()}", "api-id": api_id}
            if cont_yn == "Y":
                h["cont-yn"], h["next-key"] = "Y", next_key
            try:
                r = requests.post(BASE + path, headers=h, json=body, timeout=20)
            except requests.RequestException as e:
                log(f"네트워크 오류, 재시도 {attempt+1}/5: {e}"); time.sleep(3); continue
            if r.status_code == 429:
                log("호출 제한(429), 5초 대기"); time.sleep(5); continue
            if r.status_code == 401:
                self.token = None; continue
            time.sleep(SLEEP)
            try:
                d = r.json()
            except ValueError:
                log(f"응답 해석 실패({r.status_code}), 재시도"); time.sleep(2); continue
            return d, r.headers.get("cont-yn", "N"), r.headers.get("next-key", "")
        return {}, "N", ""


def first_list(d):
    for v in d.values():
        if isinstance(v, list):
            return v
    return []


def num(v):
    s = str(v).replace(",", "").strip()
    if s in ("", "None"): return None
    try: return abs(float(s))
    except ValueError: return None


# ---------- 1. 종목 목록 ----------
def stock_list(k):
    p = os.path.join(OUT, "stocks.csv")
    if os.path.exists(p):
        return pd.read_csv(p, dtype={"code": str})
    rows = []
    for mkt, name in (("0", "KOSPI"), ("10", "KOSDAQ")):
        cont, key = "N", ""
        while True:
            d, cont, key = k.post("/api/dostk/stkinfo", "ka10099", {"mrkt_tp": mkt}, cont, key)
            for it in first_list(d):
                code = str(it.get("code") or it.get("stk_cd") or "").strip()
                if code:
                    rows.append({"code": code, "name": it.get("name") or it.get("stk_nm", ""), "market": name})
            if cont != "Y": break
    df = pd.DataFrame(rows).drop_duplicates("code")
    if df.empty:
        sys.exit("종목 목록을 받지 못했습니다. log.txt를 Claude에게 보여 주세요.")
    df = df[df.code.str.fullmatch(r"\d{6}")]  # 일반 주식 코드만
    df.to_csv(p, index=False, encoding="utf-8-sig")
    log(f"종목 목록 {len(df)}개 저장")
    return df


# ---------- 2. 일봉 ----------
def daily(k, code, start):
    p = os.path.join(OUT, "daily", f"{code}.csv")
    if os.path.exists(p): return pd.read_csv(p, dtype={"date": str})
    today = dt.date.today().strftime("%Y%m%d")
    rows, cont, key = [], "N", ""
    while True:
        d, cont, key = k.post("/api/dostk/chart", "ka10081",
                              {"stk_cd": code, "base_dt": today, "upd_stkpc_tp": "1"}, cont, key)
        page = first_list(d)
        for it in page:
            rows.append({"date": it.get("dt"), "open": num(it.get("open_pric")), "high": num(it.get("high_pric")),
                         "low": num(it.get("low_pric")), "close": num(it.get("cur_prc")),
                         "volume": num(it.get("trde_qty")), "amount_mil": num(it.get("trde_prica"))})
        if cont != "Y" or not page or (rows and str(rows[-1]["date"]) < start): break
    df = pd.DataFrame(rows).dropna(subset=["date"])
    if not df.empty:
        df = df[df.date.astype(str) >= start].drop_duplicates("date").sort_values("date")
    df.to_csv(p, index=False)
    return df


# ---------- 3. 분봉 ----------
def minute(k, code, scope, sub="", api_id="ka10080", path="/api/dostk/chart", body_key="stk_cd"):
    p = os.path.join(OUT, f"min{scope}{sub}", f"{code}.csv")
    if os.path.exists(p): return
    rows, cont, key, pages = [], "N", "", 0
    while True:
        body = {body_key: code, "tic_scope": scope, "upd_stkpc_tp": "1"}
        d, cont, key = k.post(path, api_id, body, cont, key)
        page = first_list(d); pages += 1
        for it in page:
            rows.append({"time": it.get("cntr_tm") or it.get("dt"), "open": num(it.get("open_pric")),
                         "high": num(it.get("high_pric")), "low": num(it.get("low_pric")),
                         "close": num(it.get("cur_prc")), "volume": num(it.get("trde_qty"))})
        if cont != "Y" or not page or pages > 400: break
    df = pd.DataFrame(rows).dropna(subset=["time"])
    if not df.empty:
        df = df.drop_duplicates("time").sort_values("time")
    df.to_csv(p, index=False)
    log(f"  {code} {scope}분봉 {len(df)}봉 ({df.time.min() if len(df) else '-'} ~)")


def main():
    for sub in ("daily", "min30", "min60", "index"):
        os.makedirs(os.path.join(OUT, sub), exist_ok=True)
    log("=== 수집 시작 ===")
    k = Kiwoom()
    start = (dt.date.today() - dt.timedelta(days=365 * YEARS)).strftime("%Y%m%d")

    stocks = stock_list(k)

    # 2) 전 종목 일봉
    cands = set()
    for i, r in enumerate(stocks.itertuples(), 1):
        try:
            df = daily(k, r.code, start)
        except Exception as e:
            log(f"{r.code} 일봉 실패: {e}"); continue
        if len(df) > 1:
            ret = df.close / df.close.shift(1) - 1
            if ((df.amount_mil >= CAND_AMT) & (ret >= CAND_RET)).any():
                cands.add(r.code)
        if i % 100 == 0:
            log(f"일봉 {i}/{len(stocks)} 진행, 후보 {len(cands)}개")
    pd.Series(sorted(cands), name="code").to_csv(os.path.join(OUT, "candidates.csv"), index=False)
    log(f"일봉 완료. 주도주 후보 {len(cands)}개")

    # 3) 후보 종목 분봉
    for i, code in enumerate(sorted(cands), 1):
        for sc in MIN_SCOPES:
            try:
                minute(k, code, sc)
            except Exception as e:
                log(f"{code} {sc}분봉 실패: {e}")
        if i % 20 == 0:
            log(f"분봉 {i}/{len(cands)} 진행")

    # 4) 지수 (업종 코드 001 코스피, 101 코스닥) — 실패해도 전체는 계속
    for code, nm in (("001", "KOSPI"), ("101", "KOSDAQ")):
        try:
            today = dt.date.today().strftime("%Y%m%d")
            rows, cont, key = [], "N", ""
            while True:
                d, cont, key = k.post("/api/dostk/chart", "ka20006", {"inds_cd": code, "base_dt": today}, cont, key)
                page = first_list(d)
                rows += page
                if cont != "Y" or not page or str(page[-1].get("dt", "9")) < start: break
            pd.DataFrame(rows).to_csv(os.path.join(OUT, "index", f"{nm}_daily_raw.csv"), index=False)
            for sc in MIN_SCOPES:
                rows, cont, key, pages = [], "N", "", 0
                while True:
                    d, cont, key = k.post("/api/dostk/chart", "ka20005", {"inds_cd": code, "tic_scope": sc}, cont, key)
                    page = first_list(d); rows += page; pages += 1
                    if cont != "Y" or not page or pages > 400: break
                pd.DataFrame(rows).to_csv(os.path.join(OUT, "index", f"{nm}_{sc}min_raw.csv"), index=False)
            log(f"지수 {nm} 저장")
        except Exception as e:
            log(f"지수 {nm} 실패(건너뜀): {e}")

    log("=== 수집 끝. kiwoom_data 폴더를 압축해서 Claude에게 주세요 (keys.txt는 제외) ===")


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    main()
