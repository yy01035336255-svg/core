/* الأتمتة — Neon
   GET p.projectId ? 'https://console.neon.tech/api/v2/projects/' + encodeURIComponent(t(p.projectId)) : 'https://console.neon.tech/api/v2/projects'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'neon', group: 'قواعد بيانات', name: 'Neon', icon: '▣', color: '#EA580C',
  description: 'يسرد مشاريع Neon.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'neonKey' }",
    "{ key: 'projectId', label: 'معرّف المشروع (اختياري)', type: 'text', required: false, default: '' }"
  ],
  subtitle: function (p) { return 'Neon'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'neonKey'] || secrets.neonKey || '';
    if (!key) return fail('مفتاح Neon غير مضبوط — ضيفه من إعدادات المنصة (neonKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: p.projectId ? 'https://console.neon.tech/api/v2/projects/' + encodeURIComponent(t(p.projectId)) : 'https://console.neon.tech/api/v2/projects', method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Neon رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { projects: (out && out.projects) || out }, keyMasked: maskSecret(key) });
  }
};
export default node;
