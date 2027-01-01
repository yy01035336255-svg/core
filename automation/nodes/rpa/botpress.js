/* الأتمتة — Botpress (رسالة)
   يبعت رسالة لمستخدم على Botpress Cloud. مفتاح: botpressToken + Bot ID.
   مخرج: {ok, data, error} — data = {sent, id} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'botpress', group: 'أتمتة', name: 'Botpress', icon: '🤖', color: 'var(--ink, #1c1c1c)',
  description: 'يبعت رسالة لمستخدم على Botpress Cloud.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'botpressToken' },
    { key: 'botId', label: 'Bot ID', type: 'text', required: true, default: '' },
    { key: 'userId', label: 'معرّف المستخدم', type: 'text', required: true, default: '' },
    { key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.botId) ? 'بوت ' + p.botId : 'Botpress'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'botpressToken'] || secrets.botpressToken || '';
    if (!token) return fail('توكن Botpress غير مضبوط — ضيفه من إعدادات المنصة (botpressToken)');
    if (!p.botId || !p.userId) return fail('Bot ID ومعرّف المستخدم مطلوبين');
    var body = {
      key: 'msg-' + Date.now(),
      type: 'text',
      text: template(p.text, { input: ctx.input, vars: ctx.vars || {}, params: p }),
      userId: template(p.userId, { params: p })
    };
    var url = 'https://api.botpress.cloud/v1/chat/messages?botId=' + encodeURIComponent(p.botId);
    var res = await httpCall(ctx, { url: url, method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(body), timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Botpress رفض الرسالة: ' + (((out && (out.message || out.error)) || ('HTTP ' + res.status))), secrets));
    return ok({ sent: true, id: (out && out.message && out.message.id) || null, keyMasked: maskSecret(token) });
  }
};
export default node;
