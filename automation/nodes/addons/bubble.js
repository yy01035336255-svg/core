/* الأتمتة — Bubble (Data API)
   GET https://{app}.bubbleapps.io/api/1.1/obj/{type} — Bearer (اختياري) */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'bubble', group: 'إنتاجية', name: 'Bubble — البيانات', icon: '○', color: '#0d6efd',
  description: 'بيقرا سجلات أي نوع (thing) من تطبيق Bubble عبر الـData API.',
  inputs: 1, outputs: [{ id: 'main', label: 'السجلات' }], requiresKey: false,
  fields: [
    { key: 'url', label: 'رابط التطبيق', type: 'text', required: true, default: 'https://myapp.bubbleapps.io', help: 'أو دومينك المخصص.' },
    { key: 'type', label: 'اسم النوع', type: 'text', required: true, default: 'user' },
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات (اختياري)', type: 'text', required: false, default: 'bubbleKey', help: 'لو فعّلت «Private app» في Bubble.' },
    { key: 'limit', label: 'عدد النتائج', type: 'number', required: false, default: 20 },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.type ? 'Bubble · ' + p.type : 'Bubble'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط التطبيق فاضي');
    var type = tpl(ctx, p.type);
    if (!type) return fail('اسم النوع مطلوب');
    var headers = { Accept: 'application/json' };
    var key = secret(ctx.secrets, p, 'bubbleKey');
    if (key) headers.Authorization = 'Bearer ' + key;
    var limit = Math.max(1, Math.min(100, Number(p.limit) || 20));
    var res = await call(ctx, {
      url: url + '/api/1.1/obj/' + encodeURIComponent(type) + '?limit=' + limit, method: 'GET',
      headers: headers, timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Bubble', res));
    var list = (res.json && res.json.response && res.json.response.results) || [];
    return ok({ count: list.length, remaining: res.json && res.json.response && res.json.response.remaining, items: list.slice(0, 50) });
  }
};
