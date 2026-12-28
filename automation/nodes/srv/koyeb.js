/* الأتمتة — Koyeb
   GET 'https://app.koyeb.com/v1/apps'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'koyeb', group: 'سيرفرات', name: 'Koyeb', icon: '▫', color: '#111827',
  description: 'يسرد تطبيقات Koyeb.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'koyebKey' }"
  ],
  subtitle: function (p) { return 'Koyeb'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'koyebKey'] || secrets.koyebKey || '';
    if (!key) return fail('مفتاح Koyeb غير مضبوط — ضيفه من إعدادات المنصة (koyebKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://app.koyeb.com/v1/apps', method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Koyeb رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { apps: (out && out.apps) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
