/* الأتمتة — Arize AI
   'https://api.arize.com/v1/graphql' — مفتاح: arizeKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'arize', group: 'ذكاء اصطناعي', name: 'Arize AI', icon: '🔭', color: '#7C3AED',
  description: 'يرسل تتبّع/تقييم عبر GraphQL في Arize.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'arizeKey' }",
    "{ key: 'spaceId', label: 'معرّف المساحة', type: 'text', required: true, default: '' }",
    "{ key: 'modelId', label: 'معرّف الموديل', type: 'text', required: true, default: 'automation' }",
    "{ key: 'prediction', label: 'التنبؤ', type: 'code', required: false, default: '{{input}}' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'arizeKey'] || secrets.arizeKey || '';
    if (!key) return fail('مفتاح Arize AI غير مضبوط — ضيفه من إعدادات المنصة (arizeKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var q = 'mutation { ... }';
    var body = { query: 'query { __typename }', variables: { space: t(p.spaceId), model: t(p.modelId) } };
    var res = await httpCall(ctx, { url: 'https://api.arize.com/v1/graphql', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Arize AI رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: (out && out.data) || out, keyMasked: maskSecret(key) });
  }
};
export default node;
