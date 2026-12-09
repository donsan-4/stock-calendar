# -*- coding: utf-8 -*-
"""키움 테마(인포스탁 분류) 사전 받기 (조회 전용, 키 출력 없음)
- ka90001 테마그룹 목록 → ka90002 테마별 구성 종목
- 결과는 이 PC에만 저장: kiwoom_data/themes/themes_YYYY-MM-DD.json, themes_latest.json
  (인포스탁 유료 DB라 GitHub·사이트에는 올리지 않음)
- 오늘의 상위 종목(movers/날짜.json)이 있으면 종목별 테마 후보를 붙여
  kiwoom_data/movers_themes/날짜.json 으로 저장 (이것도 PC에만)
실행: python donsan_themes.py          (donsan_movers.py 가 끝에 자동으로 부름)
"""
import os, json, datetime as dt
import collector as C

TDIR = os.path.join(C.OUT, "themes")
PATH = "/api/dostk/thme"


def groups(k):
    out, cont, key = [], "N", ""
    for _ in range(30):
        d, cont, key = k.post(PATH, "ka90001", {"qry_tp": "0", "stk_cd": "", "date_tp": "1", "thema_nm": "",
                                               "flu_pl_amt_tp": "1", "stex_tp": "1"}, cont, key)
        if str(d.get("return_code", "0")) != "0":
            raise RuntimeError(f"테마 목록 실패: {d.get('return_msg')}")
        out += C.first_list(d)
        if cont != "Y":
            break
    return out


def members(k, code):
    d, _, _ = k.post(PATH, "ka90002", {"date_tp": "1", "thema_grp_cd": code, "stex_tp": "1"})
    if str(d.get("return_code", "0")) != "0":
        return None
    return [{"code": str(it.get("stk_cd", "")).replace("A", "")[:6], "name": it.get("stk_nm", "")} for it in C.first_list(d)]


def fetch():
    k = C.Kiwoom()
    gs = groups(k)
    if gs:
        print("테마 목록 항목 예시 키:", sorted(gs[0].keys()))
    themes, fail = [], 0
    for g in gs:
        code = g.get("thema_grp_cd") or g.get("thema_cd")
        name = g.get("thema_nm")
        m = members(k, code)
        if m is None:
            fail += 1; continue
        themes.append({"code": code, "name": name, "stocks": m})
    os.makedirs(TDIR, exist_ok=True)
    day = dt.date.today().isoformat()
    text = json.dumps({"date": day, "themes": themes}, ensure_ascii=False, indent=0)
    for f in (f"themes_{day}.json", "themes_latest.json"):
        open(os.path.join(TDIR, f), "w", encoding="utf-8").write(text)
    print(f"테마 {len(themes)}개 저장 (구성 종목 조회 실패 {fail})")
    return themes


def tag_movers(themes):
    by = {}
    for t in themes:
        for s in t["stocks"]:
            by.setdefault(s["code"], []).append(t["name"])
    p = os.path.join(C.OUT, "movers", "")
    files = sorted(f for f in os.listdir(p) if f.endswith(".json")) if os.path.isdir(p) else []
    if not files:
        return
    f = files[-1]
    m = json.load(open(p + f, encoding="utf-8"))
    for lst in ("top_rate", "top_amount"):
        for r in m[lst]:
            r["themes"] = by.get(r["code"], [])
    od = os.path.join(C.OUT, "movers_themes")
    os.makedirs(od, exist_ok=True)
    json.dump(m, open(os.path.join(od, f), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"테마 후보 붙임: movers_themes/{f}")


def main():
    latest = os.path.join(TDIR, "themes_latest.json")
    fresh = os.path.exists(latest) and (dt.datetime.now().timestamp() - os.path.getmtime(latest) < 6 * 86400)
    themes = json.load(open(latest, encoding="utf-8"))["themes"] if fresh else fetch()
    tag_movers(themes)


if __name__ == "__main__":
    main()
