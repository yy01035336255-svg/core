/* الأتمتة — Sanity
   GET 'https://' + t(p.projectId) + '.api.sanity.io/v2021-10-21/data/query/' + encodeURIComponent(t(p.dataset || 'production')) + '?query=' + encodeURIComponent(t(p.query))
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'sanity', group: 'قواعد بيانات', name: 'Sanity', icon: '⌗', color: '#F03E2F',
  description: 'ينفّذ GROQ على Sanity.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'sanityKey' }",
    "{ key: 'projectId', label: 'معرّف المشروع', type: 'text', required: true, default: '' }",
    "{ key: 'dataset', label: 'الداتاسيت', type: 'text', required: true, default: 'production' }",
    { key: 'query', label: 'استعلام GROQ', type: 'code', required: true, default: '*' }
  ],
  subtitle: function (p) { return 'Sanity'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'sanityKey'] || secrets.sanityKey || '';
    if (!key) return fail('مفتاح Sanity غير مضبوط — ضيفه من إعدادات المنصة (sanityKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://' + t(p.projectId) + '.api.sanity.io/v2021-10-21/data/query/' + encodeURIComponent(t(p.dataset || 'production')) + '?query=' + encodeURIComponent(t(p.query)), method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Sanity رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { result: (out && out.result) || null }, keyMasked: maskSecret(key) });
  }
};
export default node;
