/* الأتمتة — Firebase RTDB
   GET t(p.url).replace(/\/$/, '') + '/' + String(t(p.path) || '/').replace(/^\//, '') + '.json?auth=' + encodeURIComponent(key)
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'firebase-rtdb', group: 'قواعد بيانات', name: 'Firebase RTDB', icon: '◇', color: '#FFCA28',
  description: 'يقرأ مسار من Firebase Realtime Database.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'firebaseDbToken' }",
    "{ key: 'url', label: 'رابط القاعدة', type: 'text', required: true, default: 'https://xxx.firebaseio.com' }",
    "{ key: 'path', label: 'المسار', type: 'text', required: true, default: '/' }"
  ],
  subtitle: function (p) { return 'Firebase RTDB'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'firebaseDbToken'] || secrets.firebaseDbToken || '';
    if (!key) return fail('مفتاح Firebase RTDB غير مضبوط — ضيفه من إعدادات المنصة (firebaseDbToken)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/' + String(t(p.path) || '/').replace(/^\//, '') + '.json?auth=' + encodeURIComponent(key), method: 'GET',
      headers: { 'Content-Type': 'application/json' }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Firebase RTDB رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { value: out }, keyMasked: maskSecret(key) });
  }
};
export default node;
