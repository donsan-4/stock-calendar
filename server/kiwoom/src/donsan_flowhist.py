# -*- coding: utf-8 -*-
"""시세초입검색기 수급 검증용: 큰 시세 시작일·대조군 앞의 종목별 투자자 일별 순매수(키움 ka10059) 받기 — 조회 전용, 한 번만 도는 작업

- 토큰은 kiwoom_data/intraday/token_cache.json 을 '읽기만' 함. 없거나 만료면 새로 받지 않고 그냥 끝냄(다음 예약 때 다시)
- 대상: 저장소 tools/flowhist-events.json (ev 2,862 + ctrl 3,000, 종목코드·날짜만, 공개 가격에서 뽑은 것)
- 결과: kiwoom_data/flowhist/cache.jsonl 에 이어 쓰기(중간에 끊겨도 이어서) → 다 받으면 movers-data backtest/flowhist.json.gz 로 올림
  (투자자별 순매수는 공개 시세 정보, 종목 추천 목록 아님)
- 실행: python donsan_flowhist.py [--probe]   (--probe: 삼성전자 한 건만 받아 응답 모양 출력)
"""
import os, sys, json, time, gzip, base64, datetime as dt
import requests

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import collector as C  # noqa: E402  (OUT, BASE 경로만 씀)

CACHE_TOK = os.path.join(C.OUT, "intraday", "token_cache.json")
WD = os.path.join(C.OUT, "flowhist")
OUTF = os.path.join(WD, "cache.jsonl")
DONE = os.path.join(WD, "uploaded")
EVENTS = "/opt/donsan/repo/tools/flowhist-events.json"
REPO, BRANCH = "donsan-4/stock-calendar", "movers-data"
KEEP = ("dt", "cur_prc", "ind_invsr", "frgnr_invsr", "orgn", "fnnc_invt", "insrnc", "invtrt", "etc_fnnc", "bank",
        "penfnd_etc", "samo_fund", "natn", "etc_corp", "natfor")


def token():
    try:
        c = json.load(open(CACHE_TOK, encoding="utf-8"))
        if c.get("token") and time.time() < float(c.get("exp", 0)) - 300:
            return c["token"]
    except Exception:
        pass
    return None


def ka10059(tok, code, day):
    h = {"Content-Type": "application/json;charset=UTF-8", "authorization": f"Bearer {tok}", "api-id": "ka10059"}
    body = {"dt": day, "stk_cd": code, "amt_qty_tp": "1", "trde_tp": "0", "unit_tp": "1000"}
    for _ in range(4):
        r = requests.post(C.BASE + "/api/dostk/stkinfo", headers=h, json=body, timeout=20)
        if r.status_code == 429:
            time.sleep(5); continue
        if r.status_code == 401:
            return None, "401"
        try:
            return r.json(), None
        except ValueError:
            time.sleep(2)
    return None, "fail"


def read_key(name):
    p = os.path.join(HERE, "keys.txt")
    for ln in open(p, encoding="utf-8-sig"):
        if ln.strip().upper().startswith(name + "="):
            return ln.split("=", 1)[1].strip()
    return None


def upload(path, raw, msg):
    tok = read_key("GITHUB_TOKEN")
    if not tok:
        print("GITHUB_TOKEN 없음 → 업로드 건너뜀"); return False
    url = f"https://api.github.com/repos/{REPO}/contents/{path}"
    h = {"Authorization": f"Bearer {tok}", "Accept": "application/vnd.github+json"}
    r = requests.get(url, headers=h, params={"ref": BRANCH}, timeout=20)
    body = {"message": msg, "branch": BRANCH, "content": base64.b64encode(raw).decode()}
    if r.status_code == 200: body["sha"] = r.json().get("sha")
    r = requests.put(url, headers=h, json=body, timeout=60)
    print(f"업로드 {path}: HTTP {r.status_code}")
    return r.status_code in (200, 201)


def main():
    os.makedirs(WD, exist_ok=True)
    if os.path.exists(DONE) and "--probe" not in sys.argv:
        print("이미 끝남"); return
    tok = token()
    if not tok:
        print(f"{dt.datetime.now():%m-%d %H:%M} 토큰 없음·만료 → 새로 받지 않고 끝냄(다음 예약 때)"); return
    if "--probe" in sys.argv:
        d, err = ka10059(tok, "005930", dt.date.today().strftime("%Y%m%d"))
        print("오류" if err else "", err or "")
        if d:
            lst = C.first_list(d)
            print("키:", list(d.keys()), "줄 수:", len(lst))
            print(json.dumps(lst[:2], ensure_ascii=False)[:1500])
        return
    ev = json.load(open(EVENTS, encoding="utf-8"))
    todo = [("ev", c, d) for c, d in ev["ev"]] + [("ctrl", c, d) for c, d in ev["ctrl"]]
    have = set()
    if os.path.exists(OUTF):
        for ln in open(OUTF, encoding="utf-8"):
            try:
                j = json.loads(ln); have.add((j["k"], j["c"], j["d"]))
            except Exception:
                pass
    n = 0
    with open(OUTF, "a", encoding="utf-8") as f:
        for k, c, d in todo:
            if (k, c, d) in have: continue
            data, err = ka10059(tok, c, d)
            if err == "401":
                print("토큰 거부(401) → 멈춤, 다음 예약 때 이어서"); return
            rows = [{x: it.get(x) for x in KEEP} for it in C.first_list(data or {})][:60]
            if n < 5 and not rows:
                # 응답 모양이 예상과 다르면 수천 건 헛돌지 말고 원문 하나 올리고 멈춤
                upload("backtest/flowhist-probe.json", json.dumps({"c": c, "d": d, "resp": data}, ensure_ascii=False)[:20000].encode("utf-8"), "ka10059 응답 확인")
                print("빈 응답 → 원문 올리고 멈춤"); return
            f.write(json.dumps({"k": k, "c": c, "d": d, "rows": rows, "rc": (data or {}).get("return_code")}, ensure_ascii=False) + "\n")
            f.flush(); n += 1
            if n % 200 == 0: print(f"{n}건", flush=True)
            time.sleep(0.25)
    lines = open(OUTF, encoding="utf-8").read().splitlines()
    print(f"다 받음: {len(lines)}건")
    raw = gzip.compress(("[" + ",".join(lines) + "]").encode("utf-8"))
    if upload("backtest/flowhist.json.gz", raw, "시세초입검색기 수급 과거치(ka10059)"):
        open(DONE, "w").write(dt.datetime.now().isoformat())


if __name__ == "__main__":
    main()
