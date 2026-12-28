/* الأتمتة — Google Meet (اجتماع)
   ينشئ اجتماع Meet عن طريق Calendar API (conferenceData) ويرجّع رابط الانضمام.
   مخرج: {ok, data, error} — data = {eventId, meetUrl, start} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'meet', group: 'تواصل', name: 'Google Meet', icon: '📹', color: '#00897B',
  description: 'ينشئ اجتماع Google Meet ويرجّع الرابط.', inputs: 1,
  outputs: [{ id: 'main', label: 'الاجتماع' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'googleToken' },
    { key: 'calendarId', label: 'التقويم', type: 'text', required: false, default: 'primary' },
    { key: 'summary', label: 'العنوان', type: 'text', required: true, default: 'اجتماع' },
    { key: 'start', label: 'البداية (ISO)', type: 'text', required: true, default: '', placeholder: '2026-12-28T10:00:00Z' },
    { key: 'end', label: 'النهاية (ISO)', type: 'text', required: true, default: '', placeholder: '2026-12-28T10:30:00Z' },
    { key: 'attendees', label: 'المدعوون', type: 'text', required: false, default: '', help: 'إيميلات مفصولة بفاصلة.' }
  ],
  subtitle: function (p) { return (p && p.summary) || 'اجتماع Meet'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'googleToken'] || secrets.googleToken || '';
    if (!token) return fail('توكن Google غير مضبوط — ضيفه من إعدادات المنصة (googleToken)');
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    if (!p.start || !p.end) return fail('وقت البداية والنهاية مطلوبين');
    var body = {
      summary: template(p.summary, scope),
      start: { dateTime: template(p.start, scope) },
      end: { dateTime: template(p.end, scope) },
      conferenceData: { createRequest: { requestId: 'meet-' + Date.now() + '-' + Math.floor(Math.random() * 1e6), conferenceSolutionKey: { type: 'hangoutsMeet' } } }
    };
    var list = String(p.attendees || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    if (list.length) body.attendees = list.map(function (e) { return { email: e }; });

    var url = 'https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent(p.calendarId || 'primary') + '/events?conferenceDataVersion=1';
    var res = await httpCall(ctx, { url: url, method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(body), timeoutMs: 30000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Meet رفض الطلب: ' + (((out && out.error && out.error.message) || ('HTTP ' + res.status))), secrets));
    var entry = (out && out.conferenceData && out.conferenceData.entryPoints || []).filter(function (e) { return e.entryPointType === 'video'; })[0];
    return ok({ eventId: out && out.id, meetUrl: (entry && entry.uri) || (out && out.hangoutLink) || null, start: out && out.start, keyMasked: maskSecret(token) });
  }
};
export default node;
