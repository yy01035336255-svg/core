/* الأتمتة — Budibase (REST API)
   GET {url}/api/applications · /api/tables
   هيدر x-budibase-api-key (+ x-budibase-app-id لو محتاج). */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'budibase', group: 'أتمتة', name: 'Budibase — التطبيقات', icon: '◈', color: '#0b57d0',
  description: 'بيقرا تطبيقات وجداول Budibase من الـAPI.',
  inputs: 1, outputs: [{ id: 'main', label: 'التطبيقات' }], requiresKey: true,
  fields: [
    { key: 'url', label: 'رابط Budibase', type: 'text', required: true, default: 'https://budibase.example.com' },
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'budibaseKey' },
    { key: 'appId', label: 'App ID (للجداول)', type: 'text', required: false, default: '' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'applications', options: [
      { value: 'applications', label: 'التطبيقات' }, { value: 'tables', label: 'الجداول' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.action ? 'Budibase · ' + p.action : 'Budibase'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'budibaseKey');
    if (!key) return fail('مفتاح Budibase غير مضبوط — ضيفه من إعدادات المنصة (budibaseKey)');
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط Budibase فاضي');
    var headers = { 'x-budibase-api-key': key, Accept: 'application/json' };
    var path = '/api/applications';
    if (p.action === 'tables') {
      var appId = tpl(ctx, p.appId);
      if (!appId) return fail('اكتب الـApp ID الأول عشان تجيب الجداول');
      headers['x-budibase-app-id'] = appId;
      path = '/api/tables';
    }
    var res = await call(ctx, { url: url + path, method: 'GET', headers: headers, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Budibase', res));
    var list = Array.isArray(res.json) ? res.json : [];
    return ok({ count: list.length, items: list.map(function (x) { return { id: x._id || x.id, name: x.name, type: x.type || null, updated: x.updatedAt || null }; }) });
  }
};
