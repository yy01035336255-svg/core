/* الأتمتة — LaunchDarkly
   GET 'https://app.launchdarkly.com/api/v2/flags/' + encodeURIComponent(t(p.project || 'default')) + '?limit=25'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'launchdarkly', group: 'برمجة', name: 'LaunchDarkly', icon: '▫', color: '#405BFF',
  description: 'يسرد feature flags.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'launchdarklyKey' }",
    "{ key: 'project', label: 'المشروع', type: 'text', required: true, default: 'default' }"
  ],
  subtitle: function (p) { return 'LaunchDarkly'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'launchdarklyKey'] || secrets.launchdarklyKey || '';
    if (!key) return fail('مفتاح LaunchDarkly غير مضبوط — ضيفه من إعدادات المنصة (launchdarklyKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://app.launchdarkly.com/api/v2/flags/' + encodeURIComponent(t(p.project || 'default')) + '?limit=25', method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('LaunchDarkly رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { items: (out && out.items) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
