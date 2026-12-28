/* الأتمتة — Exa
   POST 'https://api.exa.ai/search' — مفتاح: exaKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'exa', group: 'ذكاء اصطناعي', name: 'Exa', icon: '🔭', color: '#1F2937',
  description: 'بحث دلالي على الويب عبر Exa.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'exaKey' },
    { key: 'query', label: 'الاستعلام', type: 'text', required: true, default: '{{input}}' },
    { key: 'numResults', label: 'عدد النتائج', type: 'number', required: false, default: 5 }
  ],
  subtitle: function (p) { return 'Exa'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'exaKey'] || secrets.exaKey || '';
    if (!key) return fail('مفتاح Exa غير مضبوط — ضيفه من إعدادات المنصة (exaKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { query: t(p.query || '{{input}}'), numResults: Number(p.numResults || 5) };
    var res = await httpCall(ctx, { url: 'https://api.exa.ai/search', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Exa رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { results: (out && out.results) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
