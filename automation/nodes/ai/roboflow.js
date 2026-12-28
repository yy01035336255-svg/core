/* الأتمتة — Roboflow
   'https://detect.roboflow.com/' + t(p.model) + '?api_key=' + encodeURIComponent(key) — مفتاح: roboflowKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'roboflow', group: 'ذكاء اصطناعي', name: 'Roboflow', icon: '👁️', color: '#6706CE',
  description: 'كشف كائنات في صورة عبر Roboflow.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'roboflowKey' }",
    "{ key: 'model', label: 'الموديل (project/version)', type: 'text', required: true, default: '' }",
    "{ key: 'imageUrl', label: 'رابط الصورة', type: 'text', required: true, default: '' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'roboflowKey'] || secrets.roboflowKey || '';
    if (!key) return fail('مفتاح Roboflow غير مضبوط — ضيفه من إعدادات المنصة (roboflowKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    if (!p.model) return fail('اسم الموديل مطلوب');
    var body = { url: t(p.imageUrl) };
    var res = await httpCall(ctx, { url: 'https://detect.roboflow.com/' + t(p.model) + '?api_key=' + encodeURIComponent(key), method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Roboflow رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
