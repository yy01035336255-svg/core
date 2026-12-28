/* الأتمتة — Mistral OCR
   'https://api.mistral.ai/v1/ocr' — مفتاح: mistralOcrKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'mistral-ocr', group: 'ذكاء اصطناعي', name: 'Mistral OCR', icon: '📄', color: '#FF7000',
  description: 'يستخرج نص من PDF/صورة عبر Mistral OCR.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'mistralOcrKey' }",
    "{ key: 'documentUrl', label: 'رابط المستند', type: 'text', required: true, default: '' }",
    "{ key: 'model', label: 'الموديل', type: 'text', required: false, default: 'mistral-ocr-latest' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'mistralOcrKey'] || secrets.mistralOcrKey || '';
    if (!key) return fail('مفتاح Mistral OCR غير مضبوط — ضيفه من إعدادات المنصة (mistralOcrKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { model: t(p.model || 'mistral-ocr-latest'), document: { type: 'document_url', document_url: t(p.documentUrl) } };
    var res = await httpCall(ctx, { url: 'https://api.mistral.ai/v1/ocr', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Mistral OCR رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { pages: (out && out.pages) || [], usage: (out && out.usage_info) || null }, keyMasked: maskSecret(key) });
  }
};
export default node;
