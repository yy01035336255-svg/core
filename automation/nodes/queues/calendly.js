/* الأتمتة — Calendly (حجز)
   يقرأ أحداث Calendly المجدولة. مفتاح: calendlyToken.
   مخرج: {ok, data, error} — data = {items, count} */
import { ok, fail, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'calendly', group: 'أتمتة', name: 'Calendly', icon: '🗓️', color: '#006BFF',
  description: 'يقرأ الأحداث المجدولة في Calendly.', inputs: 1,
  outputs: [{ id: 'main', label: 'الأحداث' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'calendlyToken' },
    { key: 'count', label: 'عدد الأحداث', type: 'number', required: false, default: 20 },
    { key: 'status', label: 'الحالة', type: 'select', required: false, default: 'active',
      options: [{ value: 'active', label: 'نشط' }, { value: 'canceled', label: 'ملغي' }] }
  ],
  subtitle: function () { return 'أحداث Calendly'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'calendlyToken'] || secrets.calendlyToken || '';
    if (!token) return fail('توكن Calendly غير مضبوط — ضيفه من إعدادات المنصة (calendlyToken)');
    var headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token };

    var me = await httpCall(ctx, { url: 'https://api.calendly.com/users/me', method: 'GET', headers: headers, timeoutMs: 20000 });
    if (me.error) return fail(scrub(me.error, secrets));
    var meOut = parseJson(me.text).value;
    if (!me.ok || !meOut || !meOut.resource) return fail(scrub('Calendly رفض التوكن', secrets));
    var uri = meOut.resource.uri;

    var url = 'https://api.calendly.com/scheduled_events?user=' + encodeURIComponent(uri) +
      '&count=' + (Number(p.count) || 20) + '&status=' + encodeURIComponent(p.status || 'active');
    var res = await httpCall(ctx, { url: url, method: 'GET', headers: headers, timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Calendly رفض القراءة: HTTP ' + res.status, secrets));
    var items = (out && out.collection) || [];
    return ok({ items: items, count: items.length, keyMasked: maskSecret(token) });
  }
};
export default node;
