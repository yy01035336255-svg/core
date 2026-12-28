/* الأتمتة — Rime
   'https://users.rime.ai/v1/rime-tts' — مفتاح: rimeKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'rime', group: 'ذكاء اصطناعي', name: 'Rime', icon: '🗣️', color: '#111827',
  description: 'يحوّل نص لصوت عبر Rime.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'rimeKey' }",
    "{ key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'speaker', label: 'المتحدث', type: 'text', required: true, default: '' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'rimeKey'] || secrets.rimeKey || '';
    if (!key) return fail('مفتاح Rime غير مضبوط — ضيفه من إعدادات المنصة (rimeKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { text: t(p.text || '{{input}}'), speaker: t(p.speaker), modelId: 'mistv2' };
    var res = await httpCall(ctx, { url: 'https://users.rime.ai/v1/rime-tts', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Rime رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { status: res.status, bytes: String(res.text || '').length }, keyMasked: maskSecret(key) });
  }
};
export default node;
