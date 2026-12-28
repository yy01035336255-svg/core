/* الأتمتة — Tavus
   POST 'https://tavusapi.com/v2/videos' — مفتاح: tavusKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'tavus', group: 'ذكاء اصطناعي', name: 'Tavus', icon: '👤', color: '#7C3AED',
  description: 'يولّد فيديو أفاتار عبر Tavus.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'tavusKey' }",
    "{ key: 'replicaId', label: 'معرّف الريبليكا', type: 'text', required: true, default: '' }",
    "{ key: 'script', label: 'النص', type: 'code', required: true, default: '{{input}}' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'tavusKey'] || secrets.tavusKey || '';
    if (!key) return fail('مفتاح Tavus غير مضبوط — ضيفه من إعدادات المنصة (tavusKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { replica_id: t(p.replicaId), script: t(p.script || '{{input}}') };
    var res = await httpCall(ctx, { url: 'https://tavusapi.com/v2/videos', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 90000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Tavus رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail || out.message)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
