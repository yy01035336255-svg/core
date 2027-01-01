#!/usr/bin/env python3
"""شرائح → MP4 بصوت مصري مجاني (edge-tts).

بياخد صور الشرائح (slide1.png …) ونص كل شريحة، بيولّد صوت لكل شريحة،
وبيحسب مدة كل شريحة من طول صوتها، وبعدها بيركّب MP4 واحد بصوت.

مفيش مفتاح ولا حساب: edge-tts بيستخدم خدمة القراءة المجانية بتاعة Edge.
الأصوات المصرية: ar-EG-ShakirNeural (راجل) · ar-EG-SalmaNeural (ست).

الاستخدام (بيتشغّل في GitHub Actions أو محليًا):
  SLIDES='[{"title":"...","sub":"..."}]' TITLE='...' OUT=video/render/x.mp4 python3 video/render_voice.py
"""
import asyncio
import json
import os
import subprocess
import sys

SLIDES = json.loads(os.environ.get("SLIDES") or "[]")
TITLE = (os.environ.get("TITLE") or "").strip()
VOICE = (os.environ.get("VOICE") or "ar-EG-ShakirNeural").strip()
OUT = os.environ.get("OUT") or "out.mp4"
PAD = float(os.environ.get("PAD") or "0.35")
WORK = os.environ.get("WORK") or "dist-video"


def run(cmd, **kw):
    res = subprocess.run(cmd, capture_output=True, text=True, **kw)
    if res.returncode != 0:
        sys.stderr.write((res.stderr or "")[-1500:])
        raise SystemExit("فشل الأمر: " + " ".join(cmd[:4]))
    return res.stdout


def duration(path):
    try:
        out = run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path])
        return float((out or "0").strip() or 0)
    except SystemExit:
        return 0.0


GEMINI_KEYS = [k.strip() for k in (os.environ.get("GEMINI_KEYS") or "").split(",") if k.strip()]
VOICE_GEMINI = os.environ.get("GEMINI_VOICE") or "Achird"


def speak_gemini(text, path):
    """صوت Gemini مع تبديل تلقائي بين المفاتيح — بيرجع True لو نجح."""
    if not GEMINI_KEYS:
        return False
    try:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        from gemini_rotate import Rotator, QuotaExhausted
    except Exception:  # noqa: BLE001
        return False
    rotator = Rotator(GEMINI_KEYS, log_path=os.path.join(os.path.dirname(os.path.abspath(__file__)), "voice-rotate.log"))
    try:
        audio, mime = rotator.speech(text, voice=VOICE_GEMINI)
    except QuotaExhausted as error:
        print("كل مفاتيح Gemini خلصت:", str(error)[:120])
        return False
    except Exception as error:  # noqa: BLE001
        print("Gemini TTS فشل:", str(error)[:120])
        return False
    raw = os.path.splitext(path)[0] + ".raw"
    with open(raw, "wb") as handle:
        handle.write(audio)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", raw, "-ar", "24000", "-ac", "1", path],
                   capture_output=True, text=True)
    try:
        os.remove(raw)
    except OSError:
        pass
    return duration(path) > 0.6


async def speak(text, path):
    import edge_tts

    if speak_gemini(text, path):
        return True
    last = None
    for attempt in range(3):
        try:
            await edge_tts.Communicate(text, VOICE).save(path)
            if os.path.exists(path) and os.path.getsize(path) > 1200 and duration(path) > 0.4:
                return True
            last = "الملف فاضي"
        except Exception as error:  # noqa: BLE001
            last = str(error)[:160]
        await asyncio.sleep(1.5 * (attempt + 1))
    print("تحذير: الصوت فشل للشريحة:", text[:40], "—", last)
    return False


def main():
    if not SLIDES:
        raise SystemExit("مفيش شرائح")
    os.makedirs(WORK, exist_ok=True)
    os.chdir(WORK)

    images = sorted([f for f in os.listdir(".") if f.startswith("slide") and f.endswith(".png")],
                    key=lambda s: int("".join(ch for ch in s if ch.isdigit()) or 0))
    if not images:
        raise SystemExit("مفيش صور شرائح (slide1.png …)")

    plan = []
    for index, slide in enumerate(SLIDES, start=1):
        text = (slide.get("title") or "").strip()
        sub = (slide.get("sub") or "").strip()
        if sub:
            text = (text + "، " + sub).strip("، ")
        if not text:
            text = TITLE or "شريحة"
        audio = f"a{index}.mp3"
        ok = asyncio.run(speak(text, audio))
        seconds = duration(audio) if ok else 3.0
        plan.append({"image": images[min(index - 1, len(images) - 1)], "audio": audio if ok else None,
                     "seconds": max(1.6, seconds + PAD)})
        print(f"شريحة {index}: {seconds:.2f} ثانية صوت → {plan[-1]['seconds']:.2f} ثانية عرض")

    with open("list.txt", "w", encoding="utf-8") as handle:
        for item in plan:
            handle.write(f"file '{item['image']}'\nduration {item['seconds']:.3f}\n")
        handle.write(f"file '{plan[-1]['image']}'\n")

    run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", "list.txt",
         "-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast",
         "-movflags", "+faststart", "silent.mp4"])

    voiced = [item for item in plan if item["audio"]]
    if voiced:
        with open("alist.txt", "w", encoding="utf-8") as handle:
            for item in plan:
                if item["audio"]:
                    handle.write(f"file '{item['audio']}'\n")
                else:
                    handle.write("file 'silence.mp3'\n")
        run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono",
             "-t", "3", "-c:a", "libmp3lame", "-q:a", "5", "silence.mp3"])
        run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", "alist.txt",
             "-c:a", "libmp3lame", "-q:a", "4", "audio.mp3"])
        run(["ffmpeg", "-y", "-loglevel", "error", "-i", "silent.mp4", "-i", "audio.mp3",
             "-c:v", "copy", "-c:a", "aac", "-b:a", "128k", "-shortest", "final.mp4"])
    else:
        run(["ffmpeg", "-y", "-loglevel", "error", "-i", "silent.mp4", "-c", "copy", "final.mp4"])

    os.makedirs(os.path.dirname(OUT) or ".", exist_ok=True)
    os.replace("final.mp4", os.path.join("..", OUT))
    print("تم:", OUT, "— مدة:", round(duration(os.path.join("..", OUT)), 1), "ثانية")


if __name__ == "__main__":
    main()
