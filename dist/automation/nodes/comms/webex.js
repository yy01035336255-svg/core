/* الأتمتة — Webex (رسالة)
   يبعت رسالة على مساحة Webex أو لشخص. مفتاح: webexToken.
   مخرج: {ok, data, error} — data = {sent, id} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'webex', group: 'تواصل', name: 'Webex', icon: '🟩', color: '#00BCF2',
  description: 'يبعت رسالة على Webex.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'webexToken' },
    { key: 'target', label: 'الهدف', type: 'select', required: true, default: 'room',
      options: [{ value: 'room', label: 'مساحة (roomId)' }, { value: 'email', label: 'شخص بالإيميل' }] },
    { key: 'roomId', label: 'معرّف المساحة', type: 'text', required: true, default: '', showIf: { field: 'target', equals: 'room' } },
    { key: 'toPersonEmail', label: 'إيميل الشخص', type: 'text', required: true, default: '', showIf: { field: 'target', equals: 'email' } },
    { key: 'text', label: 'الرسالة', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.target === 'email') ? 'لشخص' : 'لمساحة'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'webexToken'] || secrets.webexToken || '';
    if (!token) return fail('توكن Webex غير مضبوط — ضيفه من إعدادات المنصة (webexToken)');
    var text = template(p.text, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var body = { markdown: String(text || '') };
    if (p.target === 'email') body.toPersonEmail = template(p.toPersonEmail, { params: p, input: ctx.input });
    else body.roomId = template(p.roomId, { params: p, input: ctx.input });
    var res = await httpCall(ctx, { url: 'https://webexapis.com/v1/messages', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(body), timeoutMs: 20000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Webex رفض الرسالة: ' + ((out && out.message) || ('HTTP ' + res.status)), secrets));
    return ok({ sent: true, id: (out && out.id) || null, keyMasked: maskSecret(token) });
  }
};
export default node;
