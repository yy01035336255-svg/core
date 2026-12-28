/* الأتمتة — Sourcegraph
   POST 'https://sourcegraph.com/.api/graphql' — مفتاح: sourcegraphToken.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'sourcegraph', group: 'برمجة', name: 'Sourcegraph', icon: '🧾', color: '#FF5543',
  description: 'استعلام كود عبر GraphQL على Sourcegraph.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'sourcegraphToken' },
    { key: 'query', label: 'الاستعلام (GraphQL)', type: 'code', required: true, default: 'query { currentUser { username } }' }
  ],
  subtitle: function (p) { return 'Sourcegraph'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'sourcegraphToken'] || secrets.sourcegraphToken || '';
    if (!key) return fail('مفتاح Sourcegraph غير مضبوط — ضيفه من إعدادات المنصة (sourcegraphToken)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { query: t(p.query) };
    var res = await httpCall(ctx, { url: 'https://sourcegraph.com/.api/graphql', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'token ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Sourcegraph رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
