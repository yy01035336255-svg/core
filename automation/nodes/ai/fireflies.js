/* الأتمتة — Fireflies.ai
   'https://api.fireflies.ai/graphql' — مفتاح: firefliesKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'fireflies', group: 'إنتاجية', name: 'Fireflies.ai', icon: '🪰', color: '#111827',
  description: 'يجيب تفريغ/ملخص اجتماع عبر GraphQL.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'firefliesKey' }",
    "{ key: 'transcriptId', label: 'معرّف الاجتماع', type: 'text', required: true, default: '' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'firefliesKey'] || secrets.firefliesKey || '';
    if (!key) return fail('مفتاح Fireflies.ai غير مضبوط — ضيفه من إعدادات المنصة (firefliesKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { query: 'query Transcript($id: String!) { transcript(id: $id) { id title summary { overview } } }', variables: { id: t(p.transcriptId) } };
    var res = await httpCall(ctx, { url: 'https://api.fireflies.ai/graphql', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Fireflies.ai رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: (out && out.data) || out, keyMasked: maskSecret(key) });
  }
};
export default node;
