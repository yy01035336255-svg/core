/* الأتمتة — Ably (حدث لحظي)
   ينشر رسالة على قناة Ably. مفتاح: ablyKey (بصيغة name:secret).
   مخرج: {ok, data, error} — data = {sent, channel, id} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'ably', group: 'تواصل', name: 'Ably (حدث)', icon: '📶', color: '#FF5416',
  description: 'ينشر حدث لحظي على قناة Ably.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'ablyKey',
      help: 'بصيغة appKeyId:appKeySecret.' },
    { key: 'channel', label: 'القناة', type: 'text', required: true, default: '' },
    { key: 'event', label: 'اسم الحدث', type: 'text', required: false, default: 'message' },
    { key: 'data', label: 'البيانات', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.channel) ? p.channel : 'Ably'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'ablyKey'] || secrets.ablyKey || '';
    if (!key) return fail('مفتاح Ably غير مضبوط — ضيفه من إعدادات المنصة (ablyKey)');
    if (!p.channel) return fail('القناة مطلوبة');
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var body = { name: p.event || 'message', data: template(p.data, scope) };
    var res = await httpCall(ctx, { url: 'https://rest.ably.io/channels/' + encodeURIComponent(p.channel) + '/messages', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + b64(key) },
      body: JSON.stringify(body), timeoutMs: 20000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Ably رفض النشر: ' + (((out && out.error && out.error.message) || ('HTTP ' + res.status))), secrets));
    return ok({ sent: true, channel: p.channel, id: (out && out.messageId) || null, keyMasked: maskSecret(key) });
  }
};

function b64(s) {
  if (typeof btoa === 'function') return btoa(unescape(encodeURIComponent(String(s))));
  return Buffer.from(String(s), 'utf8').toString('base64');
}
export default node;
