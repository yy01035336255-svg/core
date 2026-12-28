/* الأتمتة — Azure AI Vision
   t(p.endpoint).replace(/\/$/, '') + '/vision/v3.2/analyze?visualFeatures=' + encodeURIComponent(t(p.features || 'caption,tags')) — مفتاح: azureVisionKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'azure-vision', group: 'ذكاء اصطناعي', name: 'Azure AI Vision', icon: '👁️', color: '#0078D4',
  description: 'تحليل صورة/OCR عبر Azure AI Vision.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'azureVisionKey' }",
    "{ key: 'endpoint', label: 'نقطة النهاية', type: 'text', required: true, default: 'https://RESOURCE.cognitiveservices.azure.com' }",
    "{ key: 'imageUrl', label: 'رابط الصورة', type: 'text', required: true, default: '' }",
    "{ key: 'features', label: 'الخصائص', type: 'text', required: false, default: 'caption,tags' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'azureVisionKey'] || secrets.azureVisionKey || '';
    if (!key) return fail('مفتاح Azure AI Vision غير مضبوط — ضيفه من إعدادات المنصة (azureVisionKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    if (!p.endpoint) return fail('نقطة نهاية Azure مطلوبة');
    var body = { url: t(p.imageUrl) };
    var res = await httpCall(ctx, { url: t(p.endpoint).replace(/\/$/, '') + '/vision/v3.2/analyze?visualFeatures=' + encodeURIComponent(t(p.features || 'caption,tags')), method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Ocp-Apim-Subscription-Key': key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Azure AI Vision رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
