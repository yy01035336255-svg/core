/* الأتمتة — Vonage (SMS)
   يبعت SMS عبر Vonage (Nexmo). مفاتيح: vonageKey + vonageSecret.
   مخرج: {ok, data, error} — data = {sent, messageId, status} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'vonage', group: 'تواصل', name: 'Vonage (SMS)', icon: '📱', color: '#8B5CF6',
  description: 'يبعت رسالة SMS عبر Vonage.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'vonageKey' },
    { key: 'secretName', label: 'اسم سر المفتاح', type: 'text', required: false, default: 'vonageSecret' },
    { key: 'from', label: 'المرسل', type: 'text', required: true, default: '', placeholder: 'MyApp' },
    { key: 'to', label: 'الرقم', type: 'text', required: true, default: '', placeholder: '201234567890' },
    { key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.to) ? 'إلى ' + p.to : 'Vonage'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'vonageKey'] || secrets.vonageKey || '';
    var secret = secrets[p.secretName || 'vonageSecret'] || secrets.vonageSecret || '';
    if (!key || !secret) return fail('مفتاح Vonage وسره مطلوبين — ضيفهم من إعدادات المنصة (vonageKey / vonageSecret)');
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var body = new URLSearchParams({
      api_key: key, api_secret: secret,
      from: template(p.from, scope), to: template(p.to, scope), text: template(p.text, scope)
    }).toString();
    var res = await httpCall(ctx, { url: 'https://rest.nexmo.com/sms/json', method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body, timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    var msg = out && out.messages && out.messages[0];
    if (!res.ok || (msg && msg.status && String(msg.status) !== '0')) {
      return fail(scrub('Vonage رفض الرسالة: ' + ((msg && msg['error-text']) || ('HTTP ' + res.status)), secrets));
    }
    return ok({ sent: true, messageId: (msg && msg['message-id']) || null, status: (msg && msg.status) || null, keyMasked: maskSecret(key) });
  }
};
export default node;
