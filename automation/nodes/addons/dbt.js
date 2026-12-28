/* الأتمتة — dbt Cloud
   GET https://cloud.getdbt.com/api/v2/accounts/{account}/runs/ — Authorization: Token {api key} */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'dbt-cloud', group: 'بيانات', name: 'dbt Cloud — التشغيلات', icon: '◇', color: '#ff694a',
  description: 'بيقرا آخر تشغيلات dbt Cloud وحالتها.',
  inputs: 1, outputs: [{ id: 'main', label: 'التشغيلات' }], requiresKey: true,
  fields: [
    { key: 'account', label: 'Account ID', type: 'text', required: true, default: '' },
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'dbtKey' },
    { key: 'limit', label: 'عدد النتائج', type: 'number', required: false, default: 20 },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.account ? 'dbt Cloud · ' + p.account : 'dbt Cloud'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'dbtKey');
    if (!key) return fail('مفتاح dbt Cloud غير مضبوط — ضيفه من إعدادات المنصة (dbtKey)');
    var account = tpl(ctx, p.account).replace(/[^\d]/g, '');
    if (!account) return fail('Account ID مطلوب');
    var limit = Math.max(1, Math.min(100, Number(p.limit) || 20));
    var res = await call(ctx, {
      url: 'https://cloud.getdbt.com/api/v2/accounts/' + account + '/runs/?limit=' + limit + '&order_by=-id', method: 'GET',
      headers: { Authorization: 'Token ' + key, Accept: 'application/json' },
      timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('dbt Cloud', res));
    var list = (res.json && res.json.data) || [];
    return ok({ count: list.length, items: list.map(function (r) { return { id: r.id, status: r.status_humanized || r.status, job: r.job && r.job.name, started: r.started_at, finished: r.finished_at }; }) });
  }
};
