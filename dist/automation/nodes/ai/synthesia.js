/* الأتمتة — Synthesia
   POST 'https://api.synthesia.io/v2/videos' — مفتاح: synthesiaKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'synthesia', group: 'ذكاء اصطناعي', name: 'Synthesia', icon: '🎥', color: '#4F46E5',
  description: 'يولّد فيديو أفاتار عبر Synthesia.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'synthesiaKey' }",
    "{ key: 'avatarId', label: 'معرّف الأفاتار', type: 'text', required: true, default: '' }",
    "{ key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'templateId', label: 'معرّف القالب (اختياري)', type: 'text', required: false, default: '' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'synthesiaKey'] || secrets.synthesiaKey || '';
    if (!key) return fail('مفتاح Synthesia غير مضبوط — ضيفه من إعدادات المنصة (synthesiaKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { test: true, input: [{ avatar_id: t(p.avatarId), script_text: t(p.text || '{{input}}') }] };
    var res = await httpCall(ctx, { url: 'https://api.synthesia.io/v2/videos', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 90000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Synthesia رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail || out.message)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
