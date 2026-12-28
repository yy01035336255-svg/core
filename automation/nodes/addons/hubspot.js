/* الأتمتة — HubSpot CRM
   GET https://api.hubapi.com/crm/v3/objects/{contacts|deals|companies} — Bearer (Private app token) */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';

var KINDS = { contacts: 'contacts', deals: 'deals', companies: 'companies' };

export default {
  id: 'hubspot', group: 'إنتاجية', name: 'HubSpot — الكونتاكتس', icon: '○', color: '#ff7a59',
  description: 'بيقرا الكونتاكتس أو الديلز أو الشركات من HubSpot CRM.',
  inputs: 1, outputs: [{ id: 'main', label: 'السجلات' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'hubspotKey' },
    { key: 'kind', label: 'المطلوب', type: 'select', required: true, default: 'contacts', options: [
      { value: 'contacts', label: 'الكونتاكتس' }, { value: 'deals', label: 'الديلز' }, { value: 'companies', label: 'الشركات' }] },
    { key: 'limit', label: 'عدد النتائج', type: 'number', required: false, default: 20 },
    { key: 'props', label: 'الحقول (بفاصلة)', type: 'text', required: false, default: 'email,firstname,lastname' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.kind ? 'HubSpot · ' + p.kind : 'HubSpot'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'hubspotKey');
    if (!key) return fail('مفتاح HubSpot غير مضبوط — ضيفه من إعدادات المنصة (hubspotKey)');
    var kind = KINDS[p.kind] || 'contacts';
    var limit = Math.max(1, Math.min(100, Number(p.limit) || 20));
    var url = 'https://api.hubapi.com/crm/v3/objects/' + kind + '?limit=' + limit;
    if (p.props) url += '&properties=' + encodeURIComponent(String(p.props));
    var res = await call(ctx, { url: url, method: 'GET', headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('HubSpot', res));
    var list = (res.json && res.json.results) || [];
    return ok({ count: list.length, items: list.map(function (x) { return { id: x.id, ...(x.properties || {}) }; }) });
  }
};
