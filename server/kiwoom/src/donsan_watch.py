# -*- coding: utf-8 -*-
"""돈 들어온 섹터·종목 — 비공개 관찰 목록 (12-13: 섹터 단위 두 칸 추가, 맨 위)

돈 먼저 들어온 종목 — 비공개 관찰 목록 (조회 전용, 키움 API 호출 없음, 주문 기능 없음)

사용자 시장관: "세력은 돈으로 방향을 정해놓고, 그다음 뉴스를 붙여서 불을 지핀다"
→ 매일 장 마감 뒤, 가격은 조용한데 거래대금만 평소의 5배 이상 붙은 종목을 뽑아
  형(사용자)한테만 텔레그램 개인 메시지로 보낸다. 공개 저장소·공개 텔방·화면에는 절대 안 올린다.
  (목록·성적표는 이 서버 kiwoom_data/watch/ 에만 남는다. GitHub 업로드 코드 없음)

조건 (2022-06~2026-12 전 종목 일봉으로 정함, 12-13 스레드 '돈 먼저 들어온 종목 비공개 목록 만들기')
  - 당일 거래대금 ≥ 직전 20거래일 평균 × 5   (사용자 결정 5배)
  - 직전 20거래일 평균 대금 ≥ 10억            (잡주 거르기 → 당일 50억 이상)
  - 가격은 조용: 고가 < 전일 종가 +10%, 종가 등락 ±5% 안
  - ETF·ETN·스팩·리츠·우선주 제외
  검증: 5일 안 고가 +10% 26% (대금 평소 이하 17%), 500억+ 33%, 20·60·120일선 위 29%(아니면 22%),
        같은 테마 2종목+ 30%(혼자 27%). 60일선 돌파는 차이 없음(표시만). 5일 뒤 종가 중앙 -2% → 매수 신호 아님.
정렬: 같은 테마 묶음(2종목+) → 500억+ → 이평선 위 → 배수
성적표: 다음 날 뉴스 붙었나(news-log 공개 기록에서 종목 이름 검색)·다음 날 고가·5일 최고·분출(A) 을 자동으로 채움

실행: python kwrun.py donsan_watch            (평일 16:30, 18:10 재시도 — 이미 보냈으면 건너뜀)
      python kwrun.py donsan_watch --day 20261211 --dry   (그날로 다시 계산, 안 보냄)
      python kwrun.py donsan_watch --whoami     (봇에게 온 개인 메시지의 chat id 보기, 처음 설정용)
keys.txt: TELEGRAM_BOT_TOKEN=…  WATCH_CHAT_ID=…  (둘 다 있어야 보냄, 없으면 파일만 저장)
"""
import os, sys, re, json, glob, datetime as dt
import requests
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import collector as C  # noqa: E402  (OUT 경로만 씀)

DAILY = os.path.join(C.OUT, "daily")
WDIR = os.path.join(C.OUT, "watch")
LEDGER = os.path.join(WDIR, "ledger.json")
REPO_DATA = os.environ.get("DONSAN_REPO_DATA", "/opt/donsan/repo/data")
NEWS_LOG = "https://raw.githubusercontent.com/donsan-4/stock-calendar/news-log/log/{}.json"
KST = dt.timezone(dt.timedelta(hours=9))

MULT, MIN_AVG, HI_MAX, CH_MAX, BIG = 5.0, 10.0, 0.10, 0.05, 500.0
MOVED_MULT, MOVED_SHOW = 3.0, 15   # 가격도 움직인 처음 돈: 3배+, 메시지엔 배수 큰 순 15개까지
BAD = re.compile(r"ETN|ETF|^(KODEX|TIGER|ACE|SOL|RISE|PLUS|KOSEF|HANARO|KBSTAR|KIWOOM|1Q|TIME|WON|HK) |스팩|인버스|레버리지|선물|리츠|\d?우[B-C]?$")  # YG PLUS 같은 종목은 남김


def keys():
    out = {}
    p = os.path.join(HERE, "keys.txt")
    if os.path.exists(p):
        for ln in open(p, encoding="utf-8-sig"):
            if "=" in ln:
                k, v = ln.split("=", 1)
                out[k.strip().upper()] = v.strip()
    return out


# ---------- 테마 (저장소 data/*.js, 서버 repo 사본) ----------
def _strip_comments(s):
    o, i, n, ins = [], 0, len(s), False
    while i < n:
        ch = s[i]
        if ins:
            o.append(ch)
            if ch == "\\" and i + 1 < n:
                o.append(s[i + 1]); i += 2; continue
            if ch == '"':
                ins = False
        elif ch == '"':
            ins = True; o.append(ch)
        elif s.startswith("//", i):
            while i < n and s[i] != "\n":
                i += 1
            continue
        elif s.startswith("/*", i):
            j = s.find("*/", i + 2); i = n if j < 0 else j + 2; continue
        else:
            o.append(ch)
        i += 1
    return "".join(o)


RAW_DATA = "https://raw.githubusercontent.com/donsan-4/stock-calendar/main/data/{}"


def _fetch_data(path):
    """서버 저장소는 server/kiwoom 만 받아 data/ 가 없음 → 공개 저장소 main 의 테마 파일을 받아 watch/themes/ 에 보관(실패하면 어제 받은 것)"""
    fn = os.path.basename(path)
    cache = os.path.join(WDIR, "themes", fn)
    try:
        r = requests.get(RAW_DATA.format(fn), timeout=60)
        if r.status_code == 200 and len(r.text) > 100:
            os.makedirs(os.path.dirname(cache), exist_ok=True)
            tmp = cache + ".tmp"
            open(tmp, "w", encoding="utf-8").write(r.text)
            os.replace(tmp, cache)
    except Exception as e:
        print(f"테마 파일 {fn} 받기 실패: {e}")
    return cache if os.path.exists(cache) else None


def load_js(path):
    out = {}
    if not os.path.exists(path):
        got = _fetch_data(path)
        if not got:
            print(f"테마 파일 없음: {os.path.basename(path)}"); return out
        path = got
    s = _strip_comments(open(path, encoding="utf-8").read())
    for m in re.finditer(r"window\.(\w+)\s*=\s*", s):
        i, depth, ins, esc = m.end(), 0, False, False
        for j in range(i, len(s)):
            ch = s[j]
            if ins:
                if esc: esc = False
                elif ch == "\\": esc = True
                elif ch == '"': ins = False
                continue
            if ch == '"': ins = True
            elif ch in "{[": depth += 1
            elif ch in "}]":
                depth -= 1
                if depth == 0: break
        try:
            out[m.group(1)] = json.loads(re.sub(r",\s*([}\]])", r"\1", s[i:j + 1]))
        except Exception as e:
            print(f"{os.path.basename(path)} {m.group(1)} 읽기 실패: {e}")
    return out


def theme_map():
    W = {}
    for f in ("sectormap", "themes-hist", "themes-long", "themes-recent"):
        W.update(load_js(os.path.join(REPO_DATA, f + ".js")))
    first = lambda v: (v[0] if isinstance(v, list) else v) if v else None
    sec = {}
    for s, names in (W.get("SECTOR_MAP") or {}).items():
        for n in names: sec.setdefault(n, s)
    FIX, HIST, LONG, REC = (W.get(k) or {} for k in ("SECTOR_FIX", "THEME_HIST", "THEME_LONG", "THEME_RECENT"))

    def th(name):
        b = re.sub(r"\d?우[B-C]?$", "", name)
        for n in (name, b):
            t = FIX.get(n) or first(HIST.get(n)) or ((LONG.get(n) or [[None, None]])[0][1]) or sec.get(n)
            if t: return re.sub(r"\s*(관련주|테마|관련)$", "", t).strip()
        return None

    def recent(name):  # 최근 9개월 특징테마 이름(세부) — 참고 표시용
        r = REC.get(name)
        return r[0][1] if r else None
    return th, recent


# ---------- 일봉 ----------
def load_frames():
    st = pd.read_csv(os.path.join(C.OUT, "stocks.csv"), dtype={"code": str}).set_index("code")
    fr = {}
    for p in glob.glob(os.path.join(DAILY, "*.csv")):
        code = os.path.basename(p)[:-4]
        name = str(st.name.get(code, ""))
        if not name or BAD.search(name):
            continue
        df = pd.read_csv(p, dtype={"date": str}).dropna(subset=["close"]).drop_duplicates("date").sort_values("date").reset_index(drop=True)
        df["amt"] = df.amount_mil / 100.0  # 억
        fr[code] = (name, str(st.market.get(code, "")), df)
    return fr


def ma(cl, i, k):
    return cl[i - k + 1:i + 1].mean() if i + 1 >= k else None


def scan(fr, day, th, recent):
    rows = []
    for code, (name, mkt, df) in fr.items():
        idx = df.index[df.date == day]
        if len(idx) == 0: continue
        i = int(idx[0])
        if i < 21: continue
        cl, hi, am = df.close.values, df.high.values, df.amt.values
        a20 = am[i - 20:i].mean()
        if a20 < MIN_AVG or cl[i - 1] <= 0: continue
        m = am[i] / a20
        h = hi[i] / cl[i - 1] - 1
        c = cl[i] / cl[i - 1] - 1
        quiet = m >= MULT and h < HI_MAX and abs(c) < CH_MAX
        # 가격도 움직인 '처음 돈'(12-13 사용자 "평소 대비 돈이 많이 들어왔다, 이게 중요한 거야", 11-25 드림시큐리티 3.1배·고가 +14%):
        # 앞 5일 조용(고가 +10% 미만, 대금 2배 미만) → 당일 대금 3배+ & 고가 +10%↑
        pre_quiet = all(hi[k] / cl[k - 1] - 1 < HI_MAX and am[k] / max(am[k - 20:k].mean(), 0.01) < 2 for k in range(i - 5, i))
        moved = (not quiet) and m >= MOVED_MULT and h >= HI_MAX and pre_quiet
        if not (quiet or moved): continue
        # 앞 5일 안에 이미 고가 +10% 터진 적 있나 (검증: 전날 +15% 터진 뒤 쉬는 날 37%, 앞 5일 조용했던 '처음 돈' 18% ≈ 평소 17%)
        ph = max(hi[k] / cl[k - 1] - 1 for k in range(i - 5, i))
        mas = {k: ma(cl, i, k) for k in (20, 60, 120)}
        above = all(v is not None and cl[i] > v for v in mas.values())
        b60 = mas[60] is not None and ma(cl, i - 1, 60) is not None and cl[i - 1] < ma(cl, i - 1, 60) and cl[i] > mas[60]
        rows.append(dict(day=day, code=code, name=name, mkt=mkt, mult=round(float(m), 1), amt=int(round(am[i])), a20=round(float(a20), 1),
                         hi=round(float(h) * 100, 1), ch=round(float(c) * 100, 1), close=float(cl[i]), above=bool(above), b60=bool(b60),
                         theme=th(name), recent=recent(name), prior=round(float(ph) * 100, 1), kind='quiet' if quiet else 'moved'))
    moved = sorted([r for r in rows if r["kind"] == "moved"], key=lambda r: -r["mult"])
    rows = [r for r in rows if r["kind"] == "quiet"]
    cnt = {}
    for r in rows:
        if r["theme"]: cnt[r["theme"]] = cnt.get(r["theme"], 0) + 1
    for r in rows:
        r["group"] = cnt.get(r["theme"], 0) if r["theme"] else 0
    rows.sort(key=lambda r: (-(r["group"] if r["group"] >= 2 else 0), r["theme"] or "", -(r["amt"] >= BIG), -r["above"], -r["mult"]))
    for r in moved: r["group"] = 0
    return rows + moved


# ---------- 섹터 단위 (12-13 사용자 "중요한 건 섹터로 돈 들어온 애들을 내가 먼저 캐치하느냐", "남들이 관심 없을 때 산다") ----------
# 검증(22-06~26-11 일봉, 섹터 분출 = 같은 테마 이틀 안 3종목+ 고가 +10%·대금 3배·300억, 367번):
#  ① 섹터 첫 돈: 앞 10거래일 테마 안에 터진 종목 0 → 오늘 1~2종목 터짐(고가 +10%·대금 3배·300억)
#     분출의 63~67%를 중앙 8~9일 앞서 잡음, 하루 0.8섹터, 10일 안 분출 20~24%(아무 테마·아무 날 8~10%). 22~24·25·26 모두 비슷
#     → 위치 짚기용. 이날 종가 매수는 엣지 없음(관찰만)
#  ② 섹터 흔적 꾸러미: 5일 안 조용한 흔적(대금 3배+·고가 +10% 미만·앞 20일 고가 +15% 이내) 3종목+ & 테마 종목의 10%+
#     → 신호 날 흔적 종목 중 대금 1위 종가 매수, 2분할(-10%에 같은 금액), 익절 +5%, 2차 뒤 평단 -10% 손절, 10일
#     25년 +2,091만 / 26년 +1,393만(1,000+1,000 기준, 26년 수익은 1~5월), 22~24년은 거의 0 → 장 판단은 사용자 몫
SEC_Q, SEC_SUPP = 10, 10


def _arr(df):
    cl, hi, am = df.close.values.astype(float), df.high.values.astype(float), df.amt.values.astype(float)
    return cl, hi, am


def sector_scan(fr, day, th):
    mem, info = {}, {}
    for code, (name, mkt, df) in fr.items():
        t = th(name)
        if not t: continue
        idx = df.index[df.date == day]
        if len(idx) == 0: continue
        i = int(idx[0])
        if i < 40: continue
        mem.setdefault(t, []).append(code)
        cl, hi, am = _arr(df)
        rec = {}
        for k in range(max(21, i - 30), i + 1):  # 최근 31일 지표
            a20 = am[k - 20:k].mean()
            if a20 <= 0 or cl[k - 1] <= 0: continue
            m, h, c = am[k] / a20, hi[k] / cl[k - 1] - 1, cl[k] / cl[k - 1] - 1
            mh = hi[k - 20:k].max() / cl[k - 1]  # 백테스트와 같게: 앞 20일 최고가 ÷ 전일 종가 ≤ 1.15
            rec[df.date.values[k]] = dict(
                burst=h >= 0.10 and m >= 3 and am[k] >= 300,
                loud=(h >= 0.15 and am[k] >= 500) or c >= 0.29,
                tr2=m >= 2 and h < 0.10 and a20 >= MIN_AVG,
                tr3=m >= 3 and h < 0.10 and mh <= 1.15 and a20 >= MIN_AVG,  # 백테스트의 '상장 120일+'는 서버 일봉 길이(~135일) 때문에 뺌
                m=round(float(m), 1), h=round(float(h) * 100, 1), c=round(float(c) * 100, 1), amt=int(round(am[k])))
        info[code] = (name, rec)
    days = sorted({d for _, rec in info.values() for d in rec if d <= day})
    if day not in days: return [], []
    D = days.index(day)
    first, pack = [], []
    for t, cs in mem.items():
        if len(cs) < 5: continue
        get = lambda c, d: info[c][1].get(d, {})
        # ① 섹터 첫 돈
        prev = days[max(0, D - SEC_Q):D]
        b_today = [c for c in cs if get(c, day).get("burst")]
        if 1 <= len(b_today) <= 2 and not any(get(c, d).get("burst") for c in cs for d in prev):
            w5 = days[max(0, D - 4):D + 1]
            w10 = days[max(0, D - 9):D + 1]
            trs = [(c, sum(1 for d in w10 if get(c, d).get("tr2"))) for c in cs if c not in b_today and any(get(c, d).get("tr2") for d in w5)]
            first.append(dict(theme=t, n=len(cs), burst=[dict(code=c, name=info[c][0], **get(c, day)) for c in b_today],
                              traces=sorted([dict(code=c, name=info[c][0], days=n, amt=get(c, day).get("amt", 0)) for c, n in trs], key=lambda x: -x["amt"]),
                              loud=any(get(c, d).get("loud") for c in cs for d in prev)))
        # ② 섹터 흔적 꾸러미 (같은 테마 10일 안 다시 안 셈)
        def fired(k):
            dk = days[k]
            if not any(get(c, dk).get("tr3") for c in cs): return None
            win = days[max(0, k - 4):k + 1]
            st = [c for c in cs if any(get(c, d).get("tr3") for d in win)]
            pairs = sum(1 for c in cs for d in win if get(c, d).get("tr3"))  # 백테스트와 같게: 흔적 '종목·날짜 쌍' 수가 테마의 10%+
            return st if len(st) >= 3 and pairs >= 0.10 * len(cs) else None
        st = fired(D)
        if st and not any(fired(k) for k in range(max(0, D - SEC_SUPP), D)):
            w10 = days[max(0, D - 9):D + 1]
            rows = sorted([dict(code=c, name=info[c][0], days=sum(1 for d in w10 if get(c, d).get("tr3")), **get(c, day)) for c in st],
                          key=lambda x: -x.get("amt", 0))
            pack.append(dict(theme=t, n=len(cs), rows=rows, buy=rows[0],
                             loud=any(get(c, d).get("loud") for c in cs for d in days[max(0, D - 10):D])))
    first.sort(key=lambda x: -sum(b["amt"] for b in x["burst"]))
    return first, pack


def fmt_sector(day, first, pack, news):
    L = []
    if pack:
        L.append(f"🧺 섹터 흔적 꾸러미 {len(pack)}개 (5일 안 조용한 흔적 3종목+, 테마의 10%+)")
        for p in pack:
            q = "아직 조용함" if not p["loud"] else "이미 소문(10일 안 특징주/상한가)"
            nw = sum(1 for r in p["rows"] if news(r["name"]))
            L.append(f"[{p['theme']}] {len(p['rows'])}/{p['n']}종목 · {q}" + (f" · 오늘 기사 {nw}종목" if nw else ""))
            for r in p["rows"]:
                L.append(f"  {r['name']} {r.get('m', '-')}배 {r.get('amt', 0):,}억 종가{r.get('c', 0):+.1f}% 흔적 {r['days']}일")
            b = p["buy"]
            L.append(f"  👉 매수 후보(대금 1위): {b['name']} 종가 기준")
        L.append("  규칙: 300만 종가 → -10%에 300만 추가 → 평단 +5% 익절 · 2차 뒤 평단 -10% 손절 · 10일째 종가 정리")
        L.append("  (25년 +, 26년 1~5월 +, 22~24년 ≈0 → 장 판단은 형 몫)")
        L.append("")
    if first:
        L.append(f"🔥 섹터 첫 돈 {len(first)}개 (10일 조용하던 테마에서 1~2종목 터짐: 고가 +10%·대금 3배·300억)")
        L.append("   과거: 섹터 분출의 3분의 2를 평균 8~9일 앞서 잡음, 10일 안 섹터 분출 20~24%(평소 8~10%). 위치 짚기용, 이날 매수 엣지 없음")
        for f in first:
            nw = [b["name"] for b in f["burst"] if news(b["name"])]
            L.append(f"[{f['theme']}] " + ", ".join(f"{b['name']} 고가{b['h']:+.0f}% {b['amt']:,}억" for b in f["burst"]) + (" · 기사 있음" if nw else " · 기사 없음"))
            if f["traces"]:
                L.append("  흔적(대금 2배+, 가격 조용): " + ", ".join(f"{t['name']} {t['days']}일" for t in f["traces"]))
        L.append("")
    if not (pack or first):
        L += ["🧺 오늘 섹터 신호 없음", ""]
    return L


# ---------- 뉴스 (공개 news-log 기록에서 종목 이름 찾기) ----------
_news_cache = {}


def news_titles(iso):
    """그날(iso) 발행 시각을 가진 기사 제목들. news-log 파일은 직전 평일 06시부터 담으므로 그날·다음 날 파일 둘 다 봄"""
    if iso in _news_cache: return _news_cache[iso]
    d = dt.date.fromisoformat(iso)
    out = set()
    for k in range(0, 4):
        f = (d + dt.timedelta(days=k)).isoformat()
        try:
            r = requests.get(NEWS_LOG.format(f), timeout=30)
            if r.status_code != 200: continue
            for it in r.json().get("live", []):
                if str(it.get("t", "")).startswith(iso): out.add(it.get("title", ""))
        except Exception as e:
            print(f"news-log {f} 실패: {e}")
    _news_cache[iso] = out
    return out


def news_hit(name, iso):
    if len(name) < 2: return []
    pat = re.compile(r"(?<![가-힣A-Za-z])" + re.escape(name) + r"(?![가-힣A-Za-z])") if len(name) <= 3 else None
    return [t for t in news_titles(iso) if (pat.search(t) if pat else name in t)][:3]


# ---------- 성적표 ----------
def grade(ledger, fr, last_day):
    for r in ledger:
        if r.get("done"): continue
        f = fr.get(r["code"])
        if not f: continue
        df = f[2]
        idx = df.index[df.date == r["day"]]
        if len(idx) == 0: continue
        i = int(idx[0])
        fut = df.iloc[i + 1:i + 6]
        if len(fut) == 0: continue
        c0 = df.close.values[i]
        r["next_hi"] = round(float(fut.high.values[0] / c0 - 1) * 100, 1)
        r["max5"] = round(float(fut.high.max() / c0 - 1) * 100, 1)
        r["ret_now"] = round(float(fut.close.values[-1] / c0 - 1) * 100, 1)
        A = False
        for j in range(len(fut)):
            u = i + 1 + j
            au = df.amt.values[u - 20:u].mean()
            if df.high.values[u] >= df.open.values[u] * 1.05 and df.amt.values[u] >= 3 * au: A = True; break
        r["A"] = A
        nd = str(fut.date.values[0])
        if "news_next" not in r:
            r["news_next"] = news_hit(r["name"], f"{nd[:4]}-{nd[4:6]}-{nd[6:]}")
        if len(fut) >= 5: r["done"] = True


# ---------- 메시지 ----------
def is_expiry(day):
    """3·6·9·12월 둘째 목요일(동시만기·지수 정기변경) — 이날 코스피 종목 대금 급증은 편출입 물량이 섞임
    (검증: 만기일 코스피 종목 5일 안 +10% 16%, 다른 날 22%)"""
    d = dt.date(int(day[:4]), int(day[4:6]), int(day[6:]))
    return d.month in (3, 6, 9, 12) and d.weekday() == 3 and 8 <= d.day <= 14


def fmt(day, rows, ledger, sector=None):
    moved = [r for r in rows if r.get("kind") == "moved"]
    rows = [r for r in rows if r.get("kind") != "moved"]
    iso = f"{day[4:6]}.{day[6:]}"
    L = [f"🔒 돈 들어온 섹터·종목 {iso} (비공개)", ""] + (sector or []) + ["🤫 종목별: 가격 조용(고가 +10% 미만, 종가 ±5%) · 대금 20일 평균 5배+"]
    exp = []
    if is_expiry(day):
        exp = [r for r in rows if r["mkt"] == "KOSPI" and r["group"] < 2]
        rows = [r for r in rows if r not in exp]
    if not rows:
        L.append("오늘은 없음")
    cur = None
    for r in rows:
        g = r["theme"] if r["group"] >= 2 else None
        if g != cur:
            if g: L.append(f"[{g} {r['group']}종목 동시]")
            elif cur is not None or r is rows[0]: L.append("[개별]")
            cur = g
        tag = ["터진 뒤 쉼" if r.get("prior", 0) >= 10 else "처음 돈"]
        if r["amt"] >= BIG: tag.append("500억+")
        if r["above"]: tag.append("이평 위")
        if r["b60"]: tag.append("60일선 돌파")
        if r.get("news_today"): tag.append("오늘 기사 있음")
        th = r["theme"] or "테마 모름"
        if r.get("recent") and r["recent"] != th: th += f"/{r['recent']}"
        L.append(f"{r['name']} {r['mult']}배 {r['amt']:,}억 종가{r['ch']:+.1f}% ({th}){' · ' + ' '.join(tag) if tag else ''}")
    if moved:
        L += ["", f"💰 처음 돈 + 가격 반응 (앞 5일 조용 → 대금 3배+·고가 +10%↑) {len(moved)}종목"]
        for r in moved:
            th = r["theme"] or "테마 모름"
            L.append(f"{r['name']} {r['mult']}배 {r['amt']:,}억 고가{r['hi']:+.1f}% 종가{r['ch']:+.1f}% ({th})")
    if exp:
        L += ["", "만기일이라 지수 편출입 물량 의심(코스피): " + ", ".join(r["name"] for r in exp)]
    # 어제 목록 성적
    prev = sorted({x["day"] for x in ledger if x["day"] < day})
    if prev:
        pd_ = prev[-1]
        ys = [x for x in ledger if x["day"] == pd_ and "next_hi" in x]
        if ys:
            L += ["", f"📋 {pd_[4:6]}.{pd_[6:]} 목록 오늘 결과"]
            for x in sorted(ys, key=lambda x: -x["next_hi"]):
                nw = " · 기사 붙음" if x.get("news_next") else ""
                L.append(f"{x['name']} 고가 {x['next_hi']:+.1f}%{nw}")
    # 누적
    done = [x for x in ledger if x.get("done")]
    if len(done) >= 10:
        h10 = sum(1 for x in done if x["max5"] >= 10) / len(done) * 100
        nw = sum(1 for x in done if x.get("news_next")) / len(done) * 100
        L += ["", f"누적 {len(done)}건: 5일 안 고가 +10% {h10:.0f}% (과거 검증 26%), 다음 날 기사 붙음 {nw:.0f}%"]
    L += ["", "관찰용. 5일 뒤 종가는 보통 마이너스(과거 중앙 -2%)"]
    return "\n".join(L)


def send(text, k):
    tok, chat = k.get("TELEGRAM_BOT_TOKEN"), k.get("WATCH_CHAT_ID")
    if not (tok and chat):
        print("keys.txt 에 TELEGRAM_BOT_TOKEN·WATCH_CHAT_ID 가 없어 보내지 않음(파일만 저장)"); return False
    # 같은 봇(@donsan4_bot)이 공개 텔방에도 쓰임 → 개인 채팅(양수 id)만 허용. 채널·그룹(-100…, @이름)이면 절대 안 보냄
    if not re.fullmatch(r"[1-9]\d{4,14}", str(chat).strip()):
        print("WATCH_CHAT_ID 가 개인 채팅 id(양수 숫자)가 아님 → 공개 채널 유출 방지로 보내지 않음"); return False
    try:
        info = requests.get(f"https://api.telegram.org/bot{tok}/getChat", params={"chat_id": chat}, timeout=30).json()
        if not info.get("ok") or (info.get("result") or {}).get("type") != "private":
            print("WATCH_CHAT_ID 가 개인 채팅이 아님(또는 확인 실패) → 보내지 않음"); return False
    except Exception as e:
        print(f"채팅 종류 확인 실패 → 보내지 않음: {e}"); return False
    parts, cur = [], ""
    for line in text.split("\n"):  # 텔레그램 한 메시지 4,096자 제한
        if len(cur) + len(line) + 1 > 3800: parts.append(cur); cur = ""
        cur += line + "\n"
    if cur.strip(): parts.append(cur)
    ok = True
    for t in parts:
        r = requests.post(f"https://api.telegram.org/bot{tok}/sendMessage",
                          json={"chat_id": chat, "text": t, "disable_web_page_preview": True, "disable_notification": False}, timeout=30)
        print("텔레그램 보냄" if r.ok else f"텔레그램 실패 HTTP {r.status_code}")
        ok = ok and r.ok
    return ok


def whoami(k):
    tok = k.get("TELEGRAM_BOT_TOKEN")
    if not tok: print("TELEGRAM_BOT_TOKEN 없음"); return
    # offset 없이 읽기만(확인 처리 안 함) → 1분시황 봇(tools/brief)의 답장 읽기를 방해하지 않음
    r = requests.get(f"https://api.telegram.org/bot{tok}/getUpdates", timeout=30).json()
    for u in r.get("result", []):
        m = u.get("message") or {}
        c = m.get("chat") or {}
        if c.get("type") == "private":
            print(c.get("id"), c.get("first_name"), c.get("username"), m.get("text"))


def main():
    a = sys.argv[1:]
    k = keys()
    if "--whoami" in a: return whoami(k)
    dry = "--dry" in a
    os.makedirs(WDIR, exist_ok=True)
    fr = load_frames()
    ref = fr.get("005930")
    if ref is None: print("삼성전자 일봉 없음"); return
    day = a[a.index("--day") + 1] if "--day" in a else ref[2].date.max()
    now = dt.datetime.now(KST)
    if "--day" not in a and (day != now.strftime("%Y%m%d") or now.time() < dt.time(15, 45)):
        print(f"오늘 봉이 아직 없음(마지막 {day}) → 건너뜀"); return
    if "--day" not in a and not os.path.exists(os.path.join(C.OUT, "movers", f"{day[:4]}-{day[4:6]}-{day[6:]}.json")):
        print("장마감 일봉 갱신(movers)이 아직 안 끝남 → 다음 재시도 때"); return
    sent_flag = os.path.join(WDIR, f"sent-{day}")
    if os.path.exists(sent_flag) and not dry:
        print(f"{day} 이미 보냄"); return
    ledger = json.load(open(LEDGER, encoding="utf-8")) if os.path.exists(LEDGER) else []
    th, recent = theme_map()
    rows = scan(fr, day, th, recent)
    iso = f"{day[:4]}-{day[4:6]}-{day[6:]}"
    for r in rows:
        r["news_today"] = news_hit(r["name"], iso)
    grade(ledger, fr, day)
    if not dry:
        ledger = [x for x in ledger if x["day"] != day] + rows
    first, pack = sector_scan(fr, day, th)
    sec = fmt_sector(day, first, pack, lambda n: news_hit(n, iso))
    json.dump(dict(day=day, first=first, pack=pack), open(os.path.join(WDIR, f"sector-{day}.json"), "w", encoding="utf-8"), ensure_ascii=False,
              default=lambda o: o.item() if hasattr(o, "item") else str(o))  # numpy bool·int
    text = fmt(day, rows, ledger, sec)
    print(text)
    if dry: return
    tmp = LEDGER + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(ledger, fh, ensure_ascii=False, indent=0)
    os.replace(tmp, LEDGER)
    open(os.path.join(WDIR, f"{day}.txt"), "w", encoding="utf-8").write(text)
    if send(text, k) or not (k.get("TELEGRAM_BOT_TOKEN") and k.get("WATCH_CHAT_ID")):
        open(sent_flag, "w").write(now.isoformat())


if __name__ == "__main__":
    main()
