/* الأتمتة — Diffbot
   GET https://api.diffbot.com/v3/article?token=...&url=... — بيرجّع محتوى الصفحة منظّم */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'diffbot', group: 'بيانات', name: 'Diffbot — استخراج مقال', icon: '◇', color: '#00b0ff',
  description: 'بيستخرج عنوان ومحتوى أي مقال من رابطه عن طريق Diffbot.',
  inputs: 1, outputs: [{ id: 'main', label: 'المقال' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم التوكن في الإعدادات', type: 'text', required: false, default: 'diffbotToken' },
    { key: 'url', label: 'رابط المقال', type: 'text', required: true, default: '{{input.url}}' },
    { key: 'api', label: 'نوع الاستخراج', type: 'select', required: true, default: 'article', options: [
      { value: 'article', label: 'مقال' }, { value: 'product', label: 'منتج' }, { value: 'analyze', label: 'تحليل عام' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 60000 }
  ],
  subtitle: function (p) { return p && p.url ? 'Diffbot · ' + String(p.url).slice(0, 40) : 'Diffbot'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var token = secret(ctx.secrets, p, 'diffbotToken');
    if (!token) return fail('توكن Diffbot غير مضبوط — ضيفه من إعدادات المنصة (diffbotToken)');
    var target = tpl(ctx, p.url);
    if (!target) return fail('رابط المقال فاضي');
    var api = ['article', 'product', 'analyze'].indexOf(p.api) >= 0 ? p.api : 'article';
    var res = await call(ctx, {
      url: 'https://api.diffbot.com/v3/' + api + '?token=' + encodeURIComponent(token) + '&url=' + encodeURIComponent(target),
      method: 'GET', headers: { Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 60000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Diffbot', res));
    if (res.json && res.json.error) return fail('Diffbot: ' + (res.json.errorMsg || res.json.error));
    var obj = (res.json && res.json.objects && res.json.objects[0]) || {};
    return ok({ title: obj.title, type: obj.type, text: String(obj.text || '').slice(0, 20000), url: obj.pageUrl || target });
  }
};
