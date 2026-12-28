/* الأتمتة — Pulumi
   GET 'https://api.pulumi.com/api/user/stacks?organization=' + encodeURIComponent(t(p.organization))
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'pulumi', group: 'سيرفرات', name: 'Pulumi', icon: '▦', color: '#8A3391',
  description: 'يسرد الـstacks في Pulumi.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'pulumiKey' }",
    "{ key: 'organization', label: 'المنظمة', type: 'text', required: true, default: '' }"
  ],
  subtitle: function (p) { return 'Pulumi'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'pulumiKey'] || secrets.pulumiKey || '';
    if (!key) return fail('مفتاح Pulumi غير مضبوط — ضيفه من إعدادات المنصة (pulumiKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://api.pulumi.com/api/user/stacks?organization=' + encodeURIComponent(t(p.organization)), method: 'GET',
      headers: { 'Content-Type': 'application/json', Accept: 'application/vnd.pulumi+8', Authorization: 'token ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Pulumi رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { stacks: (out && out.stacks) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
