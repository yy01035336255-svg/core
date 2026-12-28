# مساعد يوسف — قناة الأوامر (تحذير مهم قبل أي بناء)

## الحالة الحقيقية

- **المنشور للمستخدم** هو `apps/a11y/app-a11y.apk` بإصدار **2.2** (آخر تعديل 28 ديسمبر 2026).
  التطبيق ده بيكلّم **الـworker**: `https://core.yy01035336255.workers.dev` على المسارات
  `/a11y/register` و`/a11y/poll` و`/a11y/report`، وبيسجّل نفسه بمعرّف جهاز + سرّ بيتخزن في
  Android Keystore. الـworker بيحتفظ بـ`secret_hash` في `a11y_devices` وبيقرا الأوامر من
  `a11y_commands` في Firestore.
- **المصادر اللي في المجلد ده** هي نسخة **2.1 القديمة**: `CommandChannel.kt` بينادي
  `/rest/v1/rpc/a11y_*` على Supabase، و`AgentPrefs.kt` فيه
  `DEFAULT_URL = https://jbmhwoxrvcokvsaerlla.supabase.co` و`DEFAULT_ANON = sb_publishable_…`.
- **يعني المصادر ≠ الملف المنشور.** أي بناء من هنا يطلّع APK إصداره 2.1 وبيكلّم سوبابيس،
  واللوحة بتبعت الأوامر على الـworker — فالنتيجة إن التطبيق يتثبّت وميستقبلش أي أمر.

## قبل أي بناء

1. متشغّلش `apk-a11y.yml` على المصادر دي زي ما هي.
2. لو لازم بناء جديد: انقل `CommandChannel` لبروتوكول الـworker الأول
   (`/a11y/register` و`/a11y/poll` و`/a11y/report`، الهيدرز `x-device-id` و`x-device-secret`)،
   وبعدها ابني، وجرّب أمر حقيقي من اللوحة على المحاكي.
3. `dist/app-a11y.apk` لسه نسخة **2.1** — صفحات `apps/index.html` و`apps/review/index.html`
   بتشاور على `apps/a11y/app-a11y.apk` (2.2) عشان محدش ينزّل القديمة.

## ملفات المجلد

| ملف | وظيفته |
| --- | --- |
| `AndroidManifest.xml` | إعلان خدمة الوصولية والإشعارات |
| `agent_service.xml` | إعداد خدمة الوصولية |
| `AgentAccessibilityService.kt` | تنفيذ الأوامر على الشاشة |
| `CommandChannel.kt` | قناة الأوامر (سوبابيس — قديمة) |
| `AgentPrefs.kt` | المفتاح الرئيسي والقدرات ومعرّف الجهاز |
| `MainActivity.kt` | شاشة التطبيق |
| `channel.sql` | دوال سوبابيس القديمة (مش مستخدمة في الـworker) |
| `tap.py` | أداة مساعدة لاختبار اللمس على المحاكي |
