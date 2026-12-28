/* الأتمتة — Weights & Biases
   'https://api.wandb.ai/graphql' — مفتاح: wandbKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'wandb', group: 'ذكاء اصطناعي', name: 'Weights & Biases', icon: '📊', color: '#FFBE00',
  description: 'يسجّل قياس (metric) في W&B.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'wandbKey' }",
    "{ key: 'entity', label: 'الحساب', type: 'text', required: true, default: '' }",
    "{ key: 'project', label: 'المشروع', type: 'text', required: true, default: '' }",
    "{ key: 'metric', label: 'اسم القياس', type: 'text', required: true, default: 'score' }",
    "{ key: 'value', label: 'القيمة', type: 'number', required: true, default: 0 }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'wandbKey'] || secrets.wandbKey || '';
    if (!key) return fail('مفتاح Weights & Biases غير مضبوط — ضيفه من إعدادات المنصة (wandbKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var q = 'mutation Log($project: String!, $entity: String!, $run: String!, $files: [JSONString!]!) { createRunFiles(input: {projectName: $project, entityName: $entity, runName: $run, files: $files}) { files { name } } }';
    var payload = JSON.stringify({ t: t(p.metric || 'score'), v: Number(p.value || 0) });
    var body = { query: q, variables: { project: t(p.project), entity: t(p.entity), run: 'automation-' + Date.now(), files: [payload] } };
    var res = await httpCall(ctx, { url: 'https://api.wandb.ai/graphql', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + btoa('api:' + key) }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Weights & Biases رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: (out && out.data) || out, keyMasked: maskSecret(key) });
  }
};
export default node;
