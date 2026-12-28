/* الأتمتة — Hasura (GraphQL)
   POST {url}/v1/graphql — هيدر x-hasura-admin-secret */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'hasura', group: 'قواعد بيانات', name: 'Hasura — استعلام GraphQL', icon: '▣', color: '#1eb4d4',
  description: 'بينفّذ استعلام GraphQL على Hasura بمفتاح الأدمن.',
  inputs: 1, outputs: [{ id: 'main', label: 'البيانات' }], requiresKey: true,
  fields: [
    { key: 'url', label: 'رابط Hasura', type: 'text', required: true, default: 'https://hasura.example.com' },
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'hasuraSecret' },
    { key: 'query', label: 'الاستعلام', type: 'code', required: true, default: 'query { users(limit: 5) { id } }' },
    { key: 'variables', label: 'المتغيرات (JSON)', type: 'code', required: false, default: '{}' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'Hasura'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'hasuraSecret');
    if (!key) return fail('مفتاح Hasura غير مضبوط — ضيفه من إعدادات المنصة (hasuraSecret)');
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط Hasura فاضي');
    var vars = {};
    try { vars = JSON.parse(String(p.variables || '{}')); } catch (e) { return fail('المتغيرات مش JSON صالح: ' + e.message); }
    var res = await call(ctx, {
      url: url + '/v1/graphql', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-hasura-admin-secret': key },
      body: JSON.stringify({ query: tpl(ctx, p.query), variables: vars }),
      timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Hasura', res));
    if (res.json && res.json.errors && res.json.errors.length) return fail('Hasura: ' + (res.json.errors[0].message || 'خطأ في الاستعلام'));
    return ok({ data: (res.json && res.json.data) || null });
  }
};
