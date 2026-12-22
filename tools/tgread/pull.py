# -*- coding: utf-8 -*-
"""서버가 암호화해 올린 남의 시황 텔방 글(movers-data/tgread/<날짜>.enc)을 풀어 프로젝트 비공개 폴더에 저장 (12-16)

1분시황 예약 작업이 대본 쓰기 전에 부름(tools/brief/SCHEDULED.md 1-1). 원문은 비공개 참고용, 사실만 씀.
  python3 tools/tgread/pull.py [일수=3]
· 개인키: /mnt/project-files/tgread/key/tgread_priv.pem (저장소에 절대 넣지 않음)
· 결과:   /mnt/project-files/돈산시황-시험/받은시황/<날짜>/<출처>-<HHMM>.md  (글 하나당 파일 하나, 이미 있으면 덮어씀)
· 07:00 대체(12-17 사장님 "내가 7시까지 안 보내면 니가 알아서", 7시 10분으로 정정): 오늘 07:10이 지났는데 사장님이 보낸
  시황맨-장전.md 가 없으면, 서버가 받은 그날 시황맨 긴 장전 시황 글(06시대, 07시 모닝 브리핑 말고)을 시황맨-장전.md 로도 저장.
  사장님이 나중에 보내면 같은 이름으로 덮어씀(사람 것이 우선).
"""
import os, sys, json, base64, subprocess, tempfile, urllib.request, datetime as dt

KEY = os.environ.get("TGREAD_KEY", "/mnt/project-files/tgread/key/tgread_priv.pem")
OUT = os.environ.get("TGREAD_OUT", "/mnt/project-files/돈산시황-시험/받은시황")
SRC = "https://raw.githubusercontent.com/donsan-4/stock-calendar/movers-data/tgread/{}.enc"
KST = dt.timezone(dt.timedelta(hours=9))


def decrypt(blob):
    j = json.loads(blob)
    with tempfile.TemporaryDirectory() as td:
        ep = os.path.join(td, "ek")
        open(ep, "wb").write(base64.b64decode(j["k"]))
        key = subprocess.run(["openssl", "pkeyutl", "-decrypt", "-inkey", KEY, "-in", ep,
                              "-pkeyopt", "rsa_padding_mode:oaep", "-pkeyopt", "rsa_oaep_md:sha256"],
                             capture_output=True, check=True).stdout
    return subprocess.run(["openssl", "enc", "-d", "-aes-256-cbc", "-K", key.hex(), "-iv", j["iv"]],
                          input=base64.b64decode(j["d"]), capture_output=True, check=True).stdout


RELAY = os.environ.get("DS_RELAY", "https://donsan-relay.donsan.workers.dev")
# User-Agent: 파이썬 기본값(Python-urllib)은 중계 서버 앞 Cloudflare가 403(1010)으로 막음(12-22)
ORIGIN = {"Origin": "https://donsan.kr", "User-Agent": "donsan-tgread/1.0"}


def relay_url(day):
    # 12-20: 시세 원자료가 비공개 저장소로 → 중계 서버가 비공개 사본 번호(p)를 주면 그걸로
    try:
        with urllib.request.urlopen(urllib.request.Request(RELAY + "/v1/head", headers=ORIGIN), timeout=15) as r:
            s = (json.load(r).get("p") or {}).get("movers-data")
        return f"{RELAY}/v1/md/{s}/tgread/{day}.enc" if s else None
    except Exception:  # noqa: BLE001
        return None


def fetch(day):
    # 중계 서버(비공개) → GitHub API(raw 주소는 5분 캐시) → raw
    api = f"https://api.github.com/repos/donsan-4/stock-calendar/contents/tgread/{day}.enc?ref=movers-data"
    rel = relay_url(day)
    for url, h in (((rel, ORIGIN),) if rel else ()) + ((api, {"Accept": "application/vnd.github.raw"}), (SRC.format(day), {})):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=30) as r:
                return r.read()
        except Exception:  # noqa: BLE001
            continue
    return None


def write_day(d):
    n = 0
    for p in d["posts"]:
        hhmm = p["at"][11:16].replace(":", "")
        folder = os.path.join(OUT, p["at"][:10])
        os.makedirs(folder, exist_ok=True)
        head = (f"출처: {p['src']}{'데일리 기사' if p['src'] == '인포스탁' else ' 텔방'} (서버 자동 수집, 글 시각 {p['at'][5:16].replace('T', ' ')} KST"
                f"{', 사진 있음' if p.get('photo') else ''}{', 수정됨' if p.get('edited') else ''}). "
                "원문 비공개, 문장·구성 사용 금지, 사실만.\n\n")
        fp = os.path.join(folder, f"{p['src']}-{hhmm}.md")
        body = head + p["text"] + "\n"
        if not os.path.exists(fp) or open(fp, encoding="utf-8").read() != body:
            open(fp, "w", encoding="utf-8").write(body)
            n += 1
    return n


def premarket_fallback(day, posts, now):
    """07:10 넘었는데 사장님 시황맨 장전 글이 없으면 자동 수집본으로 대신 채움. 채웠으면 True"""
    if day != now.date().isoformat() or (now.hour, now.minute) < (7, 10):
        return False
    fp = os.path.join(OUT, day, "시황맨-장전.md")
    if os.path.exists(fp):
        return False
    cand = sorted((p for p in posts if p["src"] == "시황맨" and p["at"][:10] == day
                   and "05:00" <= p["at"][11:16] < "07:10"), key=lambda p: p["at"])
    if not cand:
        return False
    # 긴 장전 시황 본글('12월 17일 시황.' 처럼 시작)을 먼저, 없으면 가장 긴 글(짧은 모닝 브리핑 말고)
    main = [p for p in cand if "시황" in p["text"][:20]] or cand
    post = max(main, key=lambda p: len(p["text"]))
    os.makedirs(os.path.dirname(fp), exist_ok=True)
    head = ("출처: 시황맨 텔방 (07:10 자동 대체: 사장님이 7시 10분까지 안 보내서 서버 자동 수집본을 씀, "
            f"글 시각 {post['at'][5:16].replace('T', ' ')} KST). 원문 비공개, 문장·구성 사용 금지, 사실만.\n\n")
    open(fp, "w", encoding="utf-8").write(head + post["text"] + "\n")
    return True


def main():
    days = int(sys.argv[1]) if len(sys.argv) > 1 else 3
    today = dt.datetime.now(KST).date()
    total = 0
    for i in range(days):
        day = (today - dt.timedelta(days=i)).isoformat()
        blob = fetch(day)
        if not blob:
            print(f"{day}: 자료를 못 받음(글이 없는 날이거나 중계 서버 연결 실패)")  # 조용히 넘기면 '새 글 없음'으로 오해(12-22)
            continue
        d = json.loads(decrypt(blob))
        n = write_day(d)
        if premarket_fallback(day, d["posts"], dt.datetime.now(KST)):
            print(f"{day}: 사장님 시황맨 장전 글 없음(7시 10분 지남) → 자동 수집본으로 시황맨-장전.md 채움")
            n += 1
        total += n
        print(f"{day}: 글 {len(d['posts'])}개 (" + ", ".join(f"{p['src']} {p['at'][11:16]}" for p in d["posts"]) + f"), 새로 쓴 파일 {n}")
    print(f"끝: 새로 쓴 파일 {total}")


if __name__ == "__main__":
    main()
