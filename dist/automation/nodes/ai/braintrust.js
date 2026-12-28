/* الأتمتة — Braintrust
   'https://api.braintrust.dev/v1/project_logs/' + encodeURIComponent(t(p.projectId)) + '/insert' — مفتاح: braintrustKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'braintrust', group: 'ذكاء اصطناعي', name: 'Braintrust', icon: '🧠', color: '#111827',
  description: 'يسجّل حدثًا في مشروع Braintrust.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'braintrustKey' }",
    "{ key: 'projectId', label: 'معرّف المشروع', type: 'text', required: true, default: '' }",
    "{ key: 'event', label: 'الحدث (JSON)', type: 'code', required: false, default: '{{input}}' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'braintrustKey'] || secrets.braintrustKey || '';
    if (!key) return fail('مفتاح Braintrust غير مضبوط — ضيفه من إعدادات المنصة (braintrustKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var raw = t(p.event || '{{input}}');
    var evt; try { evt = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { evt = { input: raw }; }
    var body = [evt];
    var res = await httpCall(ctx, { url: 'https://api.braintrust.dev/v1/project_logs/' + encodeURIComponent(t(p.projectId)) + '/insert', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Braintrust رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
