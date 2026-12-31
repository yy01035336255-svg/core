"""يبني فيديو MP4 من سجل التشغيل الحقيقي (out/run_timeline.jsonl) + أرقام metrics.json.

مفيش أي رقم مكتوب بالإيد: كل اللي في الفيديو جاي من الملفين دول.
    python3 make_video.py
"""
import json
import os
import shutil
import subprocess

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
FRAMES = "/tmp/mlab_frames"
W, H = 1280, 720
AR = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
ARB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"

BG = (13, 17, 23)
CARD = (22, 27, 34)
LINE = (48, 54, 61)
INK = (230, 237, 243)
MUTED = (139, 148, 158)
YEL = (250, 204, 21)
OK = (63, 185, 80)


def has_arabic(text):
    return any("\u0600" <= ch <= "\u06FF" for ch in text)


def font_for(text, size):
    return ImageFont.truetype(AR if has_arabic(text) else MONO, size)


def draw_text(draw, xy, text, size, color, anchor="la"):
    f = font_for(text, size)
    if has_arabic(text):
        draw.text(xy, text, font=f, fill=color, anchor=anchor, direction="rtl", language="ar")
    else:
        draw.text(xy, text, font=f, fill=color, anchor=anchor)


def base():
    img = Image.new("RGB", (W, H), BG)
    return img, ImageDraw.Draw(img)


def frame_title():
    img, d = base()
    d.rectangle([0, 0, W, 6], fill=YEL)
    draw_text(d, (W - 60, 210), "تدريب نموذج من الصفر", 62, INK, anchor="ra")
    draw_text(d, (W - 60, 300), "مهمة حقيقية: تصنيف تغريدات عربية إلى ٤ فئات (ASTD)", 30, MUTED, anchor="ra")
    draw_text(d, (W - 60, 360), "بيانات حقيقية · موديل مكتوب من أول سطر · أرقام قبل وبعد", 26, YEL, anchor="ra")
    draw_text(d, (W - 60, 470), "مستر يوسف — مختبر التدريب", 24, MUTED, anchor="ra")
    return img


def frame_terminal(lines, title="terminal — ml/task"):
    img, d = base()
    d.rectangle([0, 0, W, 46], fill=CARD)
    d.line([0, 46, W, 46], fill=LINE)
    for i, c in enumerate([(248, 81, 73), (210, 153, 34), (63, 185, 80)]):
        d.ellipse([18 + i * 22, 16, 32 + i * 22, 30], fill=c)
    draw_text(d, (W / 2, 23), title, 20, MUTED, anchor="mm")
    y = 66
    for text in lines[-26:]:
        color = INK
        if text.startswith("$"):
            color = YEL
        elif "خط الأساس" in text or "[result]" in text or "بعد التدريب" in text:
            color = OK
        elif text.startswith("[eval]") or text.startswith("[data]"):
            color = MUTED
        draw_text(d, (40, y), text[:110], 20, color)
        y += 24
    return img


def frame_result(m):
    img, d = base()
    d.rectangle([0, 0, W, 6], fill=YEL)
    draw_text(d, (W - 60, 60), "النتيجة المقاسة", 40, INK, anchor="ra")
    draw_text(d, (W - 60, 120), "دقة التصنيف على بيانات اختبار محجوزة (٢٠٪ ما اتلمستش في التدريب)", 22, MUTED, anchor="ra")
    boxes = [
        ("خط الأساس (أغلب فئة)", f"{m['baseline_accuracy']*100:.1f}%", MUTED),
        ("قبل التدريب", f"{m['before_accuracy']*100:.1f}%", MUTED),
        ("بعد التدريب", f"{m['after_accuracy']*100:.1f}%", OK),
        ("macro-F1", f"{m['macro_f1']*100:.1f}%", YEL),
    ]
    bw, bh, gap = 270, 130, 20
    x0 = W - 60 - bw
    for i, (label, value, color) in enumerate(boxes):
        x = x0 - i * (bw + gap)
        d.rounded_rectangle([x, 180, x + bw, 180 + bh], 16, fill=CARD, outline=LINE)
        draw_text(d, (x + bw - 18, 200), label, 19, MUTED, anchor="ra")
        draw_text(d, (x + bw - 18, 240), value, 44, color, anchor="ra")
    rows = [
        ("أمثلة", f"{m['rows_total']} (تدريب {m['rows_train']} · اختبار {m['rows_test']})"),
        ("مفردات", f"{m['vocab']:,}"),
        ("معاملات الموديل", f"{m['params']:,}"),
        ("زمن التدريب", f"{m['seconds']} ثانية على المعالج"),
        ("الخسارة", f"{m['before_loss']} → {m['after_loss']}"),
        ("F1 لكل فئة", " · ".join(f"{k} {v}" for k, v in m["per_class_f1"].items())),
    ]
    y = 360
    for label, value in rows:
        draw_text(d, (W - 60, y), label, 21, MUTED, anchor="ra")
        draw_text(d, (W - 330, y), value, 21, INK, anchor="ra")
        y += 38
    draw_text(d, (W - 60, y + 10), f"المصدر: {m['dataset']}", 19, MUTED, anchor="ra")
    draw_text(d, (W - 60, H - 70), "الموديل صغير ومقصود إنه يبدأ من الصفر — دي نقطة بداية مقاسة، مش نموذج للإنتاج", 20, YEL, anchor="ra")
    return img


def frame_end():
    img, d = base()
    d.rectangle([0, 0, W, 6], fill=YEL)
    draw_text(d, (W - 60, 220), "أمر واحد يشغّل كل حاجة", 44, INK, anchor="ra")
    d.rounded_rectangle([W - 720, 300, W - 60, 372], 12, fill=CARD, outline=LINE)
    draw_text(d, (W - 90, 336), "bash run_task.sh", 28, YEL, anchor="rm")
    draw_text(d, (W - 60, 410), "الملفات: ml/task — البيانات · التدريب · التوقّع · السجل", 24, MUTED, anchor="ra")
    draw_text(d, (W - 60, 455), "مفيش أي خدمة مدفوعة ولا مفتاح — كله على المعالج", 24, MUTED, anchor="ra")
    draw_text(d, (W - 60, 540), "مستر يوسف — مختبر التدريب", 22, MUTED, anchor="ra")
    return img


def main():
    timeline = [json.loads(l) for l in open(os.path.join(OUT, "run_timeline.jsonl"), encoding="utf-8") if l.strip()]
    metrics = json.load(open(os.path.join(OUT, "metrics.json"), encoding="utf-8"))
    shutil.rmtree(FRAMES, ignore_errors=True)
    os.makedirs(FRAMES, exist_ok=True)

    seq = []  # (image, duration)
    seq.append((frame_title(), 3.0))
    shown = []
    prev_t = timeline[0]["t"]
    for item in timeline:
        dt = max(0.35, min((item["t"] - prev_t) * 2.5, 1.4))
        prev_t = item["t"]
        shown.append(item["line"])
        seq.append((frame_terminal(list(shown)), dt))
    seq.append((frame_terminal(list(shown)), 2.0))
    seq.append((frame_result(metrics), 9.0))
    seq.append((frame_end(), 5.0))

    concat = os.path.join(FRAMES, "concat.txt")
    with open(concat, "w", encoding="utf-8") as f:
        for i, (img, dur) in enumerate(seq):
            path = os.path.join(FRAMES, "f%04d.png" % i)
            img.save(path)
            f.write("file '%s'\nduration %.3f\n" % (path, dur))
        f.write("file '%s'\n" % os.path.join(FRAMES, "f%04d.png" % (len(seq) - 1)))

    out = os.path.join(OUT, "scratch-model-task.mp4")
    subprocess.run([
        "ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", concat,
        "-vf", "fps=12,format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "23", out,
    ], check=True)
    print(f"[video] {out} — {sum(d for _, d in seq):.1f} ثانية، {len(seq)} لقطة", flush=True)


if __name__ == "__main__":
    main()
