# محرك الأتمتة — العقد بين المحرك والواجهة

المحرك بيشتغل زي ما هو في المتصفح (معاينة) وفي الـWorker (تنفيذ حقيقي).
الملفات:

| ملف | إيه فيه |
|---|---|
| `automation/engine/engine.js` | التشغيل والتطبيع والفحص والقوالب وتشميع المفاتيح |
| `automation/engine/nodes-core.js` | العُقد الأساسية + الكتالوج |
| `automation/engine/bridge.js` | بيحوّل عُقد `automation/nodes/*` (`{ok,data,error}`) لشكل المحرك (`{output,port}`) |
| `automation/engine/server-nodes.js` | نسخ السيرفر من `http` + رسائل واضحة لـ`code` و`ai` |
| `automation/engine/test.mjs` | ١٢ اختبار حقيقي (`node automation/engine/test.mjs`) |
| `workers/core/automation-engine.ts` | الـAPI على الـWorker |
| `workers/core/automation-fetch.ts` | نداء الشبكة الآمن (منع العناوين الداخلية) |

## شكل الووركفلو

```json
{
  "name": "اسم الووركفلو",
  "nodes": [
    { "id": "start", "type": "trigger.manual", "name": "ابدأ" },
    { "id": "check", "type": "logic.condition", "name": "شرط",
      "params": { "left": "{{input.status}}", "op": "eq", "right": "200" },
      "retry": { "max": 2, "backoff_ms": 500 },
      "onError": "stop",
      "timeout_ms": 20000 }
  ],
  "edges": [
    { "from": "start", "to": "check", "port": "out" },
    { "from": "check", "to": "yes", "port": "true" },
    { "from": "check", "to": "no", "port": "false" }
  ]
}
```

- `port`: `out` (افتراضي)، أو `true` / `false` من عقدة الشرط، أو `error` لما `onError: "branch"`.
- `onError`: `stop` (افتراضي) بيوقف التشغيل، `continue` بيكمّل على `out` ومعاه الخطأ، `branch` بيوجّه على `error`.
- `retry.max` لحد ٣ محاولات إضافية، `backoff_ms` مضاعف لحد ٥ ثواني.
- بنقبل كمان شكل n8n (`parameters` + `connections`) — `normalizeWorkflow` بيحوّله.

## القوالب

`{{input.x}}` بيانات العقدة اللي قبلها · `{{vars.name}}` قيمة اتحفظت من عقدة · `{{env.KEY}}` (مقفولة على الـWorker — مفيش أسرار بتتمرر للووركفلو).

## العُقد الجاهزة

`trigger.manual` · `trigger.schedule` · `http.request` · `logic.condition` · `data.set` · `data.pick` · `data.filter` · `text.template` · `flow.delay` · `flow.stop` · `log.note`

الكتالوج كامل (مع الحقول والمنافذ) في `NODE_CATALOG` جوه `nodes-core.js`، وبيترجّع من `GET /automation`.

## عُقد الكانفاس (`automation/nodes/*`)

المحرك بيفهم أسماء العُقد اللي في الكانفاس على طول: `trigger` · `http` · `condition` · `transform`
(عن طريق `bridge.js`). و`logic.condition` و`http.request` وأخواتهم من `nodes-core.js` شغالين كمان.

- **في المتصفح**: `registryFromNodes(NODES)` من `bridge.js` بيلف الستة كلهم،
  و`options.runIsolated` بيوصّل عقدة الكود لمكان معزول (Web Worker).
- **على السيرفر**: `trigger` · `http` · `condition` · `transform` بس.
  `code` بترجّع "الكود بيتشغّل معزول في المتصفح بس — صفر eval على السيرفر"،
  و`ai` بترجّع "المفتاح في إعداداتك ومش بيوصل للسيرفر".

## اللف (`loop`) والتقسيم (`split`)

- `split` بيرجّع `data.items` — المحرك بيمرّرها زي ما هي.
- `loop` بيرجّع `data.items` (و`data.batches` في وضع الدفعات)، والكانفاس بيرسم مخرجين: `each` و`done`.
  المحرك بيلف على العناصر (أو الدفعات) وبينفّذ **جسم اللفة** لكل واحد، وبعدين يكمّل من `done` مرة واحدة
  والبيانات اللي بتروح لـ`done` فيها `{...items, results:[{index, output, steps}], count, mode, skipped}`.
- جسم اللفة = كل العُقد اللي بعد مخرج `each` (بترتيب الوصلات)، وبيتنفّذ لكل عنصر لوحده بـ`input` = العنصر.
- لو عقدة جوه اللفة فشلت، التشغيل بيوقف برسالة فيها رقم اللفة: «العقدة «X» فشلت جوه اللفة رقم ٢: …».
- السقف ٢٠ عنصر في التشغيل الواحد (`maxLoopItems`)، ووقت التشغيل ٤٥ ثانية.

**مهم:** المُشغِّل بيمرّر بيانات التشغيل جوه `payload`، فمسار عقدة بعد `trigger` بيبدأ بـ`input.payload.…`
(مثلاً `input.payload.text`)، وبعد أي عقدة تانية المسار بيبدأ من مخرجها هي.

## إضافة عُقد من `automation/nodes/*`

```js
import { runWorkflow } from "../engine/engine.js";
import { CORE_NODES } from "../engine/nodes-core.js";
import { MY_NODES } from "../nodes/index.js";

const run = await runWorkflow(workflow, { input, registry: { ...CORE_NODES, ...MY_NODES } });
```

توقيع العقدة: `async (ctx) => ({ output, port?, vars?, stop?, reason? })`
و`ctx` فيه: `params` (بعد القوالب) · `input` · `vars` · `env` · `fetch` · `log()` · `setVar()` · `limits` · `node`.

**مفيش `eval` ولا `new Function` في المحرك.** أي عقدة كود بتتطلب تشغيل معزول، وده مش مدعوم دلوقتي — عشان كده العُقد بيانات وقوالب بس.

## الـAPI على الـWorker

`https://core.yy01035336255.workers.dev/automation` — كل الطلبات POST بجلسة (`Authorization: Bearer <توكن>`)، والردود JSON.

| الأمر | الجسم | بيرجّع |
|---|---|---|
| `ping` | `{}` | نسخة المحرك + الكتالوج |
| `template` | `{}` | ووركفلو جاهز للتجربة |
| `save` | `{ "id"?, "workflow" }` | `{ id }` — بيفحص قبل الحفظ |
| `list` / `get` / `delete` | `{ "id"? }` | الووركفلوهات |
| `run` | `{ "id" }` أو `{ "workflow", "input" }` | سجل التشغيل كامل |
| `runs` / `run_get` | `{ "workflow_id"?, "run_id"? }` | سجل التشغيل |

سجل التشغيل فيه لكل عقدة: `status` · `attempts` · `duration_ms` · `port` · `output` · `error`، ومعاه `summary.text` بالعربي.

## الحدود والثوابت

- ١٠٠ عقدة، ٢٠٠ خطوة، ٤٥ ثانية للتشغيل، ٢٠ ثانية للعقدة، ١٠٠ كيلو لمخرج العقدة.
- ممنوع: `127.0.0.1` · `169.254.169.254` · `*.local` · `*.internal` · الشبكات الخاصة · أي منفذ غير 80/443/8080/8443.
- أي مفتاح أو توكن بيتشال من أي مخرج قبل التسجيل (`***`).
