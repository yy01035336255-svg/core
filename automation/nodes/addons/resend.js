/* الأتمتة — Resend (إرسال إيميل)
   POST https://api.resend.com/emails — Bearer */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'resend', group: 'تواصل', name: 'Resend — إرسال إيميل', icon: '■', color: '#0f172a',
  description: 'بيبعت إيميل عبر Resend بـAPI key.',
  inputs: 1, outputs: [{ id: 'main', label: 'النتيجة' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'resendKey', help: 'المفتاح بيبدأ بـre_...' },
    { key: 'from', label: 'من', type: 'text', required: true, default: 'onboarding@resend.dev' },
    { key: 'to', label: 'إلى', type: 'text', required: true, default: '{{input.email}}' },
    { key: 'subject', label: 'الموضوع', type: 'text', required: true, default: 'رسالة' },
    { key: 'html', label: 'HTML', type: 'code', required: false, default: '<p>{{input.text}}</p>' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.to ? 'Resend → ' + p.to : 'Resend'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'resendKey');
    if (!key) return fail('مفتاح Resend غير مضبوط — ضيفه من إعدادات المنصة (resendKey)');
    var body = { from: tpl(ctx, p.from), to: [tpl(ctx, p.to)], subject: tpl(ctx, p.subject) };
    if (p.html) body.html = tpl(ctx, p.html);
    var res = await call(ctx, {
      url: 'https://api.resend.com/emails', method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Resend', res));
    return ok({ id: (res.json && res.json.id) || null, to: body.to });
  }
};
