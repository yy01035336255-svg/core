/* الأتمتة — ArangoDB
   POST t(p.url).replace(/\/$/, '') + '/_api/cursor'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'arangodb', group: 'قواعد بيانات', name: 'ArangoDB', icon: '▪', color: '#7C3AED',
  description: 'ينفّذ AQL على ArangoDB.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'arangoKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://xxx.arangodb.cloud:8529' }",
    "{ key: 'query', label: 'استعلام AQL', type: 'code', required: true, default: 'FOR d IN collection LIMIT 10 RETURN d' }"
  ],
  subtitle: function (p) { return 'ArangoDB'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'arangoKey'] || secrets.arangoKey || '';
    if (!key) return fail('مفتاح ArangoDB غير مضبوط — ضيفه من إعدادات المنصة (arangoKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { query: t(p.query), bindVars: {} };
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/_api/cursor', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('ArangoDB رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { results: (out && out.result) || [], count: (out && out.count) || 0 }, keyMasked: maskSecret(key) });
  }
};
export default node;
