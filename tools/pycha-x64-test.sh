#!/usr/bin/env bash
# تثبيت نسخة pycha x86_64 على المحاكي وفتحها وتصويرها
set +e
API=${API_LEVEL:-34}
mkdir -p out
APK=$(ls apk/pycha/app/build/outputs/apk/debug/*.apk 2>/dev/null | head -1)
echo "API=$API"
echo "APK=$APK"
if [ -z "$APK" ] || [ ! -f "$APK" ]; then echo "مفيش APK" > out/install.txt; exit 1; fi

BT=$(ls -d "$ANDROID_HOME"/build-tools/* 2>/dev/null | sort -V | tail -1)
PKG=$("$BT/aapt2" dump badging "$APK" 2>/dev/null | sed -n "s/^package: name='\([^']*\)'.*/\1/p" | head -1)
echo "PKG_FROM_APK=$PKG" | tee out/pkg.txt
"$BT/aapt2" dump badging "$APK" 2>/dev/null | grep -i "native-code" | tee out/abi.txt

adb install -r "$APK" > out/install.txt 2>&1
cat out/install.txt

if [ -z "$PKG" ]; then
  PKG=$(adb shell pm list packages -3 2>/dev/null | sed 's/package://' | tr -d '\r' | grep -iE 'pycha|youssef' | head -1)
fi
echo "PKG=$PKG" | tee -a out/pkg.txt

if [ -n "$PKG" ]; then
  adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 > out/monkey.txt 2>&1
  sleep 30
  adb exec-out screencap -p > "out/pycha-x64-api${API}.png"
  adb shell dumpsys window 2>/dev/null | grep -iE 'mCurrentFocus|mFocusedApp' | head -3 > out/focus.txt
  adb shell pidof "$PKG" > out/pid.txt 2>&1
  adb logcat -d 2>/dev/null | grep -iE 'FATAL|AndroidRuntime|python|chaquopy' | tail -80 > out/logcat.txt
  echo "--- focus ---"; cat out/focus.txt
  echo "--- pid ---"; cat out/pid.txt
  echo "--- install ---"; cat out/install.txt
  echo "--- logcat tail ---"; tail -20 out/logcat.txt
  if grep -qi "Success" out/install.txt && [ -s out/pid.txt ]; then
    echo "RESULT=OPENED"
    exit 0
  fi
  echo "RESULT=NOT_OPENED"
  exit 1
fi

echo "RESULT=NO_PACKAGE"
adb exec-out screencap -p > "out/pycha-x64-api${API}.png"
exit 1
