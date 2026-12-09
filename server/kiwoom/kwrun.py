# -*- coding: utf-8 -*-
"""서버에서 키움 스크립트를 돌리는 입구: python kwrun.py donsan_intraday [인자...]

하는 일은 하나 — 토큰을 '한 파일'로 같이 쓰게 만드는 것.
키움은 같은 앱키로 새 토큰을 받으면 먼저 받은 토큰이 무효(8005)가 됩니다(12-09 14:30 멈춤 원인).
그래서 intraday·movers·themes가 각자 토큰을 받지 않고, kiwoom_data/intraday/token_cache.json 하나를
파일 잠금(flock) 아래에서 같이 읽고 씁니다. 새 토큰은 '캐시가 없거나 만료됐거나 방금 거부당했을 때'만 받습니다.
스크립트 원본(src/)은 노트북 것 그대로 두고, 여기서 collector.Kiwoom.get_token만 바꿔 끼웁니다.
"""
import fcntl, json, os, runpy, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import collector as C  # noqa: E402

CACHE = os.path.join(C.OUT, "intraday", "token_cache.json")
LOCK = os.path.join(C.OUT, "intraday", "token.lock")
_orig = C.Kiwoom.get_token


def _read():
    try:
        with open(CACHE, encoding="utf-8") as f:
            c = json.load(f)
        return c.get("token"), float(c.get("exp", 0))
    except Exception:
        return None, 0


def get_token(self):
    if self.token and time.time() < self.exp - 300:
        self._kw_last = self.token
        return self.token
    bad = getattr(self, "_kw_last", None)  # 직전에 쓰다 거부당한(=None으로 지워진) 토큰
    os.makedirs(os.path.dirname(CACHE), exist_ok=True)
    with open(LOCK, "w") as lk:
        fcntl.flock(lk, fcntl.LOCK_EX)
        tok, exp = _read()
        if tok and tok != bad and time.time() < exp - 300:
            self.token, self.exp = tok, exp           # 다른 작업이 받아 둔 토큰 재사용
        else:
            self.token = None
            _orig(self)                               # 새 토큰 (collector 원래 코드)
            tmp = CACHE + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump({"token": self.token, "exp": self.exp}, f)
            os.replace(tmp, CACHE)
    self._kw_last = self.token
    return self.token


C.Kiwoom.get_token = get_token

if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit("사용법: python kwrun.py <스크립트이름> [인자...]")
    name = sys.argv[1].removesuffix(".py")
    sys.argv = [os.path.join(HERE, name + ".py")] + sys.argv[2:]
    runpy.run_path(sys.argv[0], run_name="__main__")
