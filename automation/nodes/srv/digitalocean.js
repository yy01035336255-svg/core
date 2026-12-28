/* الأتمتة — DigitalOcean
   GET 'https://api.digitalocean.com/v2/' + String(t(p.path || 'droplets')).replace(/^\//, '')
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'digitalocean', group: 'سيرفرات', name: 'DigitalOcean', icon: '◇', color: '#0080FF',
  description: 'يسرد Droplets.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'doKey' }",
    "{ key: 'path', label: 'المسار', type: 'text', required: false, default: 'droplets' }"
  ],
  subtitle: function (p) { return 'DigitalOcean'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'doKey'] || secrets.doKey || '';
    if (!key) return fail('مفتاح DigitalOcean غير مضبوط — ضيفه من إعدادات المنصة (doKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://api.digitalocean.com/v2/' + String(t(p.path || 'droplets')).replace(/^\//, ''), method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('DigitalOcean رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
