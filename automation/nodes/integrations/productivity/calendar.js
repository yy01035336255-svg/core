/* الأتمتة — Google Calendar: إنشاء حدث، قراءة أحداث. توكن googleToken. */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';
import { netError, apiError, pick, num } from '../_lib.js';

var API = 'https://www.googleapis.com/calendar/v3/calendars/';
var HINTS = { 401: 'توكن Google مش صالح أو انتهى — جدّده من إعدادات اللوحة.', 403: 'التوكن مش معاه صلاحية على التقويم.', 404: 'التقويم مش موجود.' };

var node = {
 id: 'calendar',
 group: 'إنتاجية',
 name: 'Google Calendar',
 icon: '📅',
 color: '#4285f4',
 description: 'يعمل حدث في التقويم أو يقرأ الأحداث في مدى.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'create',
 options: [{ value: 'create', label: 'حدث جديد' }, { value: 'list', label: 'قراءة أحداث' }] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'googleToken' },
 { key: 'calendarId', label: 'التقويم', type: 'text', required: false, default: 'primary', help: 'primary أو إيميل التقويم.' },
 { key: 'summary', label: 'عنوان الحدث', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'start', label: 'البداية', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'create' },
 placeholder: '2026-12-28T10:00:00' },
 { key: 'end', label: 'النهاية', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'create' },
 placeholder: '2026-12-28T11:00:00' },
 { key: 'timeZone', label: 'المنطقة الزمنية', type: 'text', required: false, default: 'Africa/Cairo' },
 { key: 'description', label: 'تفاصيل', type: 'code', required: false, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'location', label: 'المكان', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'attendees', label: 'المدعوون', type: 'text', required: false, default: '',
 showIf: { field: 'mode', equals: 'create' }, help: 'إيميلات مفصولة بفواصل.' },
 { key: 'timeMin', label: 'من', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'list' },
 help: 'فاضي = من دلوقتي.' },
 { key: 'timeMax', label: 'لـ', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'list' },
 help: 'فاضي = ٧ أيام قدام.' },
 { key: 'maxResults', label: 'أقصى عدد', type: 'number', required: false, default: 10, showIf: { field: 'mode', equals: 'list' } }
 ],

 subtitle: function (p) {
 if (!p) return 'التقويم';
 return p.mode === 'list' ? 'قراءة أحداث' : (p.summary || 'حدث جديد');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'googleToken';
 var token = pick(secrets, [keyName, 'googleToken']);
 if (!token) return fail('مفتاح Google مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var cal = encodeURIComponent(template(p.calendarId || 'primary', scope).trim() || 'primary');
 var tz = template(p.timeZone || 'Africa/Cairo', scope).trim() || 'Africa/Cairo';
 var base = API + cal + '/events';
 var auth = { Authorization: 'Bearer ' + token };

 if ((p.mode || 'create') === 'create') {
 var summary = template(p.summary, scope).trim();
 if (!summary) return fail('عنوان الحدث مطلوب');
 var start = template(p.start, scope).trim();
 var end = template(p.end, scope).trim();
 if (!start || !end) return fail('وقت البداية والنهاية مطلوبين');
 var payload = { summary: summary, start: { dateTime: start, timeZone: tz }, end: { dateTime: end, timeZone: tz } };
 var desc = template(p.description || '', scope);
 if (String(desc).trim()) payload.description = desc;
 var loc = template(p.location || '', scope).trim();
 if (loc) payload.location = loc;
 var att = template(p.attendees || '', scope).split(',').map(function (e) { return e.trim(); }).filter(Boolean);
 if (att.length) payload.attendees = att.map(function (e) { return { email: e }; });

 var res = await httpCall(ctx, { url: base, method: 'POST',
 headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json; charset=UTF-8' },
 body: JSON.stringify(payload), timeoutMs: 30000 });
 if (res.error) return fail(netError(scrub(res.error, secrets), 'Google Calendar'));
 var body = parseJson(res.text).value;
 if (!res.ok) return apiError('Calendar', res, body, secrets, HINTS);
 return ok({ created: true, eventId: (body && body.id) || null, title: summary,
 start: (body && body.start) || payload.start, link: (body && body.htmlLink) || null, keyMasked: maskSecret(token) });
 }

 var now = new Date();
 var min = template(p.timeMin || '', scope).trim() || now.toISOString();
 var max = template(p.timeMax || '', scope).trim() || new Date(now.getTime() + 7 * 86400000).toISOString();
 var url = base + '?timeMin=' + encodeURIComponent(min) + '&timeMax=' + encodeURIComponent(max) +
 '&maxResults=' + Math.min(50, Math.max(1, num(p.maxResults, 10))) + '&singleEvents=true&orderBy=startTime';
 var lres = await httpCall(ctx, { url: url, method: 'GET', headers: auth, timeoutMs: 30000 });
 if (lres.error) return fail(netError(scrub(lres.error, secrets), 'Google Calendar'));
 var lbody = parseJson(lres.text).value;
 if (!lres.ok) return apiError('Calendar', lres, lbody, secrets, HINTS);
 var items = (lbody && lbody.items) || [];
 return ok({ count: items.length, from: min, to: max, events: items.map(function (e) {
 return { id: e.id, title: e.summary || '', start: (e.start && (e.start.dateTime || e.start.date)) || '',
 end: (e.end && (e.end.dateTime || e.end.date)) || '', location: e.location || '',
 attendees: (e.attendees || []).map(function (a) { return a.email; }), link: e.htmlLink || null };
 }) });
 }
};

export default node;
