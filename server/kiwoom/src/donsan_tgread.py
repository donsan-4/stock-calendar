# -*- coding: utf-8 -*-
"""남의 시황 텔방(공개 채널) 새 글 읽기 → 암호화해서 movers-data/tgread/<날짜>.enc (12-16 사용자)

· 1분시황 대본에 '사실만' 참고하려는 비공개 자료. 문장·구성은 어디에도 옮기지 않음.
· 클라우드·GitHub Actions에선 t.me가 막혀 있어(Actions 우회 금지) 이 서버에서만 읽음.
· 공개 채널 웹 미리보기(https://t.me/s/<채널>)만 읽음 — 로그인·텔레 계정 안 씀.
· 저장소가 공개라 원문은 그대로 안 올림: 저장소의 공개키(server/kiwoom/tgread_pub.pem)로 암호화.
  푸는 개인키는 프로젝트 비공개 폴더에만 있음(tools/tgread/pull.py가 풂). 서버에는 원문이 kiwoom_data/tgread/에 남음.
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


def main():
    force = "--force" in sys.argv
    os.makedirs(DIR, exist_ok=True)
    changed = set()
    for ch, name in CHANNELS.items():
        try:
            r = requests.get(f"https://t.me/s/{ch}", headers=UA, timeout=30)
            r.raise_for_status()
            posts = parse(r.text, ch)
        except Exception as e:  # noqa: BLE001
            log(f"{name} 읽기 실패: {e}")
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
    changed |= {f[:-6] for f in os.listdir(DIR) if f.endswith(".retry")}
    if force or not changed:
        return
    tok = read_token()
    if not tok:
        log("GITHUB_TOKEN 없음"); return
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
