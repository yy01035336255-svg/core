/* الأتمتة — Dokploy API
   GET {url}/api/project.all بهيدر x-api-key */
import { ok, fail } from '../_util.js';
import { base, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'dokploy', group: 'سيرفرات', name: 'Dokploy — المشاريع', icon: '⬢', color: '#7c3aed',
  description: 'بيقرا مشاريع وأبلكيشنز Dokploy من الـAPI بتاعته.',
  inputs: 1, outputs: [{ id: 'main', label: 'المشاريع' }], requiresKey: true,
  fields: [
    { key: 'url', label: 'رابط لوحة Dokploy', type: 'text', required: true, default: 'https://dokploy.example.com' },
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'dokployKey' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'projects', options: [
      { value: 'projects', label: 'المشاريع' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'Dokploy'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'dokployKey');
    if (!key) return fail('مفتاح Dokploy غير مضبوط — ضيفه من إعدادات المنصة (dokployKey)');
    var url = base(p.url);
    if (!url) return fail('رابط Dokploy فاضي');
    var res = await call(ctx, { url: url + '/api/project.all', method: 'GET', headers: { 'x-api-key': key, Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Dokploy', res));
    var list = Array.isArray(res.json) ? res.json : (res.json && res.json.projects) || [];
    return ok({
      count: list.length,
      items: list.map(function (x) {
        return { name: x.name, id: x.projectId || x.id, apps: (x.applications || []).length, createdAt: x.createdAt || null };
      })
    });
  }
};
