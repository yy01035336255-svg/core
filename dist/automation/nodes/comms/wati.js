/* الأتمتة — WATI (واتساب)
   يبعت رسالة واتساب عبر WATI. مفتاح: watiToken + رابط الـ API.
   مخرج: {ok, data, error} — data = {sent, id} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'wati', group: 'تواصل', name: 'WATI (واتساب)', icon: '🟢', color: '#25D366',
  description: 'يبعت رسالة واتساب عبر WATI.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'watiToken' },
    { key: 'apiUrl', label: 'رابط الـ API', type: 'text', required: true, default: '', placeholder: 'https://live-server-1234.wati.io' },
    { key: 'phone', label: 'رقم المستلم', type: 'text', required: true, default: '', help: 'بكود الدولة بدون +.' },
    { key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.phone) ? 'إلى ' + p.phone : 'WATI'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'watiToken'] || secrets.watiToken || '';
    if (!token) return fail('توكن WATI غير مضبوط — ضيفه من إعدادات المنصة (watiToken)');
    if (!p.apiUrl || !p.phone) return fail('رابط الـ API ورقم المستلم مطلوبين');
    var base = String(p.apiUrl).replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(base)) base = 'https://' + base;
    var text = template(p.text, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var url = base + '/api/v1/sendSessionMessage/' + encodeURIComponent(p.phone) + '?messageText=' + encodeURIComponent(text);
    var res = await httpCall(ctx, { url: url, method: 'POST', headers: { Authorization: 'Bearer ' + token }, timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('WATI رفض الرسالة: ' + (((out && (out.message || out.info)) || ('HTTP ' + res.status))), secrets));
    return ok({ sent: true, id: (out && out.id) || null, keyMasked: maskSecret(token) });
  }
};
export default node;
