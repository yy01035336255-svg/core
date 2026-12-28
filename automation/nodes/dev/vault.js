/* الأتمتة — HashiCorp Vault
   GET t(p.url).replace(/\/$/, '') + '/v1/' + String(t(p.path)).replace(/^\//, '')
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'vault', group: 'برمجة', name: 'HashiCorp Vault', icon: '⬢', color: '#1F2937',
  description: 'يقرأ سرًا من Vault.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'vaultKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://vault.example.com' }",
    "{ key: 'path', label: 'المسار', type: 'text', required: true, default: 'secret/data/app' }"
  ],
  subtitle: function (p) { return 'HashiCorp Vault'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'vaultKey'] || secrets.vaultKey || '';
    if (!key) return fail('مفتاح HashiCorp Vault غير مضبوط — ضيفه من إعدادات المنصة (vaultKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/v1/' + String(t(p.path)).replace(/^\//, ''), method: 'GET',
      headers: { 'Content-Type': 'application/json', 'X-Vault-Token': key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('HashiCorp Vault رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
