/* الأتمتة — SonarQube
   GET t(p.url).replace(/\/$/, '') + '/api/issues/search?componentKeys=' + encodeURIComponent(t(p.projectKey)) + '&ps=25'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'sonarqube', group: 'برمجة', name: 'SonarQube', icon: '⬡', color: '#4E9BCD',
  description: 'يسرد مشاكل مشروع في SonarQube.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'sonarKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://sonarcloud.io' }",
    "{ key: 'projectKey', label: 'مفتاح المشروع', type: 'text', required: true, default: '' }"
  ],
  subtitle: function (p) { return 'SonarQube'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'sonarKey'] || secrets.sonarKey || '';
    if (!key) return fail('مفتاح SonarQube غير مضبوط — ضيفه من إعدادات المنصة (sonarKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/api/issues/search?componentKeys=' + encodeURIComponent(t(p.projectKey)) + '&ps=25', method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('SonarQube رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { issues: (out && out.issues) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
