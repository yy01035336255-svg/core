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

## القائمة الحالية

| id | الاسم | المجموعة | مفتاح؟ |
| --- | --- | --- | --- |
| `trigger` | المُشغِّل | trigger | لا |
| `http` | طلب HTTP | action | لا |
| `condition` | شرط (If) | logic | لا |
| `code` | كود JS | logic | لا |
| `transform` | تحويل | logic | لا |
| `ai` | وكيل ذكاء اصطناعي | action | نعم (`aiKey`) |
