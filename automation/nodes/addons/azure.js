/* الأتمتة — Azure (ARM API)
   خطوتين: توكن من Microsoft Entra (client credentials) ثم نداء management.azure.com.
   السر من ctx.secrets — عمره ما يظهر في أي ناتج. */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

var ACTIONS = {
  resourceGroups: function (sub) { return '/subscriptions/' + encodeURIComponent(sub) + '/resourcegroups?api-version=2021-04-01'; },
  vms: function (sub) { return '/subscriptions/' + encodeURIComponent(sub) + '/providers/Microsoft.Compute/virtualMachines?api-version=2024-07-01'; },
  storage: function (sub) { return '/subscriptions/' + encodeURIComponent(sub) + '/providers/Microsoft.Storage/storageAccounts?api-version=2023-01-01'; }
};

export default {
  id: 'azure', group: 'سيرفرات', name: 'Azure — الموارد', icon: '⬢', color: '#0078d4',
  description: 'بيقرا مجموعات الموارد والـVMs وحسابات التخزين من Azure Resource Manager.',
  inputs: 1, outputs: [{ id: 'main', label: 'الموارد' }], requiresKey: true,
  fields: [
    { key: 'tenantId', label: 'Tenant ID', type: 'text', required: true, default: '' },
    { key: 'clientId', label: 'Client ID (App registration)', type: 'text', required: true, default: '' },
    { key: 'keyName', label: 'اسم سر الـClient في الإعدادات', type: 'text', required: false, default: 'azureClientSecret' },
    { key: 'subscriptionId', label: 'Subscription ID', type: 'text', required: true, default: '' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'resourceGroups', options: [
      { value: 'resourceGroups', label: 'مجموعات الموارد' }, { value: 'vms', label: 'الـVMs' }, { value: 'storage', label: 'حسابات التخزين' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.action ? 'Azure · ' + p.action : 'Azure'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var clientSecret = secret(ctx.secrets, p, 'azureClientSecret');
    if (!clientSecret) return fail('سر Azure غير مضبوط — ضيفه من إعدادات المنصة (azureClientSecret)');
    var tenant = tpl(ctx, p.tenantId);
    var clientId = tpl(ctx, p.clientId);
    var sub = tpl(ctx, p.subscriptionId);
    if (!tenant || !clientId || !sub) return fail('Tenant ID وClient ID وSubscription ID لازم يتعبّوا');

    var form = 'client_id=' + encodeURIComponent(clientId)
      + '&client_secret=' + encodeURIComponent(clientSecret)
      + '&grant_type=client_credentials'
      + '&scope=' + encodeURIComponent('https://management.azure.com/.default');
    var auth = await call(ctx, {
      url: 'https://login.microsoftonline.com/' + encodeURIComponent(tenant) + '/oauth2/v2.0/token',
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form,
      timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (auth.error) return fail(netHint(auth.error));
    if (!auth.ok) return fail(refuse('تسجيل دخول Azure', auth));
    var token = auth.json && auth.json.access_token;
    if (!token) return fail('Azure مرجّعش توكن — راجع الـApp registration والصلاحيات');

    var path = (ACTIONS[p.action] || ACTIONS.resourceGroups)(sub);
    var res = await call(ctx, {
      url: 'https://management.azure.com' + path, method: 'GET',
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
      timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Azure', res));
    var list = (res.json && res.json.value) || [];
    return ok({
      count: list.length,
      items: list.map(function (x) {
        return { name: x.name, location: x.location || null, type: x.type || null, id: x.id || null };
      })
    });
  }
};
