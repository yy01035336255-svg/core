"""بذر الذاكرة بالقواعد المتفق عليها، مرة واحدة. إعادة التشغيل لا تكرر شيئا."""
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
SEED = [
    ("rule", "مفيش أي خدمة مدفوعة", "كل حاجة مجانية بالكامل: مفيش كارت ولا اشتراك. أي حاجة مدفوعة تتعرض قبل ما تتعمل.", "فلوس,قرار"),
    ("rule", "شغل على فرع وبعدين دمج", "التطوير على فرع منفصل، والدمج بعد نجاح الفحص والموافقة.", "شغل,جيت"),
    ("rule", "نسخة احتياطية قبل أي تغيير", "نحفظ حالة ونقطة رجوع قبل أي تعديل، ونرجع لو الأرقام ساءت.", "أمان"),
    ("rule", "مفيش مفاتيح في الكود", "أي مفتاح في متغيرات بيئة أو مخزن أسرار، ومفيش مفتاح في المستودع ولا في الواجهة.", "أمان,مفاتيح"),
    ("rule", "خطوة واحدة مختبرة قبل اللي بعدها", "نغلق كل خطوة ونختبرها، وبعدها نبعت اللي اتغير ونتيجة الفحص.", "شغل"),
    ("decision", "المسار الافتراضي للتجربة distilgpt2", "التدريب من الصفر على المعالج للنموذج الصغير، والتعديل على distilgpt2 افتراضيا، وqwen05 على كرت مجاني.", "تدريب,موديلات"),
    ("decision", "التقييم بخسارة إجابات محجوزة", "الحكم على الضبط الدقيق بخسارة الإجابات على أسئلة محجوزة، لا بخسارة التدريب.", "تقييم"),
    ("fact", "الحدود المجانية للتدريب", "Colab فيه GPU مجاني بحدود متغيرة، وKaggle فيه حوالي 30 ساعة GPU في الأسبوع. مش مضمونين ولا دائمين.", "GPU,مجاني"),
]


def main():
    db = os.path.join(ROOT, "memory.db")
    existing = 0
    if os.path.exists(db):
        r = subprocess.run([sys.executable, "mem.py", "stats"], cwd=ROOT, capture_output=True, text=True)
        try:
            existing = json.loads(r.stdout).get("total", 0)
        except Exception:  # noqa: BLE001
            existing = 0
    if existing >= len(SEED):
        print(json.dumps({"seeded": False, "existing": existing}, ensure_ascii=False))
        return
    for kind, title, body, tags in SEED:
        subprocess.run([sys.executable, "mem.py", "add", "--kind", kind, "--title", title,
                        "--body", body, "--tags", tags, "--source", "seed.py"], cwd=ROOT,
                       capture_output=True, text=True)
    print(json.dumps({"seeded": True, "count": len(SEED)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
