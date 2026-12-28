/* الأتمتة — Semrush (Analytics API)
   GET https://api.semrush.com/analytics/v1/?key=...&type=domain_ranks&domain=... — بيرجّع CSV */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'semrush', group: 'بيانات', name: 'Semrush — ترتيب الدومين', icon: '◇', color: '#ff642d',
  description: 'بيجيب ترتيب الدومين وعدد الزيارات التقديري من Semrush.',
  inputs: 1, outputs: [{ id: 'main', label: 'البيانات' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'semrushKey' },
    { key: 'domain', label: 'الدومين', type: 'text', required: true, default: '{{input.domain}}' },
    { key: 'database', label: 'قاعدة البيانات', type: 'text', required: false, default: 'eg', help: 'eg لمصر، us لأمريكا…' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.domain ? 'Semrush · ' + p.domain : 'Semrush'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'semrushKey');
    if (!key) return fail('مفتاح Semrush غير مضبوط — ضيفه من إعدادات المنصة (semrushKey)');
    var domain = tpl(ctx, p.domain);
    if (!domain) return fail('الدومين مطلوب');
    var url = 'https://api.semrush.com/analytics/v1/?key=' + encodeURIComponent(key) + '&type=domain_ranks&domain=' + encodeURIComponent(domain) + '&database=' + encodeURIComponent(p.database || 'eg') + '&export_columns=Db,Dn,Rk,Or,Ot,Oc,Ad,At,Ac';
    var res = await call(ctx, { url: url, method: 'GET', headers: { Accept: 'text/csv' }, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Semrush', res));
    var text = String(res.text || '');
    if (/^ERROR/i.test(text)) return fail('Semrush: ' + text.slice(0, 200));
    var lines = text.trim().split('\n');
    var head = (lines[0] || '').split(';');
    var row = (lines[1] || '').split(';');
    var out = {};
    head.forEach(function (h, i) { out[h] = row[i]; });
    return ok({ domain: domain, data: out, raw: text.slice(0, 2000) });
  }
};
