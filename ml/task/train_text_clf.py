"""مهمة حقيقية: تصنيف تغريدات عربية (ASTD) إلى ٤ فئات — موديل من الصفر بـ PyTorch.

الموديل مكتوب من أول سطر: تجميع الكلمات (EmbeddingBag) + طبقة مخفية + طبقة تصنيف.
مفيش أي نموذج مدرب مسبق ولا مكتبة تصنيف جاهزة.

أمر واحد:
    python3 train_text_clf.py

بيطبع: خط الأساس (أغلب فئة) ← الموديل قبل التدريب ← الموديل بعد التدريب،
وبيحفظ metrics.json و model.pt و vocab.json.
"""
import csv
import json
import os
import random
import re
import time

import torch
import torch.nn as nn

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "astd", "astd_balanced.csv")
OUT = os.path.join(HERE, "out")
NAMES = ["Neutral", "Objective", "Positive", "Negative"]
MAX_LEN = 40
MIN_COUNT = 2
DIM = 96
HIDDEN = 128

DIACRITICS = re.compile(r"[\u0617-\u061A\u064B-\u0652\u0670\u0640]")
TOKEN_RE = re.compile(r"[\u0621-\u064A0-9A-Za-z_]+")


def normalize(text):
    text = DIACRITICS.sub("", text)
    text = text.replace("أ", "ا").replace("إ", "ا").replace("آ", "ا").replace("ى", "ي").replace("ة", "ه")
    return text.lower()


def tokenize(text):
    """كلمات + ثنائيات الكلمات (bigrams) — بيساعد الموديل يشوف السياق."""
    words = TOKEN_RE.findall(normalize(text))
    grams = ["%s_%s" % (a, b) for a, b in zip(words, words[1:])]
    return words + grams


def load_rows(path):
    rows = []
    with open(path, encoding="utf-8") as f:
        for row in csv.DictReader(f):
            toks = tokenize(row["text"])[:MAX_LEN]
            if toks:
                rows.append((toks, int(row["label"])))
    return rows


def split(rows, seed=13, val_ratio=0.1, test_ratio=0.2):
    """تقسيم طبقي: تدريب / تحقق / اختبار — الاختبار مبيتلمسش غير في الآخر."""
    rnd = random.Random(seed)
    by_class = {}
    for toks, label in rows:
        by_class.setdefault(label, []).append((toks, label))
    train, val, test = [], [], []
    for label, items in by_class.items():
        rnd.shuffle(items)
        n_test = int(len(items) * test_ratio)
        n_val = int(len(items) * val_ratio)
        test += items[:n_test]
        val += items[n_test : n_test + n_val]
        train += items[n_test + n_val :]
    for part in (train, val, test):
        rnd.shuffle(part)
    return train, val, test


def build_vocab(rows):
    counts = {}
    for toks, _ in rows:
        for t in toks:
            counts[t] = counts.get(t, 0) + 1
    vocab = {"<pad>": 0, "<unk>": 1}
    for word, c in sorted(counts.items(), key=lambda kv: -kv[1]):
        if c >= MIN_COUNT and len(vocab) < 20000:
            vocab[word] = len(vocab)
    return vocab


def encode(rows, vocab):
    out = []
    for toks, label in rows:
        ids = [vocab.get(t, 1) for t in toks] or [1]
        out.append((ids, label))
    return out


def batches(data, size, shuffle=True):
    idx = list(range(len(data)))
    if shuffle:
        random.shuffle(idx)
    for i in range(0, len(idx), size):
        chunk = [data[j] for j in idx[i : i + size]]
        yield chunk


def collate(chunk):
    lengths = [len(ids) for ids, _ in chunk]
    flat = torch.tensor([i for ids, _ in chunk for i in ids], dtype=torch.long)
    offsets = torch.tensor([0] + list(torch.cumsum(torch.tensor(lengths[:-1]), 0).numpy()), dtype=torch.long)
    labels = torch.tensor([label for _, label in chunk], dtype=torch.long)
    return flat, offsets, labels


class TextClassifier(nn.Module):
    """موديل من الصفر: كل كلمة ليها متجه، وبناخد متوسط متجهات الكلمات، وبعدها شبكة صغيرة."""

    def __init__(self, vocab_size, dim=DIM, hidden=HIDDEN, classes=len(NAMES)):
        super().__init__()
        self.emb = nn.EmbeddingBag(vocab_size, dim, mode="mean", padding_idx=0)
        self.net = nn.Sequential(
            nn.Linear(dim, hidden),
            nn.ReLU(),
            nn.Dropout(0.3),
            nn.Linear(hidden, classes),
        )
        nn.init.uniform_(self.emb.weight, -0.1, 0.1)

    def forward(self, flat, offsets):
        return self.net(self.emb(flat, offsets))


@torch.no_grad()
def evaluate(model, data, loss_fn):
    model.eval()
    correct, total, loss_sum = 0, 0, 0.0
    per_class = {k: [0, 0] for k in range(len(NAMES))}  # [صح, إجمالي]
    for chunk in batches(data, 128, shuffle=False):
        flat, offsets, labels = collate(chunk)
        logits = model(flat, offsets)
        loss_sum += loss_fn(logits, labels).item() * len(chunk)
        pred = logits.argmax(1)
        correct += (pred == labels).sum().item()
        total += len(chunk)
        for p, y in zip(pred.tolist(), labels.tolist()):
            per_class[y][1] += 1
            per_class[y][0] += int(p == y)
    f1s = []
    for k in range(len(NAMES)):
        tp = per_class[k][0]
        total_k = per_class[k][1]
        # F1 مبسّط لكل فئة (بنحسبه من مصفوفة الالتباس الكاملة تحت)
        f1s.append((k, tp, total_k))
    return correct / max(total, 1), loss_sum / max(total, 1), f1s


@torch.no_grad()
def macro_f1(model, data):
    model.eval()
    cm = [[0] * len(NAMES) for _ in NAMES]
    for chunk in batches(data, 128, shuffle=False):
        flat, offsets, labels = collate(chunk)
        pred = model(flat, offsets).argmax(1)
        for p, y in zip(pred.tolist(), labels.tolist()):
            cm[y][p] += 1
    f1s = []
    for k in range(len(NAMES)):
        tp = cm[k][k]
        fp = sum(cm[i][k] for i in range(len(NAMES))) - tp
        fn = sum(cm[k]) - tp
        prec = tp / (tp + fp) if tp + fp else 0.0
        rec = tp / (tp + fn) if tp + fn else 0.0
        f1s.append(2 * prec * rec / (prec + rec) if prec + rec else 0.0)
    return sum(f1s) / len(f1s), f1s, cm


def main():
    os.makedirs(OUT, exist_ok=True)
    if not os.path.exists(DATA):
        raise SystemExit("ملف البيانات مش موجود — شغّل: python3 fetch_data.py")
    torch.manual_seed(13)
    random.seed(13)

    rows = load_rows(DATA)
    train_rows, val_rows, test_rows = split(rows)
    vocab = build_vocab(train_rows)
    train_data = encode(train_rows, vocab)
    val_data = encode(val_rows, vocab)
    test_data = encode(test_rows, vocab)
    print(f"[data] إجمالي={len(rows)} تدريب={len(train_data)} تحقق={len(val_data)} اختبار={len(test_data)} مفردات={len(vocab)}", flush=True)

    # خط الأساس: لو الموديل قال أغلب فئة على طول
    counts = {}
    for _, y in train_data:
        counts[y] = counts.get(y, 0) + 1
    majority = max(counts, key=counts.get)
    baseline_acc = sum(1 for _, y in test_data if y == majority) / len(test_data)
    print(f"[baseline] أغلب فئة = {NAMES[majority]} — دقة {baseline_acc:.3f}", flush=True)

    model = TextClassifier(len(vocab))
    loss_fn = nn.CrossEntropyLoss()
    before_acc, before_loss, _ = evaluate(model, test_data, loss_fn)
    print(f"[before] الموديل قبل أي تدريب: دقة {before_acc:.3f} خسارة {before_loss:.3f}", flush=True)

    opt = torch.optim.AdamW(model.parameters(), lr=3e-3, weight_decay=1e-3)
    epochs = 8
    best_acc, best_state, bad = -1.0, None, 0
    t0 = time.time()
    for epoch in range(epochs):
        model.train()
        running = 0.0
        for step, chunk in enumerate(batches(train_data, 64), 1):
            flat, offsets, labels = collate(chunk)
            logits = model(flat, offsets)
            loss = loss_fn(logits, labels)
            opt.zero_grad(set_to_none=True)
            loss.backward()
            opt.step()
            running += loss.item()
            if step % 10 == 0:
                print(f"[train] حقبة {epoch+1}/{epochs} خطوة {step} خسارة {running/step:.4f}", flush=True)
        vacc, vl, _ = evaluate(model, val_data, loss_fn)
        print(f"[eval] حقبة {epoch+1}: دقة التحقق {vacc:.3f} خسارة {vl:.3f}", flush=True)
        if vacc > best_acc:
            best_acc, bad = vacc, 0
            best_state = {k: v.clone() for k, v in model.state_dict().items()}
        else:
            bad += 1
            if bad >= 2:
                print(f"[eval] وقفنا بدري — الدقة على التحقق مش بتتحسن", flush=True)
                break
    elapsed = time.time() - t0
    if best_state is not None:
        model.load_state_dict(best_state)
        print(f"[eval] رجعنا لأحسن حقبة على التحقق (دقة تحقق {best_acc:.3f})", flush=True)

    acc, vl, _ = evaluate(model, test_data, loss_fn)
    mf1, f1s, cm = macro_f1(model, test_data)
    metrics = {
        "task": "تصنيف تغريدات عربية (ASTD) — ٤ فئات",
        "dataset": "arbml/ASTD على Hugging Face",
        "rows_total": len(rows),
        "rows_train": len(train_data),
        "rows_test": len(test_data),
        "vocab": len(vocab),
        "params": sum(p.numel() for p in model.parameters()),
        "epochs": epochs,
        "best_val_accuracy": round(best_acc, 4),
        "seconds": round(elapsed, 1),
        "baseline_majority": NAMES[majority],
        "baseline_accuracy": round(baseline_acc, 4),
        "before_accuracy": round(before_acc, 4),
        "before_loss": round(before_loss, 4),
        "after_accuracy": round(acc, 4),
        "after_loss": round(vl, 4),
        "macro_f1": round(mf1, 4),
        "per_class_f1": {NAMES[i]: round(f1s[i], 3) for i in range(len(NAMES))},
        "confusion": cm,
    }
    with open(os.path.join(OUT, "metrics.json"), "w", encoding="utf-8") as f:
        json.dump(metrics, f, ensure_ascii=False, indent=2)
    torch.save({"model": model.state_dict(), "vocab": vocab}, os.path.join(OUT, "model.pt"))

    print("", flush=True)
    print(f"[result] خط الأساس {baseline_acc:.3f} → قبل التدريب {before_acc:.3f} → بعد التدريب {acc:.3f}", flush=True)
    print(f"[result] macro-F1 {mf1:.3f} · خسارة {before_loss:.3f} → {vl:.3f} · {elapsed:.1f} ثانية", flush=True)
    print(f"[result] معاملات الموديل {metrics['params']:,}", flush=True)


if __name__ == "__main__":
    main()
