# -*- coding: utf-8 -*-
"""순간체결 급증(키움 영웅문 [0148] 순간체결량 같은 화면) 수집 — 조회 전용, 사장님 혼자 보는 화면(tick.html)용

왜(12-24 사용자 "야 이건 그냥 우리가 구축해버리자"): 한 번에 큰 돈이 체결되는 종목을 바로 보려고.
★ 재료가 키움 API 라 남에게 보여 주면 안 됨(코스콤 계약 전). 결과는 공개 저장소·intraday/(중계가 화면에 내주는 폴더)에 절대 올리지 않고
  중계 서버의 잠긴 칸(/v1/tick)으로만 보냄. 여는 링크는 사장님 텔레그램 DM 으로 한 번 보냄.
  코스콤 체결로 바꿀 땐 Feed(받는 곳)만 바꾸고 Book(고르고 세는 곳)은 그대로 쓰면 됨.

하는 일 (평일 07:50~20:00 계속 켜 둠, cron 이 매분 살아 있나 보고 죽었으면 다시 켬)
  1) 볼 종목 고르기(20초마다): 실시간 조회순위, 거래량 급증(ka10023), 등락률·대금 상위(intraday 가 이미 받아 둔 파일), 오늘 기사 난 종목
     키움 실시간은 한 번에 등록할 수 있는 종목 수에 한도가 있어 CAP 개까지만. 거절당하면 줄여서 계속
  2) 키움 웹소켓 0B(주식체결)를 KRX+NXT 통합(_AL)으로 받아, 같은 1초에 같은 쪽(매수/매도)으로 체결된 돈을 합쳐 1억이 넘으면 한 줄 기록
     왜 합치나(12-24 장중을 1틱봉으로 되받아 확인): 큰 주문도 잘게 쪼개져 체결됨. 비에이치는 하루 3,000억이 25만 번(평균 120만원)이라 체결 한 건 기준으로는 돈을 거의 다 놓침
     따로, 10초 동안 15억 넘게 거래된 종목을 그날 처음 한 번만 '첫 돈'으로 잡고(First), 그때 등락률과 그 뒤 고가·마감을 성적표로 남김
  3) 1초마다 중계 서버로 보냄. 다시보기용 기록은 30분 조각으로 2분마다 같은 잠긴 칸에 올림(post_part). 하루 기록은 kiwoom_data/tick/날짜.jsonl, 끝나면 비공개 저장소 tick/날짜.jsonl.gz
기존 시세 수집을 방해하지 않게: 웹소켓은 이 작업만 씀, 조회 호출은 초당 1번 이하, 토큰은 kwrun.py 로 같이 씀.
"""
import collections, gzip, hashlib, hmac, json, os, re, sys, threading, time, datetime as dt
import requests
import collector as C
from donsan_intraday import kiwoom, upload, num, stk_code, pick, DIR
from donsan_movers import read_token, read_key, BAD
from donsan_tickcnt import load_file

KST = dt.timezone(dt.timedelta(hours=9))
OPEN, CLOSE = dt.time(7, 50), dt.time(20, 0)
WS_URL = "wss://api.kiwoom.com:10000/api/dostk/websocket"
RELAY = os.environ.get("DS_RELAY", "https://donsan-relay.donsan.workers.dev")
PAGE = "https://donsan.kr/tick.html"
WD = os.path.join(C.OUT, "tick")
CAP, GROUP = 200, 100          # 한 번에 보는 종목 수, 등록 한 묶음
EV_MAX = 10_000                # 최근 10분치(relay/src/tick.js KEEP_N 과 같게)
BARS = 60                      # 화면에 그리는 일봉 수(석 달, 오늘 봉은 따로). 한 달만 그리면 신고가와 반등이 같은 모양이라 늘림(12-25 사용자)
KEEP_SEC = 600                 # 목록에서 빠져도 이만큼은 계속 봄
WON_STEPS = [10000, 30000, 50000, 100000, 300000]   # 1초 금액, 만원. 첫 칸이 기록하는 바닥. tick.js 와 같은 값이어야 함
NOT_STOCK = re.compile(BAD + r"|리츠|\d?우[A-C]?$")       # ETF·ETN·스팩(BAD) + 리츠·우선주
BAD_STATE = re.compile("관리종목|정리매매|거래정지|환기")
# 하루 대금이 이 시각까지 얼마나 차 있나(12-04~12-24 대금 상위 60종목 장중 기록의 가운데 값) → '평소 이 시간대' 대금 계산용
CURVE = [(480, 0), (540, .089), (545, .128), (550, .163), (555, .184), (560, .207), (565, .227), (570, .245), (575, .265), (600, .344),
         (630, .421), (660, .485), (690, .540), (720, .581), (750, .618), (780, .656), (810, .696), (840, .738), (870, .798),
         (900, .858), (930, .902), (960, .950), (1020, .966), (1080, .976), (1140, .987), (1200, 1)]


def log(msg):
    print(f"[{dt.datetime.now(KST):%m-%d %H:%M:%S}] {msg}", flush=True)


def curve(minute):
    if minute <= CURVE[0][0]:
        return 0.0
    for (a, x), (b, y) in zip(CURVE, CURVE[1:]):
        if minute <= b:
            return x + (y - x) * (minute - a) / (b - a)
    return 1.0


def secs(t):
    return int(t[:2]) * 3600 + int(t[2:4]) * 60 + int(t[4:])


def step(steps, v):
    """v 가 넘은 칸 수(0 = 첫 칸도 못 넘음)"""
    return sum(v >= s for s in steps)


def is_open(t, seen):
    """동시호가(시가·종가) 체결인가. seen: 9시 뒤 체결이 이미 있었나"""
    return "153000" <= t < "153100" or ("090000" <= t < "090030" and not seen)


def link_key(what):
    """중계 서버와 서버가 둘 다 가진 DATA_TOKEN 에서 뽑은 열쇠(relay/src/tick.js 와 같은 식). 바꾸려면 양쪽 v1 을 v2 로"""
    return hmac.new((read_key("DATA_TOKEN") or "").encode(), f"donsan-tick-{what}-v1".encode(), hashlib.sha256).hexdigest()


def slot_of(t):
    """체결 시각 HHMMSS → 다시보기 30분 조각 이름 HHMM"""
    return t[:2] + ("30" if t[2:4] >= "30" else "00")


def post_part(day, slot, rows, names, est=(), session=requests, more=None):
    """다시보기 조각 하나 올리기(같은 이름이면 덮어씀). est: 매수·매도를 가격 움직임으로 추정한 종목, more: 그 조각의 10초 돈쏠림 줄과 일봉"""
    codes = {r[1] for r in rows}
    b = gzip.compress(json.dumps({"names": {c: names.get(c, c) for c in codes}, "est": sorted(codes & set(est)), "ev": rows, **(more or {})},
                                 ensure_ascii=False, separators=(",", ":")).encode())
    r = session.post(f"{RELAY}/v1/tick/part?d={day}&p={slot}", data=b, headers={"Authorization": f"Bearer {link_key('push')}"}, timeout=20)
    return r.ok


def plan(now_on, wanted, seen, t, cap):
    """→ (새로 볼 종목, 그만 볼 종목). now_on: 지금 보는 종목, wanted: 볼 순서대로, seen: {종목: 마지막으로 목록에 있던 시각}"""
    want = list(dict.fromkeys(wanted))[:cap]
    ws = set(want)
    add = [c for c in want if c not in now_on]
    spare = sorted(now_on - ws, key=lambda c: seen.get(c, 0))   # 목록에서 빠진 지 오래된 것부터
    old = [c for c in spare if t - seen.get(c, 0) > KEEP_SEC]
    need = max(len(old), len(now_on) + len(add) - cap)
    return add, spare[:need]


def post_card(day, rows, session=requests):
    """그날 성적표(첫 돈 목록) 올리기. 같은 날이면 덮어씀"""
    r = session.post(f"{RELAY}/v1/tick/card?d={day}", data=json.dumps(rows, ensure_ascii=False, separators=(",", ":")).encode(),
                     headers={"Authorization": f"Bearer {link_key('push')}"}, timeout=20)
    return r.ok


class First:
    """첫 돈(12-25 사용자 "다 해버리자"): 10초 동안 거래대금(매수+매도) 15억을 그날 처음 넘은 종목과 그 뒤 성적.
    15억·300억·3%는 12월 시험(donsan_ticktest.py)으로 고른 값. 누적 대금의 차이가 아니라 받은 체결을 더함(연결이 끊겼다 붙은 뒤 밀린 대금을 한꺼번에 세지 않게)"""
    SPAN, WON, AMT, RATE, PEAK = 10, 15e8, 30_000, 3, 600   # 초, 원, 하루 대금(백만원), 등락률, 세기를 보는 시간(초)
    AGAIN, GAP, MARK = "120000", 1800, "+"             # 오전에 뜬 종목이 오후에 또 터지면 한 번 더(12-25 사용자 "오후에 뜨면 그냥 한번더 띄우면"). 바로 이어진 것은 30분 지나야. 둘째 줄은 rows 에 '코드+' 로
    REGULAR = "154000"                                 # 이 앞에 뜬 종목의 고가·마감은 정규장까지만

    def __init__(self):
        self.rows = {}                                 # 코드(둘째는 코드+)→["HHMMSS", 그때 등락률, 10초 대금(억), 하루 대금(억), 최고 등락률, 최고 시각, 마지막 등락률, 뜬 뒤 10분 안에 가장 셌던 10초 대금(억)]
        self.box = {}                                  # 코드→[deque[(초, 원)], 합계]

    def follow(self, code, t, rate):
        """이미 뜬 종목이면 고가·마지막 값을 고치고, 마지막으로 뜬 줄을 돌려줌"""
        last = None
        for key in (code, code + self.MARK):
            x = self.rows.get(key)
            if not x:
                break
            last = x
            if t < self.REGULAR or x[0] >= self.REGULAR:
                x[6] = rate
                if rate > x[4]:
                    x[4], x[5] = rate, t
        return last

    def trade(self, code, t, won, rate, cum):
        """체결 하나(cum: 하루 대금 백만원) → 방금 떴으면 True"""
        x, key = self.follow(code, t, rate), code
        sec = int(t[:2]) * 3600 + int(t[2:4]) * 60 + int(t[4:])
        if x and (ago := sec - (int(x[0][:2]) * 3600 + int(x[0][2:4]) * 60 + int(x[0][4:]))) > self.PEAK:
            if not (x[0] < self.AGAIN <= t and ago >= self.GAP):
                self.box.pop(code, None)
                return False
            x, key = None, code + self.MARK
        b = self.box.setdefault(code, [collections.deque(), 0])
        if b[0] and b[0][-1][0] == sec:
            b[0][-1][1] += won
        else:
            b[0].append([sec, won])
        b[1] += won
        while b[0] and b[0][0][0] <= sec - self.SPAN:
            b[1] -= b[0].popleft()[1]
        if x:                                          # 넘은 순간은 늘 15억 언저리라, 얼마나 세게 몰렸는지는 그 뒤 10분에서 봄
            x[7] = max(x[7], round(b[1] / 1e8, 1))
            return False
        if b[1] < self.WON or cum < self.AMT or rate < self.RATE:
            return False
        won = round(b[1] / 1e8, 1)
        self.rows[key] = [t, rate, won, round(cum / 100), rate, t, rate, won]
        return True

    def card(self, names):
        """[[코드, 이름, …rows]] 뜬 순서대로"""
        return sorted(([c, names.get(c, c), *v] for c, v in ((k.rstrip(self.MARK), v) for k, v in self.rows.items())), key=lambda r: r[2])


class Bursts:
    """10초 돈쏠림 줄(12-25 사용자): 10초에 15억을 넘을 때마다 한 줄. 이미 떴던 종목도 또 터지면 다시 맨 위로 올라오게(First 는 성적표용이라 처음 것만).
    줄마다 그 10초 동안 등락률이 몇 %p 움직였나를 같이 남김: 같은 16억이라도 +1.6 이면 산 돈이 세고 -2.0 이면 판 돈이 셈"""
    REST, SHOW, LEFT = 60, 600, 8                      # 초. 15억 밑으로 이만큼 식었다 다시 넘어야 새 줄, 화면에 두는 시간. 조용할 때도 마지막 몇 종목은 남김

    def __init__(self):
        self.log = []                                  # [코드, "HHMMSS", 등락률, 가장 셌던 10초(억), 하루 대금(억), 그 10초 움직임 %p, 마지막으로 15억 위였던 초, 그때 오늘 봉 [시가, 고가, 저가, 현재가]]
        self.last, self.box = {}, {}                   # 코드→그 종목의 마지막 줄 / 코드→[deque[[초, 원, 등락률]], 합계, 10초 창 바로 앞의 등락률]

    def trade(self, code, t, won, rate, cum, bar):
        sec = secs(t)
        b = self.box.setdefault(code, [collections.deque(), 0, None])
        if b[0] and b[0][-1][0] == sec:
            b[0][-1][1] += won
            b[0][-1][2] = rate
        else:
            if b[0] and sec - b[0][-1][0] > self.REST: # 한참 만의 체결(연결이 끊겼던 때 포함)은 앞 값과 견주지 않음
                b[0].clear()
                b[1], b[2] = 0, None
            b[0].append([sec, won, rate])
            if b[2] is None:
                b[2] = rate
        b[1] += won
        while b[0][0][0] <= sec - First.SPAN:
            _, w, b[2] = b[0].popleft()
            b[1] -= w
        if b[1] < First.WON or cum < First.AMT or rate < First.RATE:
            return False
        eok, x = round(b[1] / 1e8, 1), self.last.get(code)
        fresh = not x or sec - x[6] > self.REST
        if fresh:
            x = self.last[code] = [code, t, rate, 0, 0, 0, sec, bar, x[8] + 1 if x else 1]   # 맨 끝 = 오늘 몇 번째 터진 것인지
            self.log.append(x)
        x[6] = sec
        if eok > x[3]:
            x[2], x[3], x[4], x[5], x[7] = rate, eok, round(cum / 100), round(rate - b[2], 2), bar
        return fresh

    def show(self, sec):
        """지금 화면에 둘 줄(종목마다 마지막 것), 뜬 순서대로"""
        L = sorted(self.last.values(), key=lambda x: x[1])
        return [x for i, x in enumerate(L) if sec - secs(x[1]) < self.SHOW or i >= len(L) - self.LEFT]


def daily(rows, day):
    """키움 일봉(최신부터) → {"b": 오늘 앞의 최근 봉 [[시, 고, 저, 종]…], "hi": 1년 고점, "rev": 최근 한 달 안에 역배열(5<20<60일선)이었나}. 20일이 안 되면 None"""
    a = [[abs(int(num(r.get(k)))) for k in ("open_pric", "high_pric", "low_pric", "cur_prc")] for r in rows if str(r.get("dt")) < day.replace("-", "")][:320]
    a = [x for x in a if all(x)]
    if len(a) < 20:
        return None
    close = [x[3] for x in a]

    def ma(i, n):
        return sum(close[i:i + n]) / n
    rev = any(ma(i, 5) < ma(i, 20) < ma(i, 60) for i in range(20) if i + 60 <= len(close))
    return {"b": a[:BARS][::-1], "hi": max(x[1] for x in a[:250]), "rev": rev}


def energy(d, price):
    """일봉 자리(12-25 사용자): 1 = 과열에너지(1년 고점 5% 안이거나 넘음), 2 = 반등에너지(얼마 전까지 역배열이었다가 최근 20일 고점을 넘어서는 중, 1년 고점은 20% 넘게 남음), 0 = 어느 쪽도 아님"""
    return 1 if price >= d["hi"] * .95 else 2 if d["rev"] and max(x[1] for x in d["b"][-20:]) < price <= d["hi"] * .8 else 0


class Book:
    """체결을 받아 큰 것만 남기고 세는 곳(키움과 무관)"""

    def __init__(self, day):
        self.day, self.seq = day, 0
        self.ev = collections.deque(maxlen=EV_MAX)   # [번호(받은 시각 ms), "HHMMSS", 코드, 그 1초의 마지막 가격, 주(-는 매도), 만원, 동시호가, 등락률, 누적 대금(억)]
        self.names, self.base = {}, {}             # 코드→이름, 코드→평소 하루 대금(백만원)
        self.now = {}                              # 코드→[가격, 등락률, 누적 대금(백만원)]
        self.hist = {}                             # 코드→deque[(분, 그 분 처음의 누적 대금)]
        self.tally = {}                            # 코드→{칸: [매수 횟수, 매도 횟수, 매수 만원, 매도 만원]}
        self.opened = set()                        # 9시 뒤 체결이 있었던 종목
        self.first, self.bursts = First(), Bursts()
        self.daily, self.bar = {}, {}              # 코드→daily() 또는 None(새로 상장), 코드→오늘 [시가, 고가, 저가, 현재가]
        self.sec, self.acc = "", {}                # 지금 모으는 1초, (코드, 매도인가)→[주, 원]

    def trade(self, code, v, now_ms):
        """0B 값 하나 → 이 체결로 1초가 넘어가 확정된 줄들(없으면 빈 목록)"""
        t, price = str(v.get("20") or "").strip(), abs(num(v.get("10")))
        qty = num(v.get("15"))
        if len(t) != 6 or not t.isdigit() or not price or not qty:
            return []
        out = []
        if t > self.sec:
            out = self.flush(now_ms)
            self.sec = t
        cum = abs(num(v.get("14")))
        self.now[code] = [int(price), round(num(v.get("12")), 2), cum]
        p, (o, hi, lo) = int(price), (int(abs(num(v.get(k)))) for k in ("16", "17", "18"))
        self.bar[code] = [o or p, max(hi, p), min(lo or p, p), p]
        m = int(t[:2]) * 60 + int(t[2:4])
        h = self.hist.setdefault(code, collections.deque(maxlen=7))
        if not h or h[-1][0] != m:
            h.append((m, cum))
        # 동시호가(시가·종가)는 한 번에 몰아 체결돼 늘 크게 찍힘 → 합치지 않고 표시만, 돈 합계엔 안 넣음
        auction = is_open(t, code in self.opened)
        if t >= "090000":
            self.opened.add(code)
        if auction:
            self.first.follow(code, t, self.now[code][1])
            e = self.make(code, t, qty, price * abs(qty), 1, now_ms)
            return out + [e] if e else out
        self.first.trade(code, t, price * abs(qty), self.now[code][1], cum)
        self.bursts.trade(code, t, price * abs(qty), self.now[code][1], cum, self.bar[code])
        a = self.acc.setdefault((code, qty < 0), [0, 0])
        a[0] += qty
        a[1] += price * abs(qty)
        return out

    def flush(self, now_ms):
        """모으던 1초를 닫음 → 기록한 줄들"""
        acc, self.acc = self.acc, {}
        return [e for (code, _), (qty, won) in acc.items() if (e := self.make(code, self.sec, qty, won, 0, now_ms))]

    def make(self, code, t, qty, won, auction, now_ms):
        if won < WON_STEPS[0] * 1e4:
            return None
        price, rate, cum = self.now[code]
        e = [max(self.seq + 1, now_ms), t, code, price, int(qty), round(won / 1e4), auction, rate, round(cum / 100)]
        self.add(e)
        return e

    def add(self, e):
        self.seq = max(self.seq, e[0])
        self.ev.append(e)
        if e[6]:
            return
        c = self.tally.setdefault(e[2], {}).setdefault(str(step(WON_STEPS, e[5])), [0, 0, 0, 0])
        side = 0 if e[4] > 0 else 1
        c[side] += 1
        c[side + 2] += e[5]

    def mult(self, code, minute):
        """최근 5분 대금 ÷ 평소 이 시간대 5분 대금. 모르면 None"""
        base, h, cur = self.base.get(code), self.hist.get(code), self.now.get(code)
        if not base or not h or not cur:
            return None
        old = [x for x in h if x[0] >= minute - 5]
        if not old or minute - old[0][0] < 2:   # 막 보기 시작한 종목은 아직 모름
            return 0.0 if not old else None
        span = minute - old[0][0]
        usual = base * (curve(minute) - curve(minute - span))
        return round((cur[2] - old[0][1]) / usual, 1) if usual > 0 else None

    def grid(self, now_ms, amt=50_000, rate=5):
        """기준값 고르기용(12-24 사용자 "압축해봐 적절한 값"): 최근 5분, 하루 대금 500억·5% 이상 종목의 매수가 1초 금액 칸마다 [몇 건, 몇 종목]"""
        ev = [e for e in self.ev if e[0] > now_ms - 300_000 and not e[6] and e[4] > 0
              and self.now.get(e[2], [0, 0, 0])[2] >= amt and self.now[e[2]][1] >= rate]
        return [[len(x), len({e[2] for e in x})] for x in ([e for e in ev if e[5] >= w] for w in WON_STEPS)]

    def hot(self, rows, live=False):
        """10초 돈쏠림 줄 → [[코드, 이름, 시각, 등락률, 억, 하루 억, 움직임 %p, 일봉 자리, 오늘 봉]], live 면 자리와 오늘 봉은 지금 값으로. 일봉을 아직 못 받았거나 새로 상장했으면 자리는 -1"""
        out = []
        for c, t, rate, won, amt, move, _, bar, nth in rows:
            bar, d = (self.bar.get(c) or bar) if live else bar, self.daily.get(c)
            out.append([c, self.names.get(c, c), t, rate, won, amt, move, energy(d, bar[3]) if d else -1, bar, nth])
        return out

    def candles(self, codes):
        return {c: [self.daily[c]["hi"], self.daily[c]["b"]] for c in codes if self.daily.get(c)}

    def stocks(self, codes, minute):
        return {c: [self.names.get(c, c), *self.now.get(c, [0, 0, 0])[:2], round(self.now.get(c, [0, 0, 0])[2] / 100), self.mult(c, minute)] for c in codes}


class Tick:
    def __init__(self):
        self.lock = threading.Lock()
        self.k = kiwoom()
        self.day = dt.datetime.now(KST).strftime("%Y-%m-%d")
        self.book = Book(self.day)
        self.path = os.path.join(WD, f"{self.day}.jsonl")
        self.on, self.group, self.seen = set(), {}, {}
        self.wanted, self.cap = [], CAP
        self.code_of, self.skip = {}, set()
        self.pend = collections.deque()             # 키움에 보낸 등록·해지(답을 순서대로 기다림)
        self.sent_at = 0
        self.ws, self.stop = None, False
        self.wake, self.marks = threading.Event(), 0   # 새 줄이 생기면 보내는 쪽을 바로 깨움(12-28 지연 측정: 1초마다만 보내 평균 0.5초를 기다렸음)
        self.info = {"ws": "연결 전", "login": 0, "ticks": 0, "reject": "", "push": "", "fields": [], "last_tick": ""}
        self.unsaved, self.grids = [], []
        self.card_path, self.carded = os.path.join(WD, f"{self.day}-first.json"), 0
        self.hot_path = os.path.join(WD, f"{self.day}-hot.json")
        self.parts, self.part_at = {}, 0            # 다시보기 조각 {"0930": [줄에서 번호를 뺀 것, …]}
        self.load_today()

    # ── 하루 기록 ──
    def load_today(self):
        """오늘 도중에 다시 켜졌으면 이어서 셈"""
        try:
            for ln in open(self.path, encoding="utf-8"):
                try:
                    e = json.loads(ln)
                    if len(e) == 9:                 # 12-24 첫날 앞쪽 줄은 등락률이 없어 못 씀
                        self.book.add(e)
                        self.keep_part(e)
                except ValueError:
                    continue                        # 쓰다 끊긴 줄
        except OSError:
            pass
        try:
            self.book.first.rows = json.load(open(self.card_path, encoding="utf-8"))
        except (OSError, ValueError):
            pass
        try:
            b = self.book.bursts
            b.log = [x for x in json.load(open(self.hot_path, encoding="utf-8")) if len(x) == 9]
            b.last = {x[0]: x for x in b.log}
        except (OSError, ValueError):
            pass

    def send_card(self, session):
        """성적표를 서버에 적어 두고(다시 켜져도 같은 종목이 또 첫 돈으로 안 뜨게) 중계에 올림"""
        with self.lock:
            rows, card, hot = json.dumps(self.book.first.rows), self.book.first.card(self.book.names), json.dumps(self.book.bursts.log)
        for path, text in ((self.card_path, rows), (self.hot_path, hot)):
            with open(path + ".tmp", "w", encoding="utf-8") as f:
                f.write(text)
            os.replace(path + ".tmp", path)
        if not card:
            return
        try:
            ok = post_card(self.day, card, session)
        except requests.RequestException:
            ok = False
        self.info["card"] = f"{len(card)}종목 {'올림' if ok else '실패'}"

    def keep_part(self, e):
        self.parts.setdefault(slot_of(e[1]), []).append(e[1:])

    def keep(self, rows):
        for e in rows:
            self.unsaved.append(e)
            self.keep_part(e)

    def send_parts(self, session, end):
        """다시보기 조각 올리기. 끝난 조각은 올린 뒤 메모리에서 비움"""
        now = (dt.datetime.now(KST) - dt.timedelta(minutes=2)).strftime("%H%M%S")
        with self.lock:
            todo = {s: list(rows) for s, rows in self.parts.items()}
            hot = {s: self.book.hot([x for x in self.book.bursts.log if slot_of(x[1]) == s]) for s in todo}
            more = {s: {"hot": r, "days": self.book.candles({x[0] for x in r})} for s, r in hot.items()}
        for s, rows in sorted(todo.items()):
            try:
                ok = post_part(self.day, s, rows, self.book.names, session=session, more=more[s])
            except requests.RequestException:
                ok = False
            self.info["part"] = f"{s} {'올림' if ok else '실패'}"
            if ok and (end or s < slot_of(now)):
                with self.lock:
                    self.parts.pop(s, None)

    def save(self):
        with self.lock:
            rows, self.unsaved = self.unsaved, []
        if rows:
            with open(self.path, "a", encoding="utf-8") as f:
                f.writelines(json.dumps(r, separators=(",", ":")) + "\n" for r in rows)

    # ── 볼 종목 ──
    def listing(self):
        """종목 이름·코드와 뺄 종목(ETF·ETN·스팩·우선주·리츠·관리종목·정리매매·거래정지·투자주의환기). 하루 한 번 받아 둠"""
        p = os.path.join(WD, "listing.json")
        try:
            j = json.load(open(p, encoding="utf-8"))
        except (OSError, ValueError):
            j = {}
        if j.get("date") != self.day:
            names, skip = {}, []
            for mkt in ("0", "10"):
                cont, key = "N", ""
                for _ in range(60):
                    d, cont, key = self.k.post("/api/dostk/stkinfo", "ka10099", {"mrkt_tp": mkt}, cont, key)
                    for it in C.first_list(d):
                        code, name = stk_code(it.get("code")), str(it.get("name") or "").strip()
                        if not code or not name:
                            continue
                        names[code] = name
                        if NOT_STOCK.search(name) or BAD_STATE.search(str(it.get("state") or "")) or str(it.get("orderWarning")) == "2":
                            skip.append(code)
                    time.sleep(0.8)
                    if cont != "Y":
                        break
            if len(names) < 1000:
                raise RuntimeError(f"종목 목록이 {len(names)}개뿐")
            j = {"date": self.day, "names": names, "skip": skip}
            with open(p, "w", encoding="utf-8") as f:
                json.dump(j, f, ensure_ascii=False)
            log(f"종목 목록 {len(names)}개, 뺄 종목 {len(skip)}개")
        with self.lock:
            self.book.names.update(j["names"])
            self.code_of = {n: c for c, n in j["names"].items()}
            self.skip = set(j["skip"])

    def ok(self, code, name=""):
        return bool(code) and code not in self.skip and not NOT_STOCK.search(name or self.book.names.get(code, ""))

    def snap(self):
        """intraday 작업이 매분 받아 둔 마지막 순위(호출 0번)"""
        for tag in ("", "pre-"):
            try:
                s = json.load(open(os.path.join(DIR, f"{tag}{self.day}.json"), encoding="utf-8"))["snaps"]
                if s:
                    return s[-1]
            except (OSError, ValueError, KeyError):
                continue
        return {}

    def spikes(self, sort):
        """거래량 급증 상위(1분 전 대비). sort: 1 급증량, 2 급증률"""
        d, _, _ = self.k.post("/api/dostk/rkinfo", "ka10023", {"mrkt_tp": "000", "sort_tp": sort, "tm_tp": "1", "trde_qty_tp": "10", "tm": "1",
                                                              "stk_cnd": "20", "pric_tp": "0", "stex_tp": "3"})
        if str(d.get("return_code", "0")) != "0":
            raise RuntimeError(f"ka10023 {d.get('return_msg')}")
        return [(stk_code(pick(r, "stk_cd")), str(pick(r, "stk_nm")).strip()) for r in C.first_list(d)][:40]

    def choose(self):
        """볼 종목 순서 정하기 + 평소 대금 채우기(따로 도는 줄기). 실패해도 직전 목록으로 계속"""
        news, news_at, n, spike = [], 0, 0, {"1": [], "2": []}
        while not self.stop:
            t0 = time.time()
            try:
                if not self.code_of:
                    self.listing()
            except Exception as e:  # noqa: BLE001
                log(f"종목 목록 실패: {e}")
            sort = "21"[n % 2]
            n += 1
            try:
                spike[sort] = self.spikes(sort)
            except Exception as e:  # noqa: BLE001
                spike[sort] = []
                log(f"거래량 급증 실패: {e}")
            if t0 - news_at > 180:
                news_at = t0
                try:
                    j = load_file(f"radar-news-{self.day}.json", {})
                    rows = sorted(((v.get("pub") or "", k) for k, v in j.items() if isinstance(v, dict) and v.get("title")), reverse=True)
                    news = [(self.code_of[k], k) for _, k in rows if k in self.code_of][:40]
                except Exception as e:  # noqa: BLE001
                    log(f"기사 종목 실패: {e}")
            s = self.snap()
            rows = [(r[0], r[1]) for r in (s.get("view") or [])] + spike["2"] + spike["1"] \
                + [(r[0], r[1]) for r in (s.get("up") or [])] + [(r[0], r[1]) for r in (s.get("s") or [])] + news
            with self.lock:
                for c, name in rows:
                    self.book.names.setdefault(c, name)
                self.wanted = [c for c, name in rows if self.ok(c, name)]
            while not self.stop and time.time() - t0 < 20:
                if not self.fill_base():
                    time.sleep(1)
        log("종목 고르기 끝")

    def fill_base(self):
        """보는 종목 하나의 일봉과 평소 하루 대금(최근 20거래일 평균, KRX+NXT 통합). 할 일이 없으면 False"""
        with self.lock:
            todo = next((c for c in [*self.book.bursts.last, *self.on] if c not in self.book.base), None)   # 돈이 터진 종목의 일봉부터
        if not todo:
            return False
        val, bars = 0, None
        try:
            d, _, _ = self.k.post("/api/dostk/chart", "ka10081", {"stk_cd": f"{todo}_AL", "base_dt": self.day.replace("-", ""), "upd_stkpc_tp": "1"})
            rows = C.first_list(d)
            bars = daily(rows, self.day)
            a = [abs(num(r.get("trde_prica"))) for r in rows if str(r.get("dt")) < self.day.replace("-", "")][:20]
            val = sum(a) / len(a) if len(a) >= 5 else 0   # 새로 상장한 종목은 '평소'가 없음
        except Exception as e:  # noqa: BLE001
            log(f"{todo} 평소 대금 실패: {e}")
        with self.lock:
            self.book.base[todo], self.book.daily[todo] = val, bars
        time.sleep(0.8)
        return True

    # ── 키움 실시간 ──
    def send(self, trnm, grp, codes):
        m = {"trnm": trnm, "grp_no": grp, "data": [{"item": [f"{c}_AL" for c in codes], "type": ["0B"]}]}
        if trnm == "REG":
            m["refresh"] = "1"
        self.pend.append((trnm, codes))
        self.sent_at = time.time()
        self.ws.send(json.dumps(m))

    def sync(self):
        """등록 종목을 볼 종목 목록에 맞춤(앞에 보낸 것의 답을 다 받은 뒤에만)"""
        t = time.time()
        if self.pend:
            if t - self.sent_at > 30:
                raise ConnectionError("등록 답이 안 옴")
            return
        with self.lock:
            want = [*dict.fromkeys(c.rstrip(First.MARK) for c in self.book.first.rows), *self.wanted] if self.wanted else []   # 첫 돈으로 뜬 종목은 마감까지 봐야 성적이 맞음
            hot = {e[2] for e in self.book.ev if e[0] > (t - 300) * 1000}
        if not want:
            return
        for c in set(want[:self.cap]) | (hot & self.on):
            self.seen[c] = t
        add, drop = plan(self.on, want, self.seen, t, self.cap)
        by = collections.defaultdict(list)
        for c in drop:
            by[self.group.pop(c)].append(c)
            self.on.discard(c)
        for g, cs in by.items():
            self.send("REMOVE", g, cs)
        size = collections.Counter(self.group.values())
        by = collections.defaultdict(list)
        for c in add:
            g = next(str(i) for i in range(1, 99) if size[str(i)] < GROUP)
            size[g] += 1
            self.group[c] = g
            by[g].append(c)
        with self.lock:
            self.on |= set(add)
        for g, cs in by.items():
            self.send("REG", g, cs)

    def message(self, raw):
        d = json.loads(raw)
        kind = d.get("trnm")
        if kind == "PING":
            self.ws.send(raw)
        elif kind == "REAL":
            ms = int(time.time() * 1000)
            for x in d.get("data") or []:
                if x.get("type") != "0B":
                    continue
                v = x.get("values") or {}
                with self.lock:
                    rows = self.book.trade(stk_code(x.get("item")), v, ms)
                    self.keep(rows)
                    marks = len(self.book.first.rows) + len(self.book.bursts.log)
                if rows or marks != self.marks:
                    self.marks = marks
                    self.wake.set()
                self.info["ticks"] += 1
                self.info["last_tick"] = str(v.get("20") or "")
                if not self.info["fields"]:
                    self.info["fields"] = sorted(v)
        elif kind in ("REG", "REMOVE"):
            sent, codes = self.pend.popleft() if self.pend else (kind, [])
            if str(d.get("return_code", "0")) != "0" and sent == "REG":
                for c in codes:
                    self.group.pop(c, None)
                with self.lock:
                    self.on -= set(codes)
                self.info["reject"] = f"{len(self.on)}개 등록 뒤 {len(codes)}개 거절: {str(d.get('return_msg'))[:80]}"
                self.cap = max(20, min(self.cap - 10, max(len(self.on), self.cap // 2)))
                log(f"{self.info['reject']} → {self.cap}개까지만")

    def login(self, bad_token):
        import websocket
        self.k.token, self.k.exp = None, 0
        if not bad_token:
            self.k._kw_last = None                  # 다른 작업이 새로 받아 둔 토큰을 그대로 씀(멀쩡한 토큰을 버리지 않게)
        tok = self.k.get_token()
        self.ws = websocket.create_connection(WS_URL, timeout=10)
        self.ws.send(json.dumps({"trnm": "LOGIN", "token": tok}))
        d = json.loads(self.ws.recv())
        if d.get("trnm") != "LOGIN" or str(d.get("return_code", "0")) != "0":
            raise PermissionError(f"로그인 거절: {str(d.get('return_msg'))[:100]}")
        self.ws.settimeout(1)
        self.pend.clear()
        self.group = {}
        with self.lock:
            self.on = set()
        self.info["ws"], self.info["login"] = "연결됨", self.info["login"] + 1
        log("키움 실시간 연결")

    def feed(self, over):
        """끊기면 다시 붙음. 바로바로 끊기면(다른 곳에서 같은 키로 접속 등) 점점 천천히(최대 5분)"""
        import websocket
        wait, bad = 3, False
        while not over():
            began = time.time()
            try:
                self.login(bad)
                bad, last, sync_at = False, time.time(), 0
                while not over():
                    if time.time() - sync_at > 5:
                        sync_at = time.time()
                        self.sync()
                    try:
                        raw = self.ws.recv()
                    except websocket.WebSocketTimeoutException:
                        if time.time() - last > 180:   # 체결도 PING 도 3분째 없음
                            raise ConnectionError("3분 동안 아무것도 안 옴") from None
                        continue
                    if not raw:
                        raise ConnectionError("키움이 연결을 닫음")
                    last = time.time()
                    self.message(raw)
            except PermissionError as e:
                bad = "8005" in str(e)              # 토큰 무효일 때만 새로 받음(그 밖의 거절에 새로 받으면 다른 시세 수집의 토큰이 죽음)
                self.info["ws"] = str(e)
            except Exception as e:  # noqa: BLE001
                self.info["ws"] = f"끊김: {type(e).__name__} {str(e)[:80]}"
            finally:
                try:
                    self.ws and self.ws.close()
                except Exception:  # noqa: BLE001
                    pass
            if over():
                return
            wait = 3 if time.time() - began > 120 else min(300, wait * 2)
            log(f"{self.info['ws']} → {wait}초 뒤 다시")
            until = time.time() + wait
            while time.time() < until and not over():
                time.sleep(1)

    # ── 보내기 ──
    def body(self, since, end=False, day=False):
        now = dt.datetime.now(KST)
        minute = now.hour * 60 + now.minute
        with self.lock:
            ev = [e for e in self.book.ev if e[0] > since][-3000:]
            recent = {e[2] for e in self.book.ev if e[0] > (time.time() - 660) * 1000}
            b = {"day": self.day, "now": int(time.time() * 1000), "end": end, "ev": ev,
                 "st": self.book.stocks(recent, minute), "first": self.book.first.card(self.book.names),
                 "hot": self.book.hot(show := self.book.bursts.show(now.hour * 3600 + now.minute * 60 + now.second), True), "days": self.book.candles([x[0] for x in show]),
                 "info": {"ws": self.info["ws"], "on": len(self.on), "cap": self.cap}}
            if day:
                b["tally"] = {c: [*self.book.stocks([c], minute)[c][:4], v] for c, v in self.book.tally.items()}
        return b

    def push(self):
        s, key, last, firsts, hots, sent_at, day_at, stat_at = requests.Session(), link_key("push"), 0, 0, 0, 0, 0, 0
        while True:
            end, t = self.stop, time.time()
            with self.lock:
                if end or self.book.sec < (dt.datetime.now(KST) - dt.timedelta(seconds=3)).strftime("%H%M%S"):
                    self.keep(self.book.flush(int(t * 1000)))   # 체결이 뜸해 다음 1초가 안 오면 여기서 닫음
                n, h = len(self.book.first.rows), len(self.book.bursts.log)
                fresh, any_yet = self.book.seq > last or n > firsts or h > hots, bool(self.book.now or self.book.ev)
            if any_yet and (fresh or end or t - sent_at > 10):   # 쉬는 날엔 안 보냄(직전 거래일 화면이 남게)
                day = end or t - day_at > 20
                try:
                    r = s.post(f"{RELAY}/v1/tick/push", json=self.body(last, end, day), headers={"Authorization": f"Bearer {key}"}, timeout=10)
                    self.info["push"] = str(r.status_code)
                    if r.ok:
                        last, firsts, hots, sent_at = r.json()["seq"], n, h, t   # 중계가 마지막으로 가진 번호 → 다음엔 그 뒤부터(중계가 새로 떠도 저절로 메워짐)
                        day_at = t if day else day_at
                    else:
                        time.sleep(10)
                except (requests.RequestException, ValueError, KeyError) as e:
                    self.info["push"] = type(e).__name__
                    time.sleep(5)
            self.save()
            if end or n != self.carded or t - self.part_at > 120:
                self.carded = n
                self.send_card(s)
            if end or t - self.part_at > 120:
                self.part_at = t
                self.send_parts(s, end)
            if end or t - stat_at > 600 or (stat_at and self.info["login"] and not self.info.get("told") and self.info["ticks"]):
                stat_at = t
                self.info["told"] = bool(self.info["ticks"])
                self.status()
            if end:
                return
            if self.wake.wait(1):      # 새 줄이 없으면 예전처럼 1초마다 한 바퀴
                time.sleep(0.05)       # 같은 묶음으로 온 체결을 한 번에 보내게 잠깐 모음
            self.wake.clear()

    def status(self):
        """수집이 도는지 확인용(시세·종목 없음)"""
        try:
            with self.lock:
                self.grids.append([dt.datetime.now(KST).strftime("%H:%M"), *self.book.grid(int(time.time() * 1000))])
                j = {"made": dt.datetime.now(KST).strftime("%Y-%m-%dT%H:%M:%S"), **self.info, "on": len(self.on), "cap": self.cap,
                     "events": sum(c[0] + c[1] for v in self.book.tally.values() for c in v.values()), "base": sum(v > 0 for v in self.book.base.values()),
                     "daily": sum(bool(v) for v in self.book.daily.values()), "hot": len(self.book.bursts.log), "energy": collections.Counter(str(x[7]) for x in self.book.hot(self.book.bursts.log)), "won_steps": WON_STEPS, "grid": self.grids}
            upload(read_token(), "intraday/tick-status.json", json.dumps(j, ensure_ascii=False), "순간체결 수집 상태")
        except Exception as e:  # noqa: BLE001
            log(f"상태 올리기 실패: {e}")

    def run(self):
        me = os.path.abspath(__file__)
        born = os.path.getmtime(me)

        def over():
            now = dt.datetime.now(KST)
            return now.time() >= CLOSE or now.strftime("%Y-%m-%d") != self.day or os.path.exists("/opt/donsan/PAUSED") or os.path.getmtime(me) != born

        ts = [threading.Thread(target=f, daemon=True) for f in (self.choose, self.push)]
        for t in ts:
            t.start()
        self.feed(over)
        self.stop = True
        for t in ts:
            t.join(60)
        if dt.datetime.now(KST).time() >= CLOSE and os.path.exists(self.path):
            with open(self.path, "rb") as f:
                upload(read_token(), f"tick/{self.day}.jsonl.gz", gzip.compress(f.read()), f"순간체결 {self.day}")
            if self.book.first.rows:
                upload(read_token(), f"tick/{self.day}-card.json", json.dumps(self.book.first.card(self.book.names), ensure_ascii=False), f"첫 돈 성적표 {self.day}")
        log("끝")


def send_link():
    """여는 링크를 사장님 텔레그램 DM 으로 한 번만(열쇠가 바뀌면 다시)"""
    mark, key = os.path.join(WD, "link_sent"), link_key("view")
    tag = hashlib.sha256(key.encode()).hexdigest()[:12]
    try:
        if open(mark).read() == tag:
            return
    except OSError:
        pass
    bot, chat = read_key("TELEGRAM_BOT_TOKEN"), read_key("WATCH_CHAT_ID")
    if not bot or not chat:
        log("텔레그램 설정이 없어 링크를 못 보냄")
        return
    try:
        r = requests.post(f"https://api.telegram.org/bot{bot}/sendMessage", timeout=15, json={
            "chat_id": chat, "disable_web_page_preview": True,
            "text": f"순간체결 화면 링크예요. 이 링크로 한 번 열면 그 기기에서는 계속 열려요.\n혼자만 보는 화면이라 링크는 다른 사람에게 주지 마세요.\n\n{PAGE}#k={key}"})
        ok = r.ok
    except requests.RequestException:
        ok = False                                  # 오류 글에 봇 토큰 주소가 섞여 있어 적지 않음
    if ok:
        with open(mark, "w") as f:
            f.write(tag)
    log("링크 보냄" if ok else "링크 보내기 실패")


def main():
    if not read_key("DATA_TOKEN"):
        log("DATA_TOKEN 없음 → 안 돎")
        return
    os.makedirs(WD, exist_ok=True)
    send_link()
    now = dt.datetime.now(KST)
    if now.weekday() >= 5 or not (OPEN <= now.time() < CLOSE):
        return
    Tick().run()


if __name__ == "__main__":
    try:
        main()
    except SystemExit as e:
        log(f"중단: {e}")
    except Exception as e:  # noqa: BLE001
        log(f"실패: {type(e).__name__} {e}")
