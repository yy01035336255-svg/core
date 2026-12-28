/* الأتمتة — Camunda (عملية)
   يبدأ عملية Camunda 8 (Zeebe REST) أو Camunda 7. مفتاح: camundaToken + رابط.
   مخرج: {ok, data, error} — data = {processId, status} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'camunda', group: 'أتمتة', name: 'Camunda', icon: '⚙️', color: '#F26D21',
  description: 'يبدأ عملية (process) على Camunda.', inputs: 1,
  outputs: [{ id: 'main', label: 'العملية' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'camundaToken' },
    { key: 'baseUrl', label: 'رابط الـ API', type: 'text', required: true, default: '', placeholder: 'https://xxx.zeebe.camunda.io' },
    { key: 'processId', label: 'معرّف العملية', type: 'text', required: true, default: '' },
    { key: 'variables', label: 'المتغيرات (JSON)', type: 'code', required: false, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.processId) || 'Camunda'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'camundaToken'] || secrets.camundaToken || '';
    if (!token) return fail('توكن Camunda غير مضبوط — ضيفه من إعدادات المنصة (camundaToken)');
    if (!p.baseUrl || !p.processId) return fail('رابط الـ API ومعرّف العملية مطلوبين');
    var base = String(p.baseUrl).replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(base)) base = 'https://' + base;
    var raw = template(p.variables, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var vars = {};
    try { vars = JSON.parse(raw || '{}'); } catch (e) { vars = {}; }
    var body = JSON.stringify({ processDefinitionId: p.processId, variables: vars });
    var res = await httpCall(ctx, { url: base + '/v2/process-instances', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: body, timeoutMs: 30000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Camunda رفض البدء: ' + (((out && (out.message || out.title)) || ('HTTP ' + res.status))), secrets));
    return ok({ processId: (out && out.processInstanceKey) || null, status: (out && out.state) || 'created', keyMasked: maskSecret(token) });
  }
};
export default node;
