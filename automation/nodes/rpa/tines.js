/* الأتمتة — Tines (ويب هوك)
   يشغّل story في Tines عن طريق Webhook. مفتاح: tinesWebhook (الرابط كامل).
   مخرج: {ok, data, error} — data = {sent, body} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'tines', group: 'أتمتة', name: 'Tines (ويب هوك)', icon: '🦉', color: 'var(--ink, #1c1c1c)',
  description: 'يشغّل story على Tines عبر Webhook.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'tinesWebhook',
      help: 'رابط الـ Webhook كامل من Tines (فيه التوكن جواه).' },
    { key: 'payload', label: 'البيانات (JSON)', type: 'code', required: false, default: '{{input}}' }
  ],
  subtitle: function () { return 'Webhook'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var url = secrets[p.keyName || 'tinesWebhook'] || secrets.tinesWebhook || '';
    if (!url) return fail('رابط Webhook بتاع Tines غير مضبوط — ضيفه من إعدادات المنصة (tinesWebhook)');
    var raw = template(p.payload, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var res = await httpCall(ctx, { url: url, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: raw || '{}', timeoutMs: 30000 });
    if (res.error) return fail(scrub(res.error, secrets));
    if (!res.ok) return fail(scrub('Tines رفض الطلب: HTTP ' + res.status, secrets));
    return ok({ sent: true, body: parseJson(res.text).value, keyMasked: maskSecret(url) });
  }
};
export default node;
