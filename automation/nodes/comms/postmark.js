/* الأتمتة — Postmark (إيميل)
   يبعت إيميل عبر Postmark. مفتاح: postmarkToken.
   مخرج: {ok, data, error} — data = {sent, messageId} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'postmark', group: 'تواصل', name: 'Postmark', icon: '📮', color: '#111111',
  description: 'يبعت إيميل عبر Postmark.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'postmarkToken' },
    { key: 'from', label: 'المرسل', type: 'text', required: true, default: '' },
    { key: 'to', label: 'المستلم', type: 'text', required: true, default: '' },
    { key: 'subject', label: 'الموضوع', type: 'text', required: true, default: '' },
    { key: 'body', label: 'النص', type: 'code', required: true, default: '{{input}}' },
    { key: 'html', label: 'نص HTML', type: 'boolean', required: false, default: false },
    { key: 'stream', label: 'الستريم', type: 'text', required: false, default: 'outbound' }
  ],
  subtitle: function (p) { return (p && p.subject) || 'Postmark'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'postmarkToken'] || secrets.postmarkToken || '';
    if (!key) return fail('مفتاح Postmark غير مضبوط — ضيفه من إعدادات المنصة (postmarkToken)');
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    if (!p.from || !p.to) return fail('المرسل والمستلم مطلوبين');
    var body = {
      From: template(p.from, scope),
      To: template(p.to, scope),
      Subject: template(p.subject, scope),
      MessageStream: p.stream || 'outbound'
    };
    if (p.html) body.HtmlBody = template(p.body, scope); else body.TextBody = template(p.body, scope);
    var res = await httpCall(ctx, { url: 'https://api.postmarkapp.com/email', method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Postmark-Server-Token': key },
      body: JSON.stringify(body), timeoutMs: 30000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Postmark رفض الإرسال: ' + ((out && out.Message) || ('HTTP ' + res.status)), secrets));
    return ok({ sent: true, messageId: (out && out.MessageID) || null, keyMasked: maskSecret(key) });
  }
};
export default node;
