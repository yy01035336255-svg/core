#!/usr/bin/env bash
# Real scenario on the CI emulator: real taps on the real APK, recorded with screenrecord.
# Every step the app performs is printed as "STEP ..." in logcat, so the run is checked, not assumed.
set -x
APK="${1:-apk/app-debug.apk}"
OUT="${2:-.}"
if [ -n "${GITHUB_WORKSPACE:-}" ]; then OUT="$GITHUB_WORKSPACE"; fi
PKG=com.smallassistant.app
SVC="$PKG/$PKG.AssistantAccessibilityService"
mkdir -p "$OUT"

adb install -r "$APK"
adb shell settings put secure enabled_accessibility_services "$SVC"
adb shell settings put secure accessibility_enabled 1
adb shell appops set "$PKG" SYSTEM_ALERT_WINDOW allow
adb shell pm grant "$PKG" android.permission.CAMERA || true
adb shell pm grant "$PKG" android.permission.RECORD_AUDIO || true
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS || true
# Try to run the emulator in Arabic, like the phone it is made for. If it does not
# take, the English labels are handled by the synonym map and the run still counts.
adb root >/dev/null 2>&1 || true
adb wait-for-device || true
sleep 3
adb shell setprop persist.sys.locale ar-EG >/dev/null 2>&1 || true
adb shell setprop persist.sys.language ar >/dev/null 2>&1 || true
adb shell setprop persist.sys.country EG >/dev/null 2>&1 || true
adb shell setprop ctl.restart zygote >/dev/null 2>&1 || true
sleep 30
adb wait-for-device || true
sleep 10
adb shell getprop persist.sys.locale || true
adb shell settings put secure enabled_accessibility_services "$SVC"
adb shell settings put secure accessibility_enabled 1
adb shell settings put system screen_off_timeout 1800000
adb shell input keyevent 224 || true
sleep 2
adb shell dumpsys accessibility | grep -i -m2 smallassistant || true
adb logcat -c || true

tap_id() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  adb shell cat /sdcard/ui.xml > /tmp/ui.xml 2>/dev/null
  COORDS=$(python3 - "$1" <<'PY2'
import re, sys
import xml.etree.ElementTree as ET
try:
    tree = ET.parse('/tmp/ui.xml')
except Exception:
    sys.exit(0)
target = sys.argv[1]
for node in tree.getroot().iter('node'):
    rid = node.get('resource-id', '')
    if target in rid:
        m = re.match(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', node.get('bounds', ''))
        if m:
            x1, y1, x2, y2 = map(int, m.groups())
            print((x1 + x2) // 2, (y1 + y2) // 2)
            break
PY2
)
  if [ -n "$COORDS" ]; then
    echo "tap id '$1' at $COORDS"
    adb shell input tap $COORDS
  else
    echo "id '$1' not found on screen"
  fi
}

shot() {
  adb exec-out screencap -p > "$OUT/shot-$1.png" 2>/dev/null || true
  ls -l "$OUT/shot-$1.png" 2>/dev/null || true
}

open_app_screen() {
  adb shell am start -n "$PKG/.MainActivity" >/dev/null 2>&1
  sleep 4
}

adb shell screenrecord --time-limit 170 --bit-rate 4000000 --size 540x1170 /sdcard/demo.mp4 &
REC=$!
sleep 2

open_app_screen
shot 0-start

# 1) one Arabic sentence -> open Settings, then tap Battery inside it
tap_id chipA
sleep 16
shot 1-settings-battery

# 2) asked for something that is not on this screen: it goes back one step and fixes itself
open_app_screen
tap_id chipB
sleep 18
shot 2-network

# 3) read the screen of the third-party app it is standing in
open_app_screen
tap_id chipC
sleep 8
shot 3-read

adb shell pkill -INT screenrecord || true
sleep 3
wait $REC || true
adb pull /sdcard/demo.mp4 "$OUT/demo.mp4" || true
ls -l "$OUT/demo.mp4" || true

LOG=$(adb logcat -d -s SmallAssistant:I)
echo "$LOG" > "$OUT/app-log.txt"
echo "=== step lines from the app ==="
echo "$LOG"

echo "=== verification ==="
{
  echo "=== verification ==="
  FAILED=0
  check() {
    if echo "$LOG" | grep -q "$1"; then
      echo "PASS $2"
    else
      echo "FAIL $2"
      FAILED=1
    fi
  }
  check "STEP open pkg=com.android.settings ok=true" "opened a third-party app (Settings) and the screen became it"
  check "STEP tap .*changed=true" "a tap inside Settings changed the screen"
  check "STEP read app=com.android.settings" "read the screen of the third-party app"
  if echo "$LOG" | grep -q "hit=.*مثال"; then
    echo "FAIL the app tapped its own text box instead of the other app"
    FAILED=1
  fi
  echo "RESULT FAILED=$FAILED"
} | tee -a "$OUT/app-log.txt"
grep -E "PASS|FAIL|RESULT" "$OUT/app-log.txt" | tail -8
adb logcat -d -s AndroidRuntime:E '*:S' | tail -10 || true
FAILED=$(grep -c "^FAIL " "$OUT/app-log.txt" || true)
if [ "$FAILED" -gt 0 ]; then
  echo "السيناريو فشل — التفاصيل فوق"
  exit 1
fi
echo "السيناريو عدّى"
exit 0
