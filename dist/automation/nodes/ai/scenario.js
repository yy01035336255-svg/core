/* الأتمتة — Scenario
   'https://api.cloud.scenario.com/v1/generate/simple-text-to-image/' + encodeURIComponent(t(p.modelId)) — مفتاح: scenarioKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'scenario', group: 'ذكاء اصطناعي', name: 'Scenario', icon: '🎮', color: '#111827',
  description: 'يولّد أصول صور بأسلوب مخصص عبر Scenario.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'scenarioKey' }",
    "{ key: 'secretName', label: 'اسم المفتاح السري', type: 'text', required: false, default: 'scenarioSecret' }",
    "{ key: 'modelId', label: 'معرّف الموديل', type: 'text', required: true, default: '' }",
    "{ key: 'prompt', label: 'الوصف', type: 'code', required: true, default: '{{input}}' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'scenarioKey'] || secrets.scenarioKey || '';
    if (!key) return fail('مفتاح Scenario غير مضبوط — ضيفه من إعدادات المنصة (scenarioKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var sec = secrets[p.secretName || 'scenarioSecret'] || '';
    if (!sec) return fail('المفتاح السري لـ Scenario غير مضبوط (scenarioSecret)');
    var auth = 'Basic ' + btoa(key + ':' + sec);
    var body = { prompt: t(p.prompt || '{{input}}'), numSamples: 1 };
    var res = await httpCall(ctx, { url: 'https://api.cloud.scenario.com/v1/generate/simple-text-to-image/' + encodeURIComponent(t(p.modelId)), method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: auth }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Scenario رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
