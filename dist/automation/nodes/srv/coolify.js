/* الأتمتة — Coolify
   GET t(p.url).replace(/\/$/, '') + '/api/v1/projects'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'coolify', group: 'سيرفرات', name: 'Coolify', icon: '■', color: '#111827',
  description: 'يسرد مشاريع Coolify.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'coolifyKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://coolify.example.com' }"
  ],
  subtitle: function (p) { return 'Coolify'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'coolifyKey'] || secrets.coolifyKey || '';
    if (!key) return fail('مفتاح Coolify غير مضبوط — ضيفه من إعدادات المنصة (coolifyKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/api/v1/projects', method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Coolify رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { projects: out }, keyMasked: maskSecret(key) });
  }
};
export default node;
