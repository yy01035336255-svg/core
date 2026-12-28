/* الأتمتة — Outlook (إيميل) عبر Microsoft Graph
   يبعت إيميل من حساب Microsoft. مفتاح: msToken.
   مخرج: {ok, data, error} — data = {sent, to} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'outlook', group: 'تواصل', name: 'Outlook (إرسال)', icon: '📧', color: '#0078D4',
  description: 'يبعت إيميل من حساب Outlook / Microsoft 365.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'msToken' },
    { key: 'to', label: 'المستلم', type: 'text', required: true, default: '', placeholder: 'name@example.com' },
    { key: 'cc', label: 'نسخة (CC)', type: 'text', required: false, default: '' },
    { key: 'subject', label: 'الموضوع', type: 'text', required: true, default: '' },
    { key: 'body', label: 'النص', type: 'code', required: true, default: '{{input}}' },
    { key: 'html', label: 'نص HTML', type: 'boolean', required: false, default: false }
  ],
  subtitle: function (p) { return (p && p.subject) || 'إيميل Outlook'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'msToken'] || secrets.msToken || '';
    if (!token) return fail('توكن Microsoft غير مضبوط — ضيفه من إعدادات المنصة (msToken)');
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var to = template(p.to, scope).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    if (!to.length) return fail('المستلم مطلوب');
    var body = {
      message: {
        subject: template(p.subject, scope),
        body: { contentType: p.html ? 'HTML' : 'Text', content: template(p.body, scope) },
        toRecipients: to.map(function (e) { return { emailAddress: { address: e } }; })
      },
      saveToSentItems: true
    };
    var cc = String(p.cc || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    if (cc.length) body.message.ccRecipients = cc.map(function (e) { return { emailAddress: { address: e } }; });

    var res = await httpCall(ctx, { url: 'https://graph.microsoft.com/v1.0/me/sendMail', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(body), timeoutMs: 30000 });
    if (res.error) return fail(scrub(res.error, secrets));
    if (!res.ok) {
      var out = parseJson(res.text).value;
      return fail(scrub('Outlook رفض الإرسال: ' + (((out && out.error && out.error.message) || ('HTTP ' + res.status))), secrets));
    }
    return ok({ sent: true, to: to.join(', '), keyMasked: maskSecret(token) });
  }
};
export default node;
