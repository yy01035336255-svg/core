/* الأتمتة — SurrealDB
   POST t(p.url).replace(/\/$/, '') + '/sql'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'surrealdb', group: 'قواعد بيانات', name: 'SurrealDB', icon: '▤', color: '#FF00A0',
  description: 'ينفّذ SurrealQL.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'surrealKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://xxx.surrealdb.net' }",
    "{ key: 'sql', label: 'SurrealQL', type: 'code', required: true, default: 'SELECT * FROM person LIMIT 10' }"
  ],
  subtitle: function (p) { return 'SurrealDB'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'surrealKey'] || secrets.surrealKey || '';
    if (!key) return fail('مفتاح SurrealDB غير مضبوط — ضيفه من إعدادات المنصة (surrealKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = t(p.sql);
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/sql', method: 'POST',
      headers: { 'Content-Type': 'text/plain', Accept: 'application/json', Authorization: 'Basic ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('SurrealDB رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { results: out }, keyMasked: maskSecret(key) });
  }
};
export default node;
