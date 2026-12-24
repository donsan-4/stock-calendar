# -*- coding: utf-8 -*-
"""관심순위 시험용: 지난 날짜의 1분 체결 횟수 소급 받기 (키움 ka10079 틱차트, 조회 전용, 한 번만 도는 작업, 화면에는 안 씀)

왜(12-24 사용자 "그것도 한번 해봐"): 우리 기록에 체결 횟수가 없어 '체결 횟수 급증'을 관심순위 시험에 못 넣음 → 틱차트를 되받아 분마다 셈.

하는 일
  1) 받을 종목 네 묶음(targets) — 12-24 사용자 "특징주 기사 떠서 팍팍 튀는 잡주는 잡기 힘들어, 순간체결량으로 잡으면 될 거 같은데"
     기록: 장중 기록(intraday/날짜.json)에 한 번이라도 나온 종목(대금·등락률 상위, 조회순위)
     기사: 그날 재료 기사(radar-news)가 붙은 종목 / 급등: 일봉 고가가 전일 종가보다 10% 넘게 뛴 날이 있는 종목(대금 10억 이상)
     대조: 어디에도 안 든, 거래대금이 비슷한 종목 — 순위에 든 종목만 보면 결과가 실제보다 좋아 보이는 것을 막음
  2) 종목마다 30틱봉(거래가 적으면 10·3틱봉)을 KRX+NXT 통합(_AL)으로 최신부터 FIRST까지 거슬러 받음
     틱봉 하나 = 체결 N번. 틱봉의 시각(cntr_tm)은 '첫 체결' 시각이라, 이 봉 시각~다음 봉 시각에 고르게 나눠 1분 칸에 더함
     (12-25 확인: 처음엔 끝 시각인 줄 알고 앞쪽으로 나눠 15:30 마감 동시호가가 15:19에, 09:00 시가가 08:49에 들어갔고 급증이 최대 봉 하나만큼 일찍 보였음 → ver 2에서 고침)
     받은 틱봉 원본은 서버 kiwoom_data/tickcnt3/raw/코드.csv.gz 에 남김(셈법을 또 고쳐도 다시 안 받게)
  3) 비공개 저장소 intraday/tickcnt-날짜.json 으로 올림. 진행 상태는 intraday/tickcnt-status.json
     파일이 커서 350종목씩 나눔: tickcnt-날짜-1.json, -2.json …
종목 하나: {g:묶음, k:틱봉 크기, n:[1분 체결 횟수 720칸], v:[1분 체결량(주) 720칸],
           b:[그 분에 시작한 틱봉 가운데 '한 번 체결당 평균 주수'가 가장 큰 값 720칸], a:[5분 대금(백만원) 144칸]}
  b는 가장 큰 한 번 체결량이 아님(그건 1틱봉이 있어야 하고 호출이 최대 30배) — 틱봉 크기 k가 종목마다 달라 같은 종목 안에서만 견줄 것

시세 수집을 방해하지 않게: 평일 07:20~20:05에는 안 돌고 돌던 중이면 멈춤(다음에 이어서), 초당 1번 이하, 토큰은 kwrun.py로 같이 씀.
중간에 끊겨도 종목마다 저장해 두어 이어서 받음. 실행: run.sh tickcnt
"""
import os, re, sys, json, time, gzip, itertools, datetime as dt
import requests
import collector as C
from donsan_intraday import kiwoom, upload, num, stk_code, DIR
from donsan_movers import read_token, md_config, read_key, BAD

KST = dt.timezone(dt.timedelta(hours=9))
FIRST = "2026-12-04"          # 관심순위 비교에 쓰는 첫 날
LAST = "2026-12-24"           # 마지막 날
WD = os.path.join(C.OUT, "tickcnt3")
DONE = os.path.join(WD, "done")
T0, NMIN = 8 * 60, 12 * 60    # 08:00부터 720분
PAUSE = 0.7                   # collector.SLEEP(0.25)에 더해 쉼 → 초당 1번 이하
MAX_PAGES = 1500
SPIKE, SPIKE_AMT = 1.10, 1000   # 급등: 고가/전일 종가, 그날 대금(백만원)
MAX_CTRL = 400
PART = 350


class Stop(Exception):
    """장중이 됐거나 호출 한도에 계속 걸림 → 멈추고 다음 예약 때 이어서"""


class Reject(Exception):
    """이 종목만 키움이 안 줌 → 건너뜀"""


def log(msg):
    print(f"[{dt.datetime.now(KST):%m-%d %H:%M:%S}] {msg}", flush=True)


CLOSED = {"2026-12-25", "2026-12-31", "2027-01-01"}      # 평일 휴장일(모을 시세가 없어 낮에도 돌려도 됨)


def quiet_time(now):
    """시세 수집에 방해 안 되는 시간인가(주말, 휴장일, 평일 20:05~다음 날 07:20)"""
    return now.weekday() >= 5 or now.strftime("%Y-%m-%d") in CLOSED or not (dt.time(7, 20) <= now.time() < dt.time(20, 5))


def is_movers_time(now):
    """평일 21:50 장마감 목록·22:10 비공개 목록이 같은 차트 조회를 쓰는 동안은 비켜 줌"""
    return now.weekday() < 5 and dt.time(21, 49) <= now.time() < dt.time(22, 15)


def days():
    d, end, out = dt.date.fromisoformat(FIRST), dt.date.fromisoformat(LAST), []
    while d <= end:
        if d.weekday() < 5:
            out.append(d.isoformat())
        d += dt.timedelta(days=1)
    return out


def load_file(name, empty):
    """intraday/ 파일: 서버에 있으면 그것, 없으면 비공개 저장소"""
    try:
        return json.load(open(os.path.join(DIR, name), encoding="utf-8"))
    except (OSError, ValueError):
        pass
    c = md_config()
    r = requests.get(f"https://raw.githubusercontent.com/{c['repo']}/{c['branch']}/intraday/{name}",
                     headers={"Authorization": f"token {read_key('DATA_TOKEN')}"}, timeout=60)
    return r.json() if r.status_code == 200 else empty


def full_codes(k):
    """{이름: 코드} 전 종목(ka10099). 12-20 전 장중 기록엔 영문 섞인 새 코드가 잘려 있음(0091L0 → 00910) → 이름으로 되찾음"""
    out = {}
    for mkt in ("0", "10"):
        cont, key = "N", ""
        while True:
            d, cont, key = k.post("/api/dostk/stkinfo", "ka10099", {"mrkt_tp": mkt}, cont, key)
            for it in C.first_list(d):
                code = stk_code(it.get("code") or it.get("stk_cd"))
                if len(code) == 6:
                    out[str(it.get("name") or it.get("stk_nm") or "").strip()] = code
            if cont != "Y" or not key:
                break
    return out


def recorded(full):
    """장중 기록에 나온 종목 → ({코드: 조회순위에 나온 횟수}, {이름: 코드}, 대금 상위에 든 적 있는 코드)"""
    score, names, big = {}, {}, set()
    for day in days():
        snaps = load_file(f"{day}.json", {}).get("snaps", [])
        log(f"{day} 장중 기록 {len(snaps)}개")
        for s in snaps:
            for key in ("s", "up", "dn", "view"):
                for r in s.get(key) or []:
                    code = stk_code(r[0])
                    if len(code) < 6:
                        code = full.get(r[1])
                        if not code:
                            continue
                    names[r[1]] = code
                    score[code] = score.get(code, 0) + (key == "view")
                    if key == "s":
                        big.add(code)
    return score, names, big


def in_news():
    """그날 재료 기사가 붙은 종목 이름(회사가 아닌 낱말도 섞여 있어 종목 목록에 있는 이름만 씀)"""
    out = set()
    for day in days():
        out |= {n for n, v in load_file(f"radar-news-{day}.json", {}).items() if isinstance(v, dict) and v.get("title")}
    return out


def daily_stats():
    """일봉에서 {코드: (기간 중 하루 대금 중앙값(백만원), 급등한 날이 있었나)}"""
    first, last, out = FIRST.replace("-", ""), LAST.replace("-", ""), {}
    folder = os.path.join(C.OUT, "daily")
    for f in sorted(os.listdir(folder)):
        if not f.endswith(".csv"):
            continue
        try:
            df = C.pd.read_csv(os.path.join(folder, f), dtype={"date": str}, usecols=["date", "high", "close", "amount_mil"])
        except (ValueError, OSError):
            continue
        df = df.tail(40)
        df = df.assign(prev=df.close.shift(1))
        w = df[(df.date >= first) & (df.date <= last)]
        if w.empty:
            continue
        out[f[:-4]] = (float(w.amount_mil.median()), bool(((w.high >= w.prev * SPIKE) & (w.amount_mil >= SPIKE_AMT)).any()))
    return out


def pick_controls(peers, pool, amt):
    """peers 마다 하루 대금이 가장 가까운 종목을 pool 에서 하나씩(겹치지 않게)"""
    left, out = {c: amt[c] for c in pool if amt[c] > 0}, []
    for p in peers:
        if not left:
            break
        c = min(left, key=lambda x: (abs(left[x] - amt[p]), x))
        out.append(c)
        del left[c]
    return out


def targets(k):
    """{코드: 묶음} — 네 묶음을 번갈아(중간까지만 받아도 비교가 되게), 기록은 조회순위에 자주 나온 종목부터"""
    score, names, big = recorded(full_codes(k))
    st = C.pd.read_csv(os.path.join(C.OUT, "stocks.csv"), dtype={"code": str})
    listed = {str(n): c for n, c in zip(st.name, st.code) if not re.search(BAD, str(n))}
    rec = sorted(score, key=lambda c: (-score[c], c))
    news = sorted({c for n in in_news() if (c := names.get(n) or listed.get(n))} - set(rec))
    stats = daily_stats()
    ok = set(listed.values()) & set(stats)
    spike = sorted(c for c in ok - set(rec) - set(news) if stats[c][1])
    peers = [c for c in rec + news + spike if c in stats and c not in big]
    step = max(1, len(peers) / MAX_CTRL)
    peers = [peers[int(i * step)] for i in range(min(MAX_CTRL, len(peers)))]
    ctrl = pick_controls(peers, ok - set(rec) - set(news) - set(spike), {c: v[0] for c, v in stats.items()})
    log(f"받을 종목: 기록 {len(rec)} · 기사 {len(news)} · 급등 {len(spike)} · 대조 {len(ctrl)}")
    out = {}
    for row in itertools.zip_longest(rec, news, spike, ctrl):
        for g, c in zip(("기록", "기사", "급등", "대조"), row):
            if c:
                out[c] = g
    return out


def scope_for(rows):
    """첫 장(30틱봉)이 며칠을 덮는지로 봉 크기 결정: 거래가 적을수록 잘게"""
    span = len({r[0][:8] for r in rows})
    return 30 if span <= 2 else 10 if span <= 6 else 3


def parse(page):
    """→ [(YYYYMMDDHHMMSS, 체결량(주), 대금(원)), …] 받은 순서(최신부터)"""
    out = []
    for it in page:
        t = str(it.get("cntr_tm") or "").strip()
        if len(t) >= 12 and t.isdigit():
            qty = abs(num(it.get("trde_qty")))
            out.append((t.ljust(14, "0")[:14], qty, abs(num(it.get("cur_prc"))) * qty))
    return out


KRX_OPEN, KRX_CLOSE = 9 * 3600 - T0 * 60, 15 * 3600 + 1800 - T0 * 60   # 동시호가 체결 시각(08:00부터 초)


class Buckets:
    """틱봉을 최신부터 차례로 넣으면 1분 칸에 셈. 봉 하나의 체결 scope번을 이 봉 시각~다음(더 늦은) 봉 시각에 고르게 나눔.
    서버 메모리가 1GB라 봉을 쌓아 두지 않음"""

    def __init__(self, scope):
        self.scope, self.next, self.days = scope, None, {}

    def add(self, rows):
        for t, qty, won in rows:
            day = f"{t[:4]}-{t[4:6]}-{t[6:8]}"
            sec = int(t[8:10]) * 3600 + int(t[10:12]) * 60 + int(t[12:14]) - T0 * 60
            hi = self.next[1] if self.next and self.next[0] == day and self.next[1] >= sec else sec
            self.next = (day, sec)
            self._put(day, sec, hi, qty, won)

    def _put(self, day, sec, hi, qty, won):
        n, v, b, a = self.days.setdefault(day, ([0.0] * NMIN, [0.0] * NMIN, [0.0] * NMIN, [0.0] * (NMIN // 5)))
        # 멈춘 시간(08:50~09:00, 15:20~15:30)을 건너는 봉은 동시호가 한 건이 물량 거의 전부 → 그 시각에 몰아 넣음
        for at in (KRX_OPEN, KRX_CLOSE):
            if at - 900 <= sec < at - 599 and hi >= at:
                sec = hi = at
        width = hi - sec
        if 0 <= sec // 60 < NMIN:
            b[sec // 60] = max(b[sec // 60], qty / self.scope)
        for m in range(sec // 60, hi // 60 + 1):
            if not 0 <= m < NMIN:
                continue
            part = 1.0 if not width else max(0, min(hi, m * 60 + 60) - max(sec, m * 60)) / width
            n[m] += self.scope * part
            v[m] += qty * part
            a[m // 5] += won * part / 1e6


def call(k, code, scope, cont="N", key=""):
    """한 장 받기. 거절(호출 한도 등)이면 쉬었다 세 번까지"""
    for i in range(3):
        if not quiet_time(dt.datetime.now(KST)):
            raise Stop("시세 수집 시간")
        while is_movers_time(dt.datetime.now(KST)):
            time.sleep(30)
        d, c, nk = k.post("/api/dostk/chart", "ka10079",
                          {"stk_cd": f"{code}_AL", "tic_scope": str(scope), "upd_stkpc_tp": "1"}, cont, key)
        time.sleep(PAUSE)
        if d and str(d.get("return_code", "0")) == "0":
            return C.first_list(d), c, nk
        log(f"{code} 거절: {str(d.get('return_msg'))[:80]}")
        time.sleep(20 * (i + 1))
    if not d or "허용된 요청" in str(d.get("return_msg")):
        raise Stop("호출 한도")
    raise Reject(str(d.get("return_msg"))[:80])


def short(x):
    """작은 값은 소수 한 자리(반올림으로 0이 되면 거래 적은 종목 합이 크게 빠짐), 큰 값은 정수"""
    x = round(x, 1) if x < 20 else round(x)
    return int(x) if x == int(x) else x


def fetch(k, code):
    first = FIRST.replace("-", "")
    page, cont, key = call(k, code, 30)
    rows, scope, pages, size = parse(page), 30, 1, len(page)
    if rows and scope_for(rows) != 30:
        scope = scope_for(rows)
        page, cont, key = call(k, code, scope)
        rows, pages = parse(page), 2
    b, oldest = Buckets(scope), None
    raw = os.path.join(WD, "raw", f"{code}.csv.gz")
    os.makedirs(os.path.dirname(raw), exist_ok=True)
    with gzip.open(raw + ".tmp", "wt", encoding="utf-8") as f:   # 시각,주수,대금(원) — 최신부터
        while rows:
            b.add(rows)
            f.writelines(f"{t},{qty:.0f},{won:.0f}\n" for t, qty, won in rows)
            oldest = rows[-1][0]
            if cont != "Y" or not key or oldest[:8] < first or pages >= MAX_PAGES:
                break
            page, cont, key = call(k, code, scope, "Y", key)
            rows = parse(page)
            pages += 1
    os.replace(raw + ".tmp", raw)
    want = set(days())
    got = {d: {key: [short(x) for x in col] for key, col in zip("nvba", cols)} for d, cols in b.days.items() if d in want}
    return {"scope": scope, "pages": pages, "page_size": size, "oldest": oldest, "days": got}


def path_of(code):
    return os.path.join(WD, f"{code}.json.gz")


def status(token, group, note):
    done = sorted(f[:-8] for f in os.listdir(WD) if f.endswith(".json.gz"))
    sample = {}
    for c in done:
        with gzip.open(path_of(c), "rt", encoding="utf-8") as f:
            j = json.load(f)
        sample[c] = [j["scope"], j["pages"], j["page_size"], j["oldest"], len(j["days"])]
    upload(token, "intraday/tickcnt-status.json", json.dumps(
        {"made": dt.datetime.now(KST).strftime("%Y-%m-%dT%H:%M:%S"), "ver": 2, "note": note, "total": len(group),
         "groups": {g: list(group.values()).count(g) for g in ("기록", "기사", "급등", "대조")}, "done": len(done),
         "fields": ["틱봉", "장수", "한 장 줄 수", "가장 오래된 시각", "날짜 수"], "stocks": sample}, ensure_ascii=False), f"체결 횟수 소급 {len(done)}/{len(group)}")


def publish(token, group):
    codes = sorted(f[:-8] for f in os.listdir(WD) if f.endswith(".json.gz"))
    for day in days():
        for i in range(0, len(codes), PART):
            st = {}
            for c in codes[i:i + PART]:
                with gzip.open(path_of(c), "rt", encoding="utf-8") as fh:
                    j = json.load(fh)
                if day in j["days"]:
                    st[c] = {"g": group.get(c), "k": j["scope"], **j["days"][day]}
            part = i // PART + 1
            upload(token, f"intraday/tickcnt-{day}-{part}.json", json.dumps(
                {"date": day, "part": part, "parts": -(-len(codes) // PART), "ver": 2, "source": "kiwoom ka10079 _AL", "t0": "08:00", "stocks": st},
                ensure_ascii=False, separators=(",", ":")), f"1분 체결 횟수 {day} ({part}) {len(st)}종목")
        log(f"{day} 올림")


def main():
    if os.path.exists(DONE) or not quiet_time(dt.datetime.now(KST)):
        return
    if dt.datetime.now(KST) < dt.datetime.fromisoformat(f"{LAST}T20:05:00+09:00"):
        return  # 마지막 날 장이 끝난 뒤부터
    os.makedirs(WD, exist_ok=True)
    token = read_token()
    k = kiwoom()
    todo = targets(k)
    note, new, bad = "다 받음", 0, 0
    try:
        for code in todo:
            if os.path.exists(path_of(code)):
                continue
            try:
                j = fetch(k, code)
            except Reject as e:
                bad += 1
                log(f"{code} 건너뜀: {e}")
                if bad >= 5:
                    raise Stop(f"5종목 연달아 거절: {e}") from e
                continue
            bad = 0
            with gzip.open(path_of(code) + ".tmp", "wt", encoding="utf-8") as f:
                json.dump(j, f)
            os.replace(path_of(code) + ".tmp", path_of(code))
            new += 1
            log(f"{code} {j['scope']}틱봉 {j['pages']}장 · {len(j['days'])}일 · {j['oldest']}")
            if new in (3, 20) or new % 100 == 0:
                status(token, todo, "받는 중")
    except Stop as e:
        note = f"멈춤: {e}"
        log(note)
    if new:
        publish(token, todo)
    status(token, todo, note)
    if note == "다 받음":
        open(DONE, "w").write(dt.datetime.now(KST).isoformat())
        log(note)


if __name__ == "__main__":
    try:
        main()
    except SystemExit as e:
        log(f"중단: {e}")
    except Exception as e:  # noqa: BLE001
        log(f"실패: {type(e).__name__} {e}")
