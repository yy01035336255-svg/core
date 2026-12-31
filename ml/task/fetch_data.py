"""تنزيل مجموعة البيانات ASTD وتجهيزها لمهمة تصنيف حقيقية.

المصدر: https://huggingface.co/datasets/arbml/ASTD
الورقة: Nabil et al., ASTD: Arabic Sentiment Tweets Dataset (2015)
الترخيص: للاستخدام البحثي/التعليمي حسب بطاقة المجموعة على Hugging Face.
التسميات الرسمية من بطاقة المجموعة: 0=Neutral, 1=Objective, 2=Positive, 3=Negative.

الملف بيتنزل مرة واحدة، وبيطلع منه CSV متوازن (نفس عدد الأمثلة لكل فئة)
عشان الدقة تبقى رقم مفهوم، مش ٦٧٪ بمجرد إن الموديل يقول "Objective" على طول.

    python3 fetch_data.py
"""
import csv
import os
import random
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "astd")
PARQUET_URL = "https://huggingface.co/datasets/arbml/ASTD/resolve/refs%2Fconvert%2Fparquet/default/train/0000.parquet"
NAMES = {0: "Neutral", 1: "Objective", 2: "Positive", 3: "Negative"}
PER_CLASS = 770


def main():
    os.makedirs(OUT, exist_ok=True)
    pq_path = os.path.join(OUT, "astd.parquet")
    if not os.path.exists(pq_path):
        print("[data] بننزّل ASTD من Hugging Face ...", flush=True)
        urllib.request.urlretrieve(PARQUET_URL, pq_path)
    import pyarrow.parquet as pq

    table = pq.read_table(pq_path).to_pydict()
    texts, labels = table["tweet"], table["label"]

    buckets = {k: [] for k in NAMES}
    for text, label in zip(texts, labels):
        if text and str(text).strip():
            buckets[int(label)].append(str(text).strip())

    rnd = random.Random(7)
    rows = []
    for label, items in buckets.items():
        rnd.shuffle(items)
        for text in items[:PER_CLASS]:
            rows.append((text.replace("\n", " "), label, NAMES[label]))
    rnd.shuffle(rows)

    csv_path = os.path.join(OUT, "astd_balanced.csv")
    with open(csv_path, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["text", "label", "label_name"])
        w.writerows(rows)

    print(f"[data] أمثلة متوازنة: {len(rows)} ({PER_CLASS} لكل فئة من {len(NAMES)} فئات)", flush=True)
    print(f"[data] اتكتب: {csv_path}", flush=True)


if __name__ == "__main__":
    main()
