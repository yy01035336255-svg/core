/* الأتمتة — Langfuse
   POST t(p.host || 'https://cloud.langfuse.com') + '/api/public/ingestion' — مفتاح: langfusePublicKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'langfuse', group: 'ذكاء اصطناعي', name: 'Langfuse', icon: '🪵', color: '#0F172A',
  description: 'يسجّل تتبّع (trace) في Langfuse.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح (public)', type: 'text', required: false, default: 'langfusePublicKey' },
    { key: 'secretKeyName', label: 'اسم المفتاح السري', type: 'text', required: false, default: 'langfuseSecretKey' },
    { key: 'host', label: 'المضيف', type: 'text', required: false, default: 'https://cloud.langfuse.com' },
    { key: 'name', label: 'اسم التتبّع', type: 'text', required: true, default: 'automation-run' }
  ],
  subtitle: function (p) { return 'Langfuse'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'langfusePublicKey'] || secrets.langfusePublicKey || '';
    if (!key) return fail('مفتاح Langfuse غير مضبوط — ضيفه من إعدادات المنصة (langfusePublicKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var sk = secrets[p.secretKeyName || 'langfuseSecretKey'] || '';
    if (!sk) return fail('المفتاح السري لـ Langfuse غير مضبوط (langfuseSecretKey)');
    var basic = 'Basic ' + btoa(key + ':' + sk);
    var body = { batch: [{ id: 'evt-' + Date.now(), type: 'trace-create', timestamp: new Date().toISOString(),
      body: { id: 'trace-' + Date.now(), name: t(p.name || 'automation-run'), input: ctx.input || null } }] };
    var res = await httpCall(ctx, { url: t(p.host || 'https://cloud.langfuse.com') + '/api/public/ingestion', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: basic }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Langfuse رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { success: (out && out.successes) || [], errors: (out && out.errors) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
