/* الأتمتة — Cloudflare Pages
   GET 'https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(t(p.accountId)) + '/pages/projects'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'cf-pages', group: 'سيرفرات', name: 'Cloudflare Pages', icon: '▣', color: '#F38020',
  description: 'يسرد مشاريع Pages.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'cfPagesKey' }",
    "{ key: 'accountId', label: 'معرّف الحساب', type: 'text', required: true, default: '' }"
  ],
  subtitle: function (p) { return 'Cloudflare Pages'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'cfPagesKey'] || secrets.cfPagesKey || '';
    if (!key) return fail('مفتاح Cloudflare Pages غير مضبوط — ضيفه من إعدادات المنصة (cfPagesKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    if (!p.accountId) return fail('معرّف حساب Cloudflare مطلوب');
    var body = null;
    var res = await httpCall(ctx, { url: 'https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(t(p.accountId)) + '/pages/projects', method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Cloudflare Pages رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { projects: (out && out.result) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
