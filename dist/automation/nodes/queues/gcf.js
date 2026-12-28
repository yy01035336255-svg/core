/* الأتمتة — Google Cloud Functions (نداء)
   بينادي دالة سحابية على Google Cloud. مفتاح: googleToken.
   مخرج: {ok, data, error} — data = {status, body} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'gcf', group: 'أتمتة', name: 'Google Cloud Functions', icon: '☁️', color: '#4285F4',
  description: 'بينادي Google Cloud Function (HTTPS trigger).', inputs: 1,
  outputs: [{ id: 'main', label: 'الناتج' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'googleToken' },
    { key: 'url', label: 'رابط الدالة', type: 'text', required: true, default: '', placeholder: 'https://REGION-PROJECT.cloudfunctions.net/NAME' },
    { key: 'payload', label: 'البيانات (JSON)', type: 'code', required: false, default: '{{input}}' }
  ],
  subtitle: function (p) { return String((p && p.url) || '').split('/').filter(Boolean).pop() || 'Cloud Function'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'googleToken'] || secrets.googleToken || '';
    if (!token) return fail('توكن Google غير مضبوط — ضيفه من إعدادات المنصة (googleToken)');
    if (!p.url) return fail('رابط الدالة مطلوب');
    var raw = template(p.payload, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var res = await httpCall(ctx, { url: p.url, method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: raw || '{}', timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    if (!res.ok) return fail(scrub('Cloud Function رجّعت خطأ: HTTP ' + res.status, secrets));
    return ok({ status: res.status, body: parseJson(res.text).value, keyMasked: maskSecret(token) });
  }
};
export default node;
