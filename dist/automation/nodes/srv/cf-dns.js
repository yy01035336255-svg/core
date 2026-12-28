/* الأتمتة — Cloudflare DNS
   POST 'https://api.cloudflare.com/client/v4/zones/' + encodeURIComponent(t(p.zoneId)) + '/dns_records'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'cf-dns', group: 'سيرفرات', name: 'Cloudflare DNS', icon: '⬡', color: '#F38020',
  description: 'ينشئ سجل DNS في Cloudflare.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'cfDnsKey' }",
    "{ key: 'zoneId', label: 'معرّف المنطقة', type: 'text', required: true, default: '' }",
    "{ key: 'type', label: 'النوع', type: 'text', required: true, default: 'A' }",
    "{ key: 'name', label: 'الاسم', type: 'text', required: true, default: '' }",
    "{ key: 'content', label: 'القيمة', type: 'text', required: true, default: '' }",
    "{ key: 'ttl', label: 'TTL', type: 'number', required: false, default: 1 }"
  ],
  subtitle: function (p) { return 'Cloudflare DNS'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'cfDnsKey'] || secrets.cfDnsKey || '';
    if (!key) return fail('مفتاح Cloudflare DNS غير مضبوط — ضيفه من إعدادات المنصة (cfDnsKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    if (!p.zoneId) return fail('معرّف المنطقة مطلوب');
    var body = { type: t(p.type || 'A'), name: t(p.name), content: t(p.content), ttl: Number(p.ttl || 1), proxied: false };
    var res = await httpCall(ctx, { url: 'https://api.cloudflare.com/client/v4/zones/' + encodeURIComponent(t(p.zoneId)) + '/dns_records', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Cloudflare DNS رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { record: (out && out.result) || null, success: (out && out.success) || false }, keyMasked: maskSecret(key) });
  }
};
export default node;
