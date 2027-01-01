#!/usr/bin/env python3
"""طابور الصور — بيجرّب المصادر بالترتيب ويرجّع تقرير بعدد النجاح من كل مصدر.

الترتيب: ChatGPT (بمتصفح مسجّل دخول — مش من هنا) ← Gemini ← Pollinations.

• ChatGPT: مفيش API في الخطة المجانية. الطريقة الوحيدة هي المتصفح المسجّل،
  فالطابور بيقبل صور ChatGPT جاهزة (مجلد) وبيعتبارها «المصدر الأول»،
  ولو المجلد فاضي بيكمّل على Gemini وبعدها Pollinations.
• Gemini: بمفتاح GEMINI_API_KEY (الخطة المجانية ~20 صورة في اليوم).
• Pollinations: بدون مفتاح، بس حدها 1 صورة كل 45 ثانية لكل شبكة (402 FREE_LIMIT).

الاستخدام:
  python3 video/image_queue.py --count 6 --prompts prompts.txt --out images/ \
      --gpt-dir images/chatgpt --gemini-key "$GEMINI_API_KEY"
"""
import argparse
import base64
import json
import os
import random
import sys
import time
import urllib.parse
import urllib.request

POLLINATIONS_PACE = 47  # ثانية بين كل صورة (الحد 45)


def http(url, data=None, headers=None, timeout=120, method=None):
    body = None
    if data is not None:
        body = json.dumps(data).encode()
        headers = dict(headers or {}, **{"Content-Type": "application/json"})
    req = urllib.request.Request(url, data=body, headers=headers or {}, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            return res.status, res.read()
    except urllib.error.HTTPError as error:
        return error.code, (error.read() or b"")[:400]
    except Exception as error:  # noqa: BLE001
        return 0, str(error)[:200].encode()


def save(folder, index, ext, raw):
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, f"img{index:02d}.{ext}")
    with open(path, "wb") as handle:
        handle.write(raw)
    return path


def from_chatgpt(folder, index):
    """صور ChatGPT بتتحط هنا مقدمًا (اسمها img01.jpg …) — الطابور بياخدها الأول."""
    for ext in ("jpg", "png", "webp"):
        path = os.path.join(folder, f"img{index:02d}.{ext}")
        if os.path.exists(path) and os.path.getsize(path) > 3000:
            return path
    return None


def from_gemini(prompt, key, model="gemini-2.0-flash-preview-image-generation"):
    if not key:
        return None, "no_key"
    url = ("https://generativelanguage.googleapis.com/v1beta/models/"
           + model + ":generateContent?key=" + urllib.parse.quote(key))
    status, raw = http(url, {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"responseModalities": ["TEXT", "IMAGE"]},
    })
    if status != 200:
        return None, f"http_{status}: {raw[:120].decode('utf-8', 'ignore')}"
    try:
        data = json.loads(raw)
        for part in data["candidates"][0]["content"]["parts"]:
            inline = part.get("inlineData") or part.get("inline_data")
            if inline and inline.get("data"):
                return base64.b64decode(inline["data"]), "image/png"
    except Exception as error:  # noqa: BLE001
        return None, f"parse: {error}"
    return None, "no_image_in_reply"


def from_pollinations(prompt, index):
    seed = random.randint(1, 10 ** 6)
    url = ("https://image.pollinations.ai/prompt/" + urllib.parse.quote(prompt)
           + f"?width=1024&height=1536&nologo=true&seed={seed}")
    status, raw = http(url, timeout=90)
    if status == 200 and len(raw) > 3000 and raw[:3] == b"\xff\xd8\xff":
        return raw, "image/jpeg"
    return None, f"http_{status}: {raw[:120].decode('utf-8', 'ignore')}"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--count", type=int, default=4)
    parser.add_argument("--prompts", required=True, help="ملف: وصف في كل سطر")
    parser.add_argument("--out", default="images")
    parser.add_argument("--gpt-dir", default="images/chatgpt")
    parser.add_argument("--gemini-key", default=os.environ.get("GEMINI_API_KEY", ""))
    args = parser.parse_args()

    prompts = [line.strip() for line in open(args.prompts, encoding="utf-8") if line.strip()]
    if not prompts:
        raise SystemExit("مفيش أوصاف")
    prompts = (prompts * ((args.count // len(prompts)) + 1))[: args.count]

    report = {"chatgpt": 0, "gemini": 0, "pollinations": 0, "failed": [], "files": []}
    last_pollinations = 0.0

    for index, prompt in enumerate(prompts, start=1):
        path = from_chatgpt(args.gpt_dir, index)
        if path:
            report["chatgpt"] += 1
            report["files"].append(path)
            print(f"[{index}] ChatGPT (جاهزة) → {path}")
            continue

        image, note = from_gemini(prompt, args.gemini_key)
        if image:
            path = save(args.out, index, "png", image)
            report["gemini"] += 1
            report["files"].append(path)
            print(f"[{index}] Gemini → {path}")
            continue
        print(f"[{index}] Gemini فشل: {note}")

        wait = POLLINATIONS_PACE - (time.time() - last_pollinations)
        if wait > 0:
            time.sleep(wait)
        image, note = from_pollinations(prompt, index)
        last_pollinations = time.time()
        if image:
            path = save(args.out, index, "jpg", image)
            report["pollinations"] += 1
            report["files"].append(path)
            print(f"[{index}] Pollinations → {path}")
            continue
        print(f"[{index}] Pollinations فشل: {note}")
        report["failed"].append({"index": index, "prompt": prompt[:60], "why": note})

    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report["files"] else 1


if __name__ == "__main__":
    sys.exit(main())
