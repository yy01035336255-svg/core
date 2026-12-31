"""بناء صفحة التقرير (HTML) + ملف الحالة status.json اللي شاشة المنصة بتقرأه."""
import argparse
import json
import os
import subprocess
import sys
from datetime import datetime

ROOT = os.path.dirname(os.path.abspath(__file__))


def read(path, default=None):
    try:
        with open(os.path.join(ROOT, path), encoding="utf-8") as f:
            return json.load(f)
    except Exception:  # noqa: BLE001
        return default or {}


def memory_stats():
    try:
        r = subprocess.run([sys.executable, "mem.py", "stats"], cwd=ROOT, capture_output=True, text=True, timeout=60)
        return json.loads(r.stdout)
    except Exception:  # noqa: BLE001
        return {"total": 0, "by_kind": {}}


def card(title, rows, ok=True):
    body = "".join(f"<div class='row'><span>{k}</span><b>{v}</b></div>" for k, v in rows)
    badge = "<span class='badge ok'>شغال</span>" if ok else "<span class='badge no'>ناقص</span>"
    return f"<section class='card'><h2>{title} {badge}</h2>{body}</section>"


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--out", default="out")
    args = p.parse_args()
    out = os.path.join(ROOT, args.out)

    scratch = read(os.path.join(args.out, "scratch_metrics.json"))
    lora = read(os.path.join(args.out, "finetune_metrics.json"))
    ev = read(os.path.join(args.out, "eval.json"))
    mem = memory_stats()
    sample = ""
    try:
        sample = open(os.path.join(out, "scratch_sample.txt"), encoding="utf-8").read()[:400]
    except Exception:  # noqa: BLE001
        pass
    log_tail = ""
    try:
        log_tail = "\n".join(open(os.path.join(out, "run.log"), encoding="utf-8").read().strip().splitlines()[-9:])
    except Exception:  # noqa: BLE001
        pass

    ev_l = ev.get("lora", {})
    ev_s = ev.get("scratch", {})
    # كل رقم هنا بيتقرأ من ملف التشغيل نفسه — مفيش رقم مكتوب بإيد.
    status = {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "scratch": {k: scratch.get(k) for k in ("params", "steps", "val_loss", "val_perplexity", "seconds", "chars")},
        "lora": {
            "model": lora.get("model"),
            "steps": lora.get("steps"),
            "examples": lora.get("examples"),
            "trainable_pct": lora.get("trainable_pct"),
            # خسارة التدريب على أمثلة التدريب (مقياس مختلف عن خسارة الإجابة المحجوزة)
            "train_loss_first": lora.get("loss_first"),
            "train_loss_final": lora.get("loss_final"),
            "seconds": lora.get("seconds"),
        },
        "eval": {
            "score": ev.get("score"),
            # خسارة الإجابة على أسئلة محجوزة — دي المقياس اللي بنحكم بيه
            "base_answer_loss": ev_l.get("base_answer_loss"),
            "tuned_answer_loss": ev_l.get("tuned_answer_loss"),
            "improvement_pct": ev_l.get("improvement_pct"),
            "keyword_accuracy": ev_l.get("keyword_accuracy"),
            "eval_items": ev_l.get("eval_items"),
        },
        "memory": {"total": mem.get("total"), "by_kind": mem.get("by_kind", {})},
    }
    with open(os.path.join(out, "status.json"), "w", encoding="utf-8") as f:
        json.dump(status, f, ensure_ascii=False, indent=2)

    cards = "".join([
        card("١. تدريب من الصفر", [
            ("حروف التدريب", f"{scratch.get('chars', '—'):,}" if scratch else "—"),
            ("بارامترات", f"{scratch.get('params', 0):,}" if scratch else "—"),
            ("خطوات", scratch.get("steps", "—")),
            ("خسارة التحقق", scratch.get("val_loss", "—")),
            ("حيرة", scratch.get("val_perplexity", "—")),
            ("زمن", f"{scratch.get('seconds', '—')} ثانية"),
        ], bool(scratch)),
        card("٢. تعديل موديل مفتوح المصدر", [
            ("الموديل", lora.get("model", "—")),
            ("أوزان قابلة للتدريب", f"{lora.get('trainable_pct', '—')}%"),
            ("خسارة أول", lora.get("loss_first", "—")),
            ("خسارة آخر", lora.get("loss_final", "—")),
            ("تحسن الإجابات", f"{ev_l.get('improvement_pct', '—')}%"),
            ("زمن", f"{lora.get('seconds', '—')} ثانية"),
        ], bool(lora)),
        card("٣. الذاكرة", [
            ("ملاحظات", mem.get("total", 0)),
            ("قرارات", mem.get("by_kind", {}).get("decision", 0)),
            ("قواعد", mem.get("by_kind", {}).get("rule", 0)),
            ("دروس", mem.get("by_kind", {}).get("lesson", 0)),
            ("ملف واحد", f"{mem.get('size_kb', 0)} كيلوبايت"),
            ("تكلفة", "صفر"),
        ], mem.get("total", 0) > 0),
        card("٤. التطوير الذاتي", [
            ("التقييم العام", ev.get("score", "—")),
            ("دقة الكلمات المفتاحية", ev_l.get("keyword_accuracy", "—")),
            ("السجل", "out/selfdev.jsonl"),
            ("جدولة", "كل يوم (workflow جاهز)"),
        ], ev.get("score") is not None),
    ])

    html = f"""<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>مختبر التدريب — مستر يوسف</title>
<style>
*{{box-sizing:border-box}} body{{margin:0;background:#0d1117;color:#e6edf3;font-family:system-ui,"Segoe UI",Tahoma,sans-serif}}
header{{padding:22px 18px;background:linear-gradient(135deg,#161b22,#0d1117);border-bottom:1px solid #21262d}}
h1{{margin:0;font-size:20px}} .sub{{color:#8b949e;font-size:13px;margin-top:6px}}
.grid{{display:grid;gap:12px;padding:14px;grid-template-columns:1fr}}
@media(min-width:760px){{.grid{{grid-template-columns:1fr 1fr}}}}
.card{{background:#161b22;border:1px solid #21262d;border-radius:14px;padding:14px}}
.card h2{{margin:0 0 10px;font-size:15px;display:flex;justify-content:space-between;align-items:center}}
.row{{display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px dashed #21262d;font-size:13px;color:#8b949e}}
.row b{{color:#e6edf3}}
.badge{{font-size:11px;padding:2px 8px;border-radius:20px}} .ok{{background:#1f6feb33;color:#58a6ff;border:1px solid #1f6feb}}
.no{{background:#f8514933;color:#f85149;border:1px solid #f85149}}
pre{{background:#0d1117;border:1px solid #21262d;border-radius:10px;padding:10px;font-size:12px;white-space:pre-wrap;color:#9db3c8;margin:8px 0 0}}
.foot{{padding:14px 18px;color:#8b949e;font-size:12px}}
</style></head><body>
<header><h1>مختبر التدريب — مستر يوسف</h1>
<div class="sub">تشغيل واحد: مسار من الصفر + مسار تعديل موديل مفتوح المصدر + ذاكرة + تطوير ذاتي · <span dir="ltr">{status['generated_at'].replace('T',' ')[:16]}</span></div></header>
<div class="grid">{cards}</div>
<div class="grid" style="grid-template-columns:1fr">
<section class="card"><h2>عينة من النموذج الصغير</h2><pre>{sample}</pre></section>
<section class="card"><h2>آخر السجل</h2><pre>{log_tail}</pre></section>
</div>
<div class="foot">كله مجاني: PyTorch مفتوح المصدر، موديلات مفتوحة، SQLite محلي. مفيش أي خدمة مدفوعة.</div>
</body></html>"""
    path = os.path.join(out, "report.html")
    with open(path, "w", encoding="utf-8") as f:
        f.write(html)
    print(json.dumps({"report": path, "status": os.path.join(out, "status.json")}, ensure_ascii=False))


if __name__ == "__main__":
    main()
