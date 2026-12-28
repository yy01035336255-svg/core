/* الأتمتة — JFrog Artifactory
   GET t(p.url).replace(/\/$/, '') + '/artifactory/api/repositories'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'artifactory', group: 'برمجة', name: 'JFrog Artifactory', icon: '⌗', color: '#92400E',
  description: 'يسرد مستودعات Artifactory.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'artifactoryKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://xxx.jfrog.io' }"
  ],
  subtitle: function (p) { return 'JFrog Artifactory'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'artifactoryKey'] || secrets.artifactoryKey || '';
    if (!key) return fail('مفتاح JFrog Artifactory غير مضبوط — ضيفه من إعدادات المنصة (artifactoryKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/artifactory/api/repositories', method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('JFrog Artifactory رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { repositories: out }, keyMasked: maskSecret(key) });
  }
};
export default node;
