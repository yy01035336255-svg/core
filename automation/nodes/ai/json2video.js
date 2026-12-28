/* الأتمتة — JSON2Video
   POST 'https://api.json2video.com/v2/movies' — مفتاح: json2videoKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'json2video', group: 'ذكاء اصطناعي', name: 'JSON2Video', icon: '🎞️', color: '#0EA5E9',
  description: 'يبني فيديو من وصف JSON.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'json2videoKey' }",
    "{ key: 'movie', label: 'وصف الفيلم (JSON)', type: 'code', required: true, default: '{{input}}' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'json2videoKey'] || secrets.json2videoKey || '';
    if (!key) return fail('مفتاح JSON2Video غير مضبوط — ضيفه من إعدادات المنصة (json2videoKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var raw = t(p.movie || '{{input}}');
    var body;
    try { body = { movie: typeof raw === 'string' ? JSON.parse(raw) : raw, resolution: 'full-hd' }; }
    catch (e) { return fail('وصف الفيلم مش JSON صالح'); }
    var res = await httpCall(ctx, { url: 'https://api.json2video.com/v2/movies', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 90000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('JSON2Video رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail || out.message)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
