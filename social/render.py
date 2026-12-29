"""يرسم كادر الفيديو اليومي (1080x1920) بالعربي بشكل صح — Pillow + Raqm."""
import sys
from PIL import Image, ImageDraw, ImageFont

W, H = 1080, 1920
BG = (17, 24, 39)
INK = (255, 253, 247)
GOLD = (201, 162, 39)

BOLD = "/usr/share/fonts/truetype/noto/NotoNaskhArabic-Bold.ttf"
REG = "/usr/share/fonts/truetype/noto/NotoKufiArabic-Regular.ttf"


def wrap(draw, text, font, max_w):
    words = text.split()
    lines, cur = [], ""
    for word in words:
        trial = (cur + " " + word).strip()
        if draw.textlength(trial, font=font) <= max_w:
            cur = trial
        else:
            if cur:
                lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines


SAFE = {ord(c): None for c in "•·-—/|*#"}


def build(caption, brand, out):
    caption = caption.translate(SAFE)
    img = Image.new("RGB", (W, H), BG)
    draw = ImageDraw.Draw(img)

    # تدرّج خفيف من فوق لتحت
    for y in range(H):
        k = y / H
        shade = (int(BG[0] + 10 * k), int(BG[1] + 12 * k), int(BG[2] + 22 * k))
        draw.line([(0, y), (W, y)], fill=shade)

    # هالة خفيفة في النص
    glow = Image.new("RGB", (W, H), (0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([(90, 420), (W - 90, 1180)], fill=(34, 46, 66))
    img = Image.blend(img, glow, 0.35)
    draw = ImageDraw.Draw(img)

    body = ImageFont.truetype(BOLD, 66)
    small = ImageFont.truetype("/usr/share/fonts/truetype/noto/NotoKufiArabic-Regular.ttf", 40)

    lines = []
    for para in caption.split("\n"):
        para = para.strip()
        if para:
            lines.extend(wrap(draw, para, body, W - 240))

    line_h = 96
    total = line_h * len(lines)
    y = (H - total) // 2 - 40
    for line in lines:
        w = draw.textlength(line, font=body)
        draw.text(((W - w) / 2, y), line, font=body, fill=INK, direction="rtl", language="ar")
        y += line_h

    # خط ذهبي فاصل + اسم المنصة
    draw.rectangle([(120, 1400), (W - 120, 1406)], fill=GOLD)
    bw = draw.textlength(brand, font=small)
    draw.text(((W - bw) / 2, 1450), brand, font=small, fill=GOLD, direction="rtl", language="ar")

    img.save(out)
    return out


if __name__ == "__main__":
    """python3 social/render.py <caption> [brand] [out.png]"""
    caption = sys.argv[1]
    brand = sys.argv[2] if len(sys.argv) > 2 else "مستر يوسف"
    print(build(caption, brand, sys.argv[3] if len(sys.argv) > 3 else "frame.png"))
