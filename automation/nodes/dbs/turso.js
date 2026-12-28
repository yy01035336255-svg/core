/* الأتمتة — Turso
   POST t(p.url).replace(/\/$/, '') + '/v2/pipeline'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'turso', group: 'قواعد بيانات', name: 'Turso', icon: '⬡', color: '#BE123C',
  description: 'ينفّذ SQL على Turso (libSQL).', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'tursoKey' }",
    "{ key: 'url', label: 'رابط قاعدة البيانات', type: 'text', required: true, default: 'https://xxx-org.turso.io' }",
    "{ key: 'sql', label: 'SQL', type: 'code', required: true, default: 'select 1' }",
    "{ key: 'args', label: 'المعاملات (JSON)', type: 'code', required: false, default: '[]' }"
  ],
  subtitle: function (p) { return 'Turso'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'tursoKey'] || secrets.tursoKey || '';
    if (!key) return fail('مفتاح Turso غير مضبوط — ضيفه من إعدادات المنصة (tursoKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var args; try { args = JSON.parse(t(p.args || '[]')); } catch (e) { args = []; }
    var body = { requests: [{ type: 'execute', stmt: { sql: t(p.sql), args: args } }, { type: 'close' }] };
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/v2/pipeline', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Turso رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
