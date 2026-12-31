"""تشغيل الموديل على جملة جديدة (بعد التدريب).

    python3 predict.py "الجو جميل جدا والخدمة ممتازة"
    python3 predict.py            # بيجرّب ٤ جمل جاهزة
"""
import os
import sys

import torch

from train_text_clf import NAMES, TextClassifier, tokenize

HERE = os.path.dirname(os.path.abspath(__file__))
CKPT = os.path.join(HERE, "out", "model.pt")

SAMPLES = [
    "الجو جميل جدا والخدمة ممتازة في المكان ده",
    "الخبر نشرته الوكالة الرسمية النهاردة",
    "تجربة سيئة جدا والموظفين مش محترمين خالص",
    "الموضوع محتاج وقت ومفيش تعليق واضح",
]


def main():
    if not os.path.exists(CKPT):
        raise SystemExit("مفيش موديل مدرب — شغّل: python3 train_text_clf.py")
    ckpt = torch.load(CKPT, map_location="cpu", weights_only=False)
    vocab = ckpt["vocab"]
    model = TextClassifier(len(vocab))
    model.load_state_dict(ckpt["model"])
    model.eval()

    texts = sys.argv[1:] or SAMPLES
    for text in texts:
        ids = [vocab.get(t, 1) for t in tokenize(text)] or [1]
        flat = torch.tensor(ids, dtype=torch.long)
        offsets = torch.tensor([0], dtype=torch.long)
        with torch.no_grad():
            probs = torch.softmax(model(flat, offsets), dim=1)[0]
        best = int(probs.argmax())
        print(f"{text}\n  → {NAMES[best]}  (ثقة {probs[best]:.2f})", flush=True)


if __name__ == "__main__":
    main()
