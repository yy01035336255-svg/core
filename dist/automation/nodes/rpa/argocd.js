/* الأتمتة — Argo CD (تطبيق)
   يقرأ أو يزامن تطبيق Argo CD. مفتاح: argocdToken + رابط السيرفر.
   مخرج: {ok, data, error} — data = {items|app} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'argocd', group: 'أتمتة', name: 'Argo CD', icon: '🐙', color: '#EF7B4D',
  description: 'يقرأ تطبيقات Argo CD أو يزامن تطبيقًا.', inputs: 1,
  outputs: [{ id: 'main', label: 'الناتج' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'argocdToken' },
    { key: 'server', label: 'رابط السيرفر', type: 'text', required: true, default: '', placeholder: 'https://argocd.example.com' },
    { key: 'operation', label: 'العملية', type: 'select', required: true, default: 'list',
      options: [{ value: 'list', label: 'قراءة التطبيقات' }, { value: 'sync', label: 'مزامنة تطبيق' }] },
    { key: 'app', label: 'اسم التطبيق', type: 'text', required: true, default: '', showIf: { field: 'operation', equals: 'sync' } }
  ],
  subtitle: function (p) { return (p && p.operation === 'sync') ? 'مزامنة ' + (p.app || '') : 'تطبيقات Argo CD'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'argocdToken'] || secrets.argocdToken || '';
    if (!token) return fail('توكن Argo CD غير مضبوط — ضيفه من إعدادات المنصة (argocdToken)');
    if (!p.server) return fail('رابط السيرفر مطلوب');
    var base = String(p.server).replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(base)) base = 'https://' + base;
    var headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token };

    if (p.operation === 'sync') {
      if (!p.app) return fail('اسم التطبيق مطلوب');
      var body = JSON.stringify({ prune: false, dryRun: false });
      var r = await httpCall(ctx, { url: base + '/api/v1/applications/' + encodeURIComponent(p.app) + '/sync', method: 'POST', headers: headers, body: body, timeoutMs: 30000 });
      if (r.error) return fail(scrub(r.error, secrets));
      var o = parseJson(r.text).value;
      if (!r.ok) return fail(scrub('Argo CD رفض المزامنة: ' + (((o && (o.message || o.error)) || ('HTTP ' + r.status))), secrets));
      return ok({ operation: 'sync', app: p.app, status: (o && o.status) || null, keyMasked: maskSecret(token) });
    }

    var res = await httpCall(ctx, { url: base + '/api/v1/applications', method: 'GET', headers: headers, timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Argo CD رفض القراءة: HTTP ' + res.status, secrets));
    var items = (out && out.items) || [];
    return ok({ operation: 'list', items: items.map(function (a) { return { name: a.metadata && a.metadata.name, sync: a.status && a.status.sync && a.status.sync.status, health: a.status && a.status.health && a.status.health.status }; }), count: items.length, keyMasked: maskSecret(token) });
  }
};
export default node;
