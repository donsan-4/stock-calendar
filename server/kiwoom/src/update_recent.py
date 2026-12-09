# -*- coding: utf-8 -*-
"""전 종목 일봉을 최근 날짜까지만 이어 붙이는 조회 전용 스크립트 (주문 기능 없음, 키 출력 없음)
- kiwoom_data/daily/{코드}.csv 의 마지막 날짜 이후 봉만 받아서 이어 붙인다 (종목당 1~2회 호출)
- 끝나면 '오늘의_K2후보.txt' 에 마지막 거래일 기준 상승률 1위(대금 500억+, 고가 +15%+) 후보를 적는다
- 중간에 끊겨도 다시 실행하면 이어서 한다.   실행: python update_recent.py
"""
import os, time, datetime as dt
import pandas as pd
import collector as C

DAILY = os.path.join(C.OUT, "daily")
today = dt.date.today().strftime("%Y%m%d")

def fetch_new(k, code, last):
    d, cont, key = k.post("/api/dostk/chart", "ka10081", {"stk_cd": code, "base_dt": today, "upd_stkpc_tp": "1"}, "N", "")
    rows = []
    for it in C.first_list(d):
        ds = str(it.get("dt"))
        if ds > last:
            rows.append({"date": ds, "open": C.num(it.get("open_pric")), "high": C.num(it.get("high_pric")),
                         "low": C.num(it.get("low_pric")), "close": C.num(it.get("cur_prc")),
                         "volume": C.num(it.get("trde_qty")), "amount_mil": C.num(it.get("trde_prica"))})
    return rows

def main():
    k = C.Kiwoom()
    files = sorted(f for f in os.listdir(DAILY) if f.endswith(".csv"))
    ok = fail = 0
    for i, f in enumerate(files, 1):
        code = f[:-4]; p = os.path.join(DAILY, f)
        try:
            df = pd.read_csv(p, dtype={"date": str})
            if df.empty: continue
            last = df.date.max()
            rows = fetch_new(k, code, last)
            if rows:
                new = pd.DataFrame(rows).dropna(subset=["date"]).drop_duplicates("date")
                df = pd.concat([df, new]).drop_duplicates("date").sort_values("date")
                df.to_csv(p, index=False)
            ok += 1
        except Exception as e:
            fail += 1; print(f"{code} 실패: {e}")
        if i % 200 == 0: print(f"{i}/{len(files)}", flush=True)
    print(f"갱신 완료 {ok}종목, 실패 {fail}")
    # ---- 마지막 거래일 후보
    rows = []
    stocks = pd.read_csv(os.path.join(C.OUT, "stocks.csv"), dtype={"code": str}).set_index("code").name.to_dict()
    for f in files:
        df = pd.read_csv(os.path.join(DAILY, f), dtype={"date": str})
        if len(df) < 2: continue
        a, b = df.iloc[-2], df.iloc[-1]
        rows.append((f[:-4], stocks.get(f[:-4], ""), b.date, b.close / a.close - 1, b.high / a.close - 1, b.amount_mil / 100.0))
    t = pd.DataFrame(rows, columns=["code", "name", "date", "ret", "hret", "amt_eok"])
    t = t[t.date == t.date.max()]
    t = t[~t.name.astype(str).str.contains(C.BAD if hasattr(C, "BAD") else "ETN|KODEX|TIGER|ACE |SOL |RISE|PLUS|스팩|인버스|레버리지")]
    t = t[t.amt_eok >= 500].sort_values("ret", ascending=False)
    out = os.path.join(C.OUT, "오늘의_K2후보.txt")
    with open(out, "w", encoding="utf-8") as fh:
        fh.write(f"기준일 {t.date.max() if len(t) else '-'} · 대금 500억 이상 종목 중 종가 상승률 상위\n")
        fh.write("1위가 고가 +15% 이상이면 K2 후보 (아니면 그날은 패스)\n\n")
        for n, r in enumerate(t.head(10).itertuples(), 1):
            fh.write(f"{n}위 {r.name}({r.code}) 종가 {r.ret*100:+.1f}% 고가 {r.hret*100:+.1f}% 대금 {r.amt_eok:,.0f}억\n")
    print("저장:", out)

if __name__ == "__main__":
    main()
