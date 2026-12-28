/* الأتمتة — Proxmox VE API
   GET {host}/api2/json/nodes · /cluster/resources?type=vm · /version
   التوكن: Authorization: PVEAPIToken=user@realm!tokenid=secret */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

var PATHS = { nodes: '/api2/json/nodes', vms: '/api2/json/cluster/resources?type=vm', version: '/api2/json/version' };

export default {
  id: 'proxmox', group: 'سيرفرات', name: 'Proxmox — النودز والـVMs', icon: '⬢', color: '#e57000',
  description: 'بيقرا نودز وVMs السيرفر من Proxmox VE API بتوكن API.',
  inputs: 1, outputs: [{ id: 'main', label: 'الموارد' }], requiresKey: true,
  fields: [
    { key: 'host', label: 'رابط السيرفر', type: 'text', required: true, default: 'https://pve.example.com:8006', help: 'زي https://1.2.3.4:8006' },
    { key: 'tokenId', label: 'معرّف التوكن', type: 'text', required: true, default: 'user@pam!automation', help: 'user@realm!tokenid' },
    { key: 'keyName', label: 'اسم سر التوكن في الإعدادات', type: 'text', required: false, default: 'proxmoxToken' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'nodes', options: [
      { value: 'nodes', label: 'النودز' }, { value: 'vms', label: 'الـVMs' }, { value: 'version', label: 'الإصدار' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.action ? 'Proxmox · ' + p.action : 'Proxmox'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var tokenSecret = secret(ctx.secrets, p, 'proxmoxToken');
    if (!tokenSecret) return fail('سر توكن Proxmox غير مضبوط — ضيفه من إعدادات المنصة (proxmoxToken)');
    var host = base(tpl(ctx, p.host));
    if (!host) return fail('رابط السيرفر فاضي');
    var tokenId = tpl(ctx, p.tokenId);
    var res = await call(ctx, {
      url: host + (PATHS[p.action] || PATHS.nodes), method: 'GET',
      headers: { Authorization: 'PVEAPIToken=' + tokenId + '=' + tokenSecret, Accept: 'application/json' },
      timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Proxmox', res));
    var data = (res.json && res.json.data) || [];
    if (p.action === 'version') return ok({ version: data });
    var list = Array.isArray(data) ? data : [];
    return ok({
      count: list.length,
      items: list.map(function (x) {
        return { id: x.id || x.node, name: x.name || x.node, type: x.type || 'node', status: x.status || null, uptime: x.uptime || null, maxmem: x.maxmem || null, maxcpu: x.maxcpu || null };
      })
    });
  }
};
