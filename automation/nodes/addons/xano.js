/* الأتمتة — Xano (نداء أي endpoint)
   GET {url}/api:{group}/{name} — Bearer اختياري */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'xano', group: 'إنتاجية', name: 'Xano — نداء endpoint', icon: '○', color: 'var(--ink, #1c1c1c)',
  description: 'بينادي أي endpoint في Xano (GET) ويرجّع الرد.',
  inputs: 1, outputs: [{ id: 'main', label: 'الرد' }], requiresKey: false,
  fields: [
    { key: 'url', label: 'رابط الـAPI', type: 'text', required: true, default: 'https://xxxx.xano.io', help: 'زي https://abcd-1234.xano.io' },
    { key: 'path', label: 'المسار', type: 'text', required: true, default: '/api:meta/swagger', help: 'زي /api:shop/items' },
    { key: 'query', label: 'الكويري (اختياري)', type: 'text', required: false, default: '' },
    { key: 'keyName', label: 'اسم التوكن في الإعدادات (اختياري)', type: 'text', required: false, default: 'xanoToken' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.path ? 'Xano · ' + String(p.path).slice(0, 40) : 'Xano'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط الـAPI فاضي');
    var path = String(tpl(ctx, p.path) || '');
    if (!path) return fail('المسار مطلوب');
    if (path.charAt(0) !== '/') path = '/' + path;
    var headers = { Accept: 'application/json' };
    var token = secret(ctx.secrets, p, 'xanoToken');
    if (token) headers.Authorization = 'Bearer ' + token;
    var full = url + path + (p.query ? (path.indexOf('?') >= 0 ? '&' : '?') + String(p.query) : '');
    var res = await call(ctx, { url: full, method: 'GET', headers: headers, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Xano', res));
    return ok({ status: res.status, data: res.json });
  }
};
