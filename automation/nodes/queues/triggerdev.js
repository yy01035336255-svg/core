/* الأتمتة — Trigger.dev (مهمة)
   يشغّل مهمة Trigger.dev. مفتاح: triggerDevKey (tr_dev_...).
   مخرج: {ok, data, error} — data = {runId, status} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'triggerdev', group: 'أتمتة', name: 'Trigger.dev', icon: '🚀', color: '#A855F7',
  description: 'يشغّل مهمة خلفية على Trigger.dev.', inputs: 1,
  outputs: [{ id: 'main', label: 'التشغيل' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'triggerDevKey' },
    { key: 'taskId', label: 'معرّف المهمة', type: 'text', required: true, default: '' },
    { key: 'payload', label: 'البيانات (JSON)', type: 'code', required: false, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.taskId) || 'Trigger.dev'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'triggerDevKey'] || secrets.triggerDevKey || '';
    if (!key) return fail('مفتاح Trigger.dev غير مضبوط — ضيفه من إعدادات المنصة (triggerDevKey)');
    if (!p.taskId) return fail('معرّف المهمة مطلوب');
    var raw = template(p.payload, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var body = { payload: safeParse(raw) };
    var res = await httpCall(ctx, { url: 'https://api.trigger.dev/api/v1/tasks/' + encodeURIComponent(p.taskId) + '/trigger', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(body), timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Trigger.dev رفض التشغيل: ' + (((out && (out.error || out.message)) || ('HTTP ' + res.status))), secrets));
    return ok({ runId: (out && out.id) || null, status: (out && out.status) || null, keyMasked: maskSecret(key) });
  }
};

function safeParse(s) { try { return JSON.parse(s); } catch (e) { return { text: s }; } }
export default node;
