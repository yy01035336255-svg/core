/* الأتمتة — n8n (REST API)
   GET {url}/api/v1/workflows · /api/v1/executions
   الهيدر: X-N8N-API-KEY (n8n → Settings → n8n API). */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

var PATHS = { workflows: '/api/v1/workflows?limit=100', executions: '/api/v1/executions?limit=50', active: '/api/v1/workflows?active=true&limit=100' };

export default {
  id: 'n8n', group: 'أتمتة', name: 'n8n — الوركفلوات', icon: '◈', color: '#ea4b71',
  description: 'بيقرا وركفلوات n8n وآخر التشغيلات من الـREST API بتاعه.',
  inputs: 1, outputs: [{ id: 'main', label: 'الوركفلوات' }], requiresKey: true,
  fields: [
    { key: 'url', label: 'رابط n8n', type: 'text', required: true, default: 'https://n8n.example.com', help: 'رابط النسخة (سحابة أو self-hosted) من غير / في الآخر.' },
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'n8nKey' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'workflows', options: [
      { value: 'workflows', label: 'كل الوركفلوات' }, { value: 'active', label: 'الشغالة بس' }, { value: 'executions', label: 'آخر التشغيلات' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.action ? 'n8n · ' + p.action : 'n8n'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'n8nKey');
    if (!key) return fail('مفتاح n8n غير مضبوط — ضيفه من إعدادات المنصة (n8nKey)');
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط n8n فاضي');
    var res = await call(ctx, { url: url + (PATHS[p.action] || PATHS.workflows), method: 'GET', headers: { 'X-N8N-API-KEY': key, Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('n8n', res));
    var list = (res.json && (res.json.data || res.json.results)) || [];
    if (!Array.isArray(list)) list = [];
    return ok({
      count: list.length,
      items: list.map(function (x) {
        return p.action === 'executions'
          ? { id: x.id, workflow: x.workflowId, status: x.status || (x.finished === true ? 'finished' : 'running'), started: x.startedAt || x.createdAt || null }
          : { id: x.id, name: x.name, active: !!x.active, updated: x.updatedAt || null, nodes: (x.nodes || []).length };
      })
    });
  }
};
