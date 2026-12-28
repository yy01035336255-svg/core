#!/usr/bin/env bash
# ============================================================
# بناء APK «ضمان» من المصدر — بدون Gradle وبدون إنترنت وقت البناء.
#
# محتاج: JDK 8+ و Android build-tools 34 و android.jar (API 34).
# مثال:
#   ANDROID_JAR=/tmp/plat/android-34/android.jar \
#   BUILD_TOOLS=/tmp/bt/android-14 \
#   KEYSTORE=/workspace/keys/daman-release.jks KEY_PASS=... \
#   bash build.sh
#
# مفتاح التوقيع مش في المستودع (قاعدة: مفيش أسرار في الريبو).
# لو KEYSTORE مش موجود، السكربت بيقف ويقول.
# ============================================================
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$HERE"

ANDROID_JAR="${ANDROID_JAR:?ANDROID_JAR مطلوب (مسار android.jar)}"
BUILD_TOOLS="${BUILD_TOOLS:?BUILD_TOOLS مطلوب (مجلد build-tools)}"
KEYSTORE="${KEYSTORE:?KEYSTORE مطلوب (مسار ملف التوقيع)}"
KS_ALIAS="${KS_ALIAS:-daman}"
OUT="${OUT:-$HERE/../../dist/app-daman.apk}"

for f in "$ANDROID_JAR" "$BUILD_TOOLS/aapt2" "$BUILD_TOOLS/d8" "$BUILD_TOOLS/apksigner" "$KEYSTORE"; do
  [ -e "$f" ] || { echo "ناقص: $f"; exit 1; }
done

rm -rf build && mkdir -p build/gen build/classes build/dex

echo "1/6 ترجمة الموارد"
"$BUILD_TOOLS/aapt2" compile --dir res -o build/res.zip

echo "2/6 ربط الموارد + المانيفست + ملفات الويب"
"$BUILD_TOOLS/aapt2" link \
  -o build/base.apk \
  --manifest AndroidManifest.xml \
  -I "$ANDROID_JAR" \
  -R build/res.zip \
  -A assets \
  --java build/gen \
  --min-sdk-version 24 \
  --target-sdk-version 34 \
  --auto-add-overlay

echo "3/6 ترجمة الجافا"
find src build/gen -name '*.java' > build/sources.txt
JAVAC="${JAVA_HOME:+$JAVA_HOME/bin/}javac"
command -v "$JAVAC" >/dev/null || { echo "محتاج JDK (javac) — حدّد JAVA_HOME"; exit 1; }
"$JAVAC" -encoding UTF-8 -source 8 -target 8 -nowarn -bootclasspath "$ANDROID_JAR" \
  -d build/classes @build/sources.txt

echo "4/6 dex"
"$BUILD_TOOLS/d8" --lib "$ANDROID_JAR" --min-api 24 --release \
  --output build/dex $(find build/classes -name '*.class')

echo "5/6 تجميع الحزمة"
cp build/base.apk build/unsigned.apk
( cd build/dex && zip -q -X ../unsigned.apk classes.dex )
"$BUILD_TOOLS/zipalign" -f -p 4 build/unsigned.apk build/aligned.apk

echo "6/6 توقيع"
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" --ks-key-alias "$KS_ALIAS" \
  --ks-pass "env:KEY_PASS" --key-pass "env:KEY_PASS" \
  --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true \
  --out "$OUT" build/aligned.apk
"$BUILD_TOOLS/apksigner" verify --print-certs "$OUT" | head -6

ls -la "$OUT"
sha256sum "$OUT"
