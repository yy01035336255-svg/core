/* الأتمتة — Dify (workflow)
   يشغّل workflow على Dify ويرجّع الناتج. مفتاح: difyKey.
   مخرج: {ok, data, error} — data = {outputs, runId, status} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'dify', group: 'أتمتة', name: 'Dify (workflow)', icon: '🧠', color: '#1C64F2',
  description: 'يشغّل workflow على Dify ويرجّع الناتج.', inputs: 1,
  outputs: [{ id: 'main', label: 'الناتج' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'difyKey' },
    { key: 'baseUrl', label: 'رابط الـ API', type: 'text', required: false, default: 'https://api.dify.ai' },
    { key: 'inputs', label: 'المدخلات (JSON)', type: 'code', required: false, default: '{{input}}' },
    { key: 'user', label: 'معرّف المستخدم', type: 'text', required: false, default: 'automation' }
  ],
  subtitle: function (p) { return String((p && p.baseUrl) || 'dify').replace(/^https?:\/\//, ''); },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'difyKey'] || secrets.difyKey || '';
    if (!key) return fail('مفتاح Dify غير مضبوط — ضيفه من إعدادات المنصة (difyKey)');
    var base = String(p.baseUrl || 'https://api.dify.ai').replace(/\/+$/, '');
    var raw = template(p.inputs, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var inputs = {};
    try { inputs = JSON.parse(raw || '{}'); } catch (e) { inputs = { input: raw }; }
    var res = await httpCall(ctx, { url: base + '/v1/workflows/run', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({ inputs: inputs, response_mode: 'blocking', user: p.user || 'automation' }), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Dify رفض التشغيل: ' + (((out && (out.message || out.code)) || ('HTTP ' + res.status))), secrets));
    var data = (out && out.data) || {};
    return ok({ outputs: data.outputs || null, runId: (data.id || (out && out.workflow_run_id)) || null, status: data.status || null, keyMasked: maskSecret(key) });
  }
};
export default node;
