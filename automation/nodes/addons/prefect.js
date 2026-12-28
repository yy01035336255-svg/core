/* الأتمتة — Prefect (REST API)
   GET {api}/flows · /flow_runs?sort=-start_time
   التوكن Bearer (Prefect Cloud) أو self-hosted على /api. */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

var PATHS = { flows: '/flows?limit=100', runs: '/flow_runs?limit=25&sort=-start_time' };

export default {
  id: 'prefect', group: 'أتمتة', name: 'Prefect — الـFlows', icon: '◈', color: '#024dfd',
  description: 'بيقرا الـflows وآخر التشغيلات من Prefect API.',
  inputs: 1, outputs: [{ id: 'main', label: 'الـFlows' }], requiresKey: true,
  fields: [
    { key: 'api', label: 'رابط الـAPI', type: 'text', required: true, default: 'https://api.prefect.cloud/api', help: 'سحابة: https://api.prefect.cloud/api · سيرفرك: http://host:4200/api' },
    { key: 'keyName', label: 'اسم التوكن في الإعدادات', type: 'text', required: false, default: 'prefectKey' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'flows', options: [
      { value: 'flows', label: 'الـflows' }, { value: 'runs', label: 'آخر التشغيلات' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.action ? 'Prefect · ' + p.action : 'Prefect'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'prefectKey');
    if (!key) return fail('توكن Prefect غير مضبوط — ضيفه من إعدادات المنصة (prefectKey)');
    var api = base(tpl(ctx, p.api));
    if (!api) return fail('رابط الـAPI فاضي');
    var res = await call(ctx, { url: api + (PATHS[p.action] || PATHS.flows), method: 'GET', headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Prefect', res));
    var list = Array.isArray(res.json) ? res.json : [];
    return ok({
      count: list.length,
      items: list.map(function (x) {
        return p.action === 'runs'
          ? { id: x.id, name: x.name, state: (x.state && (x.state.name || x.state.type)) || null, started: x.start_time || null }
          : { id: x.id, name: x.name, created: x.created || null, tags: x.tags || [] };
      })
    });
  }
};
