/* الأتمتة — 360dialog (واتساب)
   يبعت رسالة واتساب عبر 360dialog (WhatsApp Business API). مفتاح: d360Key.
   مخرج: {ok, data, error} — data = {sent, messageId} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'waba360', group: 'تواصل', name: '360dialog (واتساب)', icon: '💚', color: '#00A884',
  description: 'يبعت رسالة واتساب عبر 360dialog.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'd360Key' },
    { key: 'phone', label: 'رقم المستلم', type: 'text', required: true, default: '', placeholder: '201234567890' },
    { key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' },
    { key: 'previewUrl', label: 'معاينة الروابط', type: 'boolean', required: false, default: false }
  ],
  subtitle: function (p) { return (p && p.phone) ? 'إلى ' + p.phone : '360dialog'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'd360Key'] || secrets.d360Key || '';
    if (!key) return fail('مفتاح 360dialog غير مضبوط — ضيفه من إعدادات المنصة (d360Key)');
    if (!p.phone) return fail('رقم المستلم مطلوب');
    var body = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: template(p.phone, { params: p }),
      type: 'text',
      text: { preview_url: p.previewUrl === true, body: template(p.text, { input: ctx.input, vars: ctx.vars || {}, params: p }) }
    };
    var res = await httpCall(ctx, { url: 'https://waba-v2.360dialog.io/messages', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'D360-API-KEY': key },
      body: JSON.stringify(body), timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('360dialog رفض الرسالة: ' + (((out && out.error && (out.error.message || out.error.title)) || ('HTTP ' + res.status))), secrets));
    var m = out && out.messages && out.messages[0];
    return ok({ sent: true, messageId: (m && m.id) || null, keyMasked: maskSecret(key) });
  }
};
export default node;
