/* الأتمتة — Neo4j
   POST t(p.url).replace(/\/$/, '') + '/db/' + encodeURIComponent(t(p.database || 'neo4j')) + '/tx/commit'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'neo4j', group: 'قواعد بيانات', name: 'Neo4j', icon: '◒', color: '#018BFF',
  description: 'ينفّذ Cypher على Neo4j.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'neo4jKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://xxx.databases.neo4j.io' }",
    "{ key: 'database', label: 'قاعدة البيانات', type: 'text', required: false, default: 'neo4j' }",
    "{ key: 'cypher', label: 'استعلام Cypher', type: 'code', required: true, default: 'MATCH (n) RETURN n LIMIT 10' }"
  ],
  subtitle: function (p) { return 'Neo4j'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'neo4jKey'] || secrets.neo4jKey || '';
    if (!key) return fail('مفتاح Neo4j غير مضبوط — ضيفه من إعدادات المنصة (neo4jKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { statements: [{ statement: t(p.cypher), parameters: {} }] };
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/db/' + encodeURIComponent(t(p.database || 'neo4j')) + '/tx/commit', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Neo4j رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out && out.results ? out.results : out, keyMasked: maskSecret(key) });
  }
};
export default node;
