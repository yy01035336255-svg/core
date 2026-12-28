/* الأتمتة — You.com (Search API)
   GET https://api.ydc-index.io/search?query=... — هيدر X-API-Key */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'you-com', group: 'ذكاء اصطناعي', name: 'You.com — بحث', icon: '◆', color: '#6b21a8',
  description: 'بيدوّر على الويب بنتايج مختصرة عبر You.com Search API.',
  inputs: 1, outputs: [{ id: 'main', label: 'النتايج' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'youcomKey' },
    { key: 'query', label: 'كلمة البحث', type: 'text', required: true, default: '{{input.query}}' },
    { key: 'count', label: 'عدد النتايج', type: 'number', required: false, default: 5 },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.query ? 'You.com · ' + String(p.query).slice(0, 30) : 'You.com'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'youcomKey');
    if (!key) return fail('مفتاح You.com غير مضبوط — ضيفه من إعدادات المنصة (youcomKey)');
    var q = tpl(ctx, p.query);
    if (!q) return fail('كلمة البحث فاضية');
    var res = await call(ctx, {
      url: 'https://api.ydc-index.io/search?query=' + encodeURIComponent(q) + '&count=' + Math.max(1, Math.min(20, Number(p.count) || 5)),
      method: 'GET', headers: { 'X-API-Key': key, Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('You.com', res));
    var list = (res.json && (res.json.hits || res.json.results)) || [];
    return ok({ count: list.length, items: list.map(function (h) { return { title: h.title, url: h.url, snippet: (h.snippets && h.snippets[0]) || h.description || null }; }) });
  }
};
