/* الأتمتة — Porkbun
   POST 'https://api.porkbun.com/api/json/v3/dns/create/' + encodeURIComponent(t(p.domain))
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'porkbun', group: 'سيرفرات', name: 'Porkbun', icon: '●', color: '#FFB6C1',
  description: 'ينشئ سجل DNS في Porkbun.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'porkbunKey' }",
    "{ key: 'secretName', label: 'اسم المفتاح السري', type: 'text', required: false, default: 'porkbunSecret' }",
    "{ key: 'domain', label: 'الدومين', type: 'text', required: true, default: '' }",
    "{ key: 'type', label: 'النوع', type: 'text', required: true, default: 'A' }",
    "{ key: 'name', label: 'الاسم', type: 'text', required: false, default: '' }",
    "{ key: 'content', label: 'القيمة', type: 'text', required: true, default: '' }"
  ],
  subtitle: function (p) { return 'Porkbun'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'porkbunKey'] || secrets.porkbunKey || '';
    if (!key) return fail('مفتاح Porkbun غير مضبوط — ضيفه من إعدادات المنصة (porkbunKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var sec = secrets[p.secretName || 'porkbunSecret'] || '';
    if (!sec) return fail('المفتاح السري لـ Porkbun غير مضبوط (porkbunSecret)');
    var body = { apikey: key, secretapikey: sec, type: t(p.type || 'A'), name: t(p.name || ''), content: t(p.content), ttl: '600' };
    var res = await httpCall(ctx, { url: 'https://api.porkbun.com/api/json/v3/dns/create/' + encodeURIComponent(t(p.domain)), method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Porkbun رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
