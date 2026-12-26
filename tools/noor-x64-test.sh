#!/usr/bin/env bash
# تثبيت نسخة x86_64 من نور الإسلام على المحاكي وفتحها وتصويرها
set +e
mkdir -p out
APK=$(ls app/build/app/outputs/flutter-apk/*.apk 2>/dev/null | head -1)
echo "APK=$APK"
if [ -z "$APK" ]; then echo "مفيش APK" > out/install.txt; exit 1; fi
adb install -r "$APK" > out/install.txt 2>&1
cat out/install.txt
PKG=$(adb shell pm list packages 2>/dev/null | sed 's/package://' | tr -d '\r' | grep -iE 'noor|islam' | head -1)
if [ -z "$PKG" ]; then PKG=$(adb shell pm list packages -3 2>/dev/null | sed 's/package://' | tr -d '\r' | head -1); fi
echo "PKG=$PKG" | tee out/pkg.txt
if [ -n "$PKG" ]; then
  adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
  sleep 25
  adb exec-out screencap -p > out/noor-x64-api34.png
  adb shell dumpsys window 2>/dev/null | grep -iE 'mCurrentFocus' | head -2 > out/focus.txt
  adb shell pidof "$PKG" > out/pid.txt 2>&1
  adb logcat -d 2>/dev/null | grep -iE 'FATAL|AndroidRuntime' | tail -40 > out/logcat.txt
fi
cat out/focus.txt out/pid.txt 2>/dev/null
