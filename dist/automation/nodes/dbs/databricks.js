/* الأتمتة — Databricks
   POST t(p.url).replace(/\/$/, '') + '/api/2.0/sql/statements'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'databricks', group: 'قواعد بيانات', name: 'Databricks', icon: '▦', color: '#FF3621',
  description: 'ينفّذ SQL على Databricks.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'databricksKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://xxx.cloud.databricks.com' }",
    "{ key: 'warehouseId', label: 'معرّف الـwarehouse', type: 'text', required: true, default: '' }",
    "{ key: 'statement', label: 'SQL', type: 'code', required: true, default: 'select 1' }"
  ],
  subtitle: function (p) { return 'Databricks'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'databricksKey'] || secrets.databricksKey || '';
    if (!key) return fail('مفتاح Databricks غير مضبوط — ضيفه من إعدادات المنصة (databricksKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { statement: t(p.statement), warehouse_id: t(p.warehouseId), wait_timeout: '30s' };
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/api/2.0/sql/statements', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Databricks رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
