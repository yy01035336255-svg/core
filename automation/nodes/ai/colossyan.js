/* الأتمتة — Colossyan
   POST 'https://api.colossyan.com/v1/videos' — مفتاح: colossyanKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'colossyan', group: 'ذكاء اصطناعي', name: 'Colossyan', icon: '🎬', color: '#111827',
  description: 'يولّد فيديو تدريبي عبر Colossyan.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'colossyanKey' }",
    "{ key: 'script', label: 'النص', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'actorId', label: 'معرّف الأفاتار', type: 'text', required: false, default: '' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'colossyanKey'] || secrets.colossyanKey || '';
    if (!key) return fail('مفتاح Colossyan غير مضبوط — ضيفه من إعدادات المنصة (colossyanKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { script: t(p.script || '{{input}}'), actorId: t(p.actorId || '') };
    var res = await httpCall(ctx, { url: 'https://api.colossyan.com/v1/videos', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 90000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Colossyan رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail || out.message)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
