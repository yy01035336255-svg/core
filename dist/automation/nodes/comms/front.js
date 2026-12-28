/* الأتمتة — Front (رسالة)
   يبعت رسالة في قناة Front. مفتاح: frontToken.
   مخرج: {ok, data, error} — data = {sent, id} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'front', group: 'تواصل', name: 'Front', icon: '📥', color: '#001B38',
  description: 'يبعت رسالة في قناة Front.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'frontToken' },
    { key: 'channelId', label: 'معرّف القناة', type: 'text', required: true, default: '', placeholder: 'cha_xxxx' },
    { key: 'to', label: 'المستلم', type: 'text', required: false, default: '', help: 'اختياري — إيميل أو معرّف.' },
    { key: 'subject', label: 'الموضوع', type: 'text', required: false, default: '' },
    { key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.channelId) ? p.channelId : 'Front'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'frontToken'] || secrets.frontToken || '';
    if (!token) return fail('توكن Front غير مضبوط — ضيفه من إعدادات المنصة (frontToken)');
    if (!p.channelId) return fail('معرّف القناة مطلوب');
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var body = {
      body: template(p.text, scope),
      to: p.to ? [template(p.to, scope)] : undefined,
      subject: p.subject ? template(p.subject, scope) : undefined
    };
    var res = await httpCall(ctx, { url: 'https://api2.frontapp.com/channels/' + encodeURIComponent(p.channelId) + '/messages', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(body), timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Front رفض الرسالة: ' + (((out && (out.message || out._error && out._error.message)) || ('HTTP ' + res.status))), secrets));
    return ok({ sent: true, id: (out && out.id) || null, keyMasked: maskSecret(token) });
  }
};
export default node;
