/* الأتمتة — Svix (ويب هوك)
   يبعت رسالة webhook عبر Svix. مفتاح: svixToken + App ID.
   مخرج: {ok, data, error} — data = {sent, id} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'svix', group: 'أتمتة', name: 'Svix (ويب هوك)', icon: '📬', color: '#FF6B35',
  description: 'يبعت webhook موقّع عبر Svix.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'svixToken' },
    { key: 'appId', label: 'App ID', type: 'text', required: true, default: '' },
    { key: 'eventType', label: 'نوع الحدث', type: 'text', required: true, default: 'event.created' },
    { key: 'payload', label: 'البيانات (JSON)', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.eventType) || 'Svix'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'svixToken'] || secrets.svixToken || '';
    if (!token) return fail('توكن Svix غير مضبوط — ضيفه من إعدادات المنصة (svixToken)');
    if (!p.appId) return fail('App ID مطلوب');
    var raw = template(p.payload, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var body = { eventType: p.eventType || 'event.created', payload: safeParse(raw) };
    var res = await httpCall(ctx, { url: 'https://api.svix.com/api/v1/app/' + encodeURIComponent(p.appId) + '/msg/', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(body), timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Svix رفض الرسالة: ' + (((out && (out.detail || out.message)) || ('HTTP ' + res.status))), secrets));
    return ok({ sent: true, id: (out && out.id) || null, keyMasked: maskSecret(token) });
  }
};

function safeParse(s) { try { return JSON.parse(s); } catch (e) { return { text: s }; } }
export default node;
