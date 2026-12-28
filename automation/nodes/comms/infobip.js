/* الأتمتة — Infobip (SMS)
   يبعت SMS عبر Infobip. مفتاح: infobipKey + عنوان الـ base URL.
   مخرج: {ok, data, error} — data = {sent, messageId, status} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'infobip', group: 'تواصل', name: 'Infobip (SMS)', icon: '📡', color: '#FF6B00',
  description: 'يبعت SMS عبر Infobip.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'infobipKey' },
    { key: 'baseUrl', label: 'عنوان الـ API', type: 'text', required: true, default: '', placeholder: 'xxxxx.api.infobip.com' },
    { key: 'sender', label: 'المرسل', type: 'text', required: true, default: '' },
    { key: 'to', label: 'الرقم', type: 'text', required: true, default: '' },
    { key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.baseUrl) || 'Infobip'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'infobipKey'] || secrets.infobipKey || '';
    if (!key) return fail('مفتاح Infobip غير مضبوط — ضيفه من إعدادات المنصة (infobipKey)');
    if (!p.baseUrl) return fail('عنوان الـ API مطلوب (xxxxx.api.infobip.com)');
    var base = String(p.baseUrl).replace(/^https?:\/\//, '').replace(/\/+$/, '');
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var body = {
      messages: [{
        from: template(p.sender, scope),
        destinations: [{ to: template(p.to, scope) }],
        text: template(p.text, scope)
      }]
    };
    var res = await httpCall(ctx, { url: 'https://' + base + '/sms/2/text/advanced', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'App ' + key },
      body: JSON.stringify(body), timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Infobip رفض الرسالة: ' + (((out && out.requestError && out.requestError.serviceException && out.requestError.serviceException.text) || ('HTTP ' + res.status))), secrets));
    var m = out && out.messages && out.messages[0];
    return ok({ sent: true, messageId: (m && m.messageId) || null, status: (m && m.status && m.status.name) || null, keyMasked: maskSecret(key) });
  }
};
export default node;
