/* الأتمتة — Northflank
   GET 'https://api.northflank.com/v1/projects'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'northflank', group: 'سيرفرات', name: 'Northflank', icon: '○', color: '#111827',
  description: 'يسرد مشاريع Northflank.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'northflankKey' }"
  ],
  subtitle: function (p) { return 'Northflank'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'northflankKey'] || secrets.northflankKey || '';
    if (!key) return fail('مفتاح Northflank غير مضبوط — ضيفه من إعدادات المنصة (northflankKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://api.northflank.com/v1/projects', method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Northflank رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { projects: (out && out.data && out.data.projects) || out }, keyMasked: maskSecret(key) });
  }
};
export default node;
