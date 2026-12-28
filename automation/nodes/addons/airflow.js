/* الأتمتة — Apache Airflow (REST API v1)
   GET {url}/api/v1/dags · /api/v1/dags/{dag}/dagRuns?order_by=-execution_date
   Basic auth (user:pass) أو توكن. */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'airflow', group: 'أتمتة', name: 'Airflow — الـDAGs', icon: '◈', color: '#017cee',
  description: 'بيقرا الـDAGs وآخر تشغيلاتها من Airflow REST API.',
  inputs: 1, outputs: [{ id: 'main', label: 'الـDAGs' }], requiresKey: true,
  fields: [
    { key: 'url', label: 'رابط Airflow', type: 'text', required: true, default: 'https://airflow.example.com' },
    { key: 'username', label: 'اسم المستخدم', type: 'text', required: false, default: 'admin' },
    { key: 'keyName', label: 'اسم سر الباسورد في الإعدادات', type: 'text', required: false, default: 'airflowPassword' },
    { key: 'dag', label: 'اسم الـDAG (للتشغيلات)', type: 'text', required: false, default: '' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'dags', options: [
      { value: 'dags', label: 'الـDAGs' }, { value: 'runs', label: 'تشغيلات DAG' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.action ? 'Airflow · ' + p.action : 'Airflow'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var password = secret(ctx.secrets, p, 'airflowPassword');
    if (!password) return fail('باسورد Airflow غير مضبوط — ضيفه من إعدادات المنصة (airflowPassword)');
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط Airflow فاضي');
    var path = '/api/v1/dags?limit=100';
    if (p.action === 'runs') {
      var dag = tpl(ctx, p.dag);
      if (!dag) return fail('اكتب اسم الـDAG الأول عشان تجيب تشغيلاته');
      path = '/api/v1/dags/' + encodeURIComponent(dag) + '/dagRuns?limit=25&order_by=-execution_date';
    }
    var res = await call(ctx, {
      url: url + path, method: 'GET',
      headers: { Authorization: 'Basic ' + btoa(String(p.username || 'admin') + ':' + password), Accept: 'application/json' },
      timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Airflow', res));
    var list = (res.json && (res.json.dags || res.json.dag_runs)) || [];
    return ok({
      count: list.length,
      items: list.map(function (x) {
        return x.dag_id
          ? { dag: x.dag_id, paused: !!x.is_paused, schedule: x.schedule_interval || null, owners: x.owners || [] }
          : { dag: x.dag_id, run: x.dag_run_id || x.run_id, state: x.state, started: x.start_date || null, ended: x.end_date || null };
      })
    });
  }
};
