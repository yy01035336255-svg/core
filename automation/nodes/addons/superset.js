/* الأتمتة — Apache Superset
   GET {url}/api/v1/dashboard/ — Bearer (JWT من /api/v1/security/login) */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'superset', group: 'بيانات', name: 'Superset — الداشبوردات', icon: '◇', color: '#20a7c9',
  description: 'بيقرا داشبوردات Superset بتوكن وصول.',
  inputs: 1, outputs: [{ id: 'main', label: 'الداشبوردات' }], requiresKey: true,
  fields: [
    { key: 'url', label: 'رابط Superset', type: 'text', required: true, default: 'https://superset.example.com' },
    { key: 'keyName', label: 'اسم التوكن في الإعدادات', type: 'text', required: false, default: 'supersetToken', help: 'JWT من /api/v1/security/login.' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'Superset'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var token = secret(ctx.secrets, p, 'supersetToken');
    if (!token) return fail('توكن Superset غير مضبوط — ضيفه من إعدادات المنصة (supersetToken)');
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط Superset فاضي');
    var res = await call(ctx, { url: url + '/api/v1/dashboard/', method: 'GET', headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Superset', res));
    var list = (res.json && res.json.result) || [];
    return ok({ count: list.length, items: list.map(function (d) { return { id: d.id, title: d.dashboard_title, published: !!d.published, changed: d.changed_on }; }) });
  }
};
