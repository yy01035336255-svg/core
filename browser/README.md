# متصفح الإيجنت — تنفيذ حقيقي من الموبايل

الإيجنت بيفتح متصفح Chromium حقيقي وينفّذ اللي المستر يطلبه: يفتح موقع، يدوس، يكتب، يقرا، يرفع ملف، يصوّر.
مفيش أي برنامج بيتثبّت على جهاز المستر — كل الشغل بيحصل على GitHub Actions (مجاني على المستودع العام).

## المسار

```
/agent/browser/  ← الصفحة (الواجهة)
        │  repository_dispatch (event_type: browser-job, client_payload.job)
        ▼
.github/workflows/browser-run.yml  ← يشغّل Chromium على ubuntu-latest
        │  node browser/runner.mjs
        ▼
فرع browser-runs ← runs/<id>/out.json + runs/<id>/shots/<n>.jpg  (بعد كل خطوة)
        ▲
الصفحة تقرا من raw.githubusercontent.com وتتعرض لحظة بلحظة
```

- الفرع `browser-runs` بيتكتب من جديد في كل تشغيل (force)، فمفيش أرشيف قديم بيفضل.
- المستودع عام، فالصور والنصوص على الفرع مقروءة من غير تسجيل دخول — وده اللي بيخلي العرض يشتغل من الموبايل.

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

## الأمان (مفروض في المنفّذ، مش في الصفحة)

- مواقع بنوك/دفع/حكومة/عملات: الخطوة بتقف وبتطلب `confirm: true` (بيجي من زرار تأكيد المستر).
- خانة باسورد: ممنوع الكتابة من غير تأكيد.
- كليك على إرسال/دفع/شراء/حذف/تحويل: ممنوع من غير تأكيد.
- سقف ٢٥ خطوة و٨ دقايق للتشغيل، والملفات المرفوعة بحد ١٠ ميجا.

## إزاي تزوّد خطوة جديدة

1. ضيف التنفيذ في `browser/runner.mjs` جوه `runStep` (و`label` بتاعها).
2. ضيف الكلمة المفتاحية في `agent/browser/app.js` جوه `VERBS` و`planText`.
3. جرّب من تاب Actions → browser-run → Run workflow (الصق المهمة كـJSON في الخانة).
