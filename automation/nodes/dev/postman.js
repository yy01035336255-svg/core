/* الأتمتة — Postman
   GET 'https://api.getpostman.com/collections'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'postman', group: 'برمجة', name: 'Postman', icon: '⌗', color: '#FF6C37',
  description: 'يسرد مجموعات Postman.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'postmanKey' }"
  ],
  subtitle: function (p) { return 'Postman'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'postmanKey'] || secrets.postmanKey || '';
    if (!key) return fail('مفتاح Postman غير مضبوط — ضيفه من إعدادات المنصة (postmanKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://api.getpostman.com/collections', method: 'GET',
      headers: { 'Content-Type': 'application/json', 'X-Api-Key': key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Postman رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { collections: (out && out.collections) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
