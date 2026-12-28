/* الأتمتة — SendGrid (إيميل)
   يبعت إيميل عبر SendGrid API. مفتاح: sendgridKey.
   مخرج: {ok, data, error} — data = {sent, status} */
import { ok, fail, template, httpCall, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'sendgrid', group: 'تواصل', name: 'SendGrid', icon: '📨', color: '#1A82E2',
  description: 'يبعت إيميل عبر SendGrid.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'sendgridKey' },
    { key: 'from', label: 'المرسل', type: 'text', required: true, default: '', placeholder: 'you@example.com' },
    { key: 'fromName', label: 'اسم المرسل', type: 'text', required: false, default: '' },
    { key: 'to', label: 'المستلم', type: 'text', required: true, default: '' },
    { key: 'subject', label: 'الموضوع', type: 'text', required: true, default: '' },
    { key: 'body', label: 'النص', type: 'code', required: true, default: '{{input}}' },
    { key: 'html', label: 'نص HTML', type: 'boolean', required: false, default: false }
  ],
  subtitle: function (p) { return (p && p.subject) || 'SendGrid'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'sendgridKey'] || secrets.sendgridKey || '';
    if (!key) return fail('مفتاح SendGrid غير مضبوط — ضيفه من إعدادات المنصة (sendgridKey)');
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    if (!p.from || !p.to) return fail('المرسل والمستلم مطلوبين');
    var content = template(p.body, scope);
    var body = {
      personalizations: [{ to: [{ email: template(p.to, scope) }] }],
      from: { email: template(p.from, scope), name: p.fromName ? template(p.fromName, scope) : undefined },
      subject: template(p.subject, scope),
      content: [{ type: p.html ? 'text/html' : 'text/plain', value: content }]
    };
    var res = await httpCall(ctx, { url: 'https://api.sendgrid.com/v3/mail/send', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(body), timeoutMs: 30000 });
    if (res.error) return fail(scrub(res.error, secrets));
    if (!res.ok) {
      var msg = res.text;
      try { var j = JSON.parse(res.text); msg = (j.errors && j.errors[0] && j.errors[0].message) || msg; } catch (e) {}
      return fail(scrub('SendGrid رفض الإرسال: ' + String(msg || res.status).slice(0, 180), secrets));
    }
    return ok({ sent: true, status: res.status, keyMasked: maskSecret(key) });
  }
};
export default node;
