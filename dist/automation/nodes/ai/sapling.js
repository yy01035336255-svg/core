/* الأتمتة — Sapling
   'https://api.sapling.ai/api/v1/' + (p.op || 'edits') — مفتاح: saplingKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'sapling', group: 'إنتاجية', name: 'Sapling', icon: '✍️', color: '#7C3AED',
  description: 'تحسين كتابة/تدقيق عبر Sapling.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'saplingKey' }",
    "{ key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'op', label: 'العملية', type: 'select', required: true, default: 'edits', options: [{ value: 'edits', label: 'تصحيحات' }, { value: 'aidetect', label: 'كشف AI' }] }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'saplingKey'] || secrets.saplingKey || '';
    if (!key) return fail('مفتاح Sapling غير مضبوط — ضيفه من إعدادات المنصة (saplingKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { key: key, text: t(p.text || '{{input}}'), session_id: 'automation-' + Date.now() };
    var res = await httpCall(ctx, { url: 'https://api.sapling.ai/api/v1/' + (p.op || 'edits'), method: 'POST',
      headers: "{ 'Content-Type': 'application/json' }", body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Sapling رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
