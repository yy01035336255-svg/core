/* الأتمتة — Shotstack
   'https://api.shotstack.io/edit/v1/render' — مفتاح: shotstackKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'shotstack', group: 'ذكاء اصطناعي', name: 'Shotstack', icon: '🎞️', color: '#111827',
  description: 'يعمل render فيديو عبر Shotstack.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'shotstackKey' }",
    "{ key: 'timeline', label: 'التايم لاين (JSON)', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'output', label: 'إعدادات المخرج (JSON)', type: 'code', required: false, default: '{\"format\":\"mp4\"}' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'shotstackKey'] || secrets.shotstackKey || '';
    if (!key) return fail('مفتاح Shotstack غير مضبوط — ضيفه من إعدادات المنصة (shotstackKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var tl, op;
    try { tl = JSON.parse(t(p.timeline || '{{input}}')); } catch (e) { return fail('التايم لاين مش JSON صالح'); }
    try { op = JSON.parse(t(p.output || '{\"format\":\"mp4\"}')); } catch (e) { op = { format: 'mp4' }; }
    var body = { timeline: tl, output: op };
    var res = await httpCall(ctx, { url: 'https://api.shotstack.io/edit/v1/render', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Shotstack رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
