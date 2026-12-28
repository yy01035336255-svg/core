/* الأتمتة — ConvertKit (Kit)
   GET https://api.convertkit.com/v3/subscribers — api_secret في الكويري */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'convertkit', group: 'إنتاجية', name: 'ConvertKit — المشتركين', icon: '○', color: '#fb6970',
  description: 'بيقرا مشتركين ConvertKit من الـAPI.',
  inputs: 1, outputs: [{ id: 'main', label: 'المشتركين' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم السر في الإعدادات', type: 'text', required: false, default: 'convertkitSecret', help: 'الـAPI Secret (مش الـAPI Key).' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'ConvertKit'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'convertkitSecret');
    if (!key) return fail('سر ConvertKit غير مضبوط — ضيفه من إعدادات المنصة (convertkitSecret)');
    var res = await call(ctx, {
      url: 'https://api.convertkit.com/v3/subscribers?api_secret=' + encodeURIComponent(key), method: 'GET',
      headers: { Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('ConvertKit', res));
    var list = (res.json && res.json.subscribers) || [];
    return ok({ count: list.length, total: (res.json && res.json.total_subscribers) || list.length, items: list.map(function (x) { return { id: x.id, email: x.email_address, state: x.state, created: x.created_at }; }) });
  }
};
