#!/usr/bin/env bash
# أمر واحد يشغّل النظام كله: تدريب من الصفر + تعديل موديل مفتوح المصدر + تقييم + ذاكرة + تطوير ذاتي + تقرير.
# الاستخدام:  bash run.sh            (تجربة سريعة على المعالج)
#            STEPS=800 bash run.sh   (تجربة أطول)
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p out

STEPS="${STEPS:-400}"
LORA_STEPS="${LORA_STEPS:-40}"
PRESET="${PRESET:-distilgpt2}"
LOG=out/run.log
: > "$LOG"
exec > >(tee -a "$LOG") 2>&1

echo "== [1/6] تجهيز البيئة =="
if ! python3 -c "import importlib.util as u,sys; sys.exit(0 if all(u.find_spec(m) for m in ('torch','transformers','peft')) else 1)"; then
  echo "نثبّت المكتبات لأول مرة..."
  python3 -m pip install -q --index-url https://download.pytorch.org/whl/cpu torch
  python3 -m pip install -q -r requirements.txt
fi
python3 -c "import torch, transformers, peft; print('torch', torch.__version__, '| transformers', transformers.__version__, '| peft', peft.__version__, '| gpu', torch.cuda.is_available())"

echo "== [2/6] فحوص سريعة =="
python3 tests/test_smoke.py

echo "== [3/6] تدريب من الصفر =="
python3 train_scratch.py --data data/corpus_ar.txt --steps "$STEPS" --out out

echo "== [4/6] تعديل موديل مفتوح المصدر (LoRA) =="
python3 finetune_lora.py --preset "$PRESET" --steps "$LORA_STEPS" --data data/sft.jsonl --out out

echo "== [5/6] تقييم =="
python3 eval.py --out out

echo "== [6/6] ذاكرة + تطوير ذاتي + تقرير =="
python3 seed.py
python3 mem.py add --kind fact --title "تشغيل ناجح لمختبر التدريب" \
  --body "تدريب من الصفر ${STEPS} خطوة + لورا ${LORA_STEPS} خطوة على المعالج" --tags "mlab,تشغيل" --source "run.sh" > /dev/null
python3 selfdev.py --out out
python3 report.py --out out

echo "== تم =="
echo "التقرير: out/report.html"
echo "الحالة: out/status.json"
