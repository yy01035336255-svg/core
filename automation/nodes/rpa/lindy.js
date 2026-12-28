/* الأتمتة — Lindy (webhook)
   يشغّل مهمة Lindy من رابط الـ webhook بتاعها. مفيش مفتاح: الرابط نفسه هو الصلاحية.
   مخرج: {ok, data, error} — data = {status, data} */
import { ok, fail, template, httpCall, parseJson, scrub } from '../_util.js';

var node = {
  id: 'lindy', group: 'أتمتة', name: 'Lindy', icon: '🎩', color: '#111827',
  description: 'يشغّل مهمة Lindy من رابط webhook.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: false,
  fields: [
    { key: 'webhookUrl', label: 'رابط الـ webhook', type: 'text', required: true, default: '' },
    { key: 'payload', label: 'الحمولة (JSON)', type: 'code', required: false, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.webhookUrl) ? 'webhook' : 'Lindy'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    if (!p.webhookUrl) return fail('رابط الـ webhook مطلوب');
    var raw = template(p.payload || '{{input}}', { input: ctx.input, vars: ctx.vars || {}, params: p });
    var body;
    if (raw && typeof raw === 'object') body = JSON.stringify(raw);
    else if (typeof raw === 'string' && raw.trim().charAt(0) === '{') { try { JSON.parse(raw); body = raw; } catch (e) { body = JSON.stringify({ input: raw }); } }
    else body = JSON.stringify({ input: raw });
    var res = await httpCall(ctx, { url: template(p.webhookUrl, { params: p }), method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: body, timeoutMs: 45000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Lindy رفض الطلب: HTTP ' + res.status, secrets));
    return ok({ status: res.status, data: out });
  }
};
export default node;
