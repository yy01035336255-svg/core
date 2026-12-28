/* الأتمتة — Bugsnag
   POST 'https://notify.bugsnag.com/'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'bugsnag', group: 'برمجة', name: 'Bugsnag', icon: '△', color: '#4949E4',
  description: 'يبعت خطأ لـBugsnag.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'bugsnagKey' }",
    "{ key: 'message', label: 'الرسالة', type: 'code', required: false, default: '{{input}}' }"
  ],
  subtitle: function (p) { return 'Bugsnag'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'bugsnagKey'] || secrets.bugsnagKey || '';
    if (!key) return fail('مفتاح Bugsnag غير مضبوط — ضيفه من إعدادات المنصة (bugsnagKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { events: [{ errorMessage: String(t(p.message || '{{input}}')), severity: 'error', app: { releaseStage: 'production' } }] };
    var res = await httpCall(ctx, { url: 'https://notify.bugsnag.com/', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Bugsnag-Api-Key': key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Bugsnag رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
