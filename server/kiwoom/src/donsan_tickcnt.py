# -*- coding: utf-8 -*-
"""관심순위 시험용: 지난 날짜의 1분 체결 횟수 소급 받기 (키움 ka10079 틱차트, 조회 전용, 한 번만 도는 작업, 화면에는 안 씀)

왜(12-24 사용자 "그것도 한번 해봐"): 우리 기록에 체결 횟수가 없어 '체결 횟수 급증'을 관심순위 시험에 못 넣음 → 틱차트를 되받아 분마다 셈.

하는 일
  1) FIRST 이후 장중 기록(intraday/날짜.json)에 한 번이라도 나온 종목(대금·등락률 상위, 조회순위)을 모음
  2) 종목마다 30틱봉(거래가 적으면 10·3틱봉)을 KRX+NXT 통합(_AL)으로 최신부터 FIRST까지 거슬러 받음
     틱봉 하나 = 체결 N번. 앞 봉과의 사이 시간에 고르게 나눠 1분 칸에 더함(오차는 봉 하나 크기 안)
  3) 비공개 저장소 intraday/tickcnt-날짜.json 으로 올림. 진행 상태는 intraday/tickcnt-status.json
날짜 파일: {date, t0:"08:00", stocks:{코드:{n:[분마다 체결 횟수 720칸], a:[5분마다 대금(백만원) 144칸]}}}

시세 수집을 방해하지 않게: 평일 07:20~20:05에는 안 돌고 돌던 중이면 멈춤(다음에 이어서), 초당 1번 이하, 토큰은 kwrun.py로 같이 씀.
중간에 끊겨도 종목마다 저장해 두어 이어서 받음. 실행: run.sh tickcnt
"""
import os, sys, json, time, gzip, datetime as dt
import requests
import collector as C
from donsan_intraday import kiwoom, upload, num, stk_code, DIR
from donsan_movers import read_token, md_config, read_key

KST = dt.timezone(dt.timedelta(hours=9))
FIRST = "2026-12-04"          # 관심순위 비교에 쓰는 첫 날
LAST = "2026-12-24"           # 마지막 날
WD = os.path.join(C.OUT, "tickcnt")
DONE = os.path.join(WD, "done")
T0, NMIN = 8 * 60, 12 * 60    # 08:00부터 720분
PAUSE = 0.7                   # collector.SLEEP(0.25)에 더해 쉼 → 초당 1번 이하
MAX_PAGES = 1500


class Stop(Exception):
    """장중이 됐거나 호출 한도에 계속 걸림 → 멈추고 다음 예약 때 이어서"""


class Reject(Exception):
    """이 종목만 키움이 안 줌 → 건너뜀"""


def log(msg):
    print(f"[{dt.datetime.now(KST):%m-%d %H:%M:%S}] {msg}", flush=True)


def quiet_time(now):
    """시세 수집에 방해 안 되는 시간인가(주말, 평일 20:05~다음 날 07:20)"""
    return now.weekday() >= 5 or not (dt.time(7, 20) <= now.time() < dt.time(20, 5))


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


def load_day(day):
    """그날 장중 기록: 서버에 있으면 그것, 없으면 비공개 저장소"""
    try:
        return json.load(open(os.path.join(DIR, f"{day}.json"), encoding="utf-8"))
    except (OSError, ValueError):
        pass
    c = md_config()
    r = requests.get(f"https://raw.githubusercontent.com/{c['repo']}/{c['branch']}/intraday/{day}.json",
                     headers={"Authorization": f"token {read_key('DATA_TOKEN')}"}, timeout=60)
    return r.json() if r.status_code == 200 else {"snaps": []}


def targets():
    """[코드…] — 조회순위에 자주 나온 종목부터(중간까지만 받아도 쓸모 있게)"""
    score = {}
    for day in days():
        snaps = load_day(day).get("snaps", [])
        log(f"{day} 장중 기록 {len(snaps)}개")
        for s in snaps:
            for key in ("s", "up", "dn", "view"):
                for r in s.get(key) or []:
                    code = stk_code(r[0])
                    score[code] = score.get(code, 0) + (1 if key == "view" else 0)
    return sorted(score, key=lambda c: (-score[c], c))


def scope_for(rows):
    """첫 장(30틱봉)이 며칠을 덮는지로 봉 크기 결정: 거래가 적을수록 잘게"""
    span = len({r[0][:8] for r in rows})
    return 30 if span <= 2 else 10 if span <= 6 else 3


def parse(page):
    """→ [(YYYYMMDDHHMMSS, 대금(원)), …] 받은 순서(최신부터)"""
    out = []
    for it in page:
        t = str(it.get("cntr_tm") or "").strip()
        if len(t) >= 12 and t.isdigit():
            out.append((t.ljust(14, "0")[:14], abs(num(it.get("cur_prc"))) * abs(num(it.get("trde_qty")))))
    return out


class Buckets:
    """틱봉을 최신부터 차례로 넣으면 1분 칸에 셈. 봉 하나의 체결 scope번을 앞 봉 시각~이 봉 시각에 고르게 나눔.
    서버 메모리가 1GB라 봉을 쌓아 두지 않고 하나(newer)만 들고 있음"""

    def __init__(self, scope):
        self.scope, self.newer, self.days = scope, None, {}

    def add(self, rows):
        for t, won in rows:
            day = f"{t[:4]}-{t[4:6]}-{t[6:8]}"
            sec = int(t[8:10]) * 3600 + int(t[10:12]) * 60 + int(t[12:14]) - T0 * 60
            if self.newer:
                self._put(*self.newer, lo=sec if self.newer[0] == day else None)
            self.newer = (day, sec, won)

    def close(self):
        if self.newer:
            self._put(*self.newer, lo=None)
            self.newer = None
        return self.days

    def _put(self, day, sec, won, lo):
        lo = sec if lo is None or lo > sec else lo
        n, a = self.days.setdefault(day, ([0.0] * NMIN, [0.0] * (NMIN // 5)))
        width = sec - lo
        for m in range(lo // 60, sec // 60 + 1):
            if not 0 <= m < NMIN:
                continue
            part = 1.0 if not width else max(0, min(sec, m * 60 + 60) - max(lo, m * 60)) / width
            n[m] += self.scope * part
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
    while rows:
        b.add(rows)
        oldest = rows[-1][0]
        if cont != "Y" or not key or oldest[:8] < first or pages >= MAX_PAGES:
            break
        page, cont, key = call(k, code, scope, "Y", key)
        rows = parse(page)
        pages += 1
    want = set(days())
    got = {d: {"n": [short(x) for x in n], "a": [short(x) for x in a]} for d, (n, a) in b.close().items() if d in want}
    return {"scope": scope, "pages": pages, "page_size": size, "oldest": oldest, "days": got}


def path_of(code):
    return os.path.join(WD, f"{code}.json.gz")


def status(token, total, note):
    done = sorted(f[:-8] for f in os.listdir(WD) if f.endswith(".json.gz"))
    sample = {}
    for c in done:
        with gzip.open(path_of(c), "rt", encoding="utf-8") as f:
            j = json.load(f)
        sample[c] = [j["scope"], j["pages"], j["page_size"], j["oldest"], len(j["days"])]
    upload(token, "intraday/tickcnt-status.json", json.dumps(
        {"made": dt.datetime.now(KST).strftime("%Y-%m-%dT%H:%M:%S"), "note": note, "total": total, "done": len(done),
         "fields": ["틱봉", "장수", "한 장 줄 수", "가장 오래된 시각", "날짜 수"], "stocks": sample}, ensure_ascii=False), f"체결 횟수 소급 {len(done)}/{total}")


def publish(token):
    for day in days():
        st = {}
        for f in sorted(os.listdir(WD)):
            if f.endswith(".json.gz"):
                with gzip.open(os.path.join(WD, f), "rt", encoding="utf-8") as fh:
                    j = json.load(fh)["days"].get(day)
                if j:
                    st[f[:-8]] = j
        if st:
            upload(token, f"intraday/tickcnt-{day}.json", json.dumps(
                {"date": day, "source": "kiwoom ka10079 _AL", "t0": "08:00", "stocks": st}, separators=(",", ":")), f"1분 체결 횟수 {day} {len(st)}종목")
            log(f"{day} {len(st)}종목 올림")


def main():
    if os.path.exists(DONE) or not quiet_time(dt.datetime.now(KST)):
        return
    if dt.datetime.now(KST) < dt.datetime.fromisoformat(f"{LAST}T20:05:00+09:00"):
        return  # 마지막 날 장이 끝난 뒤부터
    os.makedirs(WD, exist_ok=True)
    token = read_token()
    todo = targets()
    k = kiwoom()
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
                status(token, len(todo), "받는 중")
    except Stop as e:
        note = f"멈춤: {e}"
        log(note)
    if new:
        publish(token)
    status(token, len(todo), note)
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
