/* الأتمتة — Clipdrop (صورة من نص)
   POST https://clipdrop-api.co/text-to-image/v1 — هيدر x-api-key — multipart */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'clipdrop', group: 'ذكاء اصطناعي', name: 'Clipdrop — صورة من نص', icon: '◆', color: '#0f172a',
  description: 'بيولّد صورة من وصف نصي عبر Clipdrop.',
  inputs: 1, outputs: [{ id: 'main', label: 'الصورة' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'clipdropKey' },
    { key: 'prompt', label: 'وصف الصورة', type: 'code', required: true, default: '{{input.prompt}}' },
    { key: 'aspect', label: 'المقاس', type: 'select', required: false, default: '1:1', options: [
      { value: '1:1', label: 'مربع' }, { value: '16:9', label: 'عرضي' }, { value: '9:16', label: 'طولي' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 60000 }
  ],
  subtitle: function () { return 'Clipdrop'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'clipdropKey');
    if (!key) return fail('مفتاح Clipdrop غير مضبوط — ضيفه من إعدادات المنصة (clipdropKey)');
    var prompt = tpl(ctx, p.prompt);
    if (!prompt) return fail('وصف الصورة فاضي');
    if (typeof FormData !== 'function') return fail('Clipdrop محتاج FormData — شغّل العقدة من محرك السيرفر أو المتصفح');
    var form = new FormData();
    form.append('prompt', prompt);
    form.append('aspect_ratio', p.aspect || '1:1');
    var res = await call(ctx, {
      url: 'https://clipdrop-api.co/text-to-image/v1', method: 'POST',
      headers: { 'x-api-key': key }, body: form, timeoutMs: Number(p.timeoutMs) || 60000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Clipdrop', res));
    return ok({ contentType: 'image/png', bytes: (res.text || '').length });
  }
};
