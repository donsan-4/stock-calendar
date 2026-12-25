# -*- coding: utf-8 -*-
"""10초 15억이 주도주를 얼마나 잡나를 더 긴 기간으로 재기(12-25 사용자 "모수를 넓히는거, 표본"): 10월부터 (키움 ka10079 30틱봉, 조회 전용, 한 번만 도는 작업, 화면에는 안 씀)

12월 15거래일 시험(donsan_ticktest.py)이 끝나면 이어서 돎.
  1) 볼 종목·날: 일봉에서 그날 고가가 3% 넘게 뛰고 대금(KRX) 150억을 넘은 것. NXT 까지 더한 하루 대금 300억은 받은 봉으로 다시 봄. 상장 첫날은 뺌
  2) 종목마다 10초 대금이 WONS, 1분 대금이 50억을 넘은 때를 등락률 기준(RATES)마다 그날 처음 한 번만 남김(정규장)
  3) 주도주였는지는 따로 견주려고 그날 고가·마감 등락률과 15:30까지 대금을 같이 남김
키움은 약 20거래일 전까지만 거슬러 줌(12-25 확인, 10월부터 물었는데 11-27까지) → 덜 받은 날은 버리고 oldest 에 적음.
틱봉의 시각은 첫 체결 시각이라(봉이 다 차기 전) 다음 봉의 시각으로 미뤄서 잼. 앞 결과(tickwide-status.json)는 안 미룬 값.
결과(가격 없이 %와 억)는 비공개 저장소 intraday/tickwide2-status.json. 개인 연구라 결과는 화면·공개 저장소에 쓰지 말 것.
"""
import csv, json, os, datetime as dt
import collector as C
from donsan_intraday import kiwoom, upload
from donsan_movers import read_token
from donsan_tick import NOT_STOCK, WD, daily, energy
from donsan_tickcnt import Reject, Stop, log, quiet_time, KST
import donsan_ticktest as X

FIRST, LAST = "2026-11-27", "2026-12-24"
OUT = os.path.join(WD, "wide2")
DONE = os.path.join(OUT, "done")
HIGH, KRX_AMT = 1.03, 15_000          # 고가/전일 종가, 그날 KRX 대금(백만원)
STEPS = [(10, w) for w in (10, 13, 15, 20)] + [(60, 50)]
RATES = (0, 3, 7, 12)
FIELDS = ["날", "종목", "하루 대금(억, 15:30까지)", "고가 %", "마감 %", "처음 넘은 때"]
HIT_FIELDS = ["몇 초", "대금(억)", "등락률 기준", "시각(초)", "그때 등락률", "그때 하루 대금(억)"]


def picks(rows):
    """일봉(날짜 순) → {날: 전일 종가} 볼 날만"""
    out = {}
    for a, b in zip(rows, rows[1:]):
        d = f"{b['date'][:4]}-{b['date'][4:6]}-{b['date'][6:8]}"
        prev = float(a["close"] or 0)
        if FIRST <= d <= LAST and prev and prev * HIGH <= float(b["high"]) <= prev * 1.305 and float(b["amount_mil"]) >= KRX_AMT:
            out[d] = prev
    return out


def targets():
    """{코드: {날: 전일 종가}} 하루 대금·등락률이 컸던 날이 많은 종목부터"""
    names = json.load(open(os.path.join(WD, "listing.json"), encoding="utf-8"))["names"]
    out, folder = {}, os.path.join(C.OUT, "daily")
    for f in sorted(os.listdir(folder)):
        code = f[:-4]
        if not f.endswith(".csv") or NOT_STOCK.search(names.get(code, "")):
            continue
        with open(os.path.join(folder, f), encoding="utf-8-sig") as h:
            got = picks(list(csv.DictReader(h))[-90:])
        if got:
            out[code] = got
    return dict(sorted(out.items(), key=lambda x: (-len(x[1]), x[0])))


def day_row(bars, base):
    """하루 봉 → [하루 대금, 고가 %, 마감 %, [HIT_FIELDS…]]"""
    began = [b[0] for b in bars]
    at = began[1:] + began[-1:]          # 봉이 다 찬 때 = 다음 봉의 첫 체결
    cum, rate, hits, seen = [0], [(b[1] / base - 1) * 100 for b in bars], [], set()
    for b in bars:
        cum.append(cum[-1] + b[2] / 1e8)
    for span in sorted({s for s, _ in STEPS}):
        for i, (_, won, _) in enumerate(X.windows(at, cum, span)):
            if not X.OPEN + 60 <= at[i] <= X.CLOSE or cum[i + 1] < X.AMT:
                continue
            for w in (w for s, w in STEPS if s == span and won >= w):
                for r in RATES:
                    if rate[i] >= r and (span, w, r) not in seen:
                        seen.add((span, w, r))
                        hits.append([span, w, r, at[i], round(rate[i], 2), round(cum[i + 1])])
    reg = [r for x, r in zip(began, rate) if X.OPEN <= x <= 55800]
    till = sum(b[2] for b in bars if b[0] <= 55800) / 1e8
    return [round(till), round(max(reg), 2), round(reg[-1], 2), hits] if reg else None


def places(todo):
    """일봉 자리(신고가, 반등) 기준이 말이 되나 한 번 봄. 이미 받아 둔 일봉만 읽어 키움에 안 물음 → [[날, 코드, 자리, 1년 고점까지 %, 역배열이었나]], 12-24 는 봉 모양도(그날 종가 = 1000)"""
    out, shape = [], {}
    for code, days in todo.items():
        with open(os.path.join(C.OUT, "daily", f"{code}.csv"), encoding="utf-8-sig") as h:
            rows = [{"dt": r["date"], "open_pric": r["open"], "high_pric": r["high"], "low_pric": r["low"], "cur_prc": r["close"]} for r in csv.DictReader(h)][::-1]
        for d in days:
            now, x = next((r for r in rows if r["dt"] == d.replace("-", "")), None), daily(rows, d)
            if not now or not x:
                out.append([d, code, -1, None, None])
                continue
            p = float(now["cur_prc"])
            out.append([d, code, energy(x, p), round((x["hi"] / p - 1) * 100, 1), int(x["rev"])])
            if d == LAST:
                shape[code] = [round(x["hi"] / p * 1000), [[round(v / p * 1000) for v in b] for b in x["b"]], [round(float(now[k]) / p * 1000) for k in ("open_pric", "high_pric", "low_pric", "cur_prc")]]
    return {"rows": out, "shape": shape}


def check_places():
    mark = os.path.join(OUT, "places2")  # 2 = 반등 기준을 좁힌 뒤(12-25) 다시 셈
    if os.path.exists(mark):
        return
    os.makedirs(OUT, exist_ok=True)
    upload(read_token(), "intraday/tickplace-status.json", json.dumps(places(targets()), separators=(",", ":")), "일봉 자리 확인")
    open(mark, "w").close()


def main():
    check_places()
    if os.path.exists(DONE) or not quiet_time(dt.datetime.now(KST)):
        return
    os.makedirs(OUT, exist_ok=True)
    need = targets()
    log(f"넓힌 시험 종목 {len(need)}개, 종목·날 {sum(map(len, need.values()))}개")
    k, rows, oldest, skipped, done = kiwoom(), [], {}, {}, 0

    def report(note):
        upload(read_token(), "intraday/tickwide2-status.json", json.dumps(
            {"made": dt.datetime.now(KST).strftime("%Y-%m-%dT%H:%M:%S"), "note": note, "done": done, "total": len(need), "first": FIRST, "last": LAST, "fields": FIELDS, "hit_fields": HIT_FIELDS,
             "oldest": oldest, "skipped": skipped, "rows": rows}, ensure_ascii=False, separators=(",", ":")), f"10초 15억 넓힌 시험 {done}/{len(need)}")

    note = "다 받음"
    for code, base in need.items():
        p = os.path.join(OUT, f"{code}.json")
        try:
            if os.path.exists(p):
                j = json.load(open(p, encoding="utf-8"))
            else:
                got, pages = X.fetch(k, code, base)
                full = {d: b for d, b in got.items() if b[0][0] <= X.OPEN + 300}      # 거슬러 받다 끊긴 날은 앞이 없음
                j = {"rows": [[d, code, *r] for d, b in sorted(full.items()) if (r := day_row(b, base[d]))], "oldest": [pages, min(full, default=""), min(base)]}
                with open(p + ".tmp", "w", encoding="utf-8") as f:
                    json.dump(j, f)
                os.replace(p + ".tmp", p)
            rows += j["rows"]
            oldest[code] = j["oldest"]
            done += 1
            log(f"{code} {j['oldest']} {len(j['rows'])}일")
            if done in (3, 20) or done % 60 == 0:
                report("받는 중")
        except Reject as e:
            skipped[code] = str(e)
            log(f"{code} 건너뜀: {e}")
        except Stop as e:
            note = f"멈춤: {e}"
            break
    report(note)
    if note == "다 받음":
        open(DONE, "w").write(dt.datetime.now(KST).isoformat())
    log(note)
