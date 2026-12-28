/* الأتمتة — DataStax Astra DB (Cassandra مُدار عبر REST)
   GET https://{id}-{region}.apps.astra.datastax.com/api/rest/v2/keyspaces — هيدر X-Cassandra-Token */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'astra', group: 'قواعد بيانات', name: 'Astra DB — الكيز سبيسز', icon: '▣', color: '#3a3af4',
  description: 'بيقرا الكيز سبيسز والجداول من DataStax Astra DB عبر REST.',
  inputs: 1, outputs: [{ id: 'main', label: 'النتيجة' }], requiresKey: true,
  fields: [
    { key: 'endpoint', label: 'رابط الـAPI', type: 'text', required: true, default: 'https://<db-id>-<region>.apps.astra.datastax.com', help: 'من صفحة قاعدة البيانات في Astra.' },
    { key: 'keyName', label: 'اسم التوكن في الإعدادات', type: 'text', required: false, default: 'astraToken', help: 'توكن Astra بيبدأ بـAstraCS:...' },
    { key: 'keyspace', label: 'الكيز سبيس (للجداول)', type: 'text', required: false, default: '' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'keyspaces', options: [
      { value: 'keyspaces', label: 'الكيز سبيسز' }, { value: 'tables', label: 'الجداول' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.action ? 'Astra · ' + p.action : 'Astra DB'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var token = secret(ctx.secrets, p, 'astraToken');
    if (!token) return fail('توكن Astra غير مضبوط — ضيفه من إعدادات المنصة (astraToken)');
    var endpoint = base(tpl(ctx, p.endpoint));
    if (!endpoint) return fail('رابط الـAPI فاضي');
    var path = '/api/rest/v2/keyspaces';
    if (p.action === 'tables') {
      var ks = tpl(ctx, p.keyspace);
      if (!ks) return fail('اكتب اسم الكيز سبيس الأول');
      path += '/' + encodeURIComponent(ks);
    }
    var res = await call(ctx, {
      url: endpoint + path, method: 'GET',
      headers: { 'X-Cassandra-Token': token, Accept: 'application/json' },
      timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Astra', res));
    var list = (res.json && res.json.data) || [];
    return ok({ count: Array.isArray(list) ? list.length : 0, items: list });
  }
};
