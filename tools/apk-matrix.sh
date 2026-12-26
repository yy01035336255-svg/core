#!/usr/bin/env bash
# تجربة تثبيت وفتح كل تطبيق على إصدار أندرويد واحد
set +e
API="${1:-31}"
mkdir -p dist/matrix
CSV="dist/matrix/results.csv"
[ -f "$CSV" ] || echo "التطبيق,النتيجة,أندرويد,السبب" > "$CSV"
ONLY="${ONLY_APKS:-}"
for apk in dist/*.apk; do
  [ -e "$apk" ] || continue
  if [ -n "$ONLY" ]; then case ",$ONLY," in *",$(basename "$apk" .apk),"*) ;; *) continue;; esac; fi
  name=$(basename "$apk" .apk)
  before=$(adb shell pm list packages 2>/dev/null | sort)
  out=$(adb install -r "$apk" 2>&1)
  after=$(adb shell pm list packages 2>/dev/null | sort)
  pkg=$(comm -13 <(printf '%s\n' "$before") <(printf '%s\n' "$after") | sed 's/package://' | tr -d '\r' | head -1)
  if [ -z "$pkg" ]; then
    reason=$(printf '%s' "$out" | tr '\n' ' ' | cut -c1-140)
    echo "$name,فشل التثبيت,$API,$reason" >> "$CSV"
    continue
  fi
  adb shell monkey -p "$pkg" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
  sleep 12
  adb exec-out screencap -p > "dist/matrix/${name}-api${API}.png" 2>/dev/null
  pid=$(adb shell pidof "$pkg" 2>/dev/null | tr -d '\r')
  if [ -n "$pid" ]; then
    echo "$name,اشتغل,$API," >> "$CSV"
  else
    adb logcat -d 2>/dev/null | grep -iE "FATAL|AndroidRuntime|$pkg" | tail -25 > "dist/matrix/${name}-api${API}-logcat.txt"
    echo "$name,فشل الفتح,$API,شوف السجل" >> "$CSV"
  fi
  adb uninstall "$pkg" >/dev/null 2>&1
done
echo "== API $API done =="
cat "$CSV"
