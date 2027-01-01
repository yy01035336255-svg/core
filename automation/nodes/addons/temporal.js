/* الأتمتة — Temporal (HTTP API)
   GET {url}/api/v1/namespaces · /api/v1/namespaces/{ns}/workflows
   التوكن اختياري (Temporal Cloud) — Bearer. */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'temporal', group: 'أتمتة', name: 'Temporal — الوركفلوات', icon: '◈', color: 'var(--ink, #1c1c1c)',
  description: 'بيقرا الـnamespaces وآخر الوركفلوات من Temporal HTTP API.',
  inputs: 1, outputs: [{ id: 'main', label: 'الوركفلوات' }], requiresKey: false,
  fields: [
    { key: 'url', label: 'رابط الـHTTP API', type: 'text', required: true, default: 'http://127.0.0.1:8233' },
    { key: 'namespace', label: 'الـnamespace', type: 'text', required: false, default: 'default' },
    { key: 'keyName', label: 'اسم التوكن في الإعدادات (اختياري)', type: 'text', required: false, default: 'temporalKey' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'namespaces', options: [
      { value: 'namespaces', label: 'الـnamespaces' }, { value: 'workflows', label: 'آخر الوركفلوات' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 20000 }
  ],
  subtitle: function (p) { return p && p.action ? 'Temporal · ' + p.action : 'Temporal'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط الـAPI فاضي');
    var headers = { Accept: 'application/json' };
    var token = secret(ctx.secrets, p, 'temporalKey');
    if (token) headers.Authorization = 'Bearer ' + token;
    var path = '/api/v1/namespaces';
    if (p.action === 'workflows') path = '/api/v1/namespaces/' + encodeURIComponent(tpl(ctx, p.namespace || 'default')) + '/workflows?maximumPageSize=25';
    var res = await call(ctx, { url: url + path, method: 'GET', headers: headers, timeoutMs: Number(p.timeoutMs) || 20000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Temporal', res));
    var j = res.json || {};
    var list = j.namespaces || j.executions || [];
    return ok({
      count: list.length,
      items: list.map(function (x) {
        return x.namespaceInfo
          ? { name: x.namespaceInfo.name, state: x.namespaceInfo.state, retention: x.config && x.config.workflowExecutionRetentionTtl }
          : { id: x.execution && x.execution.workflowId, type: x.type && x.type.name, status: x.status, start: x.startTime };
      })
    });
  }
};
