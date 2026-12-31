"""التطوير الذاتي اليومي: المنصة تراجع نفسها، تقارن بالسابق، وتكتب اقتراحات في سجل.

    python3 selfdev/selfdev.py --out out

المسار كله مجاني: فحوص محلية + قواعد ثابتة. لو فيه مفتاح مجاني في البيئة
(LLM_BASE_URL و LLM_API_KEY و LLM_MODEL) بيستخدمه لإضافة اقتراحات نصية،
وبدون مفتاح بيكمل عادي.
"""
import argparse
import json
import os
import subprocess
import sys
from datetime import datetime

ROOT = os.path.dirname(os.path.abspath(__file__))


def run_tests():
    try:
        r = subprocess.run([sys.executable, "tests/test_smoke.py"], cwd=ROOT, capture_output=True, text=True, timeout=300)
        return {"ok": r.returncode == 0, "tail": (r.stdout + r.stderr).strip().splitlines()[-3:]}
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "tail": [str(e)]}


def read_json(path):
    try:
        with open(os.path.join(ROOT, path), encoding="utf-8") as f:
            return json.load(f)
    except Exception:  # noqa: BLE001
        return {}


def memory_stats():
    db = os.path.join(ROOT, "memory.db")
    if not os.path.exists(db):
        return {"total": 0}
    try:
        r = subprocess.run([sys.executable, "mem.py", "stats"], cwd=ROOT, capture_output=True, text=True, timeout=60)
        return json.loads(r.stdout)
    except Exception:  # noqa: BLE001
        return {"total": 0}


def proposals(tests, scratch, lora, ev, mem, prev):
    out = []
    if not tests["ok"]:
        out.append({"priority": 1, "action": "صلّح الاختبارات الأول", "why": "الفحص فشل: " + " | ".join(tests["tail"]), "measure": "tests ok = true"})
    if scratch:
        if scratch.get("val_perplexity", 999) > 40:
            out.append({"priority": 2, "action": "زوّد خطوات التدريب من الصفر إلى 800 أو كبّر n_embd إلى 96", "why": f"حيرة التحقق {scratch.get('val_perplexity')} عالية", "measure": "الحيرة أقل من 40"})
        if scratch.get("train_loss_final", 9) > 1.5:
            out.append({"priority": 3, "action": "زوّد معدل التعلم إلى 5e-3 لمدة 100 خطوة إحماء", "why": f"خسارة التدريب النهائية {scratch.get('train_loss_final')}", "measure": "الخسارة أقل من 1.5"})
    ev_l = ev.get("lora", {}) or {}
    if lora:
        if ev_l.get("improvement_pct") is not None and ev_l.get("improvement_pct") <= 0:
            out.append({"priority": 2, "action": "راجع قناع الإجابات في الضبط الدقيق أو ارفع lora_r إلى 16", "why": "خسارة الإجابات لم تتحسن بعد التعديل", "measure": "improvement_pct أكبر من صفر"})
        if lora.get("trainable_pct", 0) > 5:
            out.append({"priority": 4, "action": "قلل lora_r لتقليل نسبة الأوزان القابلة للتدريب", "why": f"النسبة {lora.get('trainable_pct')}%", "measure": "أقل من 5%"})
    if ev.get("score") is not None and ev.get("score") < 0.5:
        out.append({"priority": 2, "action": "زوّد بيانات sft.jsonl إلى 100 مثال قبل أي حكم على النموذج", "why": f"درجة التقييم {ev.get('score')}", "measure": "score أكبر من 0.5"})
    if mem.get("total", 0) < 10:
        out.append({"priority": 3, "action": "سجّل قرارات المشروع في الذاكرة تلقائيا بعد كل تشغيل", "why": f"الذاكرة فيها {mem.get('total')} ملاحظة فقط", "measure": "20 ملاحظة على الأقل"})
    if prev:
        cur = scratch.get("val_loss")
        old = prev.get("scratch", {}).get("val_loss")
        if cur and old and cur > old * 1.1:
            out.append({"priority": 1, "action": "ارجع لنقطة التفتيش السابقة قبل أي تجربة جديدة", "why": f"خسارة التحقق ارتفعت من {old} إلى {cur}", "measure": "val_loss لا يزيد عن السابق"})
    if not out:
        out.append({"priority": 5, "action": "ارفع حجم التجربة على كرت رسومي مجاني (qwen05) وقارن بنفس المقياس", "why": "كل الفحوص سليمة", "measure": "improvement_pct على qwen05"})
    return out


def llm_proposals(summary):
    base, key, model = os.environ.get("LLM_BASE_URL"), os.environ.get("LLM_API_KEY"), os.environ.get("LLM_MODEL")
    if not (base and key and model):
        return None
    try:
        import urllib.request

        body = json.dumps({
            "model": model,
            "messages": [
                {"role": "system", "content": "انت مراجع تقني. اقترح 3 تحسينات محددة قابلة للقياس في نقاط قصيرة بالعربي."},
                {"role": "user", "content": json.dumps(summary, ensure_ascii=False)},
            ],
            "temperature": 0.3,
        }).encode()
        req = urllib.request.Request(base.rstrip("/") + "/chat/completions", data=body,
                                     headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=60) as r:
            data = json.loads(r.read().decode())
        return data["choices"][0]["message"]["content"]
    except Exception as e:  # noqa: BLE001
        return f"تعذر استخدام الموديل المجاني: {e}"


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--out", default="out")
    args = p.parse_args()
    out_dir = os.path.join(ROOT, args.out)
    os.makedirs(out_dir, exist_ok=True)

    tests = run_tests()
    scratch = read_json(os.path.join(args.out, "scratch_metrics.json"))
    lora = read_json(os.path.join(args.out, "finetune_metrics.json"))
    ev = read_json(os.path.join(args.out, "eval.json"))
    ev_l = ev.get("lora") or {}
    mem = memory_stats()

    log_path = os.path.join(out_dir, "selfdev.jsonl")
    prev = None
    if os.path.exists(log_path):
        with open(log_path, encoding="utf-8") as f:
            lines = [l for l in f if l.strip()]
        if lines:
            prev = json.loads(lines[-1])

    summary = {"tests": tests["ok"], "scratch": scratch, "lora": lora, "eval": ev, "memory": mem}
    props = proposals(tests, scratch, lora, ev, mem, prev)
    llm = llm_proposals(summary)
    today = datetime.now().strftime("%Y-%m-%d")
    entry = {"date": today, "ts": datetime.now().isoformat(timespec="seconds"), "tests_ok": tests["ok"],
             "scratch": scratch, "lora": lora, "eval": ev, "memory": mem, "proposals": props, "llm": llm}
    with open(log_path, "a", encoding="utf-8") as f:
        f.write(json.dumps(entry, ensure_ascii=False) + "\n")

    lines = [f"# تقرير التطوير الذاتي — {today}", "",
             f"- الاختبارات: {'ناجحة ✅' if tests['ok'] else 'فاشلة ❌'}",
             f"- من الصفر: خسارة تحقق {scratch.get('val_loss', '—')} | حيرة {scratch.get('val_perplexity', '—')} | {scratch.get('seconds', '—')}ث",
             f"- الضبط الدقيق: {lora.get('model', '—')} | تحسن الإجابات {ev_l.get('improvement_pct', '—')}% | أوزان قابلة للتدريب {lora.get('trainable_pct', '—')}%",
             f"- التقييم العام: {ev.get('score', '—')}",
             f"- الذاكرة: {mem.get('total', 0)} ملاحظة", "", "## الاقتراحات"]
    for i, pr in enumerate(props, 1):
        lines.append(f"{i}. **{pr['action']}** — السبب: {pr['why']} — القياس: {pr['measure']}")
    if llm:
        lines += ["", "## ملاحظات الموديل المجاني", llm]
    report_path = os.path.join(out_dir, f"selfdev-{today}.md")
    with open(report_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")

    subprocess.run([sys.executable, "mem.py", "add", "--kind", "lesson",
                    "--title", f"تقرير تطوير ذاتي {today}",
                    "--body", f"اختبارات={'ok' if tests['ok'] else 'fail'} حيرة={scratch.get('val_perplexity')} تحسن_الإجابات={ev_l.get('improvement_pct')}% اقتراحات={len(props)}",
                    "--tags", "selfdev,تقرير", "--source", "selfdev.py"], cwd=ROOT, capture_output=True, text=True)
    subprocess.run([sys.executable, "mem.py", "export", "--out", "memory.jsonl"], cwd=ROOT, capture_output=True, text=True)

    print("\n".join(lines), flush=True)
    print(f"\n[selfdev] تم حفظ السجل: {report_path}", flush=True)


if __name__ == "__main__":
    main()
