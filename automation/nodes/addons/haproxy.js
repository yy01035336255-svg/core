/* الأتمتة — HAProxy Data Plane API
   GET {url}/v2/info · /v2/services/haproxy/configuration/backends · /v2/services/haproxy/stats
   Basic auth (user:pass) — الباسورد من ctx.secrets. */
import { ok, fail } from '../_util.js';
import { base, secret, call, refuse, netHint } from './_common.js';

var PATHS = {
  info: '/v2/info',
  backends: '/v2/services/haproxy/configuration/backends',
  stats: '/v2/services/haproxy/stats'
};

export default {
  id: 'haproxy', group: 'سيرفرات', name: 'HAProxy — الباك-إندز', icon: '⬢', color: '#106da9',
  description: 'بيقرا إعدادات وإحصائيات HAProxy من الـData Plane API.',
  inputs: 1, outputs: [{ id: 'main', label: 'الباك-إندز' }], requiresKey: true,
  fields: [
    { key: 'url', label: 'رابط الـData Plane API', type: 'text', required: true, default: 'http://127.0.0.1:5555' },
    { key: 'username', label: 'اسم المستخدم', type: 'text', required: true, default: 'admin' },
    { key: 'keyName', label: 'اسم سر الباسورد في الإعدادات', type: 'text', required: false, default: 'haproxyPassword' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'backends', options: [
      { value: 'backends', label: 'الباك-إندز' }, { value: 'stats', label: 'الإحصائيات' }, { value: 'info', label: 'معلومات الـAPI' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 20000 }
  ],
  subtitle: function (p) { return p && p.action ? 'HAProxy · ' + p.action : 'HAProxy'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var password = secret(ctx.secrets, p, 'haproxyPassword');
    if (!password) return fail('باسورد HAProxy غير مضبوط — ضيفه من إعدادات المنصة (haproxyPassword)');
    var url = base(p.url);
    if (!url) return fail('رابط الـAPI فاضي');
    var basic = 'Basic ' + btoa(String(p.username || 'admin') + ':' + password);
    var res = await call(ctx, { url: url + (PATHS[p.action] || PATHS.backends), method: 'GET', headers: { Authorization: basic, Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 20000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('HAProxy', res));
    if (p.action === 'info') return ok({ info: res.json });
    var list = (res.json && (res.json.data || res.json)) || [];
    if (!Array.isArray(list)) list = [];
    return ok({
      count: list.length,
      items: list.map(function (x) {
        return { name: x.name, mode: x.mode || null, balance: x.balance || x.balance_algorithm || null, status: x.status || null, servers: x.servers || undefined };
      })
    });
  }
};
