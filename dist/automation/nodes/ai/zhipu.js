/* الأتمتة — Zhipu GLM (محادثة)
   POST https://open.bigmodel.cn/api/paas/v4/chat/completions — مفتاح: zhipuKey.
   مخرج: {ok, data, error} — data = {text, model, usage, raw} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'zhipu', group: 'ذكاء اصطناعي', name: 'Zhipu GLM', icon: '🇨🇳', color: '#1E40AF',
  description: 'محادثة عبر Zhipu GLM.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'zhipuKey' },
    { key: 'model', label: 'الموديل', type: 'text', required: true, default: 'glm-4-plus' },
    { key: 'prompt', label: 'الرسالة', type: 'code', required: true, default: '{{input}}' },
    { key: 'temperature', label: 'الحرارة', type: 'number', required: false, default: 0.7 }
  ],
  subtitle: function (p) { return (p && p.model) ? p.model : 'Zhipu GLM'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'zhipuKey'] || secrets.zhipuKey || '';
    if (!key) return fail('مفتاح Zhipu GLM غير مضبوط — ضيفه من إعدادات المنصة (zhipuKey)');
    var body = { model: template(p.model, { params: p }),
      messages: [{ role: 'user', content: template(p.prompt || '{{input}}', { input: ctx.input, vars: ctx.vars || {}, params: p }) }],
      temperature: Number(p.temperature == null ? 0.7 : p.temperature) };
    var res = await httpCall(ctx, { url: 'https://open.bigmodel.cn/api/paas/v4/chat/completions', method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Zhipu GLM رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    var text = (out && out.choices && out.choices[0] && out.choices[0].message && out.choices[0].message.content)
      || (out && out.message && out.message.content) || (out && out.completion) || '';
    return ok({ text: text, model: (out && out.model) || p.model, usage: (out && out.usage) || null, raw: out });
  }
};
export default node;
