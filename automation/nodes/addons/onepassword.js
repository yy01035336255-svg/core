/* الأتمتة — 1Password (Connect API)
   GET {url}/v1/vaults — Bearer (Connect token) */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'onepassword', group: 'برمجة', name: '1Password — الخزائن', icon: '▲', color: '#0572ec',
  description: 'بيقرا خزائن 1Password من الـConnect API (مش بيقرا أي سر).',
  inputs: 1, outputs: [{ id: 'main', label: 'الخزائن' }], requiresKey: true,
  fields: [
    { key: 'url', label: 'رابط 1Password Connect', type: 'text', required: true, default: 'https://connect.example.com' },
    { key: 'keyName', label: 'اسم التوكن في الإعدادات', type: 'text', required: false, default: 'onepasswordToken' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 20000 }
  ],
  subtitle: function () { return '1Password'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var token = secret(ctx.secrets, p, 'onepasswordToken');
    if (!token) return fail('توكن 1Password غير مضبوط — ضيفه من إعدادات المنصة (onepasswordToken)');
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط Connect فاضي');
    var res = await call(ctx, { url: url + '/v1/vaults', method: 'GET', headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 20000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('1Password', res));
    var list = Array.isArray(res.json) ? res.json : [];
    return ok({ count: list.length, items: list.map(function (v) { return { id: v.id, name: v.name, type: v.type }; }) });
  }
};
