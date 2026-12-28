/* الأتمتة — Prometheus (HTTP API)
   GET {url}/api/v1/query?query=... — Basic auth اختياري */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'prometheus', group: 'برمجة', name: 'Prometheus — استعلام', icon: '▲', color: '#e6522c',
  description: 'بينفّذ استعلام PromQL ويرجّع القيم من Prometheus.',
  inputs: 1, outputs: [{ id: 'main', label: 'القيم' }], requiresKey: false,
  fields: [
    { key: 'url', label: 'رابط Prometheus', type: 'text', required: true, default: 'http://127.0.0.1:9090' },
    { key: 'query', label: 'الاستعلام (PromQL)', type: 'code', required: true, default: 'up' },
    { key: 'username', label: 'اسم المستخدم (اختياري)', type: 'text', required: false, default: '' },
    { key: 'keyName', label: 'اسم السر في الإعدادات (اختياري)', type: 'text', required: false, default: 'prometheusPassword' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 20000 }
  ],
  subtitle: function (p) { return p && p.query ? String(p.query).slice(0, 30) : 'Prometheus'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط Prometheus فاضي');
    var headers = { Accept: 'application/json' };
    var pass = secret(ctx.secrets, p, 'prometheusPassword');
    if (pass) headers.Authorization = 'Basic ' + btoa(String(p.username || '') + ':' + pass);
    var res = await call(ctx, {
      url: url + '/api/v1/query?query=' + encodeURIComponent(tpl(ctx, p.query)), method: 'GET',
      headers: headers, timeoutMs: Number(p.timeoutMs) || 20000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Prometheus', res));
    if (res.json && res.json.status === 'error') return fail('Prometheus: ' + (res.json.error || 'خطأ في الاستعلام'));
    var result = (res.json && res.json.data && res.json.data.result) || [];
    return ok({
      count: result.length,
      items: result.map(function (x) { return { metric: x.metric, value: x.value && x.value[1], at: x.value && x.value[0] }; })
    });
  }
};
