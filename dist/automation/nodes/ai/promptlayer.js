/* الأتمتة — PromptLayer
   'https://api.promptlayer.com/rest/log' — مفتاح: promptlayerKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'promptlayer', group: 'ذكاء اصطناعي', name: 'PromptLayer', icon: '📋', color: '#111827',
  description: 'يسجّل طلب/وسم في PromptLayer.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'promptlayerKey' }",
    "{ key: 'name', label: 'اسم القالب/الوسم', type: 'text', required: true, default: 'automation' }",
    "{ key: 'input', label: 'المدخل', type: 'code', required: false, default: '{{input}}' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'promptlayerKey'] || secrets.promptlayerKey || '';
    if (!key) return fail('مفتاح PromptLayer غير مضبوط — ضيفه من إعدادات المنصة (promptlayerKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { api_key: key, function_name: t(p.name || 'automation'), kwargs: { input: t(p.input || '{{input}}') },
      request_response: { raw_response: { status: 'ok' } }, request_start_time: Math.floor(Date.now() / 1000) };
    var res = await httpCall(ctx, { url: 'https://api.promptlayer.com/rest/log', method: 'POST',
      headers: "{ 'Content-Type': 'application/json' }", body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('PromptLayer رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
