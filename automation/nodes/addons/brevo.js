/* الأتمتة — Brevo (Sendinblue) إرسال إيميل
   POST https://api.brevo.com/v3/smtp/email — هيدر api-key */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'brevo', group: 'تواصل', name: 'Brevo — إرسال إيميل', icon: '■', color: '#0b996e',
  description: 'بيبعت إيميل عبر Brevo بـAPI key.',
  inputs: 1, outputs: [{ id: 'main', label: 'النتيجة' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'brevoKey', help: 'المفتاح بيبدأ بـxkeysib-...' },
    { key: 'from', label: 'من (إيميل)', type: 'text', required: true, default: 'you@example.com' },
    { key: 'fromName', label: 'اسم المرسل', type: 'text', required: false, default: '' },
    { key: 'to', label: 'إلى', type: 'text', required: true, default: '{{input.email}}' },
    { key: 'subject', label: 'الموضوع', type: 'text', required: true, default: 'رسالة' },
    { key: 'html', label: 'HTML', type: 'code', required: false, default: '<p>{{input.text}}</p>' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.to ? 'Brevo → ' + p.to : 'Brevo'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'brevoKey');
    if (!key) return fail('مفتاح Brevo غير مضبوط — ضيفه من إعدادات المنصة (brevoKey)');
    var sender = { email: tpl(ctx, p.from) };
    if (p.fromName) sender.name = tpl(ctx, p.fromName);
    var body = { sender: sender, to: [{ email: tpl(ctx, p.to) }], subject: tpl(ctx, p.subject), htmlContent: tpl(ctx, p.html || '') };
    var res = await call(ctx, {
      url: 'https://api.brevo.com/v3/smtp/email', method: 'POST',
      headers: { 'api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body), timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Brevo', res));
    return ok({ messageId: (res.json && res.json.messageId) || null, to: body.to[0].email });
  }
};
