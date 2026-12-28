/* الأتمتة — Metabase
   GET {url}/api/dashboard · /api/card — هيدر x-api-key */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'metabase', group: 'بيانات', name: 'Metabase — الداشبوردات', icon: '◇', color: '#509ee3',
  description: 'بيقرا داشبوردات Metabase أو الأسئلة (cards).',
  inputs: 1, outputs: [{ id: 'main', label: 'العناصر' }], requiresKey: true,
  fields: [
    { key: 'url', label: 'رابط Metabase', type: 'text', required: true, default: 'https://metabase.example.com' },
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'metabaseKey' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'dashboards', options: [
      { value: 'dashboards', label: 'الداشبوردات' }, { value: 'cards', label: 'الأسئلة' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.action ? 'Metabase · ' + p.action : 'Metabase'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'metabaseKey');
    if (!key) return fail('مفتاح Metabase غير مضبوط — ضيفه من إعدادات المنصة (metabaseKey)');
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط Metabase فاضي');
    var res = await call(ctx, {
      url: url + (p.action === 'cards' ? '/api/card' : '/api/dashboard'), method: 'GET',
      headers: { 'x-api-key': key, Accept: 'application/json' },
      timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Metabase', res));
    var list = Array.isArray(res.json) ? res.json : [];
    return ok({ count: list.length, items: list.map(function (x) { return { id: x.id, name: x.name, collection: !!x.collection_id, updated: x.updated_at || null }; }) });
  }
};
