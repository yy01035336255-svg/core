/* الأتمتة — Intercom (رسالة)
   يرد على محادثة Intercom أو يضيف ملاحظة. مفتاح: intercomToken.
   مخرج: {ok, data, error} — data = {sent, id} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'intercom', group: 'تواصل', name: 'Intercom', icon: '💬', color: '#1F8DED',
  description: 'يرد على محادثة دعم في Intercom.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'intercomToken' },
    { key: 'conversationId', label: 'معرّف المحادثة', type: 'text', required: true, default: '' },
    { key: 'adminId', label: 'معرّف الأدمن', type: 'text', required: true, default: '' },
    { key: 'text', label: 'الرسالة', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.conversationId) ? 'محادثة ' + p.conversationId : 'Intercom'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'intercomToken'] || secrets.intercomToken || '';
    if (!token) return fail('توكن Intercom غير مضبوط — ضيفه من إعدادات المنصة (intercomToken)');
    if (!p.conversationId || !p.adminId) return fail('معرّف المحادثة والأدمن مطلوبين');
    var body = {
      message_type: 'comment',
      type: 'admin',
      admin_id: template(p.adminId, { params: p }),
      body: template(p.text, { input: ctx.input, vars: ctx.vars || {}, params: p })
    };
    var res = await httpCall(ctx, { url: 'https://api.intercom.io/conversations/' + encodeURIComponent(p.conversationId) + '/reply', method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: 'Bearer ' + token, 'Intercom-Version': '2.11' },
      body: JSON.stringify(body), timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Intercom رفض الرسالة: ' + (((out && (out.message || out.error)) || ('HTTP ' + res.status))), secrets));
    return ok({ sent: true, id: (out && out.id) || null, keyMasked: maskSecret(token) });
  }
};
export default node;
