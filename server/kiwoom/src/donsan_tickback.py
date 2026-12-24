# -*- coding: utf-8 -*-
"""순간체결 다시보기: 실시간 수집(donsan_tick.py)이 켜지기 전이던 12-24 장중 체결을 되받기 (키움 ka10079 1틱봉, 조회 전용, 한 번만 도는 작업)

왜(12-24 사용자 "오늘 주도주였던 비에이치나 아주ib나 엔키가 유의미하게 들어간 거 같냐, 적절한 타이밍에?", "이것도 리플레이 넣으면"):
  실시간 수집은 18:21에 처음 켜짐 → 그 전 체결은 1틱봉(봉 하나 = 체결 한 번)을 거슬러 받아 같은 규칙(Book)으로 골라 다시보기 조각으로 올림.
  대상은 그날 장중 기록에서 대금 300억 이상이면서 5% 이상이었던 적이 있는 종목(상장 첫날 종목 빼고. 그 밖의 종목은 다시보기에 없음).
★ 틱봉에는 매수·매도 구분이 없음 → 직전보다 비싸게 체결되면 매수, 싸게면 매도, 같으면 직전과 같은 쪽으로 추정(화면에도 추정이라고 적음).
  실시간으로 받은 18:21 뒤 체결과 견줘 얼마나 맞는지 intraday/tickback-status.json 에 적음(가격은 안 적음).
평일 07:20~20:05에는 안 돌고 초당 1번 이하(donsan_tickcnt.py 와 같은 규칙). 끊기면 종목마다 저장해 둔 것부터 이어서.
"""
import collections, json, os, time, datetime as dt
import collector as C
from donsan_intraday import kiwoom, upload, num
from donsan_movers import read_token
from donsan_tick import Book, NOT_STOCK, WD, WON_STEPS, post_part, slot_of
from donsan_tickcnt import Reject, Stop, call, load_file, log, parse, quiet_time, KST

DAY = "2026-12-24"
MIN_AMT, MIN_RATE = 300, 5
MAX_PAGES = 1500
OUT = os.path.join(WD, f"back-{DAY}")
DONE = os.path.join(OUT, "done")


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
    return [(c, names[c], last[c]) for c in sorted(hit, key=lambda c: -top[c]) if top[c] <= 30.5 and not NOT_STOCK.search(names[c])]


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
    """실시간 수집과 같은 규칙으로 큰 체결만 → 다시보기 줄"""
    b, out = Book(DAY), []
    for t, price, qty, cum in ticks:
        rate = (price / base - 1) * 100
        if b.trade(code, {"20": t, "10": str(price), "15": str(qty), "12": str(rate), "14": str(cum / 1e6)}, 0):
            e = b.ev[-1]
            out.append([*e[1:], round(rate, 2), round(cum / 1e8)])
    return out


def agree(got, real):
    """실시간으로 받은 줄과 견줌 → [실시간 줄 수, 그중 되받은 것에도 있는 수, 매수·매도까지 같은 수]"""
    pool = collections.defaultdict(list)
    for r in got:
        pool[(r[0], r[1], r[2], abs(r[3]))].append(r[3] > 0)
    found = same = 0
    for r in real:
        p = pool[(r[0], r[1], r[2], abs(r[3]))]
        if p:
            found += 1
            buy = r[3] > 0
            same += buy in p
            p.remove(buy if buy in p else p[0])
    return [len(real), found, same]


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
    """한 건 기준 고르기용(12-24 사용자 "1억으로 하면 너무 도배되지 않냐"): 그 순간 500억·5% 넘은 종목의 매수 체결이
    5분마다 한 건 금액 칸(WON_STEPS)별로 [몇 건, 몇 종목, 가장 많은 한 종목이 몇 건] — 종목·가격은 안 적음"""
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
    """1분 돈 기준 고르기용: 1억 이상 매수 체결이 1분에 [10, 30, 50, 100억] 넘게 들어온 [종목·분 수, 종목 수]를 시간대(시)마다"""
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


def main():
    now = dt.datetime.now(KST)
    if os.path.exists(DONE) or not quiet_time(now) or now < dt.datetime.fromisoformat(f"{DAY}T20:05:00+09:00"):
        return
    os.makedirs(OUT, exist_ok=True)
    todo, real = targets(load_file(f"{DAY}.json", {}).get("snaps", [])), recorded()
    try:
        names = json.load(open(os.path.join(WD, "listing.json"), encoding="utf-8"))["names"]
    except (OSError, ValueError, KeyError):
        names = {}
    names.update({c: n for c, n, _ in todo})
    done, stat, k, note = {}, {}, kiwoom(), "다 받음"

    def report():
        upload(read_token(), "intraday/tickback-status.json", json.dumps(
            {"made": dt.datetime.now(KST).strftime("%Y-%m-%dT%H:%M:%S"), "note": note, "total": len(todo), "done": len(done),
             "fields": ["장수", "체결 수", "큰 체결 수", "대금/장중 기록", "등락률 차이", "실시간 줄", "찾음", "방향 맞음"], "stocks": stat, "won_steps": WON_STEPS, "flood": flood(done), "per_minute": per_minute(done)}, ensure_ascii=False), f"순간체결 되받기 {len(done)}/{len(todo)}")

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
                j = {"rows": big, "stat": [pages, len(ticks), len(big), round(last[3] / 1e8 / amt, 2), round((last[1] / base - 1) * 100 - rate, 2),
                                           *agree(big, [r for r in real if r[1] == code])]}
                with open(p + ".tmp", "w", encoding="utf-8") as f:
                    json.dump(j, f)
                os.replace(p + ".tmp", p)
            done[code], stat[code] = j["rows"], j["stat"]
            log(f"{code} {name} {j['stat']}")
            if len(done) % 4 == 0:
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
