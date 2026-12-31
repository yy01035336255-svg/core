"""فحوص سريعة للنظام كله. التشغيل: python3 tests/test_smoke.py"""
import os
import subprocess
import sys
import tempfile

import torch

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, ROOT)

from model_scratch import TinyGPT  # noqa: E402
from tokenizer import CharTokenizer  # noqa: E402

passed = 0


def check(name, cond, extra=""):
    global passed
    if not cond:
        print(f"FAIL {name} {extra}")
        sys.exit(1)
    passed += 1
    print(f"ok   {name}")


def test_tokenizer():
    text = "الذكاء الاصطناعي 123 abc"
    tok = CharTokenizer.from_text(text)
    ids = tok.encode(text)
    check("ترميز وفك ترميز", tok.decode(ids) == text)
    check("طول المفردات", len(tok) == len(set(text)) + 1)


def test_model():
    m = TinyGPT(vocab_size=20, block_size=16, n_layer=1, n_head=2, n_embd=16)
    x = torch.randint(0, 20, (2, 16))
    logits, loss = m(x, x)
    check("شكل المخرجات", tuple(logits.shape) == (2, 16, 20))
    check("الخسارة رقم", loss.item() > 0)
    gen = m.generate(torch.zeros((1, 1), dtype=torch.long), max_new_tokens=5)
    check("توليد", gen.shape == (1, 6))


def test_memory():
    from mem import connect, cmd_add, cmd_search  # noqa: E402
    import argparse

    with tempfile.TemporaryDirectory() as d:
        db = os.path.join(d, "t.db")
        conn = connect(db)
        cmd_add(argparse.Namespace(kind="decision", title="ممنوع أي خدمة مدفوعة", body="كل حاجة مجانية بالكامل",
                                   tags="فلوس,قرار", source="test", confidence=5), conn)
        cmd_add(argparse.Namespace(kind="fact", title="موديل صغير", body="لورا تخفض الذاكرة", tags="تدريب", source="test", confidence=3), conn)
        rows = cmd_search(argparse.Namespace(query="خدمة مدفوعة", k=5, json=True), conn)
        check("بحث عربي بالكلمات", len(rows) >= 1 and "مدفوعة" in rows[0]["title"], str(rows[:1]))
        rows2 = cmd_search(argparse.Namespace(query="مدفوع", k=5, json=True), conn)
        check("بحث بجذر مختلف", len(rows2) >= 1)
        rows3 = cmd_search(argparse.Namespace(query="لورا", k=5, json=True), conn)
        check("بحث بكلمة واحدة", len(rows3) == 1)


def test_scripts_run():
    r = subprocess.run([sys.executable, "train_scratch.py", "--steps", "3", "--batch", "2", "--block", "16",
                        "--out", "/tmp/mlab_test_out", "--log-every", "1"], cwd=ROOT, capture_output=True, text=True, timeout=300)
    check("سكربت التدريب يشتغل", r.returncode == 0, r.stderr[-400:])


if __name__ == "__main__":
    test_tokenizer()
    test_model()
    test_memory()
    test_scripts_run()
    print(f"\nكل الفحوص نجحت: {passed}")
