/* الأتمتة — Runware
   'https://api.runware.ai/v1' — مفتاح: runwareKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'runware', group: 'ذكاء اصطناعي', name: 'Runware', icon: '🖌️', color: '#111827',
  description: 'يولّد صورة عبر Runware.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'runwareKey' }",
    "{ key: 'prompt', label: 'الوصف', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'model', label: 'الموديل', type: 'text', required: false, default: 'runware:101@1' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'runwareKey'] || secrets.runwareKey || '';
    if (!key) return fail('مفتاح Runware غير مضبوط — ضيفه من إعدادات المنصة (runwareKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = [{ taskType: 'imageInference', taskUUID: 'task-' + Date.now(), positivePrompt: t(p.prompt || '{{input}}'),
      model: t(p.model || 'runware:101@1'), width: 1024, height: 1024, numberResults: 1 }];
    var res = await httpCall(ctx, { url: 'https://api.runware.ai/v1', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Runware رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: (out && out.data) || out, keyMasked: maskSecret(key) });
  }
};
export default node;
