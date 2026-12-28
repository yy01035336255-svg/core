/* الأتمتة — GetImg
   POST 'https://api.getimg.ai/v1/stable-diffusion/text-to-image' — مفتاح: getimgKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'getimg', group: 'ذكاء اصطناعي', name: 'GetImg', icon: '🖼️', color: '#0EA5E9',
  description: 'يولّد صورة عبر GetImg.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'getimgKey' }",
    "{ key: 'prompt', label: 'الوصف', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'model', label: 'الموديل', type: 'text', required: false, default: 'stable-diffusion-v1-5' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'getimgKey'] || secrets.getimgKey || '';
    if (!key) return fail('مفتاح GetImg غير مضبوط — ضيفه من إعدادات المنصة (getimgKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { prompt: t(p.prompt || '{{input}}'), model: t(p.model || 'stable-diffusion-v1-5'), width: 512, height: 512 };
    var res = await httpCall(ctx, { url: 'https://api.getimg.ai/v1/stable-diffusion/text-to-image', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 90000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('GetImg رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail || out.message)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
