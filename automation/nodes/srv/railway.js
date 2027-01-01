/* الأتمتة — Railway
   POST 'https://backboard.railway.app/graphql/v2'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'railway', group: 'سيرفرات', name: 'Railway', icon: '▦', color: 'var(--ink, #1c1c1c)',
  description: 'ينفّذ استعلام GraphQL على Railway.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'railwayKey' },
    { key: 'query', label: 'استعلام GraphQL', type: 'code', required: true, default: 'query { me { name } }' }
  ],
  subtitle: function (p) { return 'Railway'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'railwayKey'] || secrets.railwayKey || '';
    if (!key) return fail('مفتاح Railway غير مضبوط — ضيفه من إعدادات المنصة (railwayKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { query: t(p.query) };
    var res = await httpCall(ctx, { url: 'https://backboard.railway.app/graphql/v2', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Railway رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: (out && out.data) || out, keyMasked: maskSecret(key) });
  }
};
export default node;
