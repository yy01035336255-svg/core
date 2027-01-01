/* الأتمتة — Drone CI
   GET t(p.url).replace(/\/$/, '') + '/api/user/repos'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'drone', group: 'برمجة', name: 'Drone CI', icon: '◆', color: 'var(--ink, #1c1c1c)',
  description: 'يسرد مستودعات Drone.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'droneKey' },
    { key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://drone.example.com' }
  ],
  subtitle: function (p) { return 'Drone CI'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'droneKey'] || secrets.droneKey || '';
    if (!key) return fail('مفتاح Drone CI غير مضبوط — ضيفه من إعدادات المنصة (droneKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/api/user/repos', method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Drone CI رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { repos: out }, keyMasked: maskSecret(key) });
  }
};
export default node;
