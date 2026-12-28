/* الأتمتة — Caddy Admin API
   GET {admin}/config/ · /reverse_proxy/upstreams
   الـadmin API بيرد على localhost:2019 افتراضيًا. */
import { ok, fail } from '../_util.js';
import { base, call, refuse, netHint } from './_common.js';

var PATHS = { config: '/config/', upstreams: '/reverse_proxy/upstreams' };

export default {
  id: 'caddy', group: 'سيرفرات', name: 'Caddy — الإعدادات', icon: '⬢', color: '#22b638',
  description: 'بيقرا إعدادات Caddy الشغالة والـupstreams من الـAdmin API.',
  inputs: 1, outputs: [{ id: 'main', label: 'الإعدادات' }], requiresKey: false,
  fields: [
    { key: 'admin', label: 'رابط الـAdmin API', type: 'text', required: true, default: 'http://127.0.0.1:2019' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'config', options: [
      { value: 'config', label: 'الإعدادات الشغالة' }, { value: 'upstreams', label: 'الـupstreams' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 15000 }
  ],
  subtitle: function (p) { return p && p.action ? 'Caddy · ' + p.action : 'Caddy'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var admin = base(p.admin);
    if (!admin) return fail('رابط الـAdmin API فاضي');
    var res = await call(ctx, { url: admin + (PATHS[p.action] || PATHS.config), method: 'GET', headers: { Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 15000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Caddy', res));
    if (p.action === 'upstreams') {
      var ups = Array.isArray(res.json) ? res.json : [];
      return ok({ count: ups.length, items: ups });
    }
    var cfg = res.json || {};
    var servers = (cfg.apps && cfg.apps.http && cfg.apps.http.servers) || {};
    return ok({ servers: Object.keys(servers), config: cfg });
  }
};
