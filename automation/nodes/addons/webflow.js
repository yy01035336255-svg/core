/* الأتمتة — Webflow (Data API v2)
   GET https://api.webflow.com/v2/sites — Bearer */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'webflow', group: 'سوشيال ميديا', name: 'Webflow — المواقع', icon: '●', color: '#4353ff',
  description: 'بيقرا مواقع Webflow من الـAPI.',
  inputs: 1, outputs: [{ id: 'main', label: 'المواقع' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'webflowKey' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'Webflow'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'webflowKey');
    if (!key) return fail('مفتاح Webflow غير مضبوط — ضيفه من إعدادات المنصة (webflowKey)');
    var res = await call(ctx, { url: 'https://api.webflow.com/v2/sites', method: 'GET', headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Webflow', res));
    var list = (res.json && (res.json.sites || res.json)) || [];
    if (!Array.isArray(list)) list = [];
    return ok({ count: list.length, items: list.map(function (s) { return { id: s.id, name: s.displayName || s.name, shortName: s.shortName, lastPublished: s.lastPublished }; }) });
  }
};
