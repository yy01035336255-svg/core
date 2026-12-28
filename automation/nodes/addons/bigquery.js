/* الأتمتة — BigQuery (REST v2)
   POST https://bigquery.googleapis.com/bigquery/v2/projects/{project}/queries — Bearer (OAuth access token) */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'bigquery', group: 'قواعد بيانات', name: 'BigQuery — استعلام', icon: '▣', color: '#4285f4',
  description: 'بينفّذ استعلام على BigQuery ويرجّع الصفوف بتوكن وصول.',
  inputs: 1, outputs: [{ id: 'main', label: 'الصفوف' }], requiresKey: true,
  fields: [
    { key: 'project', label: 'Project ID', type: 'text', required: true, default: '' },
    { key: 'keyName', label: 'اسم التوكن في الإعدادات', type: 'text', required: false, default: 'gcpToken' },
    { key: 'sql', label: 'الاستعلام', type: 'code', required: true, default: 'select 1 as ok' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 60000 }
  ],
  subtitle: function (p) { return p && p.project ? 'BigQuery · ' + p.project : 'BigQuery'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var token = secret(ctx.secrets, p, 'gcpToken');
    if (!token) return fail('توكن Google Cloud غير مضبوط — ضيفه من إعدادات المنصة (gcpToken)');
    var project = tpl(ctx, p.project);
    if (!project) return fail('Project ID مطلوب');
    var res = await call(ctx, {
      url: 'https://bigquery.googleapis.com/bigquery/v2/projects/' + encodeURIComponent(project) + '/queries',
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: tpl(ctx, p.sql), useLegacySql: false }),
      timeoutMs: Number(p.timeoutMs) || 60000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('BigQuery', res));
    var j = res.json || {};
    var fields = (j.schema && j.schema.fields) || [];
    var rows = (j.rows || []).map(function (r) {
      var o = {};
      (r.f || []).forEach(function (cell, i) {
        var name = (fields[i] && fields[i].name) || ('col' + i);
        o[name] = cell.v;
      });
      return o;
    });
    return ok({ rows: rows.length, totalRows: j.totalRows || rows.length, items: rows.slice(0, 50) });
  }
};
