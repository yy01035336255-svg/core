/* الأتمتة — Hume AI
   'https://api.hume.ai/v0/tts' — مفتاح: humeKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'hume', group: 'ذكاء اصطناعي', name: 'Hume AI', icon: '💬', color: '#111827',
  description: 'يحوّل نص لصوت بتعبير عبر Hume.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'humeKey' }",
    "{ key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'voiceId', label: 'معرّف الصوت', type: 'text', required: true, default: '' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'humeKey'] || secrets.humeKey || '';
    if (!key) return fail('مفتاح Hume AI غير مضبوط — ضيفه من إعدادات المنصة (humeKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { utterances: [{ text: t(p.text || '{{input}}'), voice: { id: t(p.voiceId) } }], format: { type: 'mp3' } };
    var res = await httpCall(ctx, { url: 'https://api.hume.ai/v0/tts', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hume-Api-Key': key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Hume AI رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { generations: (out && out.generations) || [], raw: out }, keyMasked: maskSecret(key) });
  }
};
export default node;
