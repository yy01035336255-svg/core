/* الأتمتة — Netlify
   GET p.siteId ? 'https://api.netlify.com/api/v1/sites/' + encodeURIComponent(t(p.siteId)) : 'https://api.netlify.com/api/v1/sites'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'netlify', group: 'سيرفرات', name: 'Netlify', icon: '⬢', color: '#00C7B7',
  description: 'يسرد مواقع Netlify.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'netlifyKey' }",
    "{ key: 'siteId', label: 'معرّف الموقع (اختياري)', type: 'text', required: false, default: '' }"
  ],
  subtitle: function (p) { return 'Netlify'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'netlifyKey'] || secrets.netlifyKey || '';
    if (!key) return fail('مفتاح Netlify غير مضبوط — ضيفه من إعدادات المنصة (netlifyKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: p.siteId ? 'https://api.netlify.com/api/v1/sites/' + encodeURIComponent(t(p.siteId)) : 'https://api.netlify.com/api/v1/sites', method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Netlify رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { sites: out }, keyMasked: maskSecret(key) });
  }
};
export default node;
