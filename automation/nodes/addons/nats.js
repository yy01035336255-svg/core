/* الأتمتة — NATS (Monitoring HTTP)
   GET {url}/varz · /connz · /subsz — المنفذ 8222 افتراضيًا. */
import { ok, fail } from '../_util.js';
import { base, call, refuse, netHint } from './_common.js';

var PATHS = { varz: '/varz', connz: '/connz', subsz: '/subsz' };

export default {
  id: 'nats', group: 'أتمتة', name: 'NATS — الحالة', icon: '◈', color: '#27aae1',
  description: 'بيقرا حالة سيرفر NATS والاتصالات من مونيتور HTTP.',
  inputs: 1, outputs: [{ id: 'main', label: 'الحالة' }], requiresKey: false,
  fields: [
    { key: 'url', label: 'رابط المونيتور', type: 'text', required: true, default: 'http://127.0.0.1:8222' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'varz', options: [
      { value: 'varz', label: 'حالة السيرفر' }, { value: 'connz', label: 'الاتصالات' }, { value: 'subsz', label: 'الاشتراكات' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 15000 }
  ],
  subtitle: function (p) { return p && p.action ? 'NATS · ' + p.action : 'NATS'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var url = base(p.url);
    if (!url) return fail('رابط المونيتور فاضي');
    var res = await call(ctx, { url: url + (PATHS[p.action] || PATHS.varz), method: 'GET', headers: { Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 15000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('NATS', res));
    var j = res.json || {};
    if (p.action === 'varz') return ok({ version: j.version, uptime: j.uptime, connections: j.connections, subscriptions: j.subscriptions, messages: j.in_msgs });
    var list = (j.connections || j.num_subscriptions || []);
    return ok({ count: Array.isArray(list) ? list.length : j.num_connections || 0, data: j });
  }
};
