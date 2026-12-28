/* الأتمتة — Node-RED (Admin API)
   GET {url}/flows · /settings · /nodes
   هيدر Authorization: Bearer {adminToken} (من settings.js → adminAuth). */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

var PATHS = { flows: '/flows', settings: '/settings', nodes: '/nodes' };

export default {
  id: 'node-red', group: 'أتمتة', name: 'Node-RED — الـFlows', icon: '◈', color: '#8f0000',
  description: 'بيقرا flows وإعدادات Node-RED من الـAdmin API.',
  inputs: 1, outputs: [{ id: 'main', label: 'الـFlows' }], requiresKey: true,
  fields: [
    { key: 'url', label: 'رابط Node-RED', type: 'text', required: true, default: 'https://nodered.example.com' },
    { key: 'keyName', label: 'اسم التوكن في الإعدادات', type: 'text', required: false, default: 'nodeRedToken' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'flows', options: [
      { value: 'flows', label: 'الـflows' }, { value: 'nodes', label: 'العُقد المتاحة' }, { value: 'settings', label: 'الإعدادات' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.action ? 'Node-RED · ' + p.action : 'Node-RED'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var token = secret(ctx.secrets, p, 'nodeRedToken');
    if (!token) return fail('توكن Node-RED غير مضبوط — ضيفه من إعدادات المنصة (nodeRedToken)');
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط Node-RED فاضي');
    var res = await call(ctx, { url: url + (PATHS[p.action] || PATHS.flows), method: 'GET', headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Node-RED', res));
    if (p.action === 'settings') return ok({ settings: res.json });
    var list = Array.isArray(res.json) ? res.json : [];
    if (p.action === 'nodes') {
      return ok({ count: list.length, items: list.slice(0, 100).map(function (x) { return { id: x.id, name: x.name, type: x.type, version: x.version }; }) });
    }
    var tabs = list.filter(function (x) { return x && x.type === 'tab'; });
    return ok({ count: tabs.length, items: tabs.map(function (x) { return { id: x.id, label: x.label, disabled: !!x.disabled, nodes: list.filter(function (y) { return y.z === x.id; }).length }; }) });
  }
};
