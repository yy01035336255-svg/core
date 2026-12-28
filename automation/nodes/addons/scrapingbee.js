/* الأتمتة — ScrapingBee
   GET https://app.scrapingbee.com/api/v1/?api_key=...&url=... — بيرجّع HTML الصفحة */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'scrapingbee', group: 'بيانات', name: 'ScrapingBee — سحب صفحة', icon: '◇', color: '#f9c74f',
  description: 'بيجيب HTML أي صفحة عن طريق ScrapingBee (بيعدّي الحماية والجيو).',
  inputs: 1, outputs: [{ id: 'main', label: 'HTML' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'scrapingbeeKey' },
    { key: 'url', label: 'رابط الصفحة', type: 'text', required: true, default: '{{input.url}}' },
    { key: 'render', label: 'تشغيل JavaScript', type: 'boolean', required: false, default: false },
    { key: 'country', label: 'الدولة (اختياري)', type: 'text', required: false, default: '' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 60000 }
  ],
  subtitle: function (p) { return p && p.url ? 'ScrapingBee · ' + String(p.url).slice(0, 40) : 'ScrapingBee'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'scrapingbeeKey');
    if (!key) return fail('مفتاح ScrapingBee غير مضبوط — ضيفه من إعدادات المنصة (scrapingbeeKey)');
    var target = tpl(ctx, p.url);
    if (!target) return fail('رابط الصفحة فاضي');
    var url = 'https://app.scrapingbee.com/api/v1/?api_key=' + encodeURIComponent(key) + '&url=' + encodeURIComponent(target);
    if (p.render) url += '&render_js=true';
    if (p.country) url += '&country_code=' + encodeURIComponent(p.country);
    var res = await call(ctx, { url: url, method: 'GET', headers: { Accept: 'text/html' }, timeoutMs: Number(p.timeoutMs) || 60000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('ScrapingBee', res));
    return ok({ url: target, bytes: String(res.text || '').length, html: String(res.text || '').slice(0, 20000) });
  }
};
