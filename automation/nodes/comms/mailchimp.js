/* الأتمتة — Mailchimp (حملة/مشترك)
   يضيف مشترك أو يبعت حملة. مفتاح: mailchimpKey + بادئة الخادم (us1...).
   مخرج: {ok, data, error} — data = {operation, id} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'mailchimp', group: 'تواصل', name: 'Mailchimp', icon: '🐵', color: '#FFE01B',
  description: 'يضيف مشترك أو يبعت حملة في Mailchimp.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'mailchimpKey' },
    { key: 'server', label: 'بادئة الخادم', type: 'text', required: true, default: 'us1', placeholder: 'us1' },
    { key: 'operation', label: 'العملية', type: 'select', required: true, default: 'subscribe',
      options: [{ value: 'subscribe', label: 'إضافة مشترك' }, { value: 'send', label: 'إرسال حملة' }] },
    { key: 'listId', label: 'معرّف القائمة', type: 'text', required: true, default: '' },
    { key: 'email', label: 'إيميل المشترك', type: 'text', required: true, default: '', showIf: { field: 'operation', equals: 'subscribe' } },
    { key: 'campaignId', label: 'معرّف الحملة', type: 'text', required: true, default: '', showIf: { field: 'operation', equals: 'send' } }
  ],
  subtitle: function (p) { return (p && p.operation === 'send') ? 'إرسال حملة' : 'إضافة مشترك'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'mailchimpKey'] || secrets.mailchimpKey || '';
    if (!key) return fail('مفتاح Mailchimp غير مضبوط — ضيفه من إعدادات المنصة (mailchimpKey)');
    var base = 'https://' + String(p.server || 'us1').replace(/[^a-z0-9]/gi, '') + '.api.mailchimp.com/3.0';
    var headers = { 'Content-Type': 'application/json', Authorization: 'Basic ' + b64('anystring:' + key) };
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var url, body;

    if (p.operation === 'send') {
      if (!p.campaignId) return fail('معرّف الحملة مطلوب');
      url = base + '/campaigns/' + encodeURIComponent(p.campaignId) + '/actions/send';
      body = null;
    } else {
      if (!p.listId || !p.email) return fail('معرّف القائمة والإيميل مطلوبين');
      url = base + '/lists/' + encodeURIComponent(p.listId) + '/members';
      body = JSON.stringify({ email_address: template(p.email, scope), status: 'subscribed' });
    }
    var res = await httpCall(ctx, { url: url, method: 'POST', headers: headers, body: body, timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Mailchimp رفض الطلب: ' + (((out && (out.detail || out.title)) || ('HTTP ' + res.status))), secrets));
    return ok({ operation: p.operation || 'subscribe', id: (out && (out.id || out.web_id)) || null, keyMasked: maskSecret(key) });
  }
};

function b64(s) {
  if (typeof btoa === 'function') return btoa(unescape(encodeURIComponent(String(s))));
  return Buffer.from(String(s), 'utf8').toString('base64');
}
export default node;
