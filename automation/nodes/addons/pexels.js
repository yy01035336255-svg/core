/* الأتمتة — Pexels
   GET https://api.pexels.com/v1/search?query=... — هيدر Authorization: {api key} */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'pexels', group: 'سوشيال ميديا', name: 'Pexels — صور وفيديو', icon: '●', color: '#05a081',
  description: 'بيدوّر على صور أو فيديو مجاني في Pexels.',
  inputs: 1, outputs: [{ id: 'main', label: 'النتايج' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'pexelsKey' },
    { key: 'query', label: 'كلمة البحث', type: 'text', required: true, default: '{{input.query}}' },
    { key: 'kind', label: 'النوع', type: 'select', required: true, default: 'photos', options: [
      { value: 'photos', label: 'صور' }, { value: 'videos', label: 'فيديو' }] },
    { key: 'perPage', label: 'العدد', type: 'number', required: false, default: 10 },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.query ? 'Pexels · ' + p.query : 'Pexels'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'pexelsKey');
    if (!key) return fail('مفتاح Pexels غير مضبوط — ضيفه من إعدادات المنصة (pexelsKey)');
    var q = tpl(ctx, p.query);
    if (!q) return fail('كلمة البحث فاضية');
    var kind = p.kind === 'videos' ? 'videos' : 'photos';
    var url = 'https://api.pexels.com/v1/' + (kind === 'videos' ? 'videos' : '') + (kind === 'videos' ? '/search' : 'search') + '?query=' + encodeURIComponent(q) + '&per_page=' + Math.max(1, Math.min(80, Number(p.perPage) || 10));
    var res = await call(ctx, { url: url, method: 'GET', headers: { Authorization: key, Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Pexels', res));
    var list = (res.json && (res.json.photos || res.json.videos)) || [];
    return ok({
      count: list.length,
      items: list.map(function (x) {
        return kind === 'videos'
          ? { id: x.id, duration: x.duration, url: x.url, preview: x.image, author: x.user && x.user.name }
          : { id: x.id, alt: x.alt, small: x.src && x.src.medium, full: x.src && x.src.original, author: x.photographer };
      })
    });
  }
};
