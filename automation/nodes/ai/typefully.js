/* الأتمتة — Typefully
   'https://api.typefully.com/v1/drafts/' — مفتاح: typefullyKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'typefully', group: 'إنتاجية', name: 'Typefully', icon: '📮', color: '#111827',
  description: 'ينشئ مسودة/جدولة على Typefully.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'typefullyKey' }",
    "{ key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'thread', label: 'كخيط (thread)', type: 'checkbox', required: false, default: false }",
    "{ key: 'schedule', label: 'موعد ISO (اختياري)', type: 'text', required: false, default: '' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'typefullyKey'] || secrets.typefullyKey || '';
    if (!key) return fail('مفتاح Typefully غير مضبوط — ضيفه من إعدادات المنصة (typefullyKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { content: t(p.text || '{{input}}'), thread: !!p.thread };
    if (p.schedule) body.schedule_date = t(p.schedule);
    var res = await httpCall(ctx, { url: 'https://api.typefully.com/v1/drafts/', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Typefully رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
