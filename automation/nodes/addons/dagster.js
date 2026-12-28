/* الأتمتة — Dagster (GraphQL)
   POST {url}/graphql { query: "{ runsOrError(limit: 10) { __typename ... on Runs { results { runId status } } } }" } */
import { ok, fail } from '../_util.js';
import { base, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'dagster', group: 'أتمتة', name: 'Dagster — التشغيلات', icon: '◈', color: '#654ff0',
  description: 'بيقرا آخر تشغيلات Dagster من الـGraphQL API.',
  inputs: 1, outputs: [{ id: 'main', label: 'التشغيلات' }], requiresKey: false,
  fields: [
    { key: 'url', label: 'رابط Dagster', type: 'text', required: true, default: 'https://dagster.example.com' },
    { key: 'keyName', label: 'اسم التوكن في الإعدادات (اختياري)', type: 'text', required: false, default: 'dagsterKey' },
    { key: 'limit', label: 'عدد التشغيلات', type: 'number', required: false, default: 10 },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'Dagster'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var url = base(p.url);
    if (!url) return fail('رابط Dagster فاضي');
    var key = secret(ctx.secrets, p, 'dagsterKey');
    var limit = Math.max(1, Math.min(50, Number(p.limit) || 10));
    var query = '{ runsOrError(limit: ' + limit + ') { __typename ... on Runs { results { runId status jobName startTime endTime } } ... on PythonError { message } } }';
    var headers = { 'Content-Type': 'application/json' };
    if (key) headers.Authorization = 'Bearer ' + key;
    var res = await call(ctx, { url: url + '/graphql', method: 'POST', headers: headers, body: JSON.stringify({ query: query }), timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Dagster', res));
    if (res.json && res.json.errors && res.json.errors.length) return fail('Dagster: ' + (res.json.errors[0].message || 'خطأ في الاستعلام'));
    var runs = (res.json && res.json.data && res.json.data.runsOrError && res.json.data.runsOrError.results) || [];
    return ok({
      count: runs.length,
      items: runs.map(function (x) { return { run: x.runId, job: x.jobName, status: x.status, started: x.startTime || null, ended: x.endTime || null }; })
    });
  }
};
