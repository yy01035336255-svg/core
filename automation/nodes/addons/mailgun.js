/* الأتمتة — Mailgun (إرسال إيميل)
   POST https://api.mailgun.net/v3/{domain}/messages — Basic auth: api:{key} */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'mailgun', group: 'تواصل', name: 'Mailgun — إرسال إيميل', icon: '■', color: '#c0392b',
  description: 'بيبعت إيميل عبر Mailgun (نص أو HTML) بالدومين والمفتاح بتوعك.',
  inputs: 1, outputs: [{ id: 'main', label: 'النتيجة' }], requiresKey: true,
  fields: [
    { key: 'domain', label: 'الدومين في Mailgun', type: 'text', required: true, default: 'mg.example.com' },
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'mailgunKey', help: 'المفتاح بيبدأ بـkey-...' },
    { key: 'from', label: 'من', type: 'text', required: true, default: 'you@example.com' },
    { key: 'to', label: 'إلى', type: 'text', required: true, default: '{{input.email}}' },
    { key: 'subject', label: 'الموضوع', type: 'text', required: true, default: 'رسالة' },
    { key: 'text', label: 'النص', type: 'code', required: false, default: '{{input.text}}' },
    { key: 'html', label: 'HTML (اختياري)', type: 'code', required: false, default: '' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.domain ? 'Mailgun · ' + p.domain : 'Mailgun'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'mailgunKey');
    if (!key) return fail('مفتاح Mailgun غير مضبوط — ضيفه من إعدادات المنصة (mailgunKey)');
    var domain = tpl(ctx, p.domain);
    if (!domain) return fail('دومين Mailgun مطلوب');
    var form = new URLSearchParams();
    form.set('from', tpl(ctx, p.from));
    form.set('to', tpl(ctx, p.to));
    form.set('subject', tpl(ctx, p.subject));
    if (p.text) form.set('text', tpl(ctx, p.text));
    if (p.html) form.set('html', tpl(ctx, p.html));
    var res = await call(ctx, {
      url: 'https://api.mailgun.net/v3/' + encodeURIComponent(domain) + '/messages',
      method: 'POST',
      headers: { Authorization: 'Basic ' + btoa('api:' + key), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(), timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Mailgun', res));
    return ok({ id: (res.json && res.json.id) || null, message: (res.json && res.json.message) || 'اتبعت' });
  }
};
