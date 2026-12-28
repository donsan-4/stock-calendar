"""donsan_tick.py 의 고르고 세는 규칙 시험(tests/tick.test.mjs 가 부름). 키움·pandas 없이 돌게 다른 모듈은 빈 것으로 바꿔 끼움"""
import os, sys, types

SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "server", "kiwoom", "src")
sys.path.insert(0, SRC)
num = lambda v: float(str(v or "0").replace(",", "") or 0)
stubs = {"requests": {}, "collector": {"OUT": "/tmp"}, "donsan_tickcnt": {"load_file": None},
         "donsan_intraday": dict(kiwoom=None, upload=None, num=num, stk_code=lambda v: str(v).split("_")[0], pick=None, DIR="/tmp"),
         "donsan_movers": dict(read_token=None, read_key=lambda n: "secret", BAD="ETN|ETF|KODEX|스팩")}
for name, attrs in stubs.items():
    m = types.ModuleType(name)
    m.__dict__.update(attrs)
    sys.modules[name] = m
import donsan_tick as T  # noqa: E402

if sys.argv[1:] == ["info"]:
    import json
    print(json.dumps({"won": T.WON_STEPS, "push": T.link_key("push"), "view": T.link_key("view")}))
    sys.exit()

row = lambda t, price, qty, cum=0: {"20": t, "10": str(price), "15": str(qty), "12": "+1.5", "14": str(cum)}
b = T.Book("2026-12-28")
ms = 1000
# 같은 1초, 같은 쪽 체결은 합쳐서 1억이 넘을 때만. 1초가 넘어가야 확정
assert b.trade("A", row("100000", "-10000", "+4000"), ms) == []
assert b.trade("A", row("100000", "-10010", "+6000"), ms) == []
assert b.trade("A", row("100000", "10010", "-9000"), ms) == [], "반대쪽은 따로(9천만원이라 안 남음)"
assert b.trade("B", row("100000", "1000", "+100000"), ms) == []
assert b.trade("A", row("", "1000", "-10000"), ms) == [] and b.trade("A", row("100000", "1000", ""), ms) == []
got = b.trade("C", row("100001", "1000", "+1", 90_000), ms)
assert [e[1:] for e in got] == [["100000", "A", 10010, 10000, 10006, 0, 1.5, 0], ["100000", "B", 1000, 100000, 10000, 0, 1.5, 0]]
assert [e[0] for e in b.ev] == [1000, 1001], "같은 순간에 와도 번호는 늘 커짐"
b.trade("A", row("100001", "10000", "-30000"), ms)
assert [e[4:6] for e in b.flush(ms)] == [[-30000, 30000]] and b.flush(ms) == []
assert b.tally["A"] == {"1": [1, 0, 10006, 0], "2": [0, 1, 0, 30000]}
# 동시호가는 표시만, 돈 합계에는 안 넣음. 첫 체결만 시가로 봄
b = T.Book("2026-12-28")
assert b.trade("B", row("090005", "10000", "+90000"), ms)[0][6] == 1
assert b.trade("B", row("090006", "10000", "+90000"), ms) == [] and b.flush(ms)[0][6] == 0
assert b.trade("B", row("153010", "10000", "+90000"), ms)[0][6] == 1
assert b.tally["B"] == {"3": [1, 0, 90000, 0]}
# 평소의 몇 배: 하루 1,000억 종목이 10:00~10:05 에 평소의 두 배
b.base["C"] = 100_000
usual = 100_000 * (T.curve(605) - T.curve(600))
b.trade("C", row("100001", "1000", "+1", 40_000), ms)
b.trade("C", row("100459", "1000", "+1", 40_000 + usual * 2), ms)
assert b.mult("C", 605) == 2.0
assert b.mult("C", 615) == 0.0 and b.mult("A", 605) is None
b.base["D"] = 100_000
b.trade("D", row("100401", "1000", "+1", 40_000), ms)
assert b.mult("D", 605) is None, "막 보기 시작한 종목은 모름"
assert T.curve(470) == 0 and T.curve(1300) == 1 and T.curve(540) == .089

g = T.Book("2026-12-28")
for c, cum, rate in (("E", 60_000, "+6"), ("F", 60_000, "+4"), ("G", 40_000, "+9")):   # E만 500억·5% 넘음
    for q in ("+10000", "-10000"):
        g.trade(c, {**row("100000", "20000", q, cum), "12": rate}, ms)
g.flush(ms)
assert g.grid(ms) == [[1, 1], [0, 0], [0, 0], [0, 0], [0, 0]]
# 첫 돈: 10초 동안 15억(매수+매도)을 그날 처음 넘을 때 한 번. 하루 300억, 3% 넘은 종목만
def fb():
    return T.Book("2026-12-28")
def go(b, t, eok, rate=6, cum=40_000, code="A"):
    b.trade(code, {"20": t, "10": "10000", "15": str(round(eok * 1e4)), "12": str(rate), "14": str(cum)}, ms)
    return len(b.first.rows)
b = fb()
assert [go(b, "091000", 8), go(b, "091009", -6), go(b, "091010", 8)] == [0, 0, 0], "10초가 지난 돈은 뺌"
assert go(b, "091012", 1.5, 18.4) == 1 and b.first.rows["A"] == ["091012", 18.4, 15.5, 400, 18.4, "091012", 18.4, 15.5]
go(b, "091015", 20, 18.4); go(b, "091500", 3, 18.4)
assert b.first.rows["A"][7] == 35.5, "뜬 뒤 10분 안에 가장 셌던 10초"
go(b, "093000", 50, 25); go(b, "153010", 50, 20); go(b, "160000", 5, 29)
assert b.first.card({"A": "가"}) == [["A", "가", "091012", 18.4, 15.5, 400, 25, "093000", 20, 35.5]], "한 번만, 고가와 마감은 정규장까지(종가 동시호가 포함)"
assert go(b, "160500", 16, 5, code="B") == 2 and go(b, "161000", 1, 9, code="B") == 2 and b.first.rows["B"][4:7] == [9, "161000", 9]
assert go(fb(), "090005", 90) == 0 and go(fb(), "153005", 90) == 0, "동시호가 아님"
assert go(fb(), "100000", 90, 2.9) == 0 and go(fb(), "100000", 90, 6, 29_000) == 0
b = fb(); go(b, "100000", 1, 6, 40_000)
assert go(b, "101000", 1, 6, 90_000) == 0, "연결이 끊긴 사이 밀린 대금은 안 셈"
b = fb()
assert [go(b, "093000", 16), go(b, "113100", 90), go(b, "115959", 90), go(b, "120000", 16, 12), go(b, "120005", 30, 14), go(b, "143000", 90, 20)] == [1, 1, 1, 2, 2, 2], "오후에 또 터지면 딱 한 번 더"
assert [r[:4] + [r[6], r[9]] for r in b.first.card({"A": "가"})] == [["A", "가", "093000", 6, 20, 16], ["A", "가", "120000", 12, 20, 46]]
b = fb(); go(b, "114500", 16)
assert go(b, "120500", 90) == 1 and go(b, "121500", 90) == 2, "뜬 지 30분은 지나야"
b = fb(); go(b, "120100", 16)
assert go(b, "143000", 90) == 1, "오후에 처음 뜬 종목은 한 번만"
# 10초 돈쏠림 줄: 넘을 때마다 한 줄(1분 식었다 다시 넘어야 새 줄), 가장 셌던 10초의 금액과 그 10초 동안 등락률이 움직인 폭
b = fb()
go(b, "095650", 1, 24.5); go(b, "095714", 9, 25.5); go(b, "095716", 7, 26.1); go(b, "095718", 3, 26.2)
assert [x[:6] for x in b.bursts.log] == [["A", "095716", 26.2, 19, 400, 1.7]], "창 앞의 마지막 등락률부터 잼"
go(b, "095750", 16, 24); assert len(b.bursts.log) == 1, "1분이 안 지나면 같은 줄"
go(b, "095900", 1, 24); go(b, "095908", 15, 22)
assert [x[1] for x in b.bursts.log] == ["095716", "095908"] and b.bursts.last["A"][5] == -2, "또 터지면 새 줄, 밀렸으면 마이너스"
go(b, "100500", 16, 8, code="B"); go(b, "100800", 16, 8, code="C", cum=29_000)
assert [x[0] for x in b.bursts.show(T.secs("100600"))] == ["A", "B"] and [x[0] for x in b.bursts.show(T.secs("143000"))] == ["A", "B"], "종목마다 마지막 줄, 조용해도 남음"
assert [x[8] for x in b.bursts.log] == [1, 2, 1], "오늘 몇 번째"
for i in range(9):
    go(b, "110000", 16, 8, code=f"N{i}")
assert len(b.bursts.show(T.secs("110100"))) == 9 and len(b.bursts.show(T.secs("120000"))) == T.Bursts.LEFT, "10분 안은 모두, 그 뒤는 마지막 몇 종목"
b = fb(); go(b, "100000", 1, 5); go(b, "110000", 16, 9)
assert b.bursts.log[0][5] == 0, "한참 만의 체결은 앞 값과 견주지 않음"
# 일봉 자리: 신고가 = 1, 역배열이다 올라옴 = 2
def bars(closes):   # 옛날 → 최근
    return [{"dt": "20261224", "open_pric": f"+{c}", "high_pric": f"-{c + 5}", "low_pric": c - 5, "cur_prc": c} for c in map(int, reversed(closes))]
up, down = T.daily(bars(range(1000, 1300)), "2026-12-28"), T.daily(bars(range(2000, 1700, -1)), "2026-12-28")
assert (up["hi"], up["rev"], len(up["b"]), up["b"][-1]) == (1304, False, T.BARS, [1299, 1304, 1294, 1299])
assert [T.energy(up, p) for p in (1400, 1240, 1238)] == [1, 1, 0]
assert down["rev"] and down["hi"] == 1955 and [T.energy(down, p) for p in (1500, 1700, 1900)] == [0, 0, 1]
low = T.daily(bars(range(3000, 1200, -6)), "2026-12-28")
assert low["rev"] and [T.energy(low, p) for p in (1300, 1320, 1330, 2300)] == [0, 0, 2, 0], "역배열이었어도 최근 20일 고점을 넘어야 반등"
assert T.daily(bars(range(1000, 1019)), "2026-12-28") is None and T.daily(bars(range(1000, 1030)), "2026-12-24") is None, "새로 상장한 종목, 오늘 봉은 뺌"
b = fb(); b.trade("A", {"20": "100000", "10": "-10000", "15": "160000", "12": "6", "14": "40000", "16": "-9900", "17": "+10100", "18": "-9800"}, ms)
assert b.hot(b.bursts.log) == [["A", "A", "100000", 6, 16, 400, 0, -1, [9900, 10100, 9800, 10000], 1]], "일봉을 아직 못 받음"
b.daily["A"] = {"b": [[1, 2, 1, 2]], "hi": 10_300, "rev": True}; b.trade("A", {"20": "100001", "10": "10200", "15": "1", "12": "8", "14": "40000"}, ms)
assert b.hot(b.bursts.log, True)[0][7:] == [1, [10200, 10200, 10200, 10200], 1] and b.candles(["A", "B"]) == {"A": [10_300, [[1, 2, 1, 2]]]}
# 볼 종목 바꾸기
add, drop = T.plan({"a", "b", "c"}, ["d", "a"], {"a": 100, "b": 50, "c": 90}, 100, 3)
assert add == ["d"] and drop == ["b"], "자리가 모자라면 빠진 지 오래된 것부터"
assert T.plan({"a", "b"}, ["a"], {"a": 1000, "b": 100}, 1000, 9) == ([], ["b"]), "10분 넘게 목록에 없으면 그만 봄"
assert T.plan({"a", "b"}, ["a"], {"a": 1000, "b": 900}, 1000, 9) == ([], [])
now = {str(i) for i in range(5)}
add, drop = T.plan(now, ["x", "y", "0"], {}, 0, 3)
assert len(now | set(add)) - len(drop) == 3 and "0" not in drop, "한도가 줄어도 맞춤"
for n, bad in (("KODEX 200", 1), ("삼성전자우", 1), ("현대차2우B", 1), ("미래스팩1호", 1), ("롯데리츠", 1), ("삼성전자", 0), ("대우건설", 0), ("연우", 1)):
    assert bool(T.NOT_STOCK.search(n)) == bool(bad), n

# 키움이 종목 수 한도로 거절하면 줄여서 계속
import json  # noqa: E402
k = T.Tick.__new__(T.Tick)
k.lock, k.book, k.info, k.cap = T.threading.Lock(), T.Book("2026-12-28"), {}, 200
k.on, k.group, k.seen, k.pend, k.sent_at = set(), {}, {}, T.collections.deque(), 0
k.wanted, sent = [f"{i:06d}" for i in range(250)], []
k.ws = types.SimpleNamespace(send=lambda m: sent.append(json.loads(m)))
k.sync()
assert [(m["grp_no"], len(m["data"][0]["item"])) for m in sent] == [("1", 100), ("2", 100)] and sent[0]["data"][0]["item"][0].endswith("_AL")
k.sync()
assert len(sent) == 2, "답을 받기 전엔 더 안 보냄"
k.message(json.dumps({"trnm": "REG", "return_code": 0}))
k.message(json.dumps({"trnm": "REG", "return_code": 1, "return_msg": "초과"}))
assert (len(k.on), k.cap, set(k.group.values())) == (100, 100, {"1"})
k.sync()
assert len(sent) == 2, "한도 안이면 다시 안 보챔"

k.book.first.rows["Z"] = ["091000"]; k.on -= {"000001"}
k.wanted, k.cap = k.wanted[:50], 200
k.sync()
assert sent[-1]["data"][0]["item"] == ["Z_AL", "000001_AL"], "첫 돈으로 뜬 종목은 목록에서 빠져도 계속 봄"
k.pend.clear()
with __import__("tempfile").TemporaryDirectory() as d:
    k.card_path, k.hot_path, k.day, k.path = f"{d}/f.json", f"{d}/h.json", "2026-12-28", f"{d}/none"
    k.book = fb(); go(k.book, "091000", 16)
    T.post_card = lambda day, rows, s: got.append((day, rows)) or True
    got = []
    k.send_card(None)
    assert got[0][1][0][:3] == ["A", "A", "091000"] and k.info["card"] == "1종목 올림"
    k.book = fb(); k.load_today()
    assert go(k.book, "093000", 90, 7) == 1 and k.book.first.rows["A"][0] == "091000", "다시 켜져도 또 안 뜸"
    assert [x[1] for x in k.book.bursts.log] == ["091000", "093000"], "10초 돈쏠림 줄도 이어짐"
k.book = fb()

# 다시보기 조각: 체결에 그때 등락률·누적 대금을 붙여 30분씩, 끝난 조각만 비움
k.unsaved, k.parts, k.info["ticks"], k.info["fields"], k.day = [], {}, 0, [], "2026-12-28"
k.wake, k.marks = T.threading.Event(), 0
k.message(json.dumps({"trnm": "REAL", "data": [{"type": "0B", "item": "A_AL", "values": {**row("093015", "10000", "+19000", 51_234), "12": "+7.25"}}]}))
assert not k.unsaved and not k.wake.is_set(), "아직 그 1초가 안 닫혀 보낼 줄이 없음"
# 다음 초 체결이 오면 앞의 1초가 닫히고, 보내는 쪽을 바로 깨움(1초를 기다리지 않게)
k2 = T.Tick.__new__(T.Tick)
k2.lock, k2.book, k2.info, k2.unsaved, k2.parts = T.threading.Lock(), T.Book("2026-12-28"), {"ticks": 0, "fields": [1]}, [], {}
k2.wake, k2.marks = T.threading.Event(), 0
for t in ("093015", "093016"):
    k2.message(json.dumps({"trnm": "REAL", "data": [{"type": "0B", "item": "A_AL", "values": {**row(t, "10000", "+19000", 51_234), "12": "+7.25"}}]}))
assert len(k2.unsaved) == 1 and k2.wake.is_set(), "닫힌 1초가 생기면 깨움"
k.keep(k.book.flush(5))
assert k.unsaved[0][1:] == ["093015", "A", 10000, 19000, 19000, 0, 7.25, 512] and k.parts == {"0930": [k.unsaved[0][1:]]}
sent = []
T.post_part = lambda day, slot, rows, names, session=None, more=None: sent.append((slot, len(rows))) or slot != "0930"
k.parts["1000"] = [k.unsaved[0][1:]]
k.send_parts(None, True)
assert sent == [("0930", 1), ("1000", 1)] and list(k.parts) == ["0930"], "못 올린 조각은 남김"
assert [T.slot_of(t) for t in ("092959", "093000", "195959")] == ["0900", "0930", "1930"]

# 12-24 되받기: 가격 움직임으로 매수·매도 추정, 실시간 기록과 견줌
cnt = sys.modules["donsan_tickcnt"]
cnt.__dict__.update(Reject=type("Reject", (Exception,), {}), Stop=type("Stop", (Exception,), {}), call=None, log=print, parse=None, quiet_time=None, days=None, KST=T.KST)
import donsan_tickback as K  # noqa: E402
tk = K.sided([("20261224100003", 9000, 9000 * 9900), ("20261224100002", 9000, 9000 * 10100), ("20261224100001", 9000, 9000 * 10100), ("20261224100000", 10, 100000)])
assert [(t[0], t[1], t[2]) for t in tk] == [("100000", 10000, 10), ("100001", 10100, 9000), ("100002", 10100, 9000), ("100003", 9900, -9000)]
assert tk[-1][3] == 100000 + 9000 * 30100
assert K.pick("A", [("100000", 10000, 6000, 6e7), ("100000", 10100, 6000, 1.2e8), ("100001", 10100, -90, 1.2e8)], 10000) == [["100000", "A", 10100, 12000, 12060, 0, 1.0, 1]]
assert K.agree(tk, [["100001", "A", 10100, 9000, 0, 0], ["100003", "A", 9900, 9000, 0, 0], ["110000", "A", 1, 1, 0, 0], ["100001", "A", 1, 1, 0, 1]]) == [3, 2, 1]
assert K.seconds(tk, 10000)[1:3] == [["100001", 1.0, 9090, 0, 1], ["100002", 1.0, 9090, 0, 2]]
# 떴을 때 샀다면: 10:00:10 에 1분 순매수 10억을 넘고 3초 뒤 +10%에 삼
sec = [["100000", 9, 60000, 0, 600], ["100010", 9.5, 50000, 5000, 600], ["100013", 10, 0, 0, 600], ["100110", 21, 0, 0, 600], ["101500", -1, 0, 0, 600]]
assert K.what_if(sec) == [["100010", 10, 10.0, 10.0, 10.0, -10.0, -10.0, 10.0, -10.0], None, None, None]
assert K.what_if([[t, r, b, v, 400] for t, r, b, v, _ in sec]) == [None] * 4
ok_row = lambda t, c, q, man, up=6, cum=600: [t, c, 1, q, man, 0, up, cum]
assert K.flood({"A": [ok_row("094100", "A", 1, 12000), ok_row("094459", "A", 1, 40000), ok_row("094200", "A", -1, 40000), ok_row("094200", "A", 1, 40000, 4)],
                "B": [ok_row("094000", "B", 1, 5000), ok_row("094600", "B", 1, 5000, 6, 400)]}) == {"0940": [[2, 1, 2], [1, 1, 1], [0, 0, 0], [0, 0, 0], [0, 0, 0]]}
assert K.per_minute({"A": [ok_row("094100", "A", 1, 60000), ok_row("094159", "A", 1, 50000), ok_row("094200", "A", 1, 9000)]}) == {"09": [[1, 1], [0, 0], [0, 0], [0, 0]]}
assert [c for c, _, _ in K.targets([{"s": [["090460", "바", 5, 300], ["A", "가", 6, 300], ["B", "나", 4, 900], ["C", "다", 250, 900], ["D", "KODEX", 9, 900], ["E", "마", 9, 400]]}])] == ["090460", "E", "A"]

f = K.card([("A", [["090001", 9, 200000, 0, 400], ["090002", 9.5, 90000, 0, 409], ["090005", 10, 40000, 30000, 416], ["100000", 12, 1, 1, 500], ["153011", 11, 1, 1, 600]])])
assert f.rows == {"A": ["090005", 10, 16.0, 416, 12, "100000", 11, 16.0]}, f.rows

# 1분에 크게 터졌을 때 샀다면
import donsan_ticktest as X  # noqa: E402
sn = [{"t": "09:30", "s": [["A", "가", 6, 400], ["B", "나", 250, 900], ["C", "다", 4, 900]]}, {"t": "10:00", "s": [["A", "가", 10, 900]]}]
assert X.targets("2026-12-24", sn) == {"A": [(34200, 6), (36000, 10)]}
x0 = 36000
assert X.base_of([(x0 - 5, 11000, 1)], [(x0, 10)]) == 10000
quiet = [(x0 - 600 + i * 10, 10500, 5e7) for i in range(60)]                    # 직전 10분 내내 10초에 0.5억
quiet[0:0] = [(30600, 10500, 400e8)]                                            # 프리마켓
hot = quiet + [(x0 + 1, 10600, 2e8), (x0 + 5, 10700, 5e8), (x0 + 8, 11000, 1e8), (x0 + 38, 11550, 1e8), (x0 + 100, 10560, 1e8), (x0 + 5000, 10780, 1e8)]
got = [g for g in X.bursts(hot, 10000) if g[0] == 10]
assert [g[:4] for g in got] == [[10, 5, [0, 5, 10], x0 + 5]], got
g = dict(zip([f for f in X.FIELDS if f not in ("날", "종목")], got[0]))
assert (g["그날 몇 번째"], g["산 등락률"], g["그 몇 초 동안 오른 %p"], g["하루 대금(억)"], g["그 몇 초 대금(억)"]) == (1, 10.0, 2.0, 437, 7.0), g
assert 13 < g["직전 10분 대비 배수"] < 16.5, g
assert (g["30초 뒤 %"], g["3분"], g["15:20"], g["최고"], g["최저"], g["-2% 손절"], g["-3% 손절"], g["최고에서 3% 밀리면 팔기"]) == (5.0, -4.0, -2.0, 5.0, -4.0, -4.0, -4.0, -4.0)
assert not X.bursts(hot, 11000), "3%가 안 되면 안 봄"
got = X.fires(hot, 10000)
assert [f for f in got if f[1] > 31000] == [[3, x0 + 1, 6.0, 432], [5, x0 + 5, 7.0, 437]], got
assert [f[0] for f in got if f[1] == 30600] == list(X.FIRES), "하루 대금이 적은 장전부터 봄"
assert X.fires(hot, 10000, [0] * len(hot)) == [], "큰 매수가 없으면 안 터진 것"
import donsan_tickwide as Y  # noqa: E402
day = lambda d, high, close, amt: {"date": d, "high": str(high), "close": str(close), "amount_mil": str(amt)}
assert Y.picks([day("20261126", 1, 100, 9e4), day("20261127", 104, 102, 2e4), day("20261130", 104, 100, 2e4), day("20261201", 110, 109, 1e4), day("20261202", 300, 300, 9e4)]) == {"2026-11-27": 100.0}
r = Y.day_row([(30600, 10500, 400e8), (30601, 10500, 0), (32000, 10500, 90e8), (32001, 10500, 0), (36001, 10200, 11e8), (36005, 10800, 5e8), (36009, 10800, 0), (40000, 11300, 14e8), (40003, 11300, 0), (55801, 12000, 1e8)], 10000)
assert r[:3] == [520, 13.0, 13.0] and {tuple(h[:3]): h[3] for h in r[3]} == {**{(10, w, r): 36009 for w in (10, 13, 15) for r in (0, 3, 7)} | {(10, 10, 0): 36005}, (10, 10, 12): 40003, (10, 13, 12): 40003}, ("봉은 다음 봉이 시작할 때 다 찬 것으로 봄", r)
import gzip, tempfile  # noqa: E402
with tempfile.TemporaryDirectory() as d:   # 일봉 자리 확인(가격 없이)
    Y.C.OUT = d
    os.makedirs(f"{d}/daily")
    with open(f"{d}/daily/A.csv", "w", encoding="utf-8-sig") as f:
        f.write("date,open,high,low,close,volume,amount_mil\n" + "".join(f"202612{i:02d},{p}.0,{p}.0,{p}.0,{p}.0,1,1\n" for i, p in enumerate(range(100, 340, 10), 1)))
    got = Y.places({"A": {"2026-12-24": 1, "2026-12-10": 1}})
    assert got["rows"] == [["2026-12-24", "A", 1, -3.0, 0], ["2026-12-10", "A", -1, None, None]] and got["shape"]["A"][2] == [1000] * 4
with tempfile.TemporaryDirectory() as d:
    X.WD = d
    os.makedirs(f"{d}/back2-2026-12-24")
    hms = lambda x: f"{x // 3600:02d}{x // 60 % 60:02d}{x % 60:02d}"
    with gzip.open(f"{d}/back2-2026-12-24/090460-sec.json.gz", "wt") as f:
        json.dump([[hms(x), 7, round(w / 1e4), 0, 0] for x, _, w in hot], f)
    pk = X.peaks()["090460"]
    assert pk[10][0][:2] == [x0 + 8, 8.0] and pk[3][0][:2] == [x0 + 5, 5.0] and pk[60][0][1] > 9, pk
print("ok")
