/* الأتمتة — Google Apps Script (ويب آب)
   بينادي Web App من Apps Script بـ POST. مفتاح اختياري في الرابط.
   مخرج: {ok, data, error} — data = {status, body} */
import { ok, fail, template, httpCall, parseJson, scrub } from '../_util.js';

var node = {
  id: 'appsscript', group: 'أتمتة', name: 'Google Apps Script', icon: '🟨', color: '#0F9D58',
  description: 'بينادي Web App من Google Apps Script.', inputs: 1,
  outputs: [{ id: 'main', label: 'الناتج' }], requiresKey: false,
  fields: [
    { key: 'url', label: 'رابط الـ Web App', type: 'text', required: true, default: '', placeholder: 'https://script.google.com/macros/s/.../exec' },
    { key: 'payload', label: 'البيانات (JSON)', type: 'code', required: false, default: '{{input}}' }
  ],
  subtitle: function () { return 'Apps Script'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    if (!p.url) return fail('رابط الـ Web App مطلوب');
    var raw = template(p.payload, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var res = await httpCall(ctx, { url: p.url, method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: raw || '{}', timeoutMs: 45000 });
    if (res.error) return fail(scrub(res.error, secrets));
    if (!res.ok) return fail(scrub('Apps Script رجّع خطأ: HTTP ' + res.status, secrets));
    var parsed = parseJson(res.text);
    return ok({ status: res.status, body: parsed.ok ? parsed.value : String(res.text || '').slice(0, 4000) });
  }
};
export default node;
