/* الأتمتة — Unsplash
   GET https://api.unsplash.com/search/photos?query=... — Bearer (Access Key) */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'unsplash', group: 'سوشيال ميديا', name: 'Unsplash — صور', icon: '●', color: 'var(--ink, #1c1c1c)',
  description: 'بيدوّر على صور مجانية في Unsplash ويرجّع روابطها.',
  inputs: 1, outputs: [{ id: 'main', label: 'الصور' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'unsplashKey', help: 'Access Key من تطبيق Unsplash.' },
    { key: 'query', label: 'كلمة البحث', type: 'text', required: true, default: '{{input.query}}' },
    { key: 'perPage', label: 'عدد الصور', type: 'number', required: false, default: 10 },
    { key: 'orientation', label: 'الاتجاه', type: 'select', required: false, default: '', options: [
      { value: '', label: 'أي حاجة' }, { value: 'landscape', label: 'عرضي' }, { value: 'portrait', label: 'طولي' }, { value: 'squarish', label: 'مربع' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.query ? 'Unsplash · ' + p.query : 'Unsplash'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'unsplashKey');
    if (!key) return fail('مفتاح Unsplash غير مضبوط — ضيفه من إعدادات المنصة (unsplashKey)');
    var q = tpl(ctx, p.query);
    if (!q) return fail('كلمة البحث فاضية');
    var url = 'https://api.unsplash.com/search/photos?query=' + encodeURIComponent(q) + '&per_page=' + Math.max(1, Math.min(30, Number(p.perPage) || 10));
    if (p.orientation) url += '&orientation=' + encodeURIComponent(p.orientation);
    var res = await call(ctx, { url: url, method: 'GET', headers: { Authorization: 'Client-ID ' + key, Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Unsplash', res));
    var list = (res.json && res.json.results) || [];
    return ok({
      count: list.length,
      items: list.map(function (x) { return { id: x.id, alt: x.alt_description || x.description, small: x.urls && x.urls.small, full: x.urls && x.urls.full, author: x.user && x.user.name }; })
    });
  }
};
