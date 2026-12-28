/* الأتمتة — Tavily
   POST 'https://api.tavily.com/search' — مفتاح: tavilyKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'tavily', group: 'ذكاء اصطناعي', name: 'Tavily', icon: '🕸️', color: '#0EA5E9',
  description: 'بحث جاهز للـ AI عبر Tavily.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'tavilyKey' },
    { key: 'query', label: 'الاستعلام', type: 'text', required: true, default: '{{input}}' },
    { key: 'depth', label: 'العمق', type: 'select', required: false, default: 'basic', options: [{ value: 'basic', label: 'أساسي' }, { value: 'advanced', label: 'متقدم' }] }
  ],
  subtitle: function (p) { return 'Tavily'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'tavilyKey'] || secrets.tavilyKey || '';
    if (!key) return fail('مفتاح Tavily غير مضبوط — ضيفه من إعدادات المنصة (tavilyKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { api_key: key, query: t(p.query || '{{input}}'), search_depth: p.depth || 'basic' };
    var res = await httpCall(ctx, { url: 'https://api.tavily.com/search', method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Tavily رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { answer: (out && out.answer) || '', results: (out && out.results) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
