/* الأتمتة — Zendesk (تذكرة)
   ينشئ تذكرة دعم. مفتاح: zendeskToken + إيميل + النطاق.
   مخرج: {ok, data, error} — data = {ticketId, url, status} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'zendesk', group: 'تواصل', name: 'Zendesk', icon: '🎫', color: '#03363D',
  description: 'ينشئ تذكرة دعم في Zendesk.', inputs: 1,
  outputs: [{ id: 'main', label: 'التذكرة' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'zendeskToken' },
    { key: 'subdomain', label: 'النطاق', type: 'text', required: true, default: '', placeholder: 'mycompany' },
    { key: 'email', label: 'إيميل الحساب', type: 'text', required: true, default: '' },
    { key: 'subject', label: 'الموضوع', type: 'text', required: true, default: '' },
    { key: 'description', label: 'الوصف', type: 'code', required: true, default: '{{input}}' },
    { key: 'requesterEmail', label: 'إيميل صاحب الطلب', type: 'text', required: false, default: '' }
  ],
  subtitle: function (p) { return (p && p.subdomain) ? p.subdomain + '.zendesk.com' : 'Zendesk'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'zendeskToken'] || secrets.zendeskToken || '';
    if (!token) return fail('توكن Zendesk غير مضبوط — ضيفه من إعدادات المنصة (zendeskToken)');
    if (!p.subdomain || !p.email) return fail('النطاق وإيميل الحساب مطلوبين');
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var ticket = { subject: template(p.subject, scope), description: template(p.description, scope) };
    if (p.requesterEmail) ticket.requester = { email: template(p.requesterEmail, scope) };

    var auth = 'Basic ' + b64(p.email + '/token:' + token);
    var res = await httpCall(ctx, { url: 'https://' + p.subdomain + '.zendesk.com/api/v2/tickets.json', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: auth },
      body: JSON.stringify({ ticket: ticket }), timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Zendesk رفض الطلب: ' + (((out && out.error && (out.error.message || out.error.title)) || ('HTTP ' + res.status))), secrets));
    var t = (out && out.ticket) || {};
    return ok({ ticketId: t.id || null, status: t.status || null, url: t.url || null, keyMasked: maskSecret(token) });
  }
};

function b64(s) {
  if (typeof btoa === 'function') return btoa(unescape(encodeURIComponent(String(s))));
  return Buffer.from(String(s), 'utf8').toString('base64');
}
export default node;
