/* الأتمتة — Rollbar
   POST 'https://api.rollbar.com/api/1/item/'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'rollbar', group: 'برمجة', name: 'Rollbar', icon: '◑', color: '#5B21B6',
  description: 'يبعت خطأ لـRollbar.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'rollbarKey' }",
    "{ key: 'level', label: 'المستوى', type: 'text', required: false, default: 'error' }",
    "{ key: 'message', label: 'الرسالة', type: 'code', required: false, default: '{{input}}' }"
  ],
  subtitle: function (p) { return 'Rollbar'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'rollbarKey'] || secrets.rollbarKey || '';
    if (!key) return fail('مفتاح Rollbar غير مضبوط — ضيفه من إعدادات المنصة (rollbarKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { access_token: key, data: { environment: 'production', level: t(p.level || 'error'), body: { message: { body: String(t(p.message || '{{input}}')) } } } };
    var res = await httpCall(ctx, { url: 'https://api.rollbar.com/api/1/item/', method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Rollbar رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
