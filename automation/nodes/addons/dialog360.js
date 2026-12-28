/* الأتمتة — 360dialog (WhatsApp Business API)
   POST https://waba-v2.360dialog.io/messages — هيدر D360-API-KEY
   رسالة نص بسيطة. القالب الجاهز في عقدة whatsapp-template. */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'dialog360', group: 'تواصل', name: '360dialog — رسالة واتساب', icon: '■', color: '#f97316',
  description: 'بيبعت رسالة واتساب نصية عبر 360dialog (WhatsApp Business API).',
  inputs: 1, outputs: [{ id: 'main', label: 'النتيجة' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'dialog360Key' },
    { key: 'to', label: 'رقم المستلم (بدولته)', type: 'text', required: true, default: '{{input.phone}}', help: 'زي 201234567890 من غير + أو 00' },
    { key: 'text', label: 'نص الرسالة', type: 'code', required: true, default: '{{input.text}}' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.to ? '360dialog → ' + p.to : '360dialog'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'dialog360Key');
    if (!key) return fail('مفتاح 360dialog غير مضبوط — ضيفه من إعدادات المنصة (dialog360Key)');
    var to = String(tpl(ctx, p.to)).replace(/[^\d]/g, '');
    if (!to) return fail('رقم المستلم فاضي');
    var body = { messaging_product: 'whatsapp', recipient_type: 'individual', to: to, type: 'text', text: { body: tpl(ctx, p.text) } };
    var res = await call(ctx, {
      url: 'https://waba-v2.360dialog.io/messages', method: 'POST',
      headers: { 'D360-API-KEY': key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('360dialog', res));
    var msg = res.json && res.json.messages && res.json.messages[0];
    return ok({ messageId: (msg && msg.id) || null, to: to });
  }
};
