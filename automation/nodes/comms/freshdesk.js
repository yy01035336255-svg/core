/* الأتمتة — Freshdesk (تذكرة)
   ينشئ تذكرة دعم في Freshdesk. مفتاح: freshdeskKey + النطاق.
   مخرج: {ok, data, error} — data = {ticketId, status} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'freshdesk', group: 'تواصل', name: 'Freshdesk', icon: '🎟️', color: '#25C16F',
  description: 'ينشئ تذكرة دعم في Freshdesk.', inputs: 1,
  outputs: [{ id: 'main', label: 'التذكرة' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'freshdeskKey' },
    { key: 'domain', label: 'النطاق', type: 'text', required: true, default: '', placeholder: 'mycompany' },
    { key: 'subject', label: 'الموضوع', type: 'text', required: true, default: '' },
    { key: 'description', label: 'الوصف', type: 'code', required: true, default: '{{input}}' },
    { key: 'email', label: 'إيميل صاحب الطلب', type: 'text', required: true, default: '' },
    { key: 'priority', label: 'الأولوية', type: 'select', required: false, default: '2',
      options: [{ value: '1', label: 'منخفضة' }, { value: '2', label: 'عادية' }, { value: '3', label: 'عالية' }, { value: '4', label: 'عاجلة' }] }
  ],
  subtitle: function (p) { return (p && p.domain) ? p.domain + '.freshdesk.com' : 'Freshdesk'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'freshdeskKey'] || secrets.freshdeskKey || '';
    if (!key) return fail('مفتاح Freshdesk غير مضبوط — ضيفه من إعدادات المنصة (freshdeskKey)');
    if (!p.domain || !p.email) return fail('النطاق وإيميل صاحب الطلب مطلوبين');
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var body = {
      subject: template(p.subject, scope),
      description: template(p.description, scope),
      email: template(p.email, scope),
      priority: Number(p.priority) || 2,
      status: 2
    };
    var auth = 'Basic ' + b64(key + ':X');
    var res = await httpCall(ctx, { url: 'https://' + p.domain + '.freshdesk.com/api/v2/tickets', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: auth },
      body: JSON.stringify(body), timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Freshdesk رفض الطلب: ' + (((out && (out.message || out.description)) || ('HTTP ' + res.status))), secrets));
    return ok({ ticketId: (out && out.id) || null, status: (out && out.status) || null, keyMasked: maskSecret(key) });
  }
};

function b64(s) {
  if (typeof btoa === 'function') return btoa(unescape(encodeURIComponent(String(s))));
  return Buffer.from(String(s), 'utf8').toString('base64');
}
export default node;
