/* الأتمتة — npm Registry
   GET 'https://registry.npmjs.org/' + encodeURIComponent(t(p.packageName)).replace('%40','@')
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'npm', group: 'برمجة', name: 'npm Registry', icon: '⬢', color: '#CB3837',
  description: 'يجيب بيانات حزمة من npm.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'npmKey' }",
    "{ key: 'packageName', label: 'اسم الحزمة', type: 'text', required: true, default: '' }"
  ],
  subtitle: function (p) { return 'npm Registry'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'npmKey'] || secrets.npmKey || '';
    if (!key) return fail('مفتاح npm Registry غير مضبوط — ضيفه من إعدادات المنصة (npmKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://registry.npmjs.org/' + encodeURIComponent(t(p.packageName)).replace('%40','@'), method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('npm Registry رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { name: (out && out.name) || '', latest: (out && out['dist-tags'] && out['dist-tags'].latest) || '', description: (out && out.description) || '' }, keyMasked: maskSecret(key) });
  }
};
export default node;
