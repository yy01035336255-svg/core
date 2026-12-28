/* الأتمتة — Bunny.net
   GET 'https://api.bunny.net/pullzone'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'bunny', group: 'سيرفرات', name: 'Bunny.net', icon: '◑', color: '#FF7A00',
  description: 'يسرد Pull Zones في Bunny.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'bunnyKey' }"
  ],
  subtitle: function (p) { return 'Bunny.net'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'bunnyKey'] || secrets.bunnyKey || '';
    if (!key) return fail('مفتاح Bunny.net غير مضبوط — ضيفه من إعدادات المنصة (bunnyKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://api.bunny.net/pullzone', method: 'GET',
      headers: { 'Content-Type': 'application/json', AccessKey: key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Bunny.net رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { zones: out }, keyMasked: maskSecret(key) });
  }
};
export default node;
