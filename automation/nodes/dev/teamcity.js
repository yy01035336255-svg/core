/* الأتمتة — TeamCity
   GET t(p.url).replace(/\/$/, '') + '/app/rest/projects'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'teamcity', group: 'برمجة', name: 'TeamCity', icon: '⌗', color: '#0A7DE0',
  description: 'يسرد مشاريع TeamCity.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'teamcityKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://teamcity.example.com' }"
  ],
  subtitle: function (p) { return 'TeamCity'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'teamcityKey'] || secrets.teamcityKey || '';
    if (!key) return fail('مفتاح TeamCity غير مضبوط — ضيفه من إعدادات المنصة (teamcityKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/app/rest/projects', method: 'GET',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('TeamCity رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
