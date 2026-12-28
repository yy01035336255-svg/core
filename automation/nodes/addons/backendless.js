/* الأتمتة — Backendless (REST)
   GET https://api.backendless.com/{appId}/{apiKey}/data/{table} */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'backendless', group: 'إنتاجية', name: 'Backendless — الجداول', icon: '○', color: '#1f9dd9',
  description: 'بيقرا صفوف من جدول في Backendless.',
  inputs: 1, outputs: [{ id: 'main', label: 'الصفوف' }], requiresKey: true,
  fields: [
    { key: 'appId', label: 'Application ID', type: 'text', required: true, default: '' },
    { key: 'keyName', label: 'اسم مفتاح الـAPI في الإعدادات', type: 'text', required: false, default: 'backendlessKey', help: 'REST API Key من التطبيق.' },
    { key: 'table', label: 'اسم الجدول', type: 'text', required: true, default: 'Person' },
    { key: 'pageSize', label: 'عدد الصفوف', type: 'number', required: false, default: 20 },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.table ? 'Backendless · ' + p.table : 'Backendless'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'backendlessKey');
    if (!key) return fail('مفتاح Backendless غير مضبوط — ضيفه من إعدادات المنصة (backendlessKey)');
    var appId = tpl(ctx, p.appId);
    if (!appId) return fail('Application ID مطلوب');
    var table = tpl(ctx, p.table);
    if (!table) return fail('اسم الجدول مطلوب');
    var size = Math.max(1, Math.min(100, Number(p.pageSize) || 20));
    var res = await call(ctx, {
      url: 'https://api.backendless.com/' + encodeURIComponent(appId) + '/' + encodeURIComponent(key) + '/data/' + encodeURIComponent(table) + '?pageSize=' + size,
      method: 'GET', headers: { Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Backendless', res));
    var list = Array.isArray(res.json) ? res.json : [];
    return ok({ count: list.length, items: list.slice(0, 50) });
  }
};
