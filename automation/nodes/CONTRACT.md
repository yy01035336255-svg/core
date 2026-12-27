# عُقد الأتمتة — التعاقد بين الملفات دي والمحرك والكانفاس

كل نوع عقدة في ملف مستقل جوه `automation/nodes/`. الملف الواحد فيه تعريف العقدة **وكود تنفيذها**.
الملفات ES Modules — بتتحمّل بـ `<script type="module">` أو `import` من `automation/nodes/index.js`.

## شكل العقدة

```js
export default {
  id: 'http',                 // معرّف ثابت، ما يتغيّرش أبدًا (بيتحفظ في المسارات المحفوظة)
  group: 'action',            // trigger | action | logic | integration
  name: 'طلب HTTP',           // الاسم العربي اللي يظهر على الكانفاس
  icon: '🌐',                 // أيقونة (إيموجي)
  color: '#3b82f6',           // لون الكارت
  description: '...',         // سطر شرح
  inputs: 1,                  // عدد المداخل (0 للمُشغِّل)
  outputs: [{ id: 'main', label: 'الرد', color: '#22c55e' }],
  requiresKey: false,         // true = محتاج مفتاح من إعدادات المستخدم
  fields: [...],              // الحقول اللي المستخدم يملأها
  subtitle(params),           // اختياري — سطر صغير على الكارت
  schedule(params),           // اختياري — للمُشغِّل بس
  execute(ctx)                // التنفيذ — لازم يرجّع {ok, data, error}
}
```

## الحقول (fields)

```js
{ key, label, type, required, default, placeholder, help, options, showIf }
```

- الأنواع: `text`, `number`, `boolean`, `select`, `code`, `password`, `keyvalue`, `conditionlist`.
- `select` لازم معاه `options: [{value,label}]`.
- `keyvalue`: صفوف `{key, value}` (أو `"key=value"` لكل سطر).
- `conditionlist`: صفوف `{left, op, right}` — `op` من `OPERATORS` في `_util.js`.
- `showIf`: `{field, equals}` أو `{field, in:[...]}` أو `{field, notEquals}` — الحقل يظهر بس لو الشرط اتحقق.
- `required: true` = لازم يتتحقق قبل التشغيل (`validate()` في `index.js`).

## التشغيل

```js
execute(ctx) -> Promise<{ ok: boolean, data: any, error: string|null }>
```

`ctx`:

| حقل | معناه |
| --- | --- |
| `ctx.input` | ناتج العقدة اللي قبلها (`data` منها) |
| `ctx.params` | قيم حقول العقدة دي |
| `ctx.vars` | مخرجات باقي العُقد في المسار بالـ id |
| `ctx.secrets` | مفاتيح المستخدم من الإعدادات — **عمرها ما تتحفظ في المسار ولا تظهر في أي ناتج** |
| `ctx.request` | للمُشغِّل: `{method, headers, query}` |
| `ctx.http` | اختياري — لو المحرك وفّره، بيستخدمه بدل `fetch` (بروكسي للـ CORS) |
| `ctx.runIsolated` | اختياري — لو المحرك وفّره، عقدة الكود بتستخدمه |
| `ctx.log` | دالة تسجيل |

**مخرج موحّد:** `{ok, data, error}`. `error` نص عربي مفهوم للمستخدم، أو `null` لو نجح.

### توجيه الفروع

- عقدة `condition`: `data.branch` = `'true'` أو `'false'`، والمحرك يكمّل على المخرج اللي بالاسم ده.
- باقي العُقد: مخرج واحد `main`.

## المُشغِّل

`trigger.schedule(params)` بيرجّع:

```js
{ kind: 'interval', minutes: 60, timezone }          // كل ساعة
{ kind: 'cron', expr: '0 9 * * *', timezone }        // كل يوم ٩ صباحًا
null                                                 // مش جدولة (يدوي / ويب هوك)
```

## المفاتيح

- عقدة `ai` و`slack` و`sheets` و`gmail` محتاجة مفتاح/توكن من إعدادات المستخدم.
- المفتاح بيتقرأ من `ctx.secrets[<keyName>]` بس. ممنوع يتكتب في الحقول، وممنوع يظهر في `data` أو `error` (كل العُقد بتعمل `scrub` و`maskSecret`).
- لو المفتاح ناقص: `ok:false` مع رسالة "ضيفه من إعدادات اللوحة" — مش خطأ تقني.

## الاسم والأيقونة

الأسماء والأيقونات هنا هي المرجع للكانفاس: `catalog()` في `index.js` بيرجّعها جاهزة.

## القائمة الحالية (١٤ عقدة)

| id | الاسم | المجموعة | مداخل | مخارج | مفتاح؟ |
| --- | --- | --- | --- | --- | --- |
| `trigger` | المُشغِّل | trigger | 0 | main | لا |
| `http` | طلب HTTP | action | 1 | main | لا |
| `condition` | شرط (If) | logic | 1 | true / false | لا |
| `code` | كود JS | logic | 1 | main | لا |
| `transform` | تحويل | logic | 1 | main | لا |
| `ai` | وكيل ذكاء اصطناعي | action | 1 | main | نعم — `aiKey` |
| `delay` | تأخير | logic | 1 | main | لا |
| `loop` | تكرار | logic | 1 | each / done | لا |
| `merge` | دمج | logic | 2 | main | لا |
| `split` | تقسيم | logic | 1 | main | لا |
| `slack` | Slack | integration | 1 | main | نعم — `slackWebhook` أو `slackToken` |
| `sheets` | Google Sheets | integration | 1 | main | نعم — `googleToken` |
| `gmail` | Gmail (إرسال) | integration | 1 | main | نعم — `googleToken` |
| `webhook-out` | ويب هوك للخارج | integration | 1 | main | اختياري — `webhookSecret` |

## ملاحظات للمحرك

- **`loop`**: `data.items` القائمة، `data.batches` لو الوضع دفعات. المحرك يلف على `items` ويشغّل مخرج `each` لكل عنصر، وبعد الخلاص يكمّل من `done`. `data.index` بيتحدد من المحرك لكل لفة.
- **`split`**: بيرجّع `data.items` برضه — عشان يتحط قبله `loop`.
- **`merge`**: مدخلين (`inputs: 2`)؛ المصادر بتتحدد بالمسارات في الحقل `sources`.
- **`delay`**: لو المحرك عنده `ctx.sleep(ms)` بيستخدمه، وإلا `setTimeout`. فيه حد أقصى `maxMs` (افتراضي ٥ دقايق) عشان ما يعلّقش المسار.
- **`ctx.http`** (اختياري من المحرك) لازم يكون **بنفس توقيع `fetch`**: `ctx.http(url, {method, headers, body, signal})` ويرجّع `Response`. كل العُقد بتستخدمه لو موجود — وده اللي بيحل مشكلة CORS لو المحرك مرّر بروكسي.
- **`ctx.runIsolated(code, scope, timeoutMs)`** (اختياري): بديل عزل عقدة الكود؛ يرجّع `{result, logs}` أو `{error}`.
- **`ctx.secrets`**: مفاتيح المستخدم. العُقد بتمسح أي سر من النصوص (`scrub`) وبتقنّعه في الردود (`maskSecret` → `••••آخر٤`).
- **تكاملات محتاجة توكن Google**: `sheets` و`gmail` بيستخدموا `Authorization: Bearer <googleToken>` على `googleapis.com` (بيدعم CORS من المتصفح). `slack` ويب هوك `hooks.slack.com` بيدعم CORS؛ وضع البوت (`slack.com/api`) غالبًا محتاج بروكسي المحرك.
