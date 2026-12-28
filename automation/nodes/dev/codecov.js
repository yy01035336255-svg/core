/* الأتمتة — Codecov
   GET 'https://api.codecov.io/api/v2/repos/' + encodeURIComponent(t(p.owner)) + '/' + encodeURIComponent(t(p.repo)) + '/'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'codecov', group: 'برمجة', name: 'Codecov', icon: '◆', color: '#F01F7A',
  description: 'إحصاءات تغطية مشروع في Codecov.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'codecovKey' }",
    "{ key: 'owner', label: 'المالك', type: 'text', required: true, default: '' }",
    "{ key: 'repo', label: 'المستودع', type: 'text', required: true, default: '' }"
  ],
  subtitle: function (p) { return 'Codecov'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'codecovKey'] || secrets.codecovKey || '';
    if (!key) return fail('مفتاح Codecov غير مضبوط — ضيفه من إعدادات المنصة (codecovKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://api.codecov.io/api/v2/repos/' + encodeURIComponent(t(p.owner)) + '/' + encodeURIComponent(t(p.repo)) + '/', method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Codecov رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
