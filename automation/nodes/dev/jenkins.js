/* الأتمتة — Jenkins
   GET t(p.url).replace(/\/$/, '') + '/' + String(t(p.path || 'api/json')).replace(/^\//, '')
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'jenkins', group: 'برمجة', name: 'Jenkins', icon: '▥', color: '#D33833',
  description: 'يجيب معلومات Jenkins.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'jenkinsKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://jenkins.example.com' }",
    "{ key: 'path', label: 'المسار', type: 'text', required: false, default: 'api/json' }"
  ],
  subtitle: function (p) { return 'Jenkins'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'jenkinsKey'] || secrets.jenkinsKey || '';
    if (!key) return fail('مفتاح Jenkins غير مضبوط — ضيفه من إعدادات المنصة (jenkinsKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/' + String(t(p.path || 'api/json')).replace(/^\//, ''), method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Jenkins رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
