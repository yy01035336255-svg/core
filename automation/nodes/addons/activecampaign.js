/* الأتمتة — ActiveCampaign
   GET {url}/api/3/contacts — هيدر Api-Token */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'activecampaign', group: 'إنتاجية', name: 'ActiveCampaign — الكونتاكتس', icon: '○', color: '#356ae6',
  description: 'بيقرا الكونتاكتس أو القوايم من ActiveCampaign.',
  inputs: 1, outputs: [{ id: 'main', label: 'السجلات' }], requiresKey: true,
  fields: [
    { key: 'url', label: 'رابط الحساب', type: 'text', required: true, default: 'https://youraccount.api-us1.com', help: 'من Settings → Developer.' },
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'activecampaignKey' },
    { key: 'kind', label: 'المطلوب', type: 'select', required: true, default: 'contacts', options: [
      { value: 'contacts', label: 'الكونتاكتس' }, { value: 'lists', label: 'القوايم' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'ActiveCampaign'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'activecampaignKey');
    if (!key) return fail('مفتاح ActiveCampaign غير مضبوط — ضيفه من إعدادات المنصة (activecampaignKey)');
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط الحساب فاضي');
    var res = await call(ctx, {
      url: url + '/api/3/' + (p.kind === 'lists' ? 'lists' : 'contacts') + '?limit=50', method: 'GET',
      headers: { 'Api-Token': key, Accept: 'application/json' },
      timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('ActiveCampaign', res));
    var list = (res.json && (res.json.contacts || res.json.lists)) || [];
    return ok({ count: list.length, items: list.map(function (x) { return { id: x.id, email: x.email || null, name: x.name || ((x.firstName || '') + ' ' + (x.lastName || '')).trim(), created: x.cdate || null }; }) });
  }
};
