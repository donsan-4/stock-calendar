# -*- coding: utf-8 -*-
"""돈산 국장 캘린더용 '오늘의 상위 종목' 만들기 (조회 전용, 주문 기능 없음, 키 출력 없음)

하는 일
  1) update_recent.py 로 전 종목 일봉을 오늘까지 이어 붙인다 (기존 스크립트 그대로 사용)
  2) 마지막 거래일 기준으로
       - 등락률 상위 40 (거래대금 100억 이상)
       - 거래대금 상위 40
     을 뽑아 kiwoom_data/movers/YYYY-MM-DD.json 으로 저장한다
  3) keys.txt 에 GITHUB_TOKEN= 줄이 있으면 GitHub 저장소 movers-data 브랜치에 올린다
     (없으면 파일만 저장하고 끝)

실행: python donsan_movers.py      (장 마감 후, 예: 15:50 작업 스케줄러)
"""
import os, sys, json, time, base64, datetime as dt
import requests
import pandas as pd
import collector as C
import update_recent as U

REPO = "donsan-4/stock-calendar"
BRANCH = "movers-data"
MIN_AMT_EOK = 100          # 등락률 상위에 넣을 최소 거래대금(억)
TOP_N = 40
BAD = "ETN|ETF|KODEX|TIGER|ACE |SOL |RISE|PLUS|KOSEF|HANARO|KBSTAR|스팩|인버스|레버리지|선물"
HERE = os.path.dirname(os.path.abspath(__file__))


def read_token():
    p = os.path.join(HERE, "keys.txt")
    for ln in open(p, encoding="utf-8-sig"):
        if ln.strip().upper().startswith("GITHUB_TOKEN="):
            return ln.split("=", 1)[1].strip()
    return None


def load_all():
    out = {}
    for f in sorted(os.listdir(U.DAILY)):
        if f.endswith(".csv"):
            out[f[:-4]] = pd.read_csv(os.path.join(U.DAILY, f), dtype={"date": str}).reset_index(drop=True)
    return out


def build(day=None, frames=None):
    stocks = pd.read_csv(os.path.join(C.OUT, "stocks.csv"), dtype={"code": str}).set_index("code")
    frames = frames or load_all()
    rows = []
    for code, df in frames.items():
        if day is not None:
            idx = df.index[df.date == day]
            if len(idx) == 0 or idx[0] == df.index[0]:
                continue
            i = df.index.get_loc(idx[0])
            a, b = df.iloc[i - 1], df.iloc[i]
        elif len(df) < 2:
            continue
        else:
            a, b = df.iloc[-2], df.iloc[-1]
        if not a.close or pd.isna(b.close):
            continue
        name = str(stocks.name.get(code, ""))
        rows.append(dict(code=code, name=name, market=str(stocks.market.get(code, "")), date=b.date,
                         close=float(b.close), ret=round((b.close / a.close - 1) * 100, 2),
                         high_ret=round((b.high / a.close - 1) * 100, 2),
                         amt_eok=round(float(b.amount_mil) / 100.0, 1)))
    t = pd.DataFrame(rows)
    day = day or t.date.max()
    t = t[(t.date == day) & ~t.name.str.contains(BAD)]
    # 시장 전체 거래대금(억): 코스피·코스닥 각각 전 종목 합 (ETF·ETN·스팩 제외, KRX 정규장 일봉 기준)
    mkt = {m: round(float(t[t.market == m].amt_eok.sum())) for m in ("KOSPI", "KOSDAQ")}
    cols = ["code", "name", "market", "close", "ret", "high_ret", "amt_eok"]
    up = t[t.amt_eok >= MIN_AMT_EOK].sort_values("ret", ascending=False).head(TOP_N)[cols]
    amt = t.sort_values("amt_eok", ascending=False).head(TOP_N)[cols]
    iso = f"{day[:4]}-{day[4:6]}-{day[6:]}"
    return iso, {"date": iso, "source": "kiwoom-rest", "made": dt.datetime.now().isoformat(timespec="seconds"),
                 "min_amt_eok": MIN_AMT_EOK, "market_amt_eok": mkt,
                 "top_rate": up.to_dict("records"), "top_amount": amt.to_dict("records")}


def _put(repo, token, path, b64, msg):
    url = f"https://api.github.com/repos/{repo}/contents/{path}"
    h = {"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json"}
    r = requests.get(url, headers=h, params={"ref": BRANCH}, timeout=20)
    sha = r.json().get("sha") if r.status_code == 200 else None
    body = {"message": msg, "branch": BRANCH, "content": b64}
    if sha:
        body["sha"] = sha
    r = requests.put(url, headers=h, json=body, timeout=60)
    if r.status_code not in (200, 201):
        raise RuntimeError(f"GitHub 업로드 실패 HTTP {r.status_code}: {r.json().get('message')}")


# 12-20 시세 원자료 비공개 저장소(시세 재배포 위험 줄이기): 저장소 tools/md-config.json 단계대로 공개·비공개 두 곳에 올림.
#  keys.txt 에 DATA_TOKEN= 줄(비공개 저장소 Contents 읽기·쓰기 토큰)이 없으면 예전과 똑같이 공개 저장소만.
def read_key(name):
    try:
        for ln in open(os.path.join(HERE, "keys.txt"), encoding="utf-8-sig"):
            if ln.strip().upper().startswith(name + "="):
                return ln.split("=", 1)[1].strip()
    except OSError:
        pass
    return None


def md_config():
    for p in (os.path.join(HERE, "..", "repo", "tools", "md-config.json"),  # 서버: /opt/donsan/kiwoom → /opt/donsan/repo
              os.path.join(HERE, "..", "..", "..", "tools", "md-config.json")):  # 저장소 안에서 바로 돌릴 때
        try:
            return json.load(open(p, encoding="utf-8"))
        except (OSError, ValueError):
            continue
    # 파일이 없으면(서버 저장소가 server/kiwoom 만 받던 때) tools/md-config.json 과 같은 기본값 — 단계 바꿀 땐 둘 다 고칠 것
    return {"repo": "donsan-4/stock-data", "branch": "movers-data", "primary": "private", "public": False, "private": True}


def md_targets(token):
    """[(이름, 저장소, 토큰), …] 기준(primary) 먼저"""
    c = md_config()
    dtok = read_key("DATA_TOKEN")
    priv = ("비공개", c.get("repo"), dtok) if (c.get("private") and c.get("repo") and dtok) else None
    pub = ("공개", REPO, token) if (c.get("public", True) is not False or not priv) else None
    order = [priv, pub] if (c.get("primary") == "private" and priv) else [pub, priv]
    return [t for t in order if t and t[2]]


def upload(token, path, text, msg):
    b64 = base64.b64encode(text if isinstance(text, bytes) else text.encode("utf-8")).decode()
    ts = md_targets(token)
    if not ts:
        return
    # 12-21: 기준 쪽이 실패해도(토큰 한도 등) 다른 쪽엔 올림 → 화면이 예비 경로로라도 최신을 받음. 둘 다 실패해야 오류
    first_err = None
    # 12-21: 기준 쪽도 충돌(409 — 같은 순간 다른 수집기가 올림)이면 두 번 더(예전엔 한 번 실패로 끝 → 비공개에 market_amt·kw-pre 빠짐)
    for i in range(3):
        try:
            _put(ts[0][1], ts[0][2], path, b64, msg)
            first_err = None
            break
        except Exception as e:  # noqa: BLE001
            first_err = e
            if ("409" not in str(e) and "422" not in str(e)) or i == 2:
                print(f"({ts[0][0]} 저장소 업로드 실패: {e})")
                break
            time.sleep(2 + 2 * i)
    ok_rest = False
    for name, repo, tok in ts[1:]:  # 다른 쪽은 되는 만큼(충돌이면 두 번 더)
        for i in range(3):
            try:
                _put(repo, tok, path, b64, msg)
                ok_rest = True
                break
            except Exception as e:  # noqa: BLE001
                if ("409" not in str(e) and "422" not in str(e)) or i == 2:
                    print(f"({name} 저장소 업로드 실패, 계속: {e})")
                    break
                time.sleep(2 + 2 * i)
    if first_err is not None and not ok_rest:
        raise first_err


KST = dt.timezone(dt.timedelta(hours=9))
CLOSE_DONE = dt.time(15, 40)   # 이 시각 전에는 오늘 봉을 '완성'으로 보지 않음


def cutoff_day():
    now = dt.datetime.now(KST)
    d = now.date() if now.time() >= CLOSE_DONE else now.date() - dt.timedelta(days=1)
    return d.strftime("%Y%m%d")


def daily_rows(k, code):
    d, _, _ = k.post("/api/dostk/chart", "ka10081",
                     {"stk_cd": code, "base_dt": dt.datetime.now(KST).strftime("%Y%m%d"), "upd_stkpc_tp": "1"}, "N", "")
    out = []
    for it in C.first_list(d):
        out.append({"date": str(it.get("dt")), "open": C.num(it.get("open_pric")), "high": C.num(it.get("high_pric")),
                    "low": C.num(it.get("low_pric")), "close": C.num(it.get("cur_prc")),
                    "volume": C.num(it.get("trde_qty")), "amount_mil": C.num(it.get("trde_prica"))})
    return out


def update_all(k, cut):
    """전 종목 일봉을 cut 날짜(장 마감된 날)까지 채움. 마지막 줄도 다시 받아 덮어써서 장중에 저장된 미완성 봉을 고침."""
    files = sorted(f for f in os.listdir(U.DAILY) if f.endswith(".csv"))
    fail = 0
    for i, f in enumerate(files, 1):
        p = os.path.join(U.DAILY, f)
        try:
            df = pd.read_csv(p, dtype={"date": str})
            last = df.date.max() if len(df) else "0"
            if last >= cut:
                continue
            new = [r for r in daily_rows(k, f[:-4]) if r["date"] and last <= r["date"] <= cut]
            if new:
                df = pd.concat([df, pd.DataFrame(new)]).drop_duplicates("date", keep="last").sort_values("date")
                df.to_csv(p, index=False)
        except Exception as e:
            fail += 1; print(f"{f[:-4]} 실패: {e}")
        if i % 500 == 0:
            print(f"{i}/{len(files)}", flush=True)
    print(f"일봉 갱신 끝 (실패 {fail})")


def main():
    cut = cutoff_day()
    outdir = os.path.join(C.OUT, "movers")
    os.makedirs(outdir, exist_ok=True)
    have = {f[:-5] for f in os.listdir(outdir) if f.endswith(".json")}
    k = C.Kiwoom()
    # 1) 삼성전자 한 종목으로 '마지막으로 장 마감된 거래일' 확인 → 이미 있으면 바로 끝 (몇 초)
    ref = [r["date"] for r in daily_rows(k, "005930") if r["date"] and r["date"] <= cut]
    if not ref:
        print("거래일 확인 실패"); return
    ref.sort()
    latest = ref[-1]
    iso = lambda d: f"{d[:4]}-{d[4:6]}-{d[6:]}"
    # 2) 빠진 거래일(최근 30거래일 안) 찾기 → 없으면 바로 끝
    missing = [d for d in ref[-30:] if iso(d) not in have]
    if not missing:
        print(f"{dt.datetime.now(KST):%m-%d %H:%M} 최신({iso(latest)})까지 다 있음 → 건너뜀")
        # 시장 전체 거래대금(2026-12-05 추가)이 아직 없는 옛 파일이 있으면 한 번만 채워 올림
        try:
            last = json.load(open(os.path.join(outdir, f"{iso(latest)}.json"), encoding="utf-8"))
            if not last.get("market_amt_eok"):
                backfill_market()
            ma = os.path.join(outdir, "market_amt.json")
            if not os.path.exists(ma) or json.load(open(ma, encoding="utf-8"))["days"][-1]["d"] != iso(latest):
                market_amt_file()
        except Exception as e:
            print(f"시장 거래대금 채우기 실패: {e}")
        return
    print(f"{dt.datetime.now(KST):%m-%d %H:%M} 채울 날짜: {', '.join(iso(d) for d in missing)}")
    update_all(k, latest)
    token = read_token()
    frames = load_all()
    for d in missing:
        day_iso, data = build(d, frames)
        text = json.dumps(data, ensure_ascii=False, indent=1)
        with open(os.path.join(outdir, f"{day_iso}.json"), "w", encoding="utf-8") as fh:
            fh.write(text)
        print(f"저장: movers/{day_iso}.json")
        if token:
            upload(token, f"movers/{day_iso}.json", text, f"상위 종목 {day_iso}")
            if d == latest:
                upload(token, "movers/latest.json", text, f"상위 종목 최신 {day_iso}")
    try:
        market_amt_file(frames)
    except Exception as e:
        print(f"시장 거래대금 파일 실패: {e}")
    print("GitHub 업로드 완료" if token else "keys.txt 에 GITHUB_TOKEN 이 없어 업로드는 건너뜁니다.")

def themes_step():
    try:
        import donsan_themes
        donsan_themes.main()
    except Exception as e:
        print(f"테마 붙이기 실패(수집·업로드는 정상): {e}")


def market_amt_file(frames=None, n=130):
    """최근 n거래일 코스피·코스닥 전체 거래대금(억) → movers/market_amt.json (1분 요약 '돈의 양' 60거래일 평균용)"""
    import re
    stocks = pd.read_csv(os.path.join(C.OUT, "stocks.csv"), dtype={"code": str}).set_index("code")
    frames = frames or load_all()
    tot = {}
    for code, df in frames.items():
        if re.search(BAD, str(stocks.name.get(code, ""))):
            continue
        m = str(stocks.market.get(code, ""))
        if m not in ("KOSPI", "KOSDAQ"):
            continue
        for d, a in zip(df.date.tail(n + 5), df.amount_mil.tail(n + 5)):
            if pd.isna(a):
                continue
            tot.setdefault(d, {"KOSPI": 0.0, "KOSDAQ": 0.0})[m] += float(a) / 100.0
    days = sorted(tot)[-n:]
    data = {"made": dt.datetime.now().isoformat(timespec="seconds"), "unit": "억", "note": "전 종목 합(ETF·ETN·스팩 제외), KRX 정규장 일봉",
            "days": [{"d": f"{d[:4]}-{d[4:6]}-{d[6:]}", "kospi": round(tot[d]["KOSPI"]), "kosdaq": round(tot[d]["KOSDAQ"])} for d in days]}
    text = json.dumps(data, ensure_ascii=False, indent=0)
    with open(os.path.join(C.OUT, "movers", "market_amt.json"), "w", encoding="utf-8") as fh:
        fh.write(text)
    token = read_token()
    if token:
        upload(token, "movers/market_amt.json", text, f"시장 거래대금 {data['days'][-1]['d']}")
    print(f"시장 거래대금 {len(days)}거래일 저장 (마지막 {data['days'][-1]})")
    return data


def backfill_market():
    """이미 올린 날짜 파일에 시장 전체 거래대금(market_amt_eok)만 채워 다시 올림 (키움 호출 없음)"""
    outdir = os.path.join(C.OUT, "movers")
    token = read_token()
    frames = load_all()
    days = sorted(f[:-5] for f in os.listdir(outdir) if f.endswith(".json") and f[:4].isdigit())
    for i, day_iso in enumerate(days):
        path = os.path.join(outdir, f"{day_iso}.json")
        old = json.load(open(path, encoding="utf-8"))
        if old.get("market_amt_eok"):
            continue
        _, data = build(day_iso.replace("-", ""), frames)
        old["market_amt_eok"] = data["market_amt_eok"]
        text = json.dumps(old, ensure_ascii=False, indent=1)
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(text)
        print(day_iso, old["market_amt_eok"])
        if token:
            upload(token, f"movers/{day_iso}.json", text, f"시장 거래대금 {day_iso}")
            if i == len(days) - 1:
                upload(token, "movers/latest.json", text, f"시장 거래대금 최신 {day_iso}")


if __name__ == "__main__":
    if "--backfill-market" in sys.argv:
        backfill_market()
        market_amt_file()
    elif "--themes-only" in sys.argv:
        themes_step()
    else:
        main()
        themes_step()
