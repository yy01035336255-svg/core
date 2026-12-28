/* الأتمتة — Zoom (اجتماع)
   ينشئ اجتماع Zoom ويرجّع رابط الانضمام. محتاج توكن OAuth (zoomToken).
   مخرج: {ok, data, error} — data = {id, joinUrl, startTime} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'zoom',
  group: 'تواصل',
  name: 'Zoom',
  icon: '🎥',
  color: '#2D8CFF',
  description: 'ينشئ اجتماع Zoom ويرجّع رابط الانضمام.',
  inputs: 1,
  outputs: [{ id: 'main', label: 'الاجتماع' }],
  requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'zoomToken' },
    { key: 'topic', label: 'الموضوع', type: 'text', required: true, default: 'اجتماع' },
    { key: 'startTime', label: 'وقت البداية (ISO)', type: 'text', required: false, default: '',
      placeholder: '2026-12-28T10:00:00Z', help: 'لو فاضي، الاجتماع يبدأ فورًا.' },
    { key: 'duration', label: 'المدة (دقيقة)', type: 'number', required: false, default: 30 },
    { key: 'timezone', label: 'المنطقة الزمنية', type: 'text', required: false, default: 'Africa/Cairo' },
    { key: 'agenda', label: 'الأجندة', type: 'code', required: false, default: '' }
  ],
  subtitle: function (p) { return (p && p.topic) || 'اجتماع Zoom'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'zoomToken'] || secrets.zoomToken || '';
    if (!token) return fail('توكن Zoom غير مضبوط — ضيفه من إعدادات المنصة (zoomToken)');
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var body = {
      topic: template(p.topic, scope),
      type: p.startTime ? 2 : 1,
      duration: Number(p.duration) || 30,
      timezone: p.timezone || 'Africa/Cairo'
    };
    if (p.startTime) body.start_time = template(p.startTime, scope);
    if (p.agenda) body.agenda = template(p.agenda, scope);

    var res = await httpCall(ctx, { url: 'https://api.zoom.us/v2/users/me/meetings', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(body), timeoutMs: 30000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Zoom رفض الطلب: ' + ((out && out.message) || ('HTTP ' + res.status)), secrets));
    return ok({ id: out && out.id, joinUrl: out && out.join_url, startTime: out && out.start_time, keyMasked: maskSecret(token) });
  }
};
export default node;
