/* الأتمتة — Grafana
   GET t(p.url).replace(/\/$/, '') + '/api/search' + (p.query ? '?query=' + encodeURIComponent(t(p.query)) : '')
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'grafana', group: 'برمجة', name: 'Grafana', icon: '◇', color: '#F46800',
  description: 'يبحث في Grafana.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'grafanaKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://grafana.example.com' }",
    "{ key: 'query', label: 'البحث', type: 'text', required: false, default: '' }"
  ],
  subtitle: function (p) { return 'Grafana'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'grafanaKey'] || secrets.grafanaKey || '';
    if (!key) return fail('مفتاح Grafana غير مضبوط — ضيفه من إعدادات المنصة (grafanaKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/api/search' + (p.query ? '?query=' + encodeURIComponent(t(p.query)) : ''), method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Grafana رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { items: out }, keyMasked: maskSecret(key) });
  }
};
export default node;
