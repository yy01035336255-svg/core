# متصفح الإيجنت — تنفيذ حقيقي من الموبايل

الإيجنت بيفتح متصفح Chromium حقيقي وينفّذ اللي المستر يطلبه: يفتح موقع، يدوس، يكتب، يقرا، يرفع ملف، يصوّر.
مفيش أي برنامج بيتثبّت على جهاز المستر، ومفيش أي مفتاح في المتصفح.

## المسار

```
/agent/browser/            ← الصفحة (بجلسة المنصة بس)
        │  POST /browser/run   (Authorization: Bearer <توكن فايربيس>)
        ▼
worker/core  (workers/core/browser.ts)
        │  repository_dispatch (browser-job) بتوكن GH_TOKEN اللي على السيرفر
        ▼
.github/workflows/browser-run.yml  ← Chromium حقيقي على ubuntu-latest
        │  node browser/runner.mjs
        ▼
POST /browser/step  (بمفتاح تشغيل x-run-key) → Firestore: browser_runs + browser_shots
        ▲
الصفحة بتقرا GET /browser/run?id= و GET /browser/shot?run=&i= كل ٢.٥ ثانية
```

- **مفيش توكن في المتصفح.** توكن GitHub موجود في أسرار الـworker بس (`GH_TOKEN`)، والصفحة بتتكلم بجلسة المنصة.
- **مفيش أي حاجة في المستودع.** السجل والصور في Firestore تحت مستندات صاحبها، وبتتمسح أوتوماتيك بعد ساعة
  (`browserCleanup` من الـcron كل ١٠ دقايق).
- مفتاح التشغيل (`x-run-key`) بيتولد مع كل مهمة، وبيتحفظ هاشه في مستند التشغيل، والمنفّذ هو الوحيد اللي شايله.

## شكل المهمة

```json
{
  "id": "b123",
  "title": "أمر مستر يوسف",
  "command": "افتح … ودوس على …",
  "confirm": false,
  "steps": [
    { "type": "goto", "url": "https://example.com" },
    { "type": "click", "text": "تسجيل الدخول" },
    { "type": "type", "text": "الاسم", "value": "يوسف", "submit": true },
    { "type": "read" },
    { "type": "extract", "selector": "a", "limit": 20 },
    { "type": "upload", "text": "الملف", "url": "https://…/file.pdf" }
  ]
}
```

الخطوات: `goto` · `click` · `type` · `press` · `read` · `extract` · `scroll` · `wait` · `select` · `back` · `shot` · `upload`.

## الأمان (مفروض على السيرفر والمنفّذ، مش في الصفحة)

- مواقع بنوك/دفع/حكومة/عملات: الـworker بيرفض المهمة كلها (409 needs_confirm) إلا لو المستر أكّد، والمنفّذ كمان بيقفلها.
- خانة باسورد: ممنوع الكتابة من غير تأكيد.
- كليك على إرسال/دفع/شراء/حذف/تحويل: ممنوع من غير تأكيد.
- سقف ٢٥ خطوة و٨ دقايق للتشغيل، ٣٠ تشغيل في الساعة، والملفات المرفوعة بحد ١٠ ميجا.

## إزاي تزوّد خطوة جديدة

1. ضيف التنفيذ في `browser/runner.mjs` جوه `runStep` (و`label` بتاعتها).
2. ضيف النوع في `ALLOWED` جوه `workers/core/browser.ts`.
3. ضيف الكلمة المفتاحية في `agent/browser/app.js` جوه `VERBS` و`planText`.
