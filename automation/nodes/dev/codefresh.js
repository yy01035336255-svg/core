/* الأتمتة — Codefresh
   GET 'https://g.codefresh.io/api/pipelines'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'codefresh', group: 'برمجة', name: 'Codefresh', icon: '◇', color: '#0B8FD9',
  description: 'يسرد pipelines في Codefresh.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'codefreshKey' }"
  ],
  subtitle: function (p) { return 'Codefresh'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'codefreshKey'] || secrets.codefreshKey || '';
    if (!key) return fail('مفتاح Codefresh غير مضبوط — ضيفه من إعدادات المنصة (codefreshKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://g.codefresh.io/api/pipelines', method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Codefresh رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { pipelines: out }, keyMasked: maskSecret(key) });
  }
};
export default node;
