/* الأتمتة — Semgrep
   POST 'https://semgrep.dev/api/v1/deployments/' + encodeURIComponent(t(p.deployment)) + '/findings/search'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'semgrep', group: 'برمجة', name: 'Semgrep', icon: '□', color: '#3FDDC9',
  description: 'يبحث عن نتائج في Semgrep.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'semgrepKey' }",
    "{ key: 'deployment', label: 'معرّف النشر', type: 'text', required: true, default: '' }"
  ],
  subtitle: function (p) { return 'Semgrep'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'semgrepKey'] || secrets.semgrepKey || '';
    if (!key) return fail('مفتاح Semgrep غير مضبوط — ضيفه من إعدادات المنصة (semgrepKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { page: 0, page_size: 20 };
    var res = await httpCall(ctx, { url: 'https://semgrep.dev/api/v1/deployments/' + encodeURIComponent(t(p.deployment)) + '/findings/search', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Semgrep رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { findings: (out && out.findings) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
