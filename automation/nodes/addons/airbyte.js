/* الأتمتة — Airbyte (Public API)
   GET {url}/api/v1/workspaces · /connections — Bearer */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'airbyte', group: 'بيانات', name: 'Airbyte — الاتصالات', icon: '◇', color: '#615eff',
  description: 'بيقرا الـworkspaces والـconnections من Airbyte (سحابة أو self-hosted).',
  inputs: 1, outputs: [{ id: 'main', label: 'النتيجة' }], requiresKey: true,
  fields: [
    { key: 'url', label: 'رابط الـAPI', type: 'text', required: true, default: 'https://api.airbyte.com', help: 'self-hosted: http://host:8000' },
    { key: 'keyName', label: 'اسم التوكن في الإعدادات', type: 'text', required: false, default: 'airbyteToken' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'connections', options: [
      { value: 'connections', label: 'الاتصالات' }, { value: 'workspaces', label: 'الـworkspaces' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.action ? 'Airbyte · ' + p.action : 'Airbyte'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var token = secret(ctx.secrets, p, 'airbyteToken');
    if (!token) return fail('توكن Airbyte غير مضبوط — ضيفه من إعدادات المنصة (airbyteToken)');
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط الـAPI فاضي');
    var path = p.action === 'workspaces' ? '/api/v1/workspaces' : '/api/v1/connections?limit=50';
    var res = await call(ctx, { url: url + path, method: 'GET', headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Airbyte', res));
    var list = (res.json && (res.json.data || res.json.connections || res.json.workspaces)) || [];
    if (!Array.isArray(list)) list = [];
    return ok({ count: list.length, items: list.map(function (x) { return { id: x.connectionId || x.workspaceId || x.id, name: x.name, status: x.status || null }; }) });
  }
};
