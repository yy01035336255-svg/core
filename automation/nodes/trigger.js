/* الأتمتة — عقدة ١: المُشغِّل (Trigger)
   بداية المسار: يدوي، جدولة (كل ساعة / كل يوم / cron)، أو ويب هوك.
   مخرج: {ok, data, error} — data = {startedBy, at, payload, schedule?} */
import { ok, fail, parseJson } from './_util.js';

var WEEKDAYS = [
  { value: '0', label: 'الأحد' }, { value: '1', label: 'الاثنين' }, { value: '2', label: 'الثلاثاء' },
  { value: '3', label: 'الأربعاء' }, { value: '4', label: 'الخميس' }, { value: '5', label: 'الجمعة' },
  { value: '6', label: 'السبت' }
];

var node = {
  id: 'trigger',
  group: 'trigger',
  name: 'المُشغِّل',
  icon: '⚡',
  color: '#f59e0b',
  description: 'يبدأ تشغيل المسار: يدويًا، بجدولة زمنية، أو عن طريق ويب هوك.',
  inputs: 0,
  outputs: [{ id: 'main', label: 'بداية' }],
  fields: [
    { key: 'mode', label: 'طريقة التشغيل', type: 'select', required: true, default: 'manual',
      options: [{ value: 'manual', label: 'يدوي' }, { value: 'schedule', label: 'جدولة' }, { value: 'webhook', label: 'ويب هوك' }] },
    { key: 'preset', label: 'التكرار', type: 'select', required: true, default: 'hourly',
      options: [{ value: 'hourly', label: 'كل ساعة' }, { value: 'daily', label: 'كل يوم' },
                { value: 'weekly', label: 'كل أسبوع' }, { value: 'cron', label: 'تعبير cron' }],
      showIf: { field: 'mode', equals: 'schedule' } },
    { key: 'time', label: 'الوقت (HH:MM)', type: 'text', required: false, default: '09:00', placeholder: '09:00',
      showIf: { field: 'preset', in: ['daily', 'weekly'] } },
    { key: 'weekday', label: 'اليوم', type: 'select', required: false, default: '0', options: WEEKDAYS,
      showIf: { field: 'preset', equals: 'weekly' } },
    { key: 'cron', label: 'تعبير cron', type: 'text', required: true, default: '0 * * * *',
      placeholder: 'دقيقة ساعة يوم شهر أسبوع', help: 'مثال: 0 9 * * * = كل يوم ٩ صباحًا',
      showIf: { field: 'preset', equals: 'cron' } },
    { key: 'timezone', label: 'المنطقة الزمنية', type: 'text', required: false, default: 'Africa/Cairo',
      showIf: { field: 'mode', equals: 'schedule' } },
    { key: 'payload', label: 'بيانات البداية (JSON)', type: 'code', required: false, default: '',
      placeholder: '{"text":"مرحبا"}', help: 'اختياري — تُمرَّر كمدخل للمسار.' },
    { key: 'webhookSecret', label: 'سر الويب هوك', type: 'password', required: false, default: '',
      help: 'لو محدد، لازم ييجي في هيدر x-webhook-secret.',
      showIf: { field: 'mode', equals: 'webhook' } }
  ],

  /* المحرك بيقرأ دي عشان يسجّل الجدولة */
  schedule: function (params) {
    var p = params || {};
    if (p.mode !== 'schedule') return null;
    var tz = p.timezone || 'Africa/Cairo';
    if (p.preset === 'hourly') return { kind: 'interval', minutes: 60, timezone: tz };
    if (p.preset === 'daily') return { kind: 'cron', expr: minuteHour(p.time, 'daily'), timezone: tz };
    if (p.preset === 'weekly') return { kind: 'cron', expr: minuteHour(p.time, 'weekly', p.weekday), timezone: tz };
    if (p.preset === 'cron') return { kind: 'cron', expr: String(p.cron || '0 * * * *').trim(), timezone: tz };
    return null;
  },

  /* وصف قصير يظهر على الكانفاس */
  subtitle: function (params) {
    var p = params || {};
    if (p.mode === 'manual') return 'يدوي';
    if (p.mode === 'webhook') return 'ويب هوك';
    if (p.preset === 'hourly') return 'كل ساعة';
    if (p.preset === 'daily') return 'كل يوم ' + (p.time || '09:00');
    if (p.preset === 'weekly') return 'كل أسبوع ' + (p.time || '09:00');
    return 'cron: ' + (p.cron || '');
  },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var mode = p.mode || 'manual';
    var at = new Date().toISOString();

    if (mode === 'manual') {
      var payload = ctx.input == null ? null : ctx.input;
      if (p.payload && String(p.payload).trim()) {
        var parsed = parseJson(p.payload);
        if (!parsed.ok) return fail('بيانات البداية مش JSON صالح');
        payload = parsed.value;
      }
      return ok({ startedBy: 'manual', at: at, payload: payload });
    }

    if (mode === 'schedule') {
      var sched = node.schedule(p);
      if (!sched) return fail('إعدادات الجدولة ناقصة');
      return ok({ startedBy: 'schedule', at: at, schedule: sched, payload: ctx.input == null ? null : ctx.input });
    }

    var req = (ctx && ctx.request) || {};
    var headers = req.headers || {};
    var secret = String(p.webhookSecret || '');
    var given = headerOf(headers, 'x-webhook-secret');
    if (secret && given !== secret) return fail('سر الويب هوك غير مطابق', { startedBy: 'webhook' });
    return ok({
      startedBy: 'webhook',
      at: at,
      method: req.method || 'POST',
      query: req.query || {},
      headers: headers,
      payload: ctx.input == null ? null : ctx.input
    });
  }
};

function pad(n) { return String(n).padStart(2, '0'); }

function minuteHour(time, preset, weekday) {
  var m = /^(\d{1,2}):(\d{2})$/.exec(String(time || '09:00').trim());
  var hh = m ? Number(m[1]) : 9;
  var mm = m ? Number(m[2]) : 0;
  if (hh < 0 || hh > 23) hh = 9;
  if (mm < 0 || mm > 59) mm = 0;
  if (preset === 'weekly') return mm + ' ' + hh + ' * * ' + (weekday == null ? '0' : String(weekday));
  return mm + ' ' + hh + ' * * *';
}

function headerOf(headers, name) {
  var want = String(name).toLowerCase();
  var keys = Object.keys(headers || {});
  for (var i = 0; i < keys.length; i++) if (keys[i].toLowerCase() === want) return headers[keys[i]];
  return '';
}

export default node;
