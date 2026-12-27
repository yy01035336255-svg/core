/* الأتمتة — عقدة ١٣: Gmail (إرسال)
   تبعت إيميل من حساب المستخدم عن طريق Gmail API. محتاجة توكن Google.
   مخرج: {ok, data, error} — data = {sent, messageId, threadId, to} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from './_util.js';

var node = {
  id: 'gmail',
  group: 'integration',
  name: 'Gmail (إرسال)',
  icon: '✉️',
  color: '#ea4335',
  description: 'يبعت إيميل من حساب Gmail بتاع المستخدم.',
  inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }],
  requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'googleToken' },
    { key: 'to', label: 'المستلم', type: 'text', required: true, default: '', placeholder: 'name@example.com' },
    { key: 'cc', label: 'نسخة (CC)', type: 'text', required: false, default: '' },
    { key: 'subject', label: 'الموضوع', type: 'text', required: true, default: '' },
    { key: 'body', label: 'النص', type: 'code', required: true, default: '{{input}}' },
    { key: 'html', label: 'النص HTML', type: 'boolean', required: false, default: false }
  ],

  subtitle: function (p) { return (p && p.subject) || 'إيميل'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'googleToken'] || secrets.googleToken || '';
    if (!token) return fail('توكن Google غير مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + (p.keyName || 'googleToken') + ')');

    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var to = template(p.to, scope).trim();
    if (!to || to.indexOf('@') === -1) return fail('المستلم مطلوب وبريد صحيح');
    var subject = template(p.subject, scope);
    var bodyText = template(p.body, scope);
    var from = (ctx.settings && ctx.settings.email) || '';

    var headers = [
      'To: ' + to,
      p.cc ? 'Cc: ' + template(p.cc, scope) : null,
      from ? 'From: ' + from : null,
      'Subject: =?UTF-8?B?' + b64(subject) + '?=',
      'MIME-Version: 1.0',
      'Content-Type: ' + (p.html ? 'text/html' : 'text/plain') + '; charset="UTF-8"',
      'Content-Transfer-Encoding: base64'
    ].filter(Boolean).join('\r\n');
    var mime = headers + '\r\n\r\n' + b64(bodyText);
    var raw = b64url(mime);

    var res = await httpCall(ctx, { url: 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ raw: raw }), timeoutMs: 30000 });
    if (res.error) return fail(scrub(res.error, secrets));

    var out = parseJson(res.text).value;
    if (!res.ok) {
      var msg = (out && out.error && out.error.message) || String(res.text || '').slice(0, 200);
      return fail(scrub('Gmail رفض الإرسال: ' + msg, secrets));
    }
    return ok({ sent: true, messageId: (out && out.id) || null, threadId: (out && out.threadId) || null, to: to, keyMasked: maskSecret(token) });
  }
};

function b64(s) {
  var str = String(s == null ? '' : s);
  if (typeof btoa === 'function') return btoa(unescape(encodeURIComponent(str)));
  return Buffer.from(str, 'utf8').toString('base64');
}

function b64url(s) {
  return b64(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export default node;
