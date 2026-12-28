/* الأتمتة — MessageBird / Bird (SMS)
   يبعت SMS عبر MessageBird. مفتاح: messagebirdKey.
   مخرج: {ok, data, error} — data = {sent, id} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'messagebird', group: 'تواصل', name: 'MessageBird (SMS)', icon: '🐦', color: '#2481D7',
  description: 'يبعت SMS عبر MessageBird (Bird).', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'messagebirdKey' },
    { key: 'originator', label: 'المرسل', type: 'text', required: true, default: '', placeholder: 'MyApp' },
    { key: 'recipients', label: 'الأرقام', type: 'text', required: true, default: '', help: 'أرقام مفصولة بفاصلة، بكود الدولة.' },
    { key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.recipients) ? p.recipients.slice(0, 20) : 'MessageBird'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'messagebirdKey'] || secrets.messagebirdKey || '';
    if (!key) return fail('مفتاح MessageBird غير مضبوط — ضيفه من إعدادات المنصة (messagebirdKey)');
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var body = new URLSearchParams({
      originator: template(p.originator, scope),
      recipients: template(p.recipients, scope).split(',').map(function (s) { return s.trim(); }).join(','),
      body: template(p.text, scope)
    }).toString();
    var res = await httpCall(ctx, { url: 'https://rest.messagebird.com/messages', method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'AccessKey ' + key },
      body: body, timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('MessageBird رفض الرسالة: ' + (((out && out.errors && out.errors[0] && out.errors[0].description) || ('HTTP ' + res.status))), secrets));
    return ok({ sent: true, id: (out && out.id) || null, keyMasked: maskSecret(key) });
  }
};
export default node;
