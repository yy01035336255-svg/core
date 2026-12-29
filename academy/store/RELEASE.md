# استرجاع مفتاح توقيع الأكاديمية

المفتاح **مش في الريبو** ولا في أي artifact. مكانه الوحيد: GitHub Secrets المشفّرة في `yy01035336255-svg/core`.

## الأسماء الأربعة
| الاسم | إيه اللي جواه |
|---|---|
| `ACADEMY_KEYSTORE_B64` | ملف الـkeystore (PKCS12) بعد `base64 -w0` |
| `ACADEMY_KEYSTORE_PASSWORD` | كلمة سر الخزنة |
| `ACADEMY_KEY_ALIAS` | `academy` |
| `ACADEMY_KEY_PASSWORD` | كلمة سر المفتاح (نفس كلمة الخزنة) |

## خطوات الاسترجاع (٤ سطور)
1. GitHub → المستودع `yy01035336255-svg/core` → Settings → Secrets and variables → Actions.
2. افتح `ACADEMY_KEYSTORE_B64` → «Reveal» وانسخ القيمة.
3. `echo "<القيمة>" | base64 -d > academy-release.p12` — الملف ده هو مفتاح التوقيع.
4. اختبره: `keytool -list -keystore academy-release.p12 -storetype PKCS12 -alias academy` (بكلمة السر من `ACADEMY_KEYSTORE_PASSWORD`).

## قواعد
- المفتاح عمره ما يدخل الريبو ولا `dist` ولا أي artifact عام.
- لو المفتاح ضاع قبل أول نشر على Play، التطبيق لازم يتشال ويتعمل من جديد بنفس `appId`. بعده، الضياع = مستحيل تحدّث التطبيق.
- الـworkflow `academy-aab.yml` بيوقّع تلقائيًا لما الـsecrets موجودة، وبيتحقق بـ`jarsigner -verify`.
