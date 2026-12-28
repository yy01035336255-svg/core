/* الأتمتة — Fly.io
   POST 'https://api.fly.io/graphql'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'fly', group: 'سيرفرات', name: 'Fly.io', icon: '●', color: '#24175B',
  description: 'ينفّذ GraphQL على Fly.io.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'flyKey' }",
    "{ key: 'query', label: 'استعلام GraphQL', type: 'code', required: true, default: 'query { apps { nodes { name } } }' }"
  ],
  subtitle: function (p) { return 'Fly.io'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'flyKey'] || secrets.flyKey || '';
    if (!key) return fail('مفتاح Fly.io غير مضبوط — ضيفه من إعدادات المنصة (flyKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { query: t(p.query) };
    var res = await httpCall(ctx, { url: 'https://api.fly.io/graphql', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Fly.io رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: (out && out.data) || out, keyMasked: maskSecret(key) });
  }
};
export default node;
