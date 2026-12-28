/* الأتمتة — Grafana Loki (HTTP API)
   GET {url}/loki/api/v1/labels · /query_range — Basic اختياري */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'loki', group: 'برمجة', name: 'Loki — اللوجز', icon: '▲', color: '#f46800',
  description: 'بيقرا الليبلز أو نتيجة استعلام من Grafana Loki.',
  inputs: 1, outputs: [{ id: 'main', label: 'النتيجة' }], requiresKey: false,
  fields: [
    { key: 'url', label: 'رابط Loki', type: 'text', required: true, default: 'http://127.0.0.1:3100' },
    { key: 'query', label: 'استعلام LogQL (اختياري)', type: 'code', required: false, default: '' },
    { key: 'username', label: 'اسم المستخدم (اختياري)', type: 'text', required: false, default: '' },
    { key: 'keyName', label: 'اسم السر في الإعدادات (اختياري)', type: 'text', required: false, default: 'lokiPassword' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 20000 }
  ],
  subtitle: function () { return 'Loki'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط Loki فاضي');
    var headers = { Accept: 'application/json' };
    var pass = secret(ctx.secrets, p, 'lokiPassword');
    if (pass) headers.Authorization = 'Basic ' + btoa(String(p.username || '') + ':' + pass);
    var path;
    if (p.query) {
      var end = Date.now() * 1e6;
      path = '/loki/api/v1/query_range?query=' + encodeURIComponent(tpl(ctx, p.query)) + '&limit=100&start=' + (end - 3600e9) + '&end=' + end;
    } else {
      path = '/loki/api/v1/labels';
    }
    var res = await call(ctx, { url: url + path, method: 'GET', headers: headers, timeoutMs: Number(p.timeoutMs) || 20000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Loki', res));
    var data = (res.json && res.json.data) || [];
    return ok({ count: Array.isArray(data) ? data.length : 0, data: Array.isArray(data) ? data.slice(0, 100) : data });
  }
};
