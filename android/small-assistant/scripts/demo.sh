#!/usr/bin/env bash
# Real scenario on the CI emulator: real taps on the real APK, recorded with screenrecord.
# Every step the app performs is printed as "STEP ..." / "QUEUE ..." in logcat, so the run
# is checked, not assumed. Any FAIL makes this script exit non-zero.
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

# Arabic UI, like the phone it is made for. If it does not take, the synonym map
# still matches the English labels and the run counts.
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
adb shell dumpsys battery reset >/dev/null 2>&1 || true
adb shell wm dismiss-keyguard >/dev/null 2>&1 || true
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

set_field() {
  tap_id "$1"
  sleep 1
  adb shell input keyevent 123 >/dev/null 2>&1
  adb shell input keyevent 67 >/dev/null 2>&1
  adb shell input keyevent 67 >/dev/null 2>&1
  adb shell input text "$2" >/dev/null 2>&1
  sleep 1
}

shot() {
  adb exec-out screencap -p > "$OUT/shot-$1.png" 2>/dev/null || true
}

open_app_screen() {
  adb shell am start -n "$PKG/.MainActivity" >/dev/null 2>&1
  sleep 4
  adb shell wm dismiss-keyguard >/dev/null 2>&1 || true
}

REC=""
rec_start() {
  adb shell screenrecord --time-limit 150 --bit-rate 3000000 --size 540x1170 "/sdcard/$1.mp4" &
  REC=$!
  sleep 2
}

rec_stop() {
  adb shell pkill -INT screenrecord >/dev/null 2>&1 || true
  sleep 3
  if [ -n "$REC" ]; then wait $REC || true; fi
  adb pull "/sdcard/$1.mp4" "$OUT/$1.mp4" >/dev/null 2>&1 || true
  ls -l "$OUT/$1.mp4" || true
}

rec_start demo1

open_app_screen
shot 0-start

# ---------------------------------------------------------------- 1) command
tap_id chipA
for i in $(seq 1 60); do
  if adb logcat -d -s SmallAssistant:I | grep -q "POINTER move"; then break; fi
  sleep 0.2
done
adb exec-out screencap -p > "$OUT/shot-pointer.png" 2>/dev/null || true
sleep 16
shot 1-settings-battery

# ------------------------------------------------- 2) wrong screen, fix it
open_app_screen
tap_id chipB
sleep 18
shot 2-network

# ---------------------------------------------------------- 3) read screen
open_app_screen
tap_id chipC
sleep 8
shot 3-read

# ------------------------------------------- 3b) the stop button cuts it off
open_app_screen
tap_id chipA
sleep 2
CHIP=$(adb logcat -d -s SmallAssistant:I | grep -o "stop chip at x=[0-9-]*,y=[0-9-]*,w=[0-9]*,h=[0-9]*" | tail -1)
CX=$(echo "$CHIP" | sed -n 's/.*x=\([0-9-]*\).*/\1/p')
CY=$(echo "$CHIP" | sed -n 's/.*y=\([0-9-]*\).*/\1/p')
CW=$(echo "$CHIP" | sed -n 's/.*w=\([0-9]*\).*/\1/p')
CH=$(echo "$CHIP" | sed -n 's/.*h=\([0-9]*\).*/\1/p')
if [ -n "$CX" ] && [ -n "$CY" ] && [ -n "$CW" ] && [ -n "$CH" ]; then
  echo "tapping the stop chip at $((CX + CW / 2)),$((CY + CH / 2))"
  adb shell input tap $((CX + CW / 2)) $((CY + CH / 2))
else
  echo "stop chip position not found, tapping the middle top"
  adb shell input tap 540 200
fi
sleep 8
shot 9-stop-button

rec_stop demo1

# ------------------------------------- 4) queue: net task with the screen off
open_app_screen
tap_id btnAddNet
sleep 1
tap_id btnWindowAll
sleep 1
tap_id btnQueueStart
adb shell input keyevent 26 >/dev/null 2>&1
echo "screen turned off right after starting the queue"
sleep 20
adb shell input keyevent 26 >/dev/null 2>&1
adb shell wm dismiss-keyguard >/dev/null 2>&1 || true
sleep 3
open_app_screen
shot 4-after-screen-off
rec_start demo2

# ---------------------------------------------------- 5) battery guard at 15%
adb shell dumpsys battery unplug >/dev/null 2>&1
adb shell dumpsys battery set ac 0 >/dev/null 2>&1
adb shell dumpsys battery set usb 0 >/dev/null 2>&1
adb shell dumpsys battery set wireless 0 >/dev/null 2>&1
adb shell dumpsys battery set status 3 >/dev/null 2>&1
adb shell dumpsys battery set level 15 >/dev/null 2>&1
sleep 1
tap_id btnWindowAll
sleep 1
tap_id btnAddNet
sleep 1
tap_id btnQueueStart
sleep 12
shot 5-battery-guard
adb shell dumpsys battery reset >/dev/null 2>&1 || true

# --------------------------------- 6) on the charger: the screen task may run
adb shell dumpsys battery set ac 1 >/dev/null 2>&1
adb shell dumpsys battery set level 90 >/dev/null 2>&1
sleep 2
open_app_screen
tap_id btnAddUi
sleep 1
tap_id btnQueueStart
sleep 28
shot 6-ui-on-charger

# ------------------------------------------- 7) night window: work waits
open_app_screen
tap_id btnWindowNight
sleep 1
tap_id btnAddUi
sleep 1
tap_id btnQueueStart
sleep 14
shot 7-night-window
open_app_screen
tap_id btnQueueStop
sleep 1
tap_id btnWindowAll
sleep 2
shot 8-report

rec_stop demo2
if command -v ffmpeg >/dev/null 2>&1 && [ -f "$OUT/demo1.mp4" ] && [ -f "$OUT/demo2.mp4" ]; then
  printf "file '%s/demo1.mp4'\nfile '%s/demo2.mp4'\n" "$OUT" "$OUT" > /tmp/parts.txt
  ffmpeg -v error -y -f concat -safe 0 -i /tmp/parts.txt -c copy "$OUT/demo.mp4" \
    || cp "$OUT/demo1.mp4" "$OUT/demo.mp4"
else
  cp "$OUT/demo1.mp4" "$OUT/demo.mp4" 2>/dev/null || true
fi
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
  check "POINTER move to=" "the pointer moved towards the target before tapping"
  check "POINTER click" "the pointer tapped the target"
  check "POINTER stop pressed" "the stop button was pressed while a command was running"
  check "STEP tap cancelled" "the command gave up immediately when stopped"
  check "CHANNEL register" "the app talked to the platform endpoint and logged the answer"
  if echo "$LOG" | grep -q "http_429"; then
    echo "NOTE the platform rate-limited this runner IP (429 too_many) — registration is capped per day"
  fi
  check "QUEUE tick" "the worker started and looked at the queue"
  check "QUEUE net start .*screen=off" "network task started with the screen off"
  check "QUEUE net done" "network task finished in the background"
  check "QUEUE guard battery=15" "battery guard stopped the queue at 15%"
  check "QUEUE ui start .*charging=true" "screen task ran because the phone was on the charger"
  check "QUEUE window outside" "night window blocked the work"
  check "QUEUE REPORT" "one report written at the end"
  echo "RESULT FAILED=$FAILED"
} | tee -a "$OUT/app-log.txt"
grep -E "PASS|FAIL|RESULT" "$OUT/app-log.txt" | tail -12
adb logcat -d -s AndroidRuntime:E '*:S' | tail -10 || true
FAILED=$(grep -c "^FAIL " "$OUT/app-log.txt" || true)
if [ "$FAILED" -gt 0 ]; then
  echo "السيناريو فشل — التفاصيل فوق"
  exit 1
fi
echo "السيناريو عدّى"
exit 0
