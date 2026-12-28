/* الأتمتة — ClickHouse
   POST t(p.url).replace(/\/$/, '') + '/?default_format=' + encodeURIComponent(t(p.format || 'JSONEachRow'))
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'clickhouse', group: 'قواعد بيانات', name: 'ClickHouse', icon: '○', color: '#FFCC01',
  description: 'ينفّذ SQL على ClickHouse.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'clickhouseKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://xxx.clickhouse.cloud:8443' }",
    "{ key: 'user', label: 'المستخدم', type: 'text', required: false, default: 'default' }",
    "{ key: 'sql', label: 'SQL', type: 'code', required: true, default: 'SELECT 1' }",
    "{ key: 'format', label: 'الصيغة', type: 'text', required: false, default: 'JSONEachRow' }"
  ],
  subtitle: function (p) { return 'ClickHouse'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'clickhouseKey'] || secrets.clickhouseKey || '';
    if (!key) return fail('مفتاح ClickHouse غير مضبوط — ضيفه من إعدادات المنصة (clickhouseKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = t(p.sql);
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/?default_format=' + encodeURIComponent(t(p.format || 'JSONEachRow')), method: 'POST',
      headers: { 'Content-Type': 'text/plain', 'X-ClickHouse-User': t(p.user || 'default'), 'X-ClickHouse-Key': key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('ClickHouse رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { rows: out }, keyMasked: maskSecret(key) });
  }
};
export default node;
