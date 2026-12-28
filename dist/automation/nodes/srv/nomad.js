/* الأتمتة — HashiCorp Nomad
   GET t(p.url).replace(/\/$/, '') + '/v1/jobs'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'nomad', group: 'سيرفرات', name: 'HashiCorp Nomad', icon: '▣', color: '#0891B2',
  description: 'يسرد الوظائف في Nomad.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'nomadKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://nomad.example.com' }"
  ],
  subtitle: function (p) { return 'HashiCorp Nomad'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'nomadKey'] || secrets.nomadKey || '';
    if (!key) return fail('مفتاح HashiCorp Nomad غير مضبوط — ضيفه من إعدادات المنصة (nomadKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/v1/jobs', method: 'GET',
      headers: { 'Content-Type': 'application/json', 'X-Nomad-Token': key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('HashiCorp Nomad رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { jobs: out }, keyMasked: maskSecret(key) });
  }
};
export default node;
