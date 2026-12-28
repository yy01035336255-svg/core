/* الأتمتة — GitGuardian
   GET 'https://api.gitguardian.com/v1/incidents/secrets?per_page=20'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'gitguardian', group: 'برمجة', name: 'GitGuardian', icon: '◆', color: '#0F172A',
  description: 'يسرد حوادث الأسرار.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'gitguardianKey' }"
  ],
  subtitle: function (p) { return 'GitGuardian'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'gitguardianKey'] || secrets.gitguardianKey || '';
    if (!key) return fail('مفتاح GitGuardian غير مضبوط — ضيفه من إعدادات المنصة (gitguardianKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://api.gitguardian.com/v1/incidents/secrets?per_page=20', method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Token ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('GitGuardian رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { incidents: out }, keyMasked: maskSecret(key) });
  }
};
export default node;
