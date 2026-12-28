/* الأتمتة — Runway
   POST 'https://api.dev.runwayml.com/v1/image_to_video' — مفتاح: runwayKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'runway', group: 'ذكاء اصطناعي', name: 'Runway', icon: '🎬', color: '#0F172A',
  description: 'يولّد فيديو من صورة عبر Runway.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'runwayKey' }",
    "{ key: 'imageUrl', label: 'رابط الصورة', type: 'text', required: true, default: '' }",
    "{ key: 'prompt', label: 'الوصف', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'model', label: 'الموديل', type: 'text', required: false, default: 'gen4_turbo' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'runwayKey'] || secrets.runwayKey || '';
    if (!key) return fail('مفتاح Runway غير مضبوط — ضيفه من إعدادات المنصة (runwayKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    if (!p.imageUrl) return fail('رابط الصورة مطلوب');
    var body = { model: t(p.model || 'gen4_turbo'), promptImage: t(p.imageUrl), promptText: t(p.prompt || ''), ratio: '1280:720', duration: 5 };
    var res = await httpCall(ctx, { url: 'https://api.dev.runwayml.com/v1/image_to_video', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key, 'X-Runway-Version': '2024-11-06' }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 90000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Runway رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail || out.message)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
