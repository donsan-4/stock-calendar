# -*- coding: utf-8 -*-
"""1분시황 '20일선 위 종목' 비율, 코스피·코스닥 각각 (12-26 사용자 "키움으로 되지 않냐", 시세는 키움 메인)

하는 일
  1) 전 종목 목록(ka10099)에서 보통주만 고름 — ETF·ETN·스팩·리츠·우선주 뺌
  2) 종목마다 일봉(ka10081, 수정주가)을 새로 받아 날마다 '종가 > 최근 20거래일 종가 평균'인 종목을 셈 (약 2,500번, 15분쯤)
     날마다 통째로 다시 받으므로 분할·권리락과 지난날 종가가 저절로 바로잡힘
  3) 비공개 저장소 breadth/latest.json 으로 올림. 화면 값은 tools/market.mjs 가 market.json 에 넣음
셈법은 tools/breadth.mjs 와 같아야 함(시험 tests/breadth.test.mjs 가 둘을 견줌). 키움이 멈춘 날은 한투(kis.mjs breadth → breadth/kis-latest.json)가 예비.
키움 일봉의 종가는 넥장까지 끝난 20시 값(12-27 한투 통합 일봉과 견줘 같음) → 오늘 것은 20시가 지나야 셈.
이미 마지막 거래일까지 했으면 한 번만 묻고 끝. 실행: run.sh breadth
"""
import os, re, sys, json, datetime as dt

MA, KEEP = 20, 250
KST = dt.timezone(dt.timedelta(hours=9))
ETF = re.compile(r"^(KODEX|TIGER|ACE|RISE|SOL|PLUS|HANARO|KIWOOM|KOSEF|ARIRANG|TIMEFOLIO|TIME|1Q|BNK|WON|KCGI|UNICORN|TRUSTON|FOCUS|VITA|HK|마이다스|에셋플러스|파워|히어로즈|대신343)\s|ETN|ETF|레버리지|인버스|스팩|리츠")


def is_common(code, name):
    return bool(re.fullmatch(r"[0-9A-Z]{5}0", code)) and not ETF.search(name)


def breadth_days(items):
    """[(시장, [(날짜8, 종가) 오래된 순])] → [{d, kospi:[위, 전체], kosdaq:[위, 전체]}]"""
    days = {}
    for market, bars in items:
        k = {"KOSPI": "kospi", "KOSDAQ": "kosdaq"}[market]
        for i in range(MA - 1, len(bars)):
            w = [c for _, c in bars[i - MA + 1:i + 1]]
            if all(c == w[0] for c in w):      # 20일 내내 같은 값 = 거래정지
                continue
            x = days.setdefault(bars[i][0], {"kospi": [0, 0], "kosdaq": [0, 0]})[k]
            x[1] += 1
            x[0] += bars[i][1] > sum(w) / MA
    return [{"d": f"{d[:4]}-{d[4:6]}-{d[6:]}", **days[d]} for d in sorted(days)]


def main():
    import collector as C
    from donsan_intraday import stk_code
    from donsan_movers import daily_rows, read_token, upload
    log = lambda m: print(f"[{dt.datetime.now(KST):%m-%d %H:%M}] {m}", flush=True)
    done = os.path.join(C.OUT, "breadth.json")
    now = dt.datetime.now(KST)
    k, cut = C.Kiwoom(), (now if now.hour >= 20 else now - dt.timedelta(days=1)).strftime("%Y%m%d")

    def closes(code):
        return sorted((r["date"], r["close"]) for r in daily_rows(k, code) if r["date"] and r["close"] and r["date"] <= cut)[-(KEEP + MA):]
    ref = closes("005930")
    if not ref:
        log("거래일 확인 실패"); return 1
    latest = f"{ref[-1][0][:4]}-{ref[-1][0][4:6]}-{ref[-1][0][6:]}"
    try:
        if json.load(open(done, encoding="utf-8"))["days"][-1]["d"] == latest:
            return 0
    except (OSError, ValueError, KeyError, IndexError):
        pass
    names = {}
    for mkt, market in (("0", "KOSPI"), ("10", "KOSDAQ")):
        cont, key = "N", ""
        for _ in range(60):
            d, cont, key = k.post("/api/dostk/stkinfo", "ka10099", {"mrkt_tp": mkt}, cont, key)
            for it in C.first_list(d):
                code, name = stk_code(it.get("code")), str(it.get("name") or "").strip()
                if is_common(code, name) and str(it.get("marketCode") or mkt) == mkt:
                    names[code] = market
            if cont != "Y":
                break
    log(f"종목 {len(names)}개, {latest}까지 계산 시작")
    items, fail = [], 0
    for code, market in names.items():
        try:
            b = closes(code)
        except Exception:  # noqa: BLE001
            b = []
        if b:
            items.append((market, b))
        else:
            fail += 1
    days = breadth_days(items)[-KEEP:]
    end = days[-1] if days else None
    # 종목 수가 평소(코스피 약 780, 코스닥 약 1,690)와 크게 다르면 목록에 ETF가 섞였거나 덜 받은 것 → 안 올림(한투 예비가 대신 나감)
    if fail > len(names) * 0.1 or not end or end["d"] != latest or not 650 <= end["kospi"][1] <= 950 or not 1400 <= end["kosdaq"][1] <= 2000:
        log(f"이상해서 안 올림: 실패 {fail}, 마지막 {end}"); return 1
    text = json.dumps({"made": dt.datetime.now(KST).strftime("%Y-%m-%dT%H:%M:%S"), "source": "kiwoom", "note": "[20일선 위 종목 수, 센 종목 수] · 넥장까지 끝난 종가 · 보통주", "days": days}, ensure_ascii=False).replace("}, {", "},\n{")
    token = read_token()
    if not token:
        log("GITHUB_TOKEN 이 없어 업로드 안 함"); return 1
    upload(token, "breadth/latest.json", text, f"20일선 위 종목 비율 {latest}")
    with open(done, "w", encoding="utf-8") as f:
        f.write(text)
    log(f"올림 {end} (실패 {fail})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
