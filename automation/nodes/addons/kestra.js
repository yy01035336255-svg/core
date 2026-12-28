/* الأتمتة — Kestra (REST API)
   GET {url}/api/v1/flows · /api/v1/executions
   Basic auth أو توكن Bearer. */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

var PATHS = { flows: '/api/v1/flows?size=100', executions: '/api/v1/executions?size=25' };

export default {
  id: 'kestra', group: 'أتمتة', name: 'Kestra — الـFlows', icon: '◈', color: '#7c4dff',
  description: 'بيقرا الـflows وآخر التشغيلات من Kestra API.',
  inputs: 1, outputs: [{ id: 'main', label: 'الـFlows' }], requiresKey: true,
  fields: [
    { key: 'url', label: 'رابط Kestra', type: 'text', required: true, default: 'https://kestra.example.com' },
    { key: 'username', label: 'اسم المستخدم (لو Basic)', type: 'text', required: false, default: '' },
    { key: 'keyName', label: 'اسم السر في الإعدادات', type: 'text', required: false, default: 'kestraToken', help: 'باسورد الـBasic أو توكن Bearer.' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'flows', options: [
      { value: 'flows', label: 'الـflows' }, { value: 'executions', label: 'التشغيلات' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.action ? 'Kestra · ' + p.action : 'Kestra'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'kestraToken');
    if (!key) return fail('مفتاح Kestra غير مضبوط — ضيفه من إعدادات المنصة (kestraToken)');
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط Kestra فاضي');
    var auth = p.username ? 'Basic ' + btoa(String(p.username) + ':' + key) : 'Bearer ' + key;
    var res = await call(ctx, { url: url + (PATHS[p.action] || PATHS.flows), method: 'GET', headers: { Authorization: auth, Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Kestra', res));
    var list = (res.json && (res.json.results || res.json)) || [];
    if (!Array.isArray(list)) list = [];
    return ok({
      count: list.length,
      items: list.map(function (x) {
        return { id: x.id || x.flowId, namespace: x.namespace || null, state: x.state ? (x.state.current || x.state) : null, created: x.created || x.startDate || null };
      })
    });
  }
};
