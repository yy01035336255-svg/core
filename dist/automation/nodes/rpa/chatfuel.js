/* الأتمتة — Chatfuel (GraphQL)
   ينفّذ استعلام أو تحويلة على Chatfuel Public API. مفتاح: chatfuelToken.
   API: https://panel.chatfuel.com/graphql — Authorization: Bearer <virtual user token>
   مخرج: {ok, data, error} — data = {status, data, errors} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'chatfuel', group: 'أتمتة', name: 'Chatfuel', icon: '💬', color: '#1E88E5',
  description: 'ينفّذ استعلام GraphQL على Chatfuel (رسائل، جهات اتصال، بوتات).', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'chatfuelToken' },
    { key: 'query', label: 'الاستعلام (GraphQL)', type: 'code', required: true, default: 'query { __typename }' },
    { key: 'variables', label: 'المتغيرات (JSON)', type: 'code', required: false, default: '{}' }
  ],
  subtitle: function (p) { return 'Chatfuel GraphQL'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'chatfuelToken'] || secrets.chatfuelToken || '';
    if (!key) return fail('مفتاح Chatfuel غير مضبوط — ضيفه من إعدادات المنصة (chatfuelToken)');
    if (!p.query) return fail('الاستعلام مطلوب');
    var vars = {};
    try { vars = JSON.parse(template(p.variables || '{}', { input: ctx.input, vars: ctx.vars || {}, params: p })); } catch (e) { return fail('المتغيرات مش JSON صالح'); }
    var res = await httpCall(ctx, { url: 'https://panel.chatfuel.com/graphql', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({ query: template(p.query, { input: ctx.input, vars: ctx.vars || {}, params: p }), variables: vars }),
      timeoutMs: 30000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Chatfuel رفض الطلب: HTTP ' + res.status, secrets));
    if (out && out.errors && out.errors.length) return fail(scrub('Chatfuel رجّع أخطاء: ' + JSON.stringify(out.errors).slice(0, 400), secrets));
    return ok({ status: res.status, data: (out && out.data) || null, keyMasked: maskSecret(key) });
  }
};
export default node;
