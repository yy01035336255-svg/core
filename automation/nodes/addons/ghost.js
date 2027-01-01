/* الأتمتة — Ghost (Content API)
   GET {url}/ghost/api/content/posts/?key={content_api_key} */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'ghost', group: 'سوشيال ميديا', name: 'Ghost — المقالات', icon: '●', color: 'var(--ink, #1c1c1c)',
  description: 'بيقرا مقالات Ghost من الـContent API.',
  inputs: 1, outputs: [{ id: 'main', label: 'المقالات' }], requiresKey: true,
  fields: [
    { key: 'url', label: 'رابط المدونة', type: 'text', required: true, default: 'https://blog.example.com' },
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'ghostKey', help: 'Content API key من Integrations.' },
    { key: 'limit', label: 'عدد النتائج', type: 'number', required: false, default: 10 },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.url ? 'Ghost · ' + p.url.replace(/^https?:\/\//, '') : 'Ghost'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'ghostKey');
    if (!key) return fail('مفتاح Ghost غير مضبوط — ضيفه من إعدادات المنصة (ghostKey)');
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط المدونة فاضي');
    var limit = Math.max(1, Math.min(100, Number(p.limit) || 10));
    var res = await call(ctx, {
      url: url + '/ghost/api/content/posts/?key=' + encodeURIComponent(key) + '&limit=' + limit, method: 'GET',
      headers: { Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Ghost', res));
    var list = (res.json && res.json.posts) || [];
    return ok({ count: list.length, items: list.map(function (x) { return { id: x.id, title: x.title, url: x.url, published: x.published_at, status: x.status }; }) });
  }
};
