# -*- coding: utf-8 -*-
"""스윙용 '돈 들어온 테마'(swing.html): 테마마다 하루 거래대금이 평소의 몇 배인지 (12-27 사용자 "테마 단위로 갑자기 돈좀 들어온거 트래킹", "스윙하는 사람들을 위한 힌트")

하는 일
  1) 테마와 종목 = 테마사전(data/themedict.js, 우리가 기사로 확인해 만든 목록). '같이 움직임' 점선 가지는 뺌
  2) 종목마다 통합 일봉(ka10081, _AL = KRX+NXT)을 받음 (약 860번, 5분쯤). _AL 없이 부르면 대금에서 NXT가 빠지므로 안 됨
  3) 같은 날 장중 수집(ka10032 통합)의 마지막 대금과 맞춰 보고, 다르면 안 올림
  4) movers/theme-money.json 으로 올림
돈 들어온 날(hit) = 테마 대금이 앞 20거래일 평균의 1.5배 이상 + 시장(사전 종목 전체, 삼성전자와 하이닉스 제외)보다도 1.5배 이상 더 늚
  + 1,000억 이상 + 종목 셋 이상(그리고 30% 이상)이 같이 1.5배 이상 + 절반 이상이 오르고 평균도 오름
오늘 것은 넥장이 끝난 20시 뒤에 셈. 이미 했으면 한 번만 묻고 끝. 실행: run.sh thememoney
"""
import os, re, sys, json, datetime as dt

BASE, SHOW = 20, 20            # 평소 = 앞 20거래일, 화면에 보여 줄 날 수
X, MIN_AMT, WIDE, WIDE_N = 1.5, 1000, 0.3, 3
BIG = {"005930", "000660"}     # 시장 전체 대금을 혼자 움직이는 둘은 시장 배수에서 뺌
KST = dt.timezone(dt.timedelta(hours=9))
RAW = "https://raw.githubusercontent.com/donsan-4/stock-calendar/main/data/themedict.js"


def read_dict(text):
    """themedict.js → ([(테마, [종목])], {종목: 코드})"""
    s = re.sub(r'"(?:\\.|[^"\\])*"|//[^\n]*|/\*.*?\*/|([A-Za-z_]\w*)(?=\s*:)',
               lambda m: f'"{m.group(1)}"' if m.group(1) else m.group(0) if m.group(0)[0] == '"' else " ", text, flags=re.S)
    s = re.sub(r",(\s*[}\]])", r"\1", s)
    get = lambda k: json.JSONDecoder().raw_decode(s, re.search(rf"window\.{k}\s*=\s*", s).end())[0]
    themes = []
    for t in get("THEME_DICT"):
        names = [x.split("=")[0].rstrip("*") for b in t["b"] if not (len(b) > 2 and b[2]) for x in b[1]]
        themes.append((t["n"], list(dict.fromkeys(names))))
    return themes, get("THEME_CODES")


def calc(themes, bars, days):
    """themes=[(이름, [코드])], bars={코드: {날짜: (종가, 대금 억)}}, days=거래일(오래된 순) → (시장 배수[], 테마[])"""
    first = len(days) - SHOW
    def one(codes, i):
        """그날 값. 앞 20거래일 기록이 다 있는 종목만(새로 상장한 종목은 '평소'가 없음)"""
        rows = []
        for c in codes:
            b = bars.get(c) or {}
            w = [b.get(d) for d in days[i - BASE:i + 1]]
            if all(w):
                avg = sum(v[1] for v in w[:-1]) / BASE
                rows.append((c, w[-1][1], avg, (w[-1][0] / w[-2][0] - 1) * 100))
        amt, avg = sum(r[1] for r in rows), sum(r[2] for r in rows)
        return rows, amt, amt / avg if avg else 0
    mkt = [one([c for c in bars if c not in BIG], i)[2] for i in range(first, len(days))]
    out = []
    for name, codes in themes:
        t = {"n": name, "amt": [], "x": [], "ch": [], "hit": []}
        keep = None
        for k in range(SHOW):
            rows, amt, x = one(codes, first + k)
            n = len(rows)
            ch = sum(r[3] for r in rows) / n if n else 0
            wide = sum(r[1] >= X * r[2] > 0 for r in rows)
            hit = x >= X and x >= X * mkt[k] and amt >= MIN_AMT and wide >= max(WIDE_N, WIDE * n) and ch > 0 and sum(r[3] > 0 for r in rows) * 2 >= n
            t["amt"].append(round(amt)); t["x"].append(round(x, 2)); t["ch"].append(round(ch, 1))
            if hit:
                t["hit"].append(k)
            if hit or not keep or (k == SHOW - 1 and not t["hit"]):
                keep = (k, n, wide, rows)
        k, n, wide, rows = keep
        t.update(at=k, cnt=n, wide=wide, st=[[r[0], round(r[1] / r[2], 1) if r[2] else 0, round(r[1]), round(r[3], 1)] for r in sorted(rows, key=lambda r: -r[1])[:12]])
        out.append(t)
    return [round(v, 2) for v in mkt], out


def gap(bars, day, snap):
    """장중 수집 대금(통합)과 일봉 대금의 차이: (견준 종목 수, 5% 넘게 다른 종목 수)"""
    both = [(bars[r[0]][day][1], r[3]) for r in snap if r[3] and day in (bars.get(r[0]) or {})]
    return len(both), sum(abs(a / b - 1) > 0.05 for a, b in both)


def main():
    import requests
    import collector as C
    from donsan_intraday import DIR, stk_code
    from donsan_movers import read_token, upload
    log = lambda m: print(f"[{dt.datetime.now(KST):%m-%d %H:%M}] {m}", flush=True)
    done = os.path.join(C.OUT, "thememoney.json")
    now = dt.datetime.now(KST)
    k, cut = C.Kiwoom(), (now if now.hour >= 20 else now - dt.timedelta(days=1)).strftime("%Y%m%d")

    def daily(code):
        d, _, _ = k.post("/api/dostk/chart", "ka10081", {"stk_cd": f"{code}_AL", "base_dt": now.strftime("%Y%m%d"), "upd_stkpc_tp": "1"})
        rows = [(str(r.get("dt")), abs(C.num(r.get("cur_prc")) or 0), abs(C.num(r.get("trde_prica")) or 0) / 100) for r in C.first_list(d)]
        return {d8: (c, a) for d8, c, a in rows if c and d8 <= cut}
    ref = sorted(daily("005930"))[-(BASE + SHOW):]
    if len(ref) < BASE + SHOW:
        log("거래일 확인 실패"); return 1
    iso = lambda d: f"{d[:4]}-{d[4:6]}-{d[6:]}"
    day = iso(ref[-1])
    try:
        if json.load(open(done, encoding="utf-8"))["date"] == day:
            return 0
    except (OSError, ValueError, KeyError):
        pass
    r = requests.get(RAW, timeout=60)
    r.raise_for_status()
    themes, codes = read_dict(r.text)
    for mkt in ("0", "10"):      # 사전에 코드가 없는 종목은 전 종목 목록에서 이름으로
        cont, key = "N", ""
        for _ in range(60):
            d, cont, key = k.post("/api/dostk/stkinfo", "ka10099", {"mrkt_tp": mkt}, cont, key)
            for it in C.first_list(d):
                codes[re.sub(r"\s", "", str(it.get("name") or ""))] = stk_code(it.get("code"))
            if cont != "Y":
                break
    code = lambda n: codes.get(n) or codes.get(re.sub(r"\s", "", n))
    want = {code(n): n for _, L in themes for n in L if code(n)}
    log(f"테마 {len(themes)}개, 종목 {len(want)}개, {day}까지 계산 시작")
    bars, fail = {}, 0
    for c in want:
        try:
            b = daily(c)
        except Exception:  # noqa: BLE001
            b = {}
        if b:
            bars[c] = b
        else:
            fail += 1
    if len(want) < 700 or fail > len(want) * 0.05:
        log(f"덜 받아서 안 올림: 종목 {len(want)}, 실패 {fail}"); return 1
    try:
        snap = json.load(open(os.path.join(DIR, f"{day}.json"), encoding="utf-8"))["snaps"][-1]
    except (OSError, ValueError, KeyError, IndexError):
        snap = {"t": "없음", "s": []}
    n, bad = gap(bars, ref[-1], snap["s"])
    if snap["t"] < "19:45" or n < 20 or bad > n * 0.1:
        log(f"장중 대금과 안 맞아서 안 올림: {snap['t']} 기록, 견준 종목 {n}, 다른 종목 {bad}"); return 1
    mkt, out = calc([(t, [code(x) for x in L if code(x) in bars]) for t, L in themes], bars, ref)
    for t in out:
        for s in t["st"]:
            s.insert(1, want[s[0]])
    text = json.dumps({"date": day, "made": now.strftime("%Y-%m-%dT%H:%M:%S"), "source": "kiwoom ka10081 _AL (KRX+NXT)", "unit": "억", "days": [iso(d) for d in ref[-SHOW:]], "mkt": mkt, "themes": out},
                      ensure_ascii=False, separators=(",", ":"))
    token = read_token()
    if not token:
        log("GITHUB_TOKEN 이 없어 업로드 안 함"); return 1
    upload(token, "movers/theme-money.json", text, f"돈 들어온 테마 {day}")
    with open(done, "w", encoding="utf-8") as f:
        f.write(text)
    log(f"올림 {day} (실패 {fail}, 대금 견준 종목 {n}, 다른 종목 {bad}) 돈 들어온 테마: " + ", ".join(t["n"] for t in out if SHOW - 1 in t["hit"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
