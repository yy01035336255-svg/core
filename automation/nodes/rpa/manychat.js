/* الأتمتة — ManyChat (رسالة)
   يبعت محتوى لمشترك ManyChat. مفتاح: manychatKey.
   مخرج: {ok, data, error} — data = {sent, status} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'manychat', group: 'أتمتة', name: 'ManyChat', icon: '💬', color: '#0084FF',
  description: 'يبعت رسالة لمشترك على ManyChat.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'manychatKey' },
    { key: 'subscriberId', label: 'معرّف المشترك', type: 'text', required: true, default: '' },
    { key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.subscriberId) ? 'مشترك ' + p.subscriberId : 'ManyChat'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'manychatKey'] || secrets.manychatKey || '';
    if (!key) return fail('مفتاح ManyChat غير مضبوط — ضيفه من إعدادات المنصة (manychatKey)');
    if (!p.subscriberId) return fail('معرّف المشترك مطلوب');
    var body = {
      subscriber_id: template(p.subscriberId, { params: p }),
      data: { version: 'v2', content: { type: 'whatsapp', messages: [{ type: 'text', text: template(p.text, { input: ctx.input, vars: ctx.vars || {}, params: p }) }] } }
    };
    var res = await httpCall(ctx, { url: 'https://api.manychat.com/fb/sending/sendContent', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(body), timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok || (out && out.status === 'error')) return fail(scrub('ManyChat رفض الطلب: ' + (((out && out.message) || ('HTTP ' + res.status))), secrets));
    return ok({ sent: true, status: (out && out.status) || 'success', keyMasked: maskSecret(key) });
  }
};
export default node;
