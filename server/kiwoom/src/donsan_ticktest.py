# -*- coding: utf-8 -*-
"""돈이 급히 몰리는 순간(3·5·10·30초 대금, 평소 대비 배수)의 기준값 시험: 12월 15거래일 (키움 ka10079 30틱봉, 조회 전용, 한 번만 도는 작업, 화면에는 안 씀)

하는 일
  1) 날마다 장중 기록에서 대금 300억 이상이면서 5% 이상이었던 적이 있는 종목(상장 첫날 빼고)을 고름
  2) 그 종목의 30틱봉(봉 하나 = 체결 30번)을 필요한 날까지 거슬러 받음. 12-24 에 걸린 종목부터
  3) 정규장에서 하루 대금 300억·+3% 이상이고 최근 3·5·10·30·60초 대금이 기준(STEPS)과 직전 10분 평균의 배수(안 봄·5·10배)를 넘은 순간마다(꺼졌다 다시 터진 것도 따로) 3초 뒤 값에 샀다고 보고 뒤를 잼
  4) 12-24 는 1초 자료(donsan_tickback.py 가 서버에 남긴 것)로 재고, 종목마다 3·5·10·30초 대금이 가장 컸던 순간들도 뽑음(peaks)
  5) 화면과 같은 30초 대금이 기준(FIRES)을 넘은 순간은 하한 없이 모두 남김(fires): 그날 주도주를 얼마나 일찍 띄웠나, 쓸데없는 게 얼마나 떴나, 같은 테마가 겹쳤나를 재려고
결과(가격 없이 몇 %인지만)는 비공개 저장소 intraday/ticktest5-status.json. 개인 연구라 결과는 화면·공개 저장소에 쓰지 말 것.
평일 07:20~20:05에는 안 돌고 초당 1번 이하(donsan_tickcnt.py 와 같은 규칙). 종목마다 저장해 두어 끊기면 이어서.
"""
import bisect, collections, glob, gzip, json, os, time, datetime as dt
from donsan_intraday import kiwoom, upload
from donsan_movers import read_token
from donsan_tick import NOT_STOCK, WD
from donsan_tickcnt import Reject, Stop, call, days, load_file, log, parse, quiet_time, KST

OUT = os.path.join(WD, "test5")
DONE = os.path.join(OUT, "done")
MAX_PAGES = 1500
BEFORE = 600                         # 견줄 직전 10분
STEPS = {3: (3, 5, 10), 5: (3, 5, 10, 20), 10: (5, 10, 15, 20, 30), 30: (10, 20, 30, 50), 60: (50,)}   # {최근 몇 초: 대금(억)}
MULTS = (0, 5, 10)                   # 직전 10분의 같은 길이 평균 대비 배수
AMT, RATE = 300, 3
OPEN, CLOSE, LAST_BUY = 9 * 3600, 15 * 3600 + 1200, 14 * 3600 + 1800
FIELDS = ["몇 초", "기준(억)", "넘은 배수 기준들", "날", "종목", "시각(초)", "그날 몇 번째", "산 등락률", "그 몇 초 동안 오른 %p", "그때까지 고가와 차이 %", "하루 대금(억)", "그 몇 초 대금(억)", "직전 10분 대비 배수",
          "30초 뒤 %", "1분", "3분", "5분", "10분", "30분", "15:20", "최고", "최저", "-2% 손절", "-3% 손절", "최고에서 3% 밀리면 팔기"]


def sec_of(t):
    return int(t[:2]) * 3600 + int(t[2:4]) * 60 + int(t[4:6])


def targets(day, snaps):
    """{코드: [(초, 등락률), …]} 그날 볼 종목과 전일 종가를 되짚을 장중 기록"""
    hit, top, seen = set(), {}, collections.defaultdict(list)
    for s in snaps:
        x = sec_of(s["t"].replace(":", "") + "00")
        for r in s.get("s") or []:
            code, name, rate, amt = r[:4]
            top[code] = max(top.get(code, -99), rate)
            if OPEN < x <= CLOSE:
                seen[code].append((x, rate))
            if amt >= 300 and rate >= 5 and not NOT_STOCK.search(name):
                hit.add(code)
    return {c: seen[c] for c in hit if top[c] <= 30.5 and seen[c]}


def base_of(bars, seen):
    """장중 기록의 등락률과 그 시각 체결가로 전일 종가 되짚기(가운데 값). bars: [(초, 가격, 원)]"""
    at, got = [b[0] for b in bars], []
    for x, rate in seen:
        i = bisect.bisect_right(at, x) - 1
        if i >= 0 and x - at[i] < 60:
            got.append(bars[i][1] / (1 + rate / 100))
    return sorted(got)[len(got) // 2] if got else 0


def windows(at, cum, span):
    """봉마다 (최근 span 초의 첫 봉, 그 대금(억), 직전 10분의 같은 길이 평균(억)). 장 시작 뒤 10분은 09:00부터, 너무 조용하면 10초에 0.1억으로 봄"""
    out, lo, far = [], 0, 0
    for i, x in enumerate(at):
        while at[lo] <= x - span:
            lo += 1
        since = max(x - span - BEFORE, OPEN) if x > OPEN + 60 else x - span - BEFORE
        while at[far] <= since:
            far += 1
        length = max(span, x - span - since)
        out.append((lo, cum[i + 1] - cum[lo], max(.01 * span, (cum[lo] - cum[min(far, lo)]) / length * span)))
    return out


FIRE_SPAN, FIRES = 30, (3, 5, 10, 20, 30, 50)   # 화면(tick-theme.js)과 같은 30초에 들어온 돈(억). 평소 대비 몇 배는 안 봄
FIRE_FIELDS = ["날", "종목", "기준(억)", "시각(초)", "등락률", "하루 대금(억)"]


def fires(bars, base, buys=None):
    """30초에 들어온 돈이 기준(FIRES)을 넘어선 순간마다 [기준, 초, 등락률, 하루 대금]. 반으로 식어야 다시 셈. 대금·등락률 하한 없이 08시부터(얼마나 일찍 뜨는지, 같은 테마끼리 겹치는지 보려고). buys: 봉마다 큰 매수(원), 없으면 전체 대금"""
    at, day, cum = [b[0] for b in bars], [0], [0]
    for i, b in enumerate(bars):
        day.append(day[-1] + b[2] / 1e8)
        cum.append(cum[-1] + (b[2] if buys is None else buys[i]) / 1e8)
    out, on = [], set()
    for i, (_, won, _) in enumerate(windows(at, cum, FIRE_SPAN)):
        if at[i] > CLOSE:
            break
        on -= {w for w in on if won < w / 2}
        for w in FIRES:
            if won >= w and w not in on:
                on.add(w)
                out.append([w, at[i], round((bars[i][1] / base - 1) * 100, 2), round(day[i + 1])])
    return out


def big_buys(code):
    """12-24 1초 자료에서 1초 1억 이상 매수만(원). 화면에 오는 것과 같은 줄"""
    with gzip.open(os.path.join(WD, "back2-2026-12-24", f"{code}-sec.json.gz"), "rt", encoding="utf-8") as f:
        return [b * 1e4 if b >= 1e4 else 0 for _, _, b, _, _ in json.load(f)]


def seconds_of(code):
    """donsan_tickback.py 가 남긴 12-24 1초 자료 → [(초, 가격(전일 종가 100), 원)]. 없으면 빈 목록"""
    try:
        with gzip.open(os.path.join(WD, "back2-2026-12-24", f"{code}-sec.json.gz"), "rt", encoding="utf-8") as f:
            return [(sec_of(t), 100 + r, (b + s) * 1e4) for t, r, b, s, _ in json.load(f)]
    except OSError:
        return []


def peaks():
    """12-24 {코드: {몇 초: [[시각(초), 대금(억), 직전 10분 대비 배수, 그때 등락률] 큰 순서로 5개(서로 1분 넘게 떨어진 것)]}} (정규장, 60초도)"""
    out = {}
    for p in sorted(glob.glob(os.path.join(WD, "back2-2026-12-24", "*-sec.json.gz"))):
        code = os.path.basename(p)[:6]
        bars = [b for b in seconds_of(code) if b[0] < CLOSE]
        at, cum = [b[0] for b in bars], [0]
        for b in bars:
            cum.append(cum[-1] + b[2] / 1e8)
        for span in STEPS:
            w, got = windows(at, cum, span), []
            for i in sorted((i for i, x in enumerate(at) if x > OPEN + 60), key=lambda i: -w[i][1]):
                if all(abs(at[i] - g[0]) > 60 for g in got):
                    got.append([at[i], round(w[i][1], 1), round(w[i][1] / w[i][2], 1), round(bars[i][1] - 100, 2)])
                if len(got) == 5:
                    break
            out.setdefault(code, {})[span] = got
    return out


def bursts(bars, base):
    """터진 순간마다 결과 줄(FIELDS 에서 날·종목 뺀 것)"""
    at, px, out, cum = [b[0] for b in bars], [b[1] for b in bars], [], [0]
    same = {}
    for b in bars:
        cum.append(cum[-1] + b[2] / 1e8)
    rate = lambda p: (p / base - 1) * 100
    end = bisect.bisect_right(at, CLOSE) - 1
    sums = {s: windows(at, cum, s) for s in STEPS}
    for span, w, mul in ((s, w, m) for s in STEPS for w in STEPS[s] for m in MULTS):
        on, off_at, n, high = False, 0, 0, 0
        for i, (x, p, _) in enumerate(bars):
            high = max(high, p)
            lo, won, usual = sums[span][i]
            if on:
                if won < w / 2:              # 반으로 식으면 꺼진 것으로 봄
                    on, off_at = False, x
                continue
            if won < w or won < mul * usual or x < OPEN + 60 or x > LAST_BUY or x - off_at < 60 or cum[i + 1] < AMT or rate(p) < RATE:
                continue
            on, n = True, n + 1
            k = bisect.bisect_left(at, x + 3)
            if k >= end:
                continue
            buy = px[k]
            gain = lambda q: round((q / buy - 1) * 100, 2)
            later = lambda s: gain(px[min(end, bisect.bisect_right(at, at[k] + s) - 1)])
            aft = px[k:end + 1]
            cut = {2: None, 3: None}
            peak, trail = buy, None
            for q in aft:
                peak = max(peak, q)
                for c in cut:
                    if cut[c] is None and gain(q) <= -c:
                        cut[c] = gain(q)
                if trail is None and q <= peak * .97:
                    trail = gain(q)
            last = gain(aft[-1])
            if (span, w, x) in same:             # 배수 기준만 다른 같은 순간은 한 줄로
                same[(span, w, x)][2].append(mul)
                continue
            out.append([span, w, [mul], x, n, round(rate(buy), 2), round(rate(p) - rate(px[max(0, lo - 1)]), 2), round((p / high - 1) * 100, 2), round(cum[i + 1]),
                        round(won, 1), round(won / usual, 1), *(later(s) for s in (30, 60, 180, 300, 600, 1800)), last, gain(max(aft)), gain(min(aft)),
                        *(last if cut[c] is None else cut[c] for c in (2, 3)), last if trail is None else trail])
            same[(span, w, x)] = out[-1]
    return out


def fetch(k, code, need):
    """{날: [(초, 가격, 원)] 처음부터}. need: 볼 날들"""
    first, got, cont, key, pages = min(need).replace("-", ""), collections.defaultdict(list), "N", "", 0
    while pages < MAX_PAGES:
        page, cont, key = call(k, code, 30, cont, key)
        rows, pages = parse(page), pages + 1
        for t, qty, won in rows:
            day = f"{t[:4]}-{t[4:6]}-{t[6:8]}"
            if day in need and qty:
                got[day].append((sec_of(t[8:]), round(won / qty), won))
        if not rows or rows[-1][0][:8] < first or cont != "Y" or not key:
            break
    return {d: v[::-1] for d, v in got.items()}, pages


def main():
    if os.path.exists(DONE):
        import donsan_tickwide               # 다 끝났으면 더 긴 기간 시험
        return donsan_tickwide.main()
    if not quiet_time(dt.datetime.now(KST)):
        return
    os.makedirs(OUT, exist_ok=True)
    D, need, amt = days(), collections.defaultdict(dict), {}
    for day in D:
        snaps = load_file(f"{day}.json", {}).get("snaps", [])
        for code, seen in targets(day, snaps).items():
            need[code][day] = seen
        for s in snaps:
            if s["t"] <= "15:30":
                amt.update({(day, r[0]): r[3] for r in s.get("s") or []})
    todo = sorted(need, key=lambda c: (D[-1] not in need[c], min(need[c]) if D[-1] not in need[c] else "", c))   # 마지막 날 걸린 종목부터
    log(f"시험할 종목 {len(todo)}개, 종목·날 {sum(map(len, need.values()))}개")
    k, rows, check, fired, note, done, peak = kiwoom(), [], [], [], "다 받음", 0, peaks()

    def report():
        upload(read_token(), "intraday/ticktest5-status.json", json.dumps(
            {"made": dt.datetime.now(KST).strftime("%Y-%m-%dT%H:%M:%S"), "note": note, "done": done, "total": len(todo), "days": D, "fields": FIELDS,
             "check_fields": ["날", "종목", "장수", "봉 수", "15:30까지 대금/장중 기록"], "check": check, "peaks": peak, "fire_fields": FIRE_FIELDS, "fires": fired, "rows": rows}, ensure_ascii=False, separators=(",", ":")), f"10초 대금 시험 {done}/{len(todo)}")

    for code in todo:
        p = os.path.join(OUT, f"{code}.json")
        try:
            if os.path.exists(p):
                j = json.load(open(p, encoding="utf-8"))
            else:
                got, pages = fetch(k, code, need[code])
                j = {"rows": [], "check": [], "fires": []}
                for day, bars in sorted(got.items()):
                    base = base_of(bars, need[code][day])
                    if not base:
                        continue
                    till = sum(b[2] for b in bars if b[0] <= 55800) / 1e8
                    j["check"].append([D.index(day), code, pages, len(bars), round(till / amt[(day, code)], 2) if amt.get((day, code)) else None])
                    exact = seconds_of(code) if day == "2026-12-24" else []
                    if exact:
                        bars, base = exact, 100
                    j["fires"] += [[D.index(day), code, *r] for r in fires(bars, base, big_buys(code) if exact else None)]
                    j["rows"] += [[*r[:3], D.index(day), code, *r[3:]] for r in bursts(bars, base)]
                with open(p + ".tmp", "w", encoding="utf-8") as f:
                    json.dump(j, f)
                os.replace(p + ".tmp", p)
            rows += j["rows"]
            check += j["check"]
            fired += j["fires"]
            done += 1
            log(f"{code} {len(need[code])}일 터진 횟수 {len(j['rows'])}")
            if done in (10, 25) or done % 40 == 0:
                note = "받는 중"
                report()
        except Reject as e:
            log(f"{code} 건너뜀: {e}")
        except Stop as e:
            note = f"멈춤: {e}"
            break
    else:
        note = "다 받음"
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
