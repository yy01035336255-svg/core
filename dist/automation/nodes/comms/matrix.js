/* الأتمتة — Matrix / Element (رسالة)
   يبعت رسالة على غرفة Matrix. مفتاح: matrixToken + عنوان السيرفر.
   مخرج: {ok, data, error} — data = {sent, eventId} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'matrix', group: 'تواصل', name: 'Matrix / Element', icon: '🟢', color: '#0DBD8B',
  description: 'يبعت رسالة على غرفة Matrix (Element).', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'matrixToken' },
    { key: 'homeserver', label: 'عنوان السيرفر', type: 'text', required: true, default: 'https://matrix.org' },
    { key: 'roomId', label: 'معرّف الغرفة', type: 'text', required: true, default: '', placeholder: '!abc:matrix.org' },
    { key: 'text', label: 'الرسالة', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return String((p && p.homeserver) || '').replace(/^https?:\/\//, '').slice(0, 30) || 'Matrix'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'matrixToken'] || secrets.matrixToken || '';
    if (!token) return fail('توكن Matrix غير مضبوط — ضيفه من إعدادات المنصة (matrixToken)');
    if (!p.roomId) return fail('معرّف الغرفة مطلوب');
    var base = String(p.homeserver || 'https://matrix.org').replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(base)) base = 'https://' + base;
    var text = template(p.text, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var txn = 'm' + Date.now() + Math.floor(Math.random() * 1000);
    var url = base + '/_matrix/client/v3/rooms/' + encodeURIComponent(p.roomId) + '/send/m.room.message/' + txn;
    var res = await httpCall(ctx, { url: url, method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ msgtype: 'm.text', body: String(text || '') }), timeoutMs: 20000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Matrix رفض الرسالة: ' + ((out && out.error) || ('HTTP ' + res.status)), secrets));
    return ok({ sent: true, eventId: (out && out.event_id) || null, keyMasked: maskSecret(token) });
  }
};
export default node;
