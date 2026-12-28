/* الأتمتة — Argo Workflows (تشغيل)
   يشغّل Workflow أو يقرأ الحالة. مفتاح: argoToken + رابط السيرفر.
   مخرج: {ok, data, error} — data = {name|items} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'argoworkflows', group: 'أتمتة', name: 'Argo Workflows', icon: '🌀', color: '#F97316',
  description: 'يشغّل Workflow على Argo.', inputs: 1,
  outputs: [{ id: 'main', label: 'الناتج' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'argoToken' },
    { key: 'server', label: 'رابط السيرفر', type: 'text', required: true, default: '', placeholder: 'https://argo.example.com' },
    { key: 'namespace', label: 'الـ namespace', type: 'text', required: true, default: 'default' },
    { key: 'operation', label: 'العملية', type: 'select', required: true, default: 'submit',
      options: [{ value: 'submit', label: 'تشغيل Workflow' }, { value: 'list', label: 'قراءة التشغيلات' }] },
    { key: 'templateName', label: 'اسم الـ WorkflowTemplate', type: 'text', required: true, default: '', showIf: { field: 'operation', equals: 'submit' } },
    { key: 'params', label: 'الباراميترات (JSON)', type: 'code', required: false, default: '{{input}}', showIf: { field: 'operation', equals: 'submit' } }
  ],
  subtitle: function (p) { return (p && p.operation === 'list') ? 'تشغيلات Argo' : 'تشغيل Workflow'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'argoToken'] || secrets.argoToken || '';
    if (!token) return fail('توكن Argo غير مضبوط — ضيفه من إعدادات المنصة (argoToken)');
    if (!p.server) return fail('رابط السيرفر مطلوب');
    var base = String(p.server).replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(base)) base = 'https://' + base;
    var ns = p.namespace || 'default';
    var headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token };

    if (p.operation === 'list') {
      var r0 = await httpCall(ctx, { url: base + '/api/v1/workflows/' + encodeURIComponent(ns), method: 'GET', headers: headers, timeoutMs: 25000 });
      if (r0.error) return fail(scrub(r0.error, secrets));
      var o0 = parseJson(r0.text).value;
      if (!r0.ok) return fail(scrub('Argo رفض القراءة: HTTP ' + r0.status, secrets));
      var items = (o0 && o0.items) || [];
      return ok({ operation: 'list', items: items.map(function (w) { return { name: w.metadata && w.metadata.name, phase: w.status && w.status.phase }; }), count: items.length, keyMasked: maskSecret(token) });
    }

    if (!p.templateName) return fail('اسم الـ WorkflowTemplate مطلوب');
    var raw = template(p.params, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var body = JSON.stringify({
      namespace: ns,
      resourceKind: 'WorkflowTemplate',
      resourceName: p.templateName,
      submitOptions: { parameters: parseParams(raw) }
    });
    var res = await httpCall(ctx, { url: base + '/api/v1/workflows/' + encodeURIComponent(ns) + '/submit', method: 'POST', headers: headers, body: body, timeoutMs: 30000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Argo رفض التشغيل: ' + (((out && out.message) || ('HTTP ' + res.status))), secrets));
    return ok({ operation: 'submit', name: (out && out.metadata && out.metadata.name) || null, keyMasked: maskSecret(token) });
  }
};

function parseParams(raw) {
  try { var o = JSON.parse(raw || '{}'); return Object.keys(o).map(function (k) { return k + '=' + o[k]; }); } catch (e) { return []; }
}
export default node;
