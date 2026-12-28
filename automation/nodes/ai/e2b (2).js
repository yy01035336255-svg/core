/* الأتمتة — E2B
   POST 'https://api.e2b.dev/sandboxes' — مفتاح: e2bKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'e2b', group: 'برمجة', name: 'E2B', icon: '📦', color: '#7C3AED',
  description: 'ينشئ sandbox كود ويعرض معرّفه.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'e2bKey' },
    { key: 'template', label: 'القالب', type: 'text', required: true, default: 'base' },
    { key: 'timeout', label: 'المهلة (ثانية)', type: 'number', required: false, default: 300 }
  ],
  subtitle: function (p) { return 'E2B'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'e2bKey'] || secrets.e2bKey || '';
    if (!key) return fail('مفتاح E2B غير مضبوط — ضيفه من إعدادات المنصة (e2bKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { templateID: t(p.template || 'base'), timeout: Number(p.timeout || 300) };
    var res = await httpCall(ctx, { url: 'https://api.e2b.dev/sandboxes', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('E2B رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
