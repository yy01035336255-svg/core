/* الأتمتة — Kubernetes API (قراءة موارد الكلاستر)
   GET {server}/api/v1/namespaces/{ns}/pods · /apis/apps/v1/... · /api/v1/nodes
   التوكن من ctx.secrets وعمره ما يظهر في أي ناتج. */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

var PATHS = {
  pods: function (ns) { return '/api/v1/namespaces/' + encodeURIComponent(ns) + '/pods'; },
  deployments: function (ns) { return '/apis/apps/v1/namespaces/' + encodeURIComponent(ns) + '/deployments'; },
  services: function (ns) { return '/api/v1/namespaces/' + encodeURIComponent(ns) + '/services'; },
  events: function (ns) { return '/api/v1/namespaces/' + encodeURIComponent(ns) + '/events?limit=50'; },
  nodes: function () { return '/api/v1/nodes'; }
};

export default {
  id: 'kubernetes', group: 'سيرفرات', name: 'Kubernetes — موارد الكلاستر', icon: '⬢', color: '#326ce5',
  description: 'بيقرا البودات والديبلويمنتس والسيرفسز والنودز من Kubernetes API بتوكن الحساب.',
  inputs: 1, outputs: [{ id: 'main', label: 'الموارد' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'kubeToken', help: 'اسم التوكن زي ما هو محفوظ في إعدادات المنصة.' },
    { key: 'server', label: 'رابط الـAPI', type: 'text', required: true, default: 'https://kubernetes.example.com', help: 'رابط الـAPI بتاع الكلاستر (من غير / في الآخر).' },
    { key: 'namespace', label: 'الـnamespace', type: 'text', required: false, default: 'default' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'pods', options: [
      { value: 'pods', label: 'البودات' }, { value: 'deployments', label: 'الديبلويمنتس' },
      { value: 'services', label: 'السيرفسز' }, { value: 'events', label: 'الأحداث' },
      { value: 'nodes', label: 'النودز' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.action ? 'Kubernetes · ' + p.action : 'Kubernetes'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var token = secret(ctx.secrets, p, 'kubeToken');
    if (!token) return fail('توكن Kubernetes غير مضبوط — ضيفه من إعدادات المنصة (kubeToken)');
    var server = base(tpl(ctx, p.server));
    if (!server) return fail('رابط الـAPI فاضي');
    var path = (PATHS[p.action] || PATHS.pods)(tpl(ctx, p.namespace || 'default'));
    var res = await call(ctx, {
      url: server + path, method: 'GET',
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
      timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Kubernetes', res));
    var items = (res.json && res.json.items) || [];
    return ok({
      count: items.length,
      items: items.map(function (x) {
        var m = x.metadata || {};
        var st = x.status || {};
        return {
          name: m.name, namespace: m.namespace, created: m.creationTimestamp,
          status: st.phase || (st.conditions && st.conditions[0] && st.conditions[0].type) || null,
          image: (x.spec && x.spec.containers && x.spec.containers[0] && x.spec.containers[0].image) || null
        };
      })
    });
  }
};
