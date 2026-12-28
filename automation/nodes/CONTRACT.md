# عُقد الأتمتة — التعاقد بين الملفات دي والمحرك والكانفاس

كل نوع عقدة في ملف مستقل. عُقد التكاملات في `automation/nodes/integrations/`، والباقي في `automation/nodes/`.
الملفات ES Modules — بتتحمّل من `automation/nodes/index.js`.

## الأقسام (group)

ثمانية أقسام، ودي القيم العربي المعتمدة لحقل `group`، وترتيبها في لوحة الإضافة هو ده بالظبط:

| # | group | الأيقونة |
| --- | --- | --- |
| ١ | `ذكاء اصطناعي` | 🤖 |
| ٢ | `برمجة` | 🧑‍💻 |
| ٣ | `سوشيال ميديا` | 📣 |
| ٤ | `تواصل` | ✉️ |
| ٥ | `بيانات` | 🗃️ |
| ٦ | `إنتاجية` | 📋 |
| ٧ | `تحكم في المسار` | 🔀 |
| ٨ | `أساسي` | ⚙️ |

`إنتاجية` = أدوات المكتب: Google Workspace، Notion، Trello، Jira، Dropbox، GitHub.

## عُقد التكاملات (٣ وكلاء، مجلدات منفصلة)

`integrations/` فيها ملفات مسطّحة + مجلدات: `msg-`، `soc-`، `com-`، `db-`، `ml-`، وكل مجلد فيه `index.js` بيصدّر عُقده.

`index.js` بيعمل حاجتين:
1. بيستورد `integrations/index.js` (السجل المسطّح) بشكل ثابت.
2. بيسحب `integrations/<folder>/index.js` تلقائيًا لكل مجلد في `INTEGRATION_FOLDERS` — أي عقدة في أي مجلد بتتسجّل لوحدها، ومفيش عقدة تتوه.

`ready` هو Promise بيتحل بعد ما كل المجلدات تتسجّل؛ الكانفاس يقدر يعمل `await ready` قبل ما يبني القائمة لو عايز يضمن الكل.
`register(list)` بتضيف عُقد وقت التشغيل وبتتجاهل المتكرر بالـ id.

`index.js` بيحوّل أي قيمة قديمة (زي `integration` أو `logic`) للقسم العربي الصح، و`catalog()` بترتّب بالأقسام دي.

## شكل العقدة

```js
export default {
  id: 'http',                 // معرّف ثابت، ما يتغيّرش أبدًا (بيتحفظ في المسارات المحفوظة)
  group: 'برمجة',             // واحد من الأقسام السبعة فوق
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
- `showIf`: `{field, equals}` أو `{field, in:[...]}` أو `{field, notEquals}`.

## التشغيل

```js
execute(ctx) -> Promise<{ ok: boolean, data: any, error: string|null }>
```

| حقل ctx | معناه |
| --- | --- |
| `ctx.input` | ناتج العقدة اللي قبلها (`data` منها) |
| `ctx.params` | قيم حقول العقدة دي |
| `ctx.vars` | مخرجات باقي العُقد في المسار بالـ id |
| `ctx.secrets` | مفاتيح المستخدم من الإعدادات — **عمرها ما تتحفظ في المسار ولا تظهر في أي ناتج** |
| `ctx.request` | للمُشغِّل: `{method, headers, query}` |
| `ctx.http` | اختياري — لو المحرك وفّره، بيستخدمه بدل `fetch` (بروكسي للـ CORS) |
| `ctx.runIsolated` | اختياري — عزل عقدة الكود |
| `ctx.error` | لمشغّل الأخطاء: `{nodeId, nodeName, message, workflowId}` |
| `ctx.log` | دالة تسجيل |

## توجيه الفروع

- `condition`: `data.branch` = `'true'` / `'false'`.
- `switch`: `data.branch` = `'0'` / `'1'` ... أو `'fallback'`.
- `filter`: `data.items` + `data.branch` = `'main'` أو `'empty'`.
- `loop`: `data.items` و`data.batches` — المحرك يلف ويشغّل `each` لكل عنصر ثم `done`.
- `split`: بيرجّع `data.items` (يتحط قبله `loop`).
- `respond-webhook`: `data.response = {status, headers, body}`.
- باقي العُقد: مخرج واحد `main`.

## السجل (index.js)

```js
import { NODES, NODE_MAP, getNode, catalog, sections, GROUPS, REQUIRED_SECRETS, validate } from './index.js';
```

- `catalog()` — كل العُقد بدون الدوال، مرتّبة بالأقسام.
- `sections()` — `[{id, label, icon, nodes:[...]}]` جاهزة لبناء لوحة الإضافة.
- `getNode(id)` — تعريف العقدة عشان المحرك ينفّذها.
- `REQUIRED_SECRETS` — كل المفاتيح المطلوبة من المستخدم (اسم + مين بيستخدمها + شرح).
- `index.js` بيستورد `integrations/index.js` تلقائيًا، فمفيش تسجيل يدوي.

## القائمة الحالية (٣٠ نوع)

**ذكاء اصطناعي:** `ai` · `anthropic` · `ai-embeddings` · `ai-agent`

**برمجة:** `http` · `code`

**سوشيال ميديا:** (من التكاملات)

**تواصل:** `slack-bot` · `gmail-box` · `telegram` · `discord` · `email`

**بيانات:** `set` · `transform` · `filter` · `sort` · `limit` · `aggregate` · `merge` · `split` · `sheets-rows` · `notion` · `airtable`

**تحكم في المسار:** `condition` · `switch` · `loop` · `delay`

**أساسي:** `trigger` · `error-trigger` · `respond-webhook` · `webhook-out`

## المفاتيح المطلوبة من المستخدم

| المفتاح | العُقد |
| --- | --- |
| `aiKey` | `ai` · `ai-agent` |
| `anthropicKey` | `anthropic` |
| `openaiKey` | `ai-embeddings` |
| `googleToken` | `sheets-rows` · `gmail-box` |
| `slackWebhook` / `slackToken` | `slack-bot` |
| `telegramToken` | `telegram` |
| `discordWebhook` | `discord` |
| `notionToken` | `notion` |
| `airtableToken` | `airtable` |
| `webhookSecret` (اختياري) | `webhook-out` |

## CORS

- `ctx.http` لو المحرك وفّره لازم يكون بتوقيع `fetch(url, {method, headers, body, signal})` ويرجّع `Response`؛ كل العُقد بتستخدمه لو موجود، وده الحل لأي موقع بيرفض طلبات المتصفح.
- مواقع بتدعم CORS من المتصفح: `hooks.slack.com`، `api.telegram.org`، `discord.com/api/webhooks`، `googleapis.com`، `api.notion.com`، `api.airtable.com`، `api.anthropic.com`، `openrouter.ai`.

---
_آخر تحديث للسجل: ٢٨ ديسمبر ٢٠٢٦ — الأقسام الثمانية + سحب مجلدات التكاملات._
