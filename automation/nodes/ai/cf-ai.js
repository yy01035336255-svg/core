/* الأتمتة — Cloudflare Workers AI
   POST 'https://api.cloudflare.com/client/v4/accounts/' + t(p.accountId) + '/ai/run/' + t(p.model || '@cf/black-forest-labs/flux-1-schnell') — مفتاح: cfAiToken.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'cf-ai', group: 'ذكاء اصطناعي', name: 'Cloudflare Workers AI', icon: '🟠', color: '#F38020',
  description: 'يشغّل موديل Cloudflare Workers AI.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'cfAiToken' }",
    "{ key: 'accountId', label: 'معرّف الحساب', type: 'text', required: true, default: '' }",
    "{ key: 'model', label: 'الموديل', type: 'text', required: false, default: '@cf/black-forest-labs/flux-1-schnell' }",
    "{ key: 'prompt', label: 'الوصف', type: 'code', required: true, default: '{{input}}' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'cfAiToken'] || secrets.cfAiToken || '';
    if (!key) return fail('مفتاح Cloudflare Workers AI غير مضبوط — ضيفه من إعدادات المنصة (cfAiToken)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    if (!p.accountId) return fail('معرّف حساب Cloudflare مطلوب');
    var body = { prompt: t(p.prompt || '{{input}}') };
    var res = await httpCall(ctx, { url: 'https://api.cloudflare.com/client/v4/accounts/' + t(p.accountId) + '/ai/run/' + t(p.model || '@cf/black-forest-labs/flux-1-schnell'), method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 90000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Cloudflare Workers AI رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail || out.message)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
