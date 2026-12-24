# -*- coding: utf-8 -*-
"""순간체결 다시보기: 실시간 수집(donsan_tick.py)이 켜지기 전이던 12-24 장중 체결을 되받기 (키움 ka10079 1틱봉, 조회 전용, 한 번만 도는 작업)

왜(12-24 사용자 "오늘 주도주였던 비에이치나 아주ib나 엔키가 유의미하게 들어간 거 같냐, 적절한 타이밍에?", "이것도 리플레이 넣으면"):
  실시간 수집은 18:21에 처음 켜짐 → 그 전 체결은 1틱봉(봉 하나 = 체결 한 번)을 거슬러 받아 같은 규칙(Book)으로 골라 다시보기 조각으로 올림.
  대상은 그날 장중 기록에서 대금 300억 이상이면서 5% 이상이었던 적이 있는 종목(상장 첫날 종목 빼고. 그 밖의 종목은 다시보기에 없음).
★ 첫 번 돌린 것(12-24 밤)은 체결 한 건 기준이었음 → 1초에 합친 돈 기준으로 다시 받음(폴더 back2). 1초 자료 전체는 서버에만 둠(코드-sec.json.gz)
★ 틱봉에는 매수·매도 구분이 없음 → 직전보다 비싸게 체결되면 매수, 싸게면 매도, 같으면 직전과 같은 쪽으로 추정(화면에도 추정이라고 적음).
  실시간으로 받은 18:21 뒤 체결과 견줘 얼마나 맞는지 intraday/tickback-status.json 에 적음(가격은 안 적음).
평일 07:20~20:05에는 안 돌고 초당 1번 이하(donsan_tickcnt.py 와 같은 규칙). 끊기면 종목마다 저장해 둔 것부터 이어서.
"""
import collections, gzip, json, os, time, datetime as dt
import collector as C
from donsan_intraday import kiwoom, upload, num
from donsan_movers import read_token
from donsan_tick import Book, First, NOT_STOCK, WD, WON_STEPS, is_open, post_card, post_part, slot_of
from donsan_tickcnt import Reject, Stop, call, load_file, log, parse, quiet_time, KST

DAY = "2026-12-24"
MIN_AMT, MIN_RATE = 300, 5
MAX_PAGES = 1500
FIRST = ["0091L0", "090460", "027360"]   # 사용자가 물은 엔키화이트햇·비에이치·아주IB투자 먼저
OUT = os.path.join(WD, f"back2-{DAY}")
DONE, CARDED = os.path.join(OUT, "done"), os.path.join(OUT, "carded2")


def targets(snaps):
    """[(코드, 이름, 장중 기록의 마지막 [등락률, 대금(억)])] — 고가가 높았던 종목부터"""
    hit, top, last, names = set(), {}, {}, {}
    for s in snaps:
        for r in s.get("s") or []:
            code, name, rate, amt = r[:4]
            names[code], last[code] = name, [rate, amt]
            top[code] = max(top.get(code, -99), rate)
            if amt >= MIN_AMT and rate >= MIN_RATE:
                hit.add(code)
    # 30% 넘게 오른 건 상장 첫날 종목: 체결이 백만 건이 넘어 서버 메모리(1GB)에 안 맞고 볼 종목도 아님
    return [(c, names[c], last[c]) for c in sorted(hit, key=lambda c: (c not in FIRST, -top[c])) if top[c] <= 30.5 and not NOT_STOCK.search(names[c])]


def sided(rows):
    """[(시각, 주, 대금)] 최신부터 → [(HHMMSS, 가격, 주(-는 매도로 추정), 그때까지 누적 대금(원))] 처음부터"""
    out, before, side, cum = [], 0, 1, 0
    for t, qty, won in reversed(rows):
        if not qty or not won:
            continue
        price = round(won / qty)
        if before and price != before:
            side = 1 if price > before else -1
        before, cum = price, cum + won
        out.append((t[8:], price, int(side * qty), cum))
    return out


def pick(code, ticks, base):
    """실시간 수집과 같은 규칙(1초에 합친 돈)으로 큰 것만 → 다시보기 줄"""
    b, out = Book(DAY), []
    for t, price, qty, cum in ticks:
        out += b.trade(code, {"20": t, "10": str(price), "15": str(qty), "12": str((price / base - 1) * 100), "14": str(cum / 1e6)}, 0)
    return [e[1:] for e in out + b.flush(0)]


def seconds(ticks, base):
    """1초마다 [시각, 마지막 등락률, 매수 만원, 매도 만원, 누적 대금(억)]"""
    out = []
    for t, price, qty, cum in ticks:
        if not out or out[-1][0] != t:
            out.append([t, 0, 0, 0, 0])
        x = out[-1]
        x[1], x[4] = round((price / base - 1) * 100, 2), round(cum / 1e8)
        x[2 if qty > 0 else 3] += price * abs(qty) / 1e4
    return [[t, r, round(b), round(s), c] for t, r, b, s, c in out]


def agree(ticks, real):
    """실시간으로 받은 줄과 견줌 → [실시간 줄 수, 틱봉의 같은 1초에 그만큼 체결이 있는 수, 추정한 방향으로도 그만큼 있는 수]"""
    q = collections.Counter()
    for t, _, qty, _ in ticks:
        q[(t, qty > 0)] += abs(qty)
    real = [r for r in real if not r[5]]
    n = [(q[(r[0], r[3] > 0)], q[(r[0], r[3] < 0)], abs(r[3])) for r in real]
    return [len(real), sum(a + b >= x for a, b, x in n), sum(a >= x for a, _, x in n)]


SPAN, SIGNS = 60, (100_000, 300_000, 500_000, 1_000_000)   # 1분 순매수(만원): 10억, 30억, 50억, 100억


def sec_of(t):
    return int(t[:2]) * 3600 + int(t[2:4]) * 60 + int(t[4:6])


def what_if(sec, amt=500, rate=5, until="143000"):
    """떴을 때 샀다면(12-24 사용자): 정규장에서 최근 1분 (매수-매도)가 기준을 처음 넘은 순간의 3초 뒤 값에 샀다고 보고
    기준마다 [시각, 산 등락률, 1·5·10·30분 뒤 %, 15:20 %, 그 사이 최고 %, 최저 %]. 비용 전. 안 떴으면 None"""
    s = [(sec_of(t), r, b, v, c, t) for t, r, b, v, c in sec if "090000" <= t < "152000"]
    out, box, net, hit = [], collections.deque(), 0, {}
    for i, (x, r, b, v, c, t) in enumerate(s):
        box.append((x, b - v))
        net += b - v
        while box[0][0] <= x - SPAN:
            net -= box.popleft()[1]
        if t < "090100" or t > until or r < rate or c < amt:
            continue
        for w in SIGNS:
            if net >= w and w not in hit:
                hit[w] = i
    for w in SIGNS:
        if w not in hit:
            out.append(None)
            continue
        i = hit[w]
        x0 = s[i][0] + 3

        def at(x, i=i):
            """그 시각에 마지막으로 체결된 등락률"""
            last = s[i][1]
            for y in s[i:]:
                if y[0] > x:
                    break
                last = y[1]
            return last
        buy = at(x0)
        gain = lambda r: round(((100 + r) / (100 + buy) - 1) * 100, 2)
        aft = [y[1] for y in s[i:] if y[0] >= x0] or [buy]
        out.append([s[i][5], buy, *(gain(at(x0 + m * 60)) for m in (1, 5, 10, 30)), gain(s[-1][1]), gain(max(aft)), gain(min(aft))])
    return out


def fetch(k, code):
    d, _, _ = k.post("/api/dostk/stkinfo", "ka10001", {"stk_cd": code})
    base = abs(num(d.get("base_pric")) or 0)
    if not base:
        raise Reject("기준가 없음")
    time.sleep(0.7)
    day, rows, cont, key, pages = DAY.replace("-", ""), [], "N", "", 0
    while pages < MAX_PAGES:
        page, cont, key = call(k, code, 1, cont, key)
        got, pages = parse(page), pages + 1
        rows += [r for r in got if r[0][:8] == day]
        if not got or got[-1][0][:8] < day or cont != "Y" or not key:
            break
    return base, rows, pages


def recorded():
    """실시간 수집이 적어 둔 그날 줄(앞 번호를 뗀 것)"""
    out = []
    try:
        for ln in open(os.path.join(WD, f"{DAY}.jsonl"), encoding="utf-8"):
            try:
                out.append(json.loads(ln)[1:])
            except ValueError:
                continue
    except OSError:
        pass
    return out


def flood(done, amt=500, rate=5):
    """한 건 기준 고르기용(12-24 사용자 "1억으로 하면 너무 도배되지 않냐"): 그 순간 500억·5% 넘은 종목의 매수가
    5분마다 1초 금액 칸(WON_STEPS)별로 [몇 건, 몇 종목, 가장 많은 한 종목이 몇 건] — 종목·가격은 안 적음"""
    out = {}
    for rows in done.values():
        for t, code, _, qty, man, auction, up, cum in rows:
            if auction or qty < 0 or up < rate or cum < amt:
                continue
            box = out.setdefault(f"{t[:2]}{int(t[2:4]) // 5 * 5:02d}", [collections.Counter() for _ in WON_STEPS])
            for w, c in zip(WON_STEPS, box):
                c[code] += man >= w
    return {t: [[sum(c.values()), sum(v > 0 for v in c.values()), max(c.values())] for c in box] for t, box in sorted(out.items())}


def per_minute(done, amt=500, rate=5):
    """1분 돈 기준 고르기용: 1초에 1억 이상 들어온 매수를 합쳐 1분에 [10, 30, 50, 100억] 넘게 들어온 [종목·분 수, 종목 수]를 시간대(시)마다"""
    m = collections.Counter()
    for rows in done.values():
        for t, code, _, qty, man, auction, up, cum in rows:
            if not auction and qty > 0 and man >= 10000 and up >= rate and cum >= amt:
                m[(t[:2], t[2:4], code)] += man
    return {h: [[sum(v >= w for k, v in m.items() if k[0] == h), len({k[2] for k, v in m.items() if k[0] == h and v >= w})]
                for w in (100_000, 300_000, 500_000, 1_000_000)] for h in sorted({k[0] for k in m})}


def publish(done, names, real):
    """되받은 종목은 하루 전체를, 나머지 종목은 실시간으로 받은 것만"""
    parts = collections.defaultdict(list)
    for rows in done.values():
        for r in rows:
            parts[slot_of(r[0])].append(r)
    for r in real:
        if r[1] not in done and len(r) == 8:
            parts[slot_of(r[0])].append(r)
    for slot, rows in sorted(parts.items()):
        rows.sort(key=lambda r: r[0])
        if not post_part(DAY, slot, rows, names, est=done):
            raise RuntimeError(f"{slot} 조각 올리기 실패")


def card(secs):
    """{코드: 1초 자료} → 첫 돈 성적표(실시간과 같은 규칙)"""
    f = First()
    for code, sec in secs:
        seen = False
        for t, rate, buy, sell, cum in sec:
            if is_open(t, seen):
                f.follow(code, t, rate)
            else:
                f.trade(code, t, (buy + sell) * 1e4, rate, cum * 100)
            seen = seen or t >= "090000"
    return f


def send_card():
    """되받아 둔 1초 자료로 그날 성적표를 한 번 올림(12-25 첫 돈을 만들기 전 날이라)"""
    codes = [n[:-len("-sec.json.gz")] for n in os.listdir(OUT) if n.endswith("-sec.json.gz")]
    names = json.load(open(os.path.join(WD, "listing.json"), encoding="utf-8"))["names"]

    def secs():
        for c in codes:
            with gzip.open(os.path.join(OUT, f"{c}-sec.json.gz"), "rt", encoding="utf-8") as f:
                yield c, json.load(f)
    rows = card(secs()).card(names)
    if post_card(DAY, rows):
        open(CARDED, "w").write(str(len(rows)))
        log(f"성적표 {len(rows)}종목 올림")


def main():
    now = dt.datetime.now(KST)
    if os.path.exists(DONE) and not os.path.exists(CARDED):
        return send_card()
    if os.path.exists(DONE) or not quiet_time(now) or now < dt.datetime.fromisoformat(f"{DAY}T20:05:00+09:00"):
        return
    os.makedirs(OUT, exist_ok=True)
    todo, real = targets(load_file(f"{DAY}.json", {}).get("snaps", [])), recorded()
    try:
        names = json.load(open(os.path.join(WD, "listing.json"), encoding="utf-8"))["names"]
    except (OSError, ValueError, KeyError):
        names = {}
    names.update({c: n for c, n, _ in todo})
    done, stat, sim, k, note = {}, {}, [], kiwoom(), "다 받음"

    def report():
        upload(read_token(), "intraday/tickback-status.json", json.dumps(
            {"made": dt.datetime.now(KST).strftime("%Y-%m-%dT%H:%M:%S"), "note": note, "total": len(todo), "done": len(done),
             "fields": ["장수", "체결 수", "큰 1초 수", "대금/장중 기록", "등락률 차이", "실시간 줄", "찾음", "방향 맞음"], "stocks": stat, "won_steps": WON_STEPS, "flood": flood(done), "per_minute": per_minute(done), "after": sim}, ensure_ascii=False), f"순간체결 되받기 {len(done)}/{len(todo)}")

    log(f"되받을 종목 {len(todo)}개")
    for code, name, (rate, amt) in todo:
        p = os.path.join(OUT, f"{code}.json")
        try:
            if os.path.exists(p):
                j = json.load(open(p, encoding="utf-8"))
            else:
                base, rows, pages = fetch(k, code)
                ticks = sided(rows)
                big = pick(code, ticks, base)
                last = ticks[-1] if ticks else ("", base, 0, 0)
                sec = seconds(ticks, base)
                with gzip.open(os.path.join(OUT, f"{code}-sec.json.gz"), "wt", encoding="utf-8") as f:
                    json.dump(sec, f, separators=(",", ":"))
                j = {"rows": big, "if": what_if(sec), "stat": [pages, len(ticks), len(big), round(last[3] / 1e8 / amt, 2), round((last[1] / base - 1) * 100 - rate, 2),
                                           *agree(ticks, [r for r in real if r[1] == code])]}
                with open(p + ".tmp", "w", encoding="utf-8") as f:
                    json.dump(j, f)
                os.replace(p + ".tmp", p)
            done[code], stat[code] = j["rows"], j["stat"]
            sim.append(j["if"])
            log(f"{code} {name} {j['stat']}")
            if len(done) % 3 == 0:
                publish(done, names, real)
                note = "받는 중"
                report()
        except Reject as e:
            stat[code] = str(e)
            log(f"{code} 건너뜀: {e}")
        except Stop as e:
            note = f"멈춤: {e}"
            break
    else:
        note = "다 받음"
    if done:
        publish(done, names, real)
    report()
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
