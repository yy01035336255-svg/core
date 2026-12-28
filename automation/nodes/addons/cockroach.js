/* الأتمتة — CockroachDB Cloud API
   GET https://cockroachlabs.cloud/api/v1/clusters — Bearer (API key) */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'cockroach', group: 'قواعد بيانات', name: 'CockroachDB — الكلاسترز', icon: '▣', color: '#6933ff',
  description: 'بيقرا كلاسترز CockroachDB Cloud من الـAPI.',
  inputs: 1, outputs: [{ id: 'main', label: 'الكلاسترز' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'cockroachKey' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'CockroachDB'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'cockroachKey');
    if (!key) return fail('مفتاح CockroachDB غير مضبوط — ضيفه من إعدادات المنصة (cockroachKey)');
    var res = await call(ctx, {
      url: 'https://cockroachlabs.cloud/api/v1/clusters', method: 'GET',
      headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' },
      timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('CockroachDB', res));
    var list = (res.json && (res.json.clusters || res.json)) || [];
    if (!Array.isArray(list)) list = [];
    return ok({
      count: list.length,
      items: list.map(function (c) { return { id: c.id, name: c.name, state: c.state || c.operation_status || null, plan: c.plan || null, region: c.regions && c.regions[0] && c.regions[0].name }; })
    });
  }
};
