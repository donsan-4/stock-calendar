# 브리핑 듣기 음성 만들기(12-17 사용자 "여성빠름이 좋은데?", "매일 자동으로 가즈아")
# 대본(audio): 한 줄 = 한 문장, 빈 줄 = 문단. 문장마다 합성해 이어 붙이고 SRT 자막도 같이 만듦.
# 목소리 = MS Edge 읽기(edge-tts) ko-KR-SunHiNeural, 속도 +22%, 문장 쉼 0.08초·문단 0.3초 (무료, 비공식 → 막히면 다른 공식 TTS로 바꿀 자리)
# 사용: python3 tts.py 대본.txt 출력폴더   → audio.mp3, audio.srt, 마지막 줄에 길이(초)
import asyncio, os, shutil, subprocess, sys, tempfile
import edge_tts

VOICE, RATE = "ko-KR-SunHiNeural", "+22%"
GAP, PARA_GAP = 0.08, 0.3
SAY = {"S&P500": "에스앤피 500", "S&P": "에스앤피", "VIX": "빅스", "EWY": "이더블유와이", "·": ", "}


def spoken(t):
    for k, v in SAY.items():
        t = t.replace(k, v)
    return t


def dur(p):
    return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p]).decode())


def ts(s):
    ms = int(round(s * 1000))
    return f"{ms//3600000:02d}:{ms//60000%60:02d}:{ms//1000%60:02d},{ms%1000:03d}"


def ff(*a):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *a], check=True)


async def main(src, out):
    raw = open(src, encoding="utf-8").read().strip().split("\n")
    lines = [(l.strip(), j + 1 >= len(raw) or not raw[j + 1].strip()) for j, l in enumerate(raw) if l.strip()]
    tmp = tempfile.mkdtemp(prefix="tts-")
    for g in (GAP, PARA_GAP):
        ff("-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", str(g), os.path.join(tmp, f"gap{g}.wav"))
    parts, srt, t = [], [], 0.0
    for i, (text, para_end) in enumerate(lines):
        mp3 = os.path.join(tmp, f"{i:03d}.mp3")
        for attempt in range(4):
            try:
                await edge_tts.Communicate(spoken(text), VOICE, rate=RATE).save(mp3)
                break
            except Exception:
                if attempt == 3:
                    raise
                await asyncio.sleep(2 + attempt * 3)
        wav = mp3[:-4] + ".wav"
        ff("-i", mp3, "-ar", "24000", "-ac", "1", wav)
        d = dur(wav)
        srt.append(f"{len(srt) + 1}\n{ts(t)} --> {ts(t + d)}\n{text}\n")
        g = PARA_GAP if para_end else GAP
        parts += [wav, os.path.join(tmp, f"gap{g}.wav")]
        t += d + g
    lst = os.path.join(tmp, "list.txt")
    with open(lst, "w") as f:
        f.writelines(f"file '{p}'\n" for p in parts)
    os.makedirs(out, exist_ok=True)
    mp3out = os.path.join(out, "audio.mp3")
    ff("-f", "concat", "-safe", "0", "-i", lst, "-af", "loudnorm=I=-16:TP=-1.5", "-ar", "44100", "-ac", "1", "-b:a", "64k", mp3out)
    with open(os.path.join(out, "audio.srt"), "w", encoding="utf-8") as f:
        f.write("\n".join(srt))
    shutil.rmtree(tmp, ignore_errors=True)
    print(f"{dur(mp3out):.1f}")


asyncio.run(main(sys.argv[1], sys.argv[2]))
