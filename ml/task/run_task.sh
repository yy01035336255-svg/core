#!/usr/bin/env bash
# مهمة كاملة من الصفر: بيانات ← تدريب ← تقييم ← توقّع ← فيديو.
# أمر واحد: bash run_task.sh
set -euo pipefail
cd "$(dirname "$0")"

echo "== [1/4] البيانات =="
python3 fetch_data.py

echo "== [2/4] التدريب والتقييم =="
python3 train_text_clf.py

echo "== [3/4] تشغيل الموديل على جمل جديدة =="
python3 predict.py

echo "== [4/4] تسجيل فيديو للتشغيل =="
python3 record.py > /dev/null
python3 make_video.py

echo "== تم =="
echo "الأرقام: out/metrics.json"
echo "الفيديو: out/scratch-model-task.mp4"
