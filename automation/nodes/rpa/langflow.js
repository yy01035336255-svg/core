/* الأتمتة — Langflow (flow)
   يشغّل flow على Langflow ويرجّع الناتج. مفتاح: langflowKey + الرابط.
   مخرج: {ok, data, error} — data = {outputs, sessionId} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'langflow', group: 'أتمتة', name: 'Langflow (flow)', icon: '🔗', color: '#7C3AED',
  description: 'يشغّل flow على Langflow ويرجّع الناتج.', inputs: 1,
  outputs: [{ id: 'main', label: 'الناتج' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'langflowKey' },
    { key: 'baseUrl', label: 'رابط Langflow', type: 'text', required: true, default: '', placeholder: 'https://langflow.example.com' },
    { key: 'flowId', label: 'معرّف الـ flow', type: 'text', required: true, default: '' },
    { key: 'inputValue', label: 'المدخل', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.flowId) ? 'flow ' + p.flowId : 'Langflow'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'langflowKey'] || secrets.langflowKey || '';
    if (!key) return fail('مفتاح Langflow غير مضبوط — ضيفه من إعدادات المنصة (langflowKey)');
    if (!p.baseUrl || !p.flowId) return fail('رابط Langflow ومعرّف الـ flow مطلوبين');
    var base = String(p.baseUrl).replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(base)) base = 'https://' + base;
    var val = template(p.inputValue, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var body = { input_value: val, output_type: 'chat', input_type: 'chat' };
    var res = await httpCall(ctx, { url: base + '/api/v1/run/' + encodeURIComponent(p.flowId), method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': key },
      body: JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Langflow رفض التشغيل: ' + (((out && (out.detail || out.message)) || ('HTTP ' + res.status))), secrets));
    return ok({ outputs: out, sessionId: (out && out.session_id) || null, keyMasked: maskSecret(key) });
  }
};
export default node;
