/* الأتمتة — Serper
   POST 'https://google.serper.dev/search' — مفتاح: serperKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'serper', group: 'ذكاء اصطناعي', name: 'Serper', icon: '🔍', color: '#4285F4',
  description: 'بحث Google عبر Serper.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'serperKey' },
    { key: 'query', label: 'الاستعلام', type: 'text', required: true, default: '{{input}}' },
    { key: 'num', label: 'عدد النتائج', type: 'number', required: false, default: 10 }
  ],
  subtitle: function (p) { return 'Serper'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'serperKey'] || secrets.serperKey || '';
    if (!key) return fail('مفتاح Serper غير مضبوط — ضيفه من إعدادات المنصة (serperKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { q: t(p.query || '{{input}}'), num: Number(p.num || 10) };
    var res = await httpCall(ctx, { url: 'https://google.serper.dev/search', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-KEY': key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Serper رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { organic: (out && out.organic) || [], answerBox: (out && out.answerBox) || null }, keyMasked: maskSecret(key) });
  }
};
export default node;
