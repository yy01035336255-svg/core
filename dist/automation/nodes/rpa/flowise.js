/* الأتمتة — Flowise (chatflow)
   يبعت رسالة لـ chatflow على Flowise. مفتاح: flowiseKey + الرابط.
   مخرج: {ok, data, error} — data = {text, raw} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'flowise', group: 'أتمتة', name: 'Flowise (chatflow)', icon: '🧩', color: '#0694A2',
  description: 'يبعت رسالة لـ chatflow على Flowise.', inputs: 1,
  outputs: [{ id: 'main', label: 'الرد' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'flowiseKey' },
    { key: 'baseUrl', label: 'رابط Flowise', type: 'text', required: true, default: '', placeholder: 'https://flowise.example.com' },
    { key: 'chatflowId', label: 'معرّف الـ chatflow', type: 'text', required: true, default: '' },
    { key: 'question', label: 'السؤال/النص', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.chatflowId) ? p.chatflowId : 'Flowise'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'flowiseKey'] || secrets.flowiseKey || '';
    if (!key) return fail('مفتاح Flowise غير مضبوط — ضيفه من إعدادات المنصة (flowiseKey)');
    if (!p.baseUrl || !p.chatflowId) return fail('رابط Flowise ومعرّف الـ chatflow مطلوبين');
    var base = String(p.baseUrl).replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(base)) base = 'https://' + base;
    var q = template(p.question, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var res = await httpCall(ctx, { url: base + '/api/v1/prediction/' + encodeURIComponent(p.chatflowId), method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({ question: q }), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Flowise رفض الطلب: ' + (((out && out.message) || ('HTTP ' + res.status))), secrets));
    var text = (out && (out.text || out.answer || (out.json && JSON.stringify(out.json)))) || '';
    return ok({ text: scrub(String(text), secrets), raw: out, keyMasked: maskSecret(key) });
  }
};
export default node;
