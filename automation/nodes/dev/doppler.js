/* الأتمتة — Doppler
   GET 'https://api.doppler.com/v3/configs?project=' + encodeURIComponent(t(p.project))
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'doppler', group: 'برمجة', name: 'Doppler', icon: '□', color: '#1F2937',
  description: 'يسرد إعدادات مشروع في Doppler.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'dopplerKey' }",
    "{ key: 'project', label: 'المشروع', type: 'text', required: true, default: '' }"
  ],
  subtitle: function (p) { return 'Doppler'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'dopplerKey'] || secrets.dopplerKey || '';
    if (!key) return fail('مفتاح Doppler غير مضبوط — ضيفه من إعدادات المنصة (dopplerKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://api.doppler.com/v3/configs?project=' + encodeURIComponent(t(p.project)), method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Doppler رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { configs: (out && out.configs) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
