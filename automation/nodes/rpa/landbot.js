/* الأتمتة — Landbot (رسالة)
   يبعت رسالة نصية لعميل Landbot أو يسرد القنوات. مفتاح: landbotToken.
   API: https://api.landbot.io/v1/ — Authorization: Token ...
   مخرج: {ok, data, error} — data = {sent, status, data} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'landbot', group: 'أتمتة', name: 'Landbot', icon: '🤖', color: '#FF5C35',
  description: 'يبعت رسالة لعميل Landbot أو يجيب قنوات الورشة.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'landbotToken' },
    { key: 'operation', label: 'العملية', type: 'select', required: true, default: 'send_text',
      options: [{ value: 'send_text', label: 'إرسال نص' }, { value: 'channels', label: 'سرد القنوات' }] },
    { key: 'customerId', label: 'معرّف العميل', type: 'text', required: false, default: '' },
    { key: 'message', label: 'الرسالة', type: 'code', required: false, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.operation === 'channels') ? 'قنوات Landbot' : ((p && p.customerId) ? 'عميل ' + p.customerId : 'Landbot'); },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'landbotToken'] || secrets.landbotToken || '';
    if (!key) return fail('مفتاح Landbot غير مضبوط — ضيفه من إعدادات المنصة (landbotToken)');
    var base = 'https://api.landbot.io/v1/';
    var headers = { 'Content-Type': 'application/json', Authorization: 'Token ' + key };
    var req;
    if ((p.operation || 'send_text') === 'channels') {
      req = { url: base + 'channels/', method: 'GET', headers: headers, timeoutMs: 25000 };
    } else {
      if (!p.customerId) return fail('معرّف العميل مطلوب');
      req = { url: base + 'customers/' + encodeURIComponent(template(p.customerId, { params: p })) + '/send_text/',
        method: 'POST', headers: headers,
        body: JSON.stringify({ message: template(p.message || '{{input}}', { input: ctx.input, vars: ctx.vars || {}, params: p }) }),
        timeoutMs: 25000 };
    }
    var res = await httpCall(ctx, req);
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Landbot رفض الطلب: ' + ((out && (out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ sent: true, status: res.status, data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
