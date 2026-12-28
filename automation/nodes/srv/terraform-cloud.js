/* الأتمتة — Terraform Cloud
   GET 'https://app.terraform.io/api/v2/organizations/' + encodeURIComponent(t(p.org)) + '/workspaces'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'terraform-cloud', group: 'سيرفرات', name: 'Terraform Cloud', icon: '◈', color: '#7B42BC',
  description: 'يسرد workspaces في Terraform Cloud.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'tfcKey' }",
    "{ key: 'org', label: 'المنظمة', type: 'text', required: true, default: '' }"
  ],
  subtitle: function (p) { return 'Terraform Cloud'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'tfcKey'] || secrets.tfcKey || '';
    if (!key) return fail('مفتاح Terraform Cloud غير مضبوط — ضيفه من إعدادات المنصة (tfcKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://app.terraform.io/api/v2/organizations/' + encodeURIComponent(t(p.org)) + '/workspaces', method: 'GET',
      headers: { 'Content-Type': 'application/vnd.api+json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Terraform Cloud رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { workspaces: (out && out.data) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
