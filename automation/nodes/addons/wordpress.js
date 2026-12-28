/* الأتمتة — WordPress (REST API)
   GET {url}/wp-json/wp/v2/posts — بعض المواقع محتاجة Basic (user:application password) */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'wordpress', group: 'سوشيال ميديا', name: 'WordPress — المقالات', icon: '●', color: '#21759b',
  description: 'بيقرا مقالات WordPress من الـREST API (وممكن بتطبيق باسورد).',
  inputs: 1, outputs: [{ id: 'main', label: 'المقالات' }], requiresKey: false,
  fields: [
    { key: 'url', label: 'رابط الموقع', type: 'text', required: true, default: 'https://example.com' },
    { key: 'username', label: 'اسم المستخدم (اختياري)', type: 'text', required: false, default: '' },
    { key: 'keyName', label: 'اسم سر التطبيق في الإعدادات (اختياري)', type: 'text', required: false, default: 'wordpressPassword' },
    { key: 'kind', label: 'المطلوب', type: 'select', required: true, default: 'posts', options: [
      { value: 'posts', label: 'المقالات' }, { value: 'pages', label: 'الصفحات' }] },
    { key: 'perPage', label: 'عدد النتائج', type: 'number', required: false, default: 10 },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.url ? 'WordPress · ' + p.url.replace(/^https?:\/\//, '') : 'WordPress'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط الموقع فاضي');
    var headers = { Accept: 'application/json' };
    var pass = secret(ctx.secrets, p, 'wordpressPassword');
    if (pass && p.username) headers.Authorization = 'Basic ' + btoa(String(p.username) + ':' + pass);
    var per = Math.max(1, Math.min(100, Number(p.perPage) || 10));
    var res = await call(ctx, {
      url: url + '/wp-json/wp/v2/' + (p.kind === 'pages' ? 'pages' : 'posts') + '?per_page=' + per, method: 'GET',
      headers: headers, timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('WordPress', res));
    var list = Array.isArray(res.json) ? res.json : [];
    return ok({
      count: list.length,
      items: list.map(function (x) {
        return { id: x.id, title: (x.title && (x.title.rendered || x.title)) || null, link: x.link, date: x.date, status: x.status };
      })
    });
  }
};
