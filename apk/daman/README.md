# ضمان — جواز الجهاز · مصدر التطبيق

تطبيق أندرويد لمحلات صيانة الموبايل. الواجهة HTML/CSS/JS محلية جوه الـWebView،
والقشرة جافا صغيرة. مفيش سيرفر، مفيش إنترنت، مفيش أي صلاحية، ومفيش مفاتيح في المستودع.

## الملفات

```
apk/daman/
  AndroidManifest.xml        الحزمة eg.daman.app — لازم تطابق باكدج MainActivity.java
  src/eg/daman/app/MainActivity.java   قشرة الـWebView + جسر AndroidBridge
  assets/www/                الواجهة (index.html · app.js · app.css · الخط · المكتبات)
  res/mipmap-*/ic_launcher.png         الأيقونة
  build.sh                   بناء APK من غير Gradle
```

## إزاي تبني

محتاج JDK 8+، و Android build-tools 34، و `android.jar` (API 34)، ومفتاح توقيع
**بره المستودع** (قاعدة: مفيش أسرار في الريبو).

```bash
JAVA_HOME=/path/to/jdk \
ANDROID_JAR=/path/to/platforms/android-34/android.jar \
BUILD_TOOLS=/path/to/build-tools/34.0.0 \
KEYSTORE=/path/to/daman-release.jks KEY_PASS=... \
OUT=../../dist/app-daman.apk \
bash build.sh
```

السكربت بيطلّع في الآخر بصمة SHA-256 للملف وبصمة الشهادة.

النسخة اللي الصفحة بتعرضها للتنزيل هي `apps/daman/app-daman.apk` (لازم تكون في `apps/`
لأن الـCI بيمسح `dist/` ويعيد بناءه).

## فحص بعد البناء (لازم)

```bash
aapt2 dump badging dist/app-daman.apk | grep launchable-activity
# لازم يطلع: launchable-activity: name='eg.daman.app.MainActivity'
unzip -p dist/app-daman.apk classes.dex | strings | grep 'Leg/daman/app/MainActivity'
aapt2 dump permissions dist/app-daman.apk   # لازم يكون فاضي
```

لو اسم الحزمة في المانيفست مش مطابق لاسم الكلاس المترجم، التطبيق بيقفل أول ما يتفتح
بـ`ClassNotFoundException` — ده بالظبط اللي كان بيحصل في 1.1.

## ملاحظات

- البيانات كلها في `localStorage` جوه التطبيق. مفيش نسخ على السحابة.
- التحقق من الكود بيشتغل على دفتر المحل اللي صدر منه الكود.
- الرقم السري بتاع المحل هو مفتاح البصمة؛ التطبيق بيحتفظ بالأرقام القديمة عشان تغييره مايكسرش ضمانات قديمة.
