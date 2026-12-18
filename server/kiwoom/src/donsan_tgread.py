# -*- coding: utf-8 -*-
"""남의 시황 텔방(공개 채널) 새 글 읽기 → 암호화해서 movers-data/tgread/<날짜>.enc (12-16 사용자)

· 1분시황 대본에 '사실만' 참고하려는 비공개 자료. 문장·구성은 어디에도 옮기지 않음.
· 클라우드·GitHub Actions에선 t.me가 막혀 있어(Actions 우회 금지) 이 서버에서만 읽음.
· 공개 채널 웹 미리보기(https://t.me/s/<채널>)만 읽음 — 로그인·텔레 계정 안 씀.
· 저장소가 공개라 원문은 그대로 안 올림: 저장소의 공개키(server/kiwoom/tgread_pub.pem)로 암호화.
  푸는 개인키는 프로젝트 비공개 폴더에만 있음(tools/tgread/pull.py가 풂). 서버에는 원문이 kiwoom_data/tgread/에 남음.
· 12-16 사용자 "오전장 특징주 인포스탁 뜨잖아": 평일 10:50~13:00엔 인포스탁데일리 국장 기사 목록에서
  '[테마시황] 오전장 특징 테마', '[MMDD시황레이더]', '특징주' 제목 기사도 같이 읽어 같은 파일에 넣음(출처 '인포스탁').
  오전장 시황 초안(tools/brief/AM.md)의 뼈대. 역시 사실만 쓰고 문장은 안 옮김.
· 평일 07:10~09:00에 시황맨 긴 장전 시황 글을 못 받았으면 사장님 개인 텔레로 한 번 알림(premarket_alert, 12-17).
실행: python kwrun.py donsan_tgread          (cron 5분마다)
      python kwrun.py donsan_tgread --force  (업로드 없이 읽은 글 수·시각만 출력)
"""
import os, re, sys, json, html, base64, subprocess, tempfile, datetime as dt
import requests
import collector as C
from donsan_movers import read_token
from donsan_intraday import upload

KST = dt.timezone(dt.timedelta(hours=9))
CHANNELS = {"shmstory": "시황맨", "joodeok": "주덕"}
DIR = os.path.join(C.OUT, "tgread")
PUB = "/opt/donsan/repo/server/kiwoom/tgread_pub.pem"
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"}


def log(msg):
    os.makedirs(DIR, exist_ok=True)
    line = f"[{dt.datetime.now(KST):%m-%d %H:%M:%S}] {msg}"
    print(line, flush=True)
    with open(os.path.join(DIR, "tgread_log.txt"), "a", encoding="utf-8") as f:
        f.write(line + "\n")


def clean(s):
    s = re.sub(r"<br\s*/?>", "\n", s)
    s = re.sub(r"<[^>]+>", "", s)
    return html.unescape(s).strip()


def parse(page, ch):
    """t.me/s 페이지 → [{id, at(KST iso), text, photo}] (오래된 글 먼저)"""
    out = []
    for blk in page.split('data-post="')[1:]:
        m = re.match(r"([^/\"]+)/(\d+)\"", blk)
        if not m or m.group(1).lower() != ch.lower():
            continue
        t = re.search(r'<time[^>]*datetime="([^"]+)"', blk)
        if not t:
            continue
        at = dt.datetime.fromisoformat(t.group(1)).astimezone(KST)
        tx = re.search(r'<div class="tgme_widget_message_text[^"]*"[^>]*>(.*?)</div>', blk, re.S)
        text = clean(tx.group(1)) if tx else ""
        photo = "tgme_widget_message_photo" in blk
        if not text and not photo:
            continue
        out.append({"id": int(m.group(2)), "at": at.isoformat(timespec="minutes"), "text": text, "photo": photo})
    return out


IS_HOST = "https://www.infostockdaily.co.kr"
IS_LIST = IS_HOST + "/news/articleList.html?sc_section_code=S1N17&view_type=sm"
STATUS = {}  # 12-17: 인포스탁 목록을 읽었는지(기사 수만, 본문 없음) → movers-data/tgread/infostock-status.json
IS_PICK = re.compile(r"오전장|시황레이더|특징주|테마시황")


def infostock(seen):
    """인포스탁 국장 기사 목록 → 오늘 올라온 오전장 관련 새 기사 [{id, at, text, photo}]. seen = 이미 받은 idxno"""
    now = dt.datetime.now(KST)
    if now.weekday() >= 5 or not (1050 <= now.hour * 100 + now.minute <= 1300):
        return []
    r = requests.get(IS_LIST, headers=UA, timeout=30)
    r.raise_for_status()
    found = {}
    for m in re.finditer(r'href="[^"]*articleView\.html\?idxno=(\d+)"[^>]*>(.*?)</a>', r.text, re.S):
        title = " ".join(clean(m.group(2)).split())
        if title and IS_PICK.search(title) and m.group(1) not in found:
            found[m.group(1)] = title
    listed = len(set(re.findall(r"articleView\.html\?idxno=(\d+)", r.text)))
    STATUS.update(t=now.isoformat(timespec="minutes"), listed=listed, matched=len(found))
    out = []
    for idx, title in list(found.items())[:8]:
        if int(idx) in seen:
            continue
        a = requests.get(f"{IS_HOST}/news/articleView.html?idxno={idx}", headers=UA, timeout=30)
        a.raise_for_status()
        at = None
        pt = re.search(r'article:published_time"\s+content="([^"]+)"', a.text)
        if pt:
            try:
                at = dt.datetime.fromisoformat(pt.group(1)).astimezone(KST)
            except ValueError:
                at = None
        if not at:
            m2 = re.search(r"입력\s*(\d{4})\.(\d\d)\.(\d\d)\s+(\d\d):(\d\d)", a.text)
            at = dt.datetime(*map(int, m2.groups()), tzinfo=KST) if m2 else now
        if at.date() != now.date():
            continue
        body = re.search(r'id="article-view-content-div"[^>]*>(.*?)</article>', a.text, re.S)
        text = clean(re.sub(r"</p>|</div>", "\n\n", re.sub(r"<(script|style|figure)[^>]*>.*?</\1>", "", body.group(1), flags=re.S))) if body else ""
        if not text:
            og = re.search(r'og:description"\s+content="([^"]*)"', a.text)
            text = html.unescape(og.group(1)) if og else ""
        text = re.sub(r"\n{3,}", "\n\n", text)
        out.append({"id": int(idx), "at": at.isoformat(timespec="minutes"), "text": f"{title}\n\n{text}"[:6000], "photo": False})
    return out


def encrypt(raw):
    """AES-256 키를 새로 만들어 본문을 잠그고, 그 키는 RSA 공개키(OAEP)로 잠금 → JSON 한 덩어리"""
    key, iv = os.urandom(32), os.urandom(16)
    with tempfile.TemporaryDirectory() as td:
        kp = os.path.join(td, "k")
        with open(kp, "wb") as f:
            f.write(key)
        ek = subprocess.run(["openssl", "pkeyutl", "-encrypt", "-pubin", "-inkey", PUB, "-in", kp,
                             "-pkeyopt", "rsa_padding_mode:oaep", "-pkeyopt", "rsa_oaep_md:sha256"],
                            capture_output=True, check=True).stdout
    body = subprocess.run(["openssl", "enc", "-aes-256-cbc", "-K", key.hex(), "-iv", iv.hex()],
                          input=raw, capture_output=True, check=True).stdout
    return json.dumps({"v": 1, "k": base64.b64encode(ek).decode(), "iv": iv.hex(),
                       "d": base64.b64encode(body).decode()})


def premarket_alert(force=False):
    """12-17 사용자 "니가 받아서 혼자 하는 게 낫겠다, 손 최대한 안 타게": 평일 07:10~09:00에
    시황맨 긴 장전 시황 글(06시대, '12월 17일 시황.'처럼 시작)을 아직 못 받았으면 사장님 개인 텔레로 한 번만 알림.
    받았으면 조용히 넘어감. 사장님은 그날만 글이나 캡처를 보내면 됨."""
    now = dt.datetime.now(KST)
    if not force and (now.weekday() >= 5 or not (710 <= now.hour * 100 + now.minute < 900)):
        return
    day = now.date().isoformat()
    flag = os.path.join(DIR, f"{day}.premarket_alerted")
    if os.path.exists(flag) and not force:
        return
    fp = os.path.join(DIR, f"{day}.json")
    posts = json.load(open(fp, encoding="utf-8"))["posts"] if os.path.exists(fp) else []
    got = any(q["src"] == "시황맨" and "05:00" <= q["at"][11:16] < "09:00" and "시황" in q["text"][:20] for q in posts)
    if got:
        if force:
            log("장전 확인: 시황맨 긴 장전 글 받음")
        return
    import donsan_watch as W  # pandas 무거워서 필요할 때만
    msg = (f"[돈산] {now:%m-%d %H:%M} 시황맨 장전 시황(긴 글)을 아직 못 받았어요.\n"
           "서버가 텔방을 못 읽었거나 오늘 글이 늦는 것 같아요.\n"
           "장전 대본은 이 글 없이 쓰는 중이라, 보실 수 있으면 프로젝트 채팅에 붙여 주세요.")
    log("시황맨 장전 글 없음 → 개인 텔레 알림")
    if W.send(msg, W.keys()) or force:
        open(flag, "w").close()


def main():
    force = "--force" in sys.argv
    os.makedirs(DIR, exist_ok=True)
    changed = set()
    tp = os.path.join(DIR, f"{dt.datetime.now(KST).date().isoformat()}.json")
    seen = {int(q["key"].split("/")[1]) for q in (json.load(open(tp, encoding="utf-8"))["posts"] if os.path.exists(tp) else [])
            if q["key"].startswith("infostock/")}
    for ch, name in {**CHANNELS, "infostock": "인포스탁"}.items():
        try:
            if ch == "infostock":
                posts = infostock(seen)
            else:
                r = requests.get(f"https://t.me/s/{ch}", headers=UA, timeout=30)
                r.raise_for_status()
                posts = parse(r.text, ch)
        except Exception as e:  # noqa: BLE001
            log(f"{name} 읽기 실패: {e}")
            if ch == "infostock":
                STATUS.update(t=dt.datetime.now(KST).isoformat(timespec="minutes"), err=str(e)[:200])
            continue
        if force:
            log(f"{name}: {len(posts)}개 " + ", ".join(p["at"][5:16] for p in posts[-8:]))
            continue
        for p in posts:
            day = p["at"][:10]
            fp = os.path.join(DIR, f"{day}.json")
            d = json.load(open(fp, encoding="utf-8")) if os.path.exists(fp) else {"date": day, "posts": []}
            key = f"{ch}/{p['id']}"
            old = next((q for q in d["posts"] if q["key"] == key), None)
            rec = {"key": key, "src": name, **p}
            if old == rec:
                continue
            if old:
                d["posts"].remove(old)
                rec["edited"] = True
            d["posts"].append(rec)
            d["posts"].sort(key=lambda q: q["at"])
            json.dump(d, open(fp, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
            changed.add(day)
            if not old:
                log(f"새 글 {name} {p['at'][5:16]} {p['text'][:30]!r}")
    if not force:
        try:
            premarket_alert()
        except Exception as e:  # noqa: BLE001
            log(f"장전 알림 확인 실패: {e}")
    changed |= {f[:-6] for f in os.listdir(DIR) if f.endswith(".retry")}
    if force or not (changed or STATUS):
        return
    tok = read_token()
    if not tok:
        log("GITHUB_TOKEN 없음"); return
    sp = os.path.join(DIR, "infostock-status.json")
    last = json.load(open(sp, encoding="utf-8")) if os.path.exists(sp) else {}
    same = {k: v for k, v in last.items() if k != "t"} == {k: v for k, v in STATUS.items() if k != "t"} and last.get("t", "")[:10] == STATUS.get("t", "")[:10]
    if STATUS and tok and not same:  # 숫자가 바뀌었거나 그날 첫 확인일 때만 올림(커밋 줄이기)
        json.dump(STATUS, open(sp, "w", encoding="utf-8"), ensure_ascii=False)
        try:
            upload(tok, "tgread/infostock-status.json", json.dumps(STATUS, ensure_ascii=False), "인포스탁 목록 확인")
        except Exception as e:  # noqa: BLE001
            log(f"인포스탁 상태 올리기 실패: {e}")
    log(f"인포스탁 목록 {STATUS}") if STATUS else None
    for day in sorted(changed):
        raw = open(os.path.join(DIR, f"{day}.json"), "rb").read()
        try:
            upload(tok, f"tgread/{day}.enc", encrypt(raw), f"텔방 읽기 {day} (암호화)")
        except Exception as e:  # noqa: BLE001
            log(f"{day} 올리기 실패: {e}")
            # 다음 실행 때 다시 올리도록 표시 파일을 남김
            open(os.path.join(DIR, f"{day}.retry"), "w").close()
            continue
        rp = os.path.join(DIR, f"{day}.retry")
        if os.path.exists(rp):
            os.remove(rp)


if __name__ == "__main__":
    main()
