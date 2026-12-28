/* الأتمتة — Render
   GET 'https://api.render.com/v1/services?limit=' + encodeURIComponent(String(p.limit || 20))
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'render', group: 'سيرفرات', name: 'Render', icon: '▤', color: '#4B5563',
  description: 'يسرد خدمات Render.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'renderKey' }",
    "{ key: 'limit', label: 'الحد', type: 'number', required: false, default: 20 }"
  ],
  subtitle: function (p) { return 'Render'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'renderKey'] || secrets.renderKey || '';
    if (!key) return fail('مفتاح Render غير مضبوط — ضيفه من إعدادات المنصة (renderKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://api.render.com/v1/services?limit=' + encodeURIComponent(String(p.limit || 20)), method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Render رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { services: out }, keyMasked: maskSecret(key) });
  }
};
export default node;
