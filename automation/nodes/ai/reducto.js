/* الأتمتة — Reducto
   'https://platform.reducto.ai/parse' — مفتاح: reductoKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'reducto', group: 'ذكاء اصطناعي', name: 'Reducto', icon: '🧾', color: '#111827',
  description: 'يحلّل مستندًا ويستخرج بيانات عبر Reducto.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'reductoKey' }",
    "{ key: 'documentUrl', label: 'رابط المستند', type: 'text', required: true, default: '' }",
    "{ key: 'options', label: 'إعدادات (JSON)', type: 'code', required: false, default: '{}' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'reductoKey'] || secrets.reductoKey || '';
    if (!key) return fail('مفتاح Reducto غير مضبوط — ضيفه من إعدادات المنصة (reductoKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var opts; try { opts = JSON.parse(t(p.options || '{}')); } catch (e) { opts = {}; }
    var body = Object.assign({ document_url: t(p.documentUrl) }, opts);
    var res = await httpCall(ctx, { url: 'https://platform.reducto.ai/parse', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Reducto رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
