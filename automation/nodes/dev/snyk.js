/* الأتمتة — Snyk
   GET 'https://api.snyk.io/rest/orgs/' + encodeURIComponent(t(p.org)) + '/projects?version=2024-01-23&limit=25'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'snyk', group: 'برمجة', name: 'Snyk', icon: '◒', color: '#4C4A73',
  description: 'يسرد مشاريع منظمة في Snyk.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'snykKey' }",
    "{ key: 'org', label: 'معرّف المنظمة', type: 'text', required: true, default: '' }"
  ],
  subtitle: function (p) { return 'Snyk'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'snykKey'] || secrets.snykKey || '';
    if (!key) return fail('مفتاح Snyk غير مضبوط — ضيفه من إعدادات المنصة (snykKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://api.snyk.io/rest/orgs/' + encodeURIComponent(t(p.org)) + '/projects?version=2024-01-23&limit=25', method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Snyk رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { projects: (out && out.data) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
