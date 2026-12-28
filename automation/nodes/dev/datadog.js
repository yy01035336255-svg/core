/* الأتمتة — Datadog
   POST 'https://api.datadoghq.com/api/v1/events'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'datadog', group: 'برمجة', name: 'Datadog', icon: '△', color: '#632CA6',
  description: 'يبعت حدث لـDatadog.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'datadogKey' }",
    "{ key: 'appKeyName', label: 'اسم مفتاح التطبيق', type: 'text', required: false, default: 'datadogAppKey' }",
    "{ key: 'title', label: 'العنوان', type: 'text', required: true, default: 'automation' }",
    "{ key: 'text', label: 'النص', type: 'code', required: false, default: '{{input}}' }"
  ],
  subtitle: function (p) { return 'Datadog'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'datadogKey'] || secrets.datadogKey || '';
    if (!key) return fail('مفتاح Datadog غير مضبوط — ضيفه من إعدادات المنصة (datadogKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var app = secrets[p.appKeyName || 'datadogAppKey'] || '';
    if (!app) return fail('مفتاح تطبيق Datadog غير مضبوط (datadogAppKey)');
    var body = { title: t(p.title || 'automation'), text: String(t(p.text || '{{input}}')), alert_type: 'info' };
    var res = await httpCall(ctx, { url: 'https://api.datadoghq.com/api/v1/events', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'DD-API-KEY': key, 'DD-APPLICATION-KEY': app }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Datadog رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
