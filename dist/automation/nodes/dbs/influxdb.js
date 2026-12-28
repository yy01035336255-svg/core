/* الأتمتة — InfluxDB
   POST t(p.url).replace(/\/$/, '') + '/api/v2/write?org=' + encodeURIComponent(t(p.org)) + '&bucket=' + encodeURIComponent(t(p.bucket)) + '&precision=ns'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'influxdb', group: 'قواعد بيانات', name: 'InfluxDB', icon: '▦', color: '#22ADF6',
  description: 'يكتب نقطة في InfluxDB.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'influxKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://xxx.cloud2.influxdata.com' }",
    "{ key: 'org', label: 'المنظمة', type: 'text', required: true, default: '' }",
    "{ key: 'bucket', label: 'الدلو', type: 'text', required: true, default: '' }",
    "{ key: 'line', label: 'سطر Line Protocol', type: 'code', required: true, default: 'measurement,host=a value=1' }"
  ],
  subtitle: function (p) { return 'InfluxDB'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'influxKey'] || secrets.influxKey || '';
    if (!key) return fail('مفتاح InfluxDB غير مضبوط — ضيفه من إعدادات المنصة (influxKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = t(p.line);
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/api/v2/write?org=' + encodeURIComponent(t(p.org)) + '&bucket=' + encodeURIComponent(t(p.bucket)) + '&precision=ns', method: 'POST',
      headers: { 'Content-Type': 'text/plain', Authorization: 'Token ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('InfluxDB رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { status: res.status }, keyMasked: maskSecret(key) });
  }
};
export default node;
