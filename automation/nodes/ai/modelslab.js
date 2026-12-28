/* الأتمتة — ModelsLab
   POST 'https://modelslab.com/api/v6/images/text2img' — مفتاح: modelslabKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'modelslab', group: 'ذكاء اصطناعي', name: 'ModelsLab', icon: '🧪', color: '#2563EB',
  description: 'يولّد صورة عبر ModelsLab.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'modelslabKey' }",
    "{ key: 'prompt', label: 'الوصف', type: 'code', required: true, default: '{{input}}' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'modelslabKey'] || secrets.modelslabKey || '';
    if (!key) return fail('مفتاح ModelsLab غير مضبوط — ضيفه من إعدادات المنصة (modelslabKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { key: key, prompt: t(p.prompt || '{{input}}'), width: '512', height: '512', samples: '1' };
    var res = await httpCall(ctx, { url: 'https://modelslab.com/api/v6/images/text2img', method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 90000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('ModelsLab رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail || out.message)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
