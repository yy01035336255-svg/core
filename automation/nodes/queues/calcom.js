/* الأتمتة — Cal.com (حجز)
   يقرأ أنواع الحجوزات أو ينشئ حجزًا. مفتاح: calcomKey.
   مخرج: {ok, data, error} — data = {items|booking} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'calcom', group: 'أتمتة', name: 'Cal.com', icon: '📅', color: 'var(--ink, #1c1c1c)',
  description: 'يقرأ أنواع الحجز أو ينشئ حجزًا في Cal.com.', inputs: 1,
  outputs: [{ id: 'main', label: 'الناتج' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'calcomKey' },
    { key: 'operation', label: 'العملية', type: 'select', required: true, default: 'types',
      options: [{ value: 'types', label: 'أنواع الحجز' }, { value: 'bookings', label: 'الحجوزات' }] },
    { key: 'eventTypeId', label: 'معرّف نوع الحجز', type: 'number', required: false, default: 0 },
    { key: 'start', label: 'وقت البداية (ISO)', type: 'text', required: false, default: '' },
    { key: 'name', label: 'اسم صاحب الحجز', type: 'text', required: false, default: '' },
    { key: 'email', label: 'إيميل صاحب الحجز', type: 'text', required: false, default: '' }
  ],
  subtitle: function (p) { return (p && p.operation === 'bookings') ? 'حجوزات' : 'أنواع الحجز'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'calcomKey'] || secrets.calcomKey || '';
    if (!key) return fail('مفتاح Cal.com غير مضبوط — ضيفه من إعدادات المنصة (calcomKey)');
    var headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key };
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };

    if (p.operation === 'bookings') {
      var r = await httpCall(ctx, { url: 'https://api.cal.com/v2/bookings?take=20', method: 'GET', headers: headers, timeoutMs: 25000 });
      if (r.error) return fail(scrub(r.error, secrets));
      var o = parseJson(r.text).value;
      if (!r.ok) return fail(scrub('Cal.com رفض القراءة: HTTP ' + r.status, secrets));
      var items = (o && (o.data || o.bookings)) || [];
      return ok({ operation: 'bookings', items: items, count: items.length, keyMasked: maskSecret(key) });
    }

    if (!p.eventTypeId || !p.start) return fail('معرّف نوع الحجز ووقت البداية مطلوبين');
    var body = {
      eventTypeId: Number(p.eventTypeId),
      start: template(p.start, scope),
      attendee: { name: template(p.name, scope), email: template(p.email, scope), timeZone: 'Africa/Cairo', language: 'ar' }
    };
    var res = await httpCall(ctx, { url: 'https://api.cal.com/v2/bookings', method: 'POST', headers: headers, body: JSON.stringify(body), timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Cal.com رفض الحجز: ' + (((out && (out.error && out.error.message)) || ('HTTP ' + res.status))), secrets));
    return ok({ operation: 'book', booking: (out && out.data) || out, keyMasked: maskSecret(key) });
  }
};
export default node;
