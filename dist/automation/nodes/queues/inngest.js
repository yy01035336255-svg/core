/* الأتمتة — Inngest (حدث)
   يبعت حدث لـ Inngest. مفتاح: inngestKey (Event Key).
   مخرج: {ok, data, error} — data = {sent, ids} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'inngest', group: 'أتمتة', name: 'Inngest (حدث)', icon: '🌀', color: '#5B5BD6',
  description: 'يبعت حدث لـ Inngest لتشغيل وظائف خلفية.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'inngestKey' },
    { key: 'eventName', label: 'اسم الحدث', type: 'text', required: true, default: '', placeholder: 'app/user.created' },
    { key: 'data', label: 'البيانات (JSON)', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.eventName) || 'Inngest'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'inngestKey'] || secrets.inngestKey || '';
    if (!key) return fail('مفتاح Inngest غير مضبوط — ضيفه من إعدادات المنصة (inngestKey)');
    if (!p.eventName) return fail('اسم الحدث مطلوب');
    var raw = template(p.data, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var payload = { name: p.eventName, data: safeParse(raw) };
    var res = await httpCall(ctx, { url: 'https://inn.gs/e/' + encodeURIComponent(key), method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), timeoutMs: 20000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Inngest رفض الحدث: ' + String(res.text || res.status).slice(0, 150), secrets));
    return ok({ sent: true, ids: (out && out.ids) || null, keyMasked: maskSecret(key) });
  }
};

function safeParse(s) { try { return JSON.parse(s); } catch (e) { return { text: s }; } }
export default node;
