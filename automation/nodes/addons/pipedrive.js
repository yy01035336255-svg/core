/* الأتمتة — Pipedrive
   GET https://api.pipedrive.com/v1/deals · /persons — هيدر x-api-token */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'pipedrive', group: 'إنتاجية', name: 'Pipedrive — الديلز', icon: '○', color: 'var(--ink, #1c1c1c)',
  description: 'بيقرا الديلز أو الأشخاص من Pipedrive.',
  inputs: 1, outputs: [{ id: 'main', label: 'السجلات' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'pipedriveKey' },
    { key: 'kind', label: 'المطلوب', type: 'select', required: true, default: 'deals', options: [
      { value: 'deals', label: 'الديلز' }, { value: 'persons', label: 'الأشخاص' }, { value: 'organizations', label: 'الشركات' }] },
    { key: 'limit', label: 'عدد النتائج', type: 'number', required: false, default: 25 },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.kind ? 'Pipedrive · ' + p.kind : 'Pipedrive'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'pipedriveKey');
    if (!key) return fail('مفتاح Pipedrive غير مضبوط — ضيفه من إعدادات المنصة (pipedriveKey)');
    var kind = ['deals', 'persons', 'organizations'].indexOf(p.kind) >= 0 ? p.kind : 'deals';
    var limit = Math.max(1, Math.min(100, Number(p.limit) || 25));
    var res = await call(ctx, {
      url: 'https://api.pipedrive.com/v1/' + kind + '?limit=' + limit, method: 'GET',
      headers: { 'x-api-token': key, Accept: 'application/json' },
      timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Pipedrive', res));
    var list = (res.json && res.json.data) || [];
    return ok({ count: list.length, items: list.map(function (x) { return { id: x.id, title: x.title || x.name, value: x.value || null, status: x.status || null, owner: x.owner_id || null }; }) });
  }
};
