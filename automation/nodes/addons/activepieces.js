/* الأتمتة — Activepieces (REST API)
   GET {url}/api/v1/flows · /api/v1/runs
   هيدر Authorization: Bearer {apiKey} (Settings → API keys). */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

var PATHS = { flows: '/api/v1/flows', runs: '/api/v1/runs?limit=25' };

export default {
  id: 'activepieces', group: 'أتمتة', name: 'Activepieces — الـFlows', icon: '◈', color: '#6d28d9',
  description: 'بيقرا الـflows وآخر التشغيلات من Activepieces API.',
  inputs: 1, outputs: [{ id: 'main', label: 'الـFlows' }], requiresKey: true,
  fields: [
    { key: 'url', label: 'رابط Activepieces', type: 'text', required: true, default: 'https://cloud.activepieces.com' },
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'activepiecesKey' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'flows', options: [
      { value: 'flows', label: 'الـflows' }, { value: 'runs', label: 'التشغيلات' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.action ? 'Activepieces · ' + p.action : 'Activepieces'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'activepiecesKey');
    if (!key) return fail('مفتاح Activepieces غير مضبوط — ضيفه من إعدادات المنصة (activepiecesKey)');
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط Activepieces فاضي');
    var res = await call(ctx, { url: url + (PATHS[p.action] || PATHS.flows), method: 'GET', headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Activepieces', res));
    var list = (res.json && (res.json.data || res.json)) || [];
    if (!Array.isArray(list)) list = [];
    return ok({
      count: list.length,
      items: list.map(function (x) {
        return p.action === 'runs'
          ? { id: x.id, flow: x.flowId, status: x.status, started: x.startTime || x.created || null }
          : { id: x.id, name: x.displayName || x.name, status: x.status || null, updated: x.updated || null };
      })
    });
  }
};
