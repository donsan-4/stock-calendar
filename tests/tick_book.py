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
    print(json.dumps({"won": T.WON_STEPS, "qty": T.QTY_STEPS, "push": T.link_key("push"), "view": T.link_key("view")}))
    sys.exit()

row = lambda t, price, qty, cum=0: {"20": t, "10": str(price), "15": str(qty), "12": "+1.5", "14": str(cum)}
b = T.Book("2026-12-28")
ms = 1000
# 기준: 5천만원 이상, 또는 5천 주 이상이면서 1천만원 이상
assert b.trade("A", row("100000", "-10000", "+4999"), ms) is None
assert b.trade("A", row("100000", "-10000", "+5000"), ms)[2:] == ["A", 10000, 5000, 5000, 0]
assert b.trade("A", row("100000", "1000", "-9999"), ms) is None          # 999.9만원
assert b.trade("A", row("100000", "1000", "-10000"), ms)[4:] == [-10000, 1000, 0]
assert b.trade("A", row("", "1000", "-10000"), ms) is None and b.trade("A", row("100000", "1000", ""), ms) is None
assert [e[0] for e in b.ev] == [1000, 1001], "같은 순간에 와도 번호는 늘 커짐"
# 칸: 금액 5천만(1칸)·수량 5천(1칸) / 금액 못 넘음·수량 1만(2칸)
assert b.tally["A"] == {"11": [1, 0, 5000, 0], "02": [0, 1, 0, 1000]}
# 동시호가는 표시만, 횟수에는 안 넣음. 첫 체결만 시가로 봄
assert b.trade("B", row("090005", "10000", "+90000"), ms)[6] == 1
assert b.trade("B", row("090006", "10000", "+90000"), ms)[6] == 0
assert b.trade("B", row("153010", "10000", "+90000"), ms)[6] == 1
assert b.tally["B"] == {"24": [1, 0, 90000, 0]} or sum(c[0] for c in b.tally["B"].values()) == 1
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
assert g.grid(ms) == [[1, 1], [1, 1], [0, 0], [0, 0], [0, 0], [0, 0]]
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

# 다시보기 조각: 체결에 그때 등락률·누적 대금을 붙여 30분씩, 끝난 조각만 비움
k.unsaved, k.parts, k.info["ticks"], k.info["fields"], k.day = [], {}, 0, [], "2026-12-28"
k.message(json.dumps({"trnm": "REAL", "data": [{"type": "0B", "item": "A_AL", "values": {**row("093015", "10000", "+9000", 51_234), "12": "+7.25"}}]}))
assert k.unsaved[0][1:] == ["093015", "A", 10000, 9000, 9000, 0, 7.25, 512] and k.parts == {"0930": [k.unsaved[0][1:]]}
k.keep_part([1, "093016", "A", 1, 1, 1, 0])
assert len(k.parts["0930"]) == 1, "등락률이 없는 옛 줄은 안 넣음"
sent = []
T.post_part = lambda day, slot, rows, names, session=None: sent.append((slot, len(rows))) or slot != "0930"
k.parts["1000"] = [k.unsaved[0][1:]]
k.send_parts(None, True)
assert sent == [("0930", 1), ("1000", 1)] and list(k.parts) == ["0930"], "못 올린 조각은 남김"
assert [T.slot_of(t) for t in ("092959", "093000", "195959")] == ["0900", "0930", "1930"]

# 12-24 되받기: 가격 움직임으로 매수·매도 추정, 실시간 기록과 견줌
cnt = sys.modules["donsan_tickcnt"]
cnt.__dict__.update(Reject=type("Reject", (Exception,), {}), Stop=type("Stop", (Exception,), {}), call=None, log=print, parse=None, quiet_time=None, KST=T.KST)
import donsan_tickback as K  # noqa: E402
tk = K.sided([("20261224100003", 9000, 9000 * 9900), ("20261224100002", 9000, 9000 * 10100), ("20261224100001", 9000, 9000 * 10100), ("20261224100000", 10, 100000)])
assert [(t[0], t[1], t[2]) for t in tk] == [("100000", 10000, 10), ("100001", 10100, 9000), ("100002", 10100, 9000), ("100003", 9900, -9000)]
assert tk[-1][3] == 100000 + 9000 * 30100
big = K.pick("A", tk, 10000)
assert [(r[0], r[3], r[6]) for r in big] == [("100001", 9000, 1.0), ("100002", 9000, 1.0), ("100003", -9000, -1.0)] and all(len(r) == 8 for r in big)
ok_row = lambda t, c, q, man, up=6, cum=600: [t, c, 1, q, man, 0, up, cum]
assert K.flood({"A": [ok_row("094100", "A", 1, 12000), ok_row("094459", "A", 1, 40000), ok_row("094200", "A", -1, 40000), ok_row("094200", "A", 1, 40000, 4)],
                "B": [ok_row("094000", "B", 1, 5000), ok_row("094600", "B", 1, 5000, 6, 400)]}) == {"0940": [[3, 2, 2], [2, 1, 2], [1, 1, 1], [0, 0, 0], [0, 0, 0], [0, 0, 0]]}
assert K.per_minute({"A": [ok_row("094100", "A", 1, 60000), ok_row("094159", "A", 1, 50000), ok_row("094200", "A", 1, 9000)]}) == {"09": [[1, 1], [0, 0], [0, 0], [0, 0]]}
assert K.agree(big, [["100001", "A", 10100, 9000, 0, 0], ["100003", "A", 9900, 9000, 0, 0], ["110000", "A", 1, 1, 0, 0]]) == [3, 2, 1]
assert [c for c, _, _ in K.targets([{"s": [["A", "가", 6, 300], ["B", "나", 4, 900], ["C", "다", 250, 900], ["D", "KODEX", 9, 900], ["E", "마", 9, 400]]}])] == ["E", "A"]
print("ok")
