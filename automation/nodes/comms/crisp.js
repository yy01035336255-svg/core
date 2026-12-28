/* الأتمتة — Crisp (رسالة)
   يبعت رسالة على محادثة Crisp. مفاتيح: crispId + crispKey (Website ID + token).
   مخرج: {ok, data, error} — data = {sent, fingerprint} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'crisp', group: 'تواصل', name: 'Crisp', icon: '🟦', color: '#1972F5',
  description: 'يبعت رسالة على محادثة Crisp.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'crispKey' },
    { key: 'websiteId', label: 'Website ID', type: 'text', required: true, default: '' },
    { key: 'sessionId', label: 'معرّف المحادثة', type: 'text', required: true, default: '' },
    { key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' },
    { key: 'from', label: 'المرسل', type: 'select', required: false, default: 'operator',
      options: [{ value: 'operator', label: 'المشغّل' }, { value: 'user', label: 'المستخدم' }] }
  ],
  subtitle: function (p) { return (p && p.websiteId) ? 'موقع ' + p.websiteId : 'Crisp'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'crispKey'] || secrets.crispKey || '';
    var id = secrets.crispId || '';
    if (!key || !id) return fail('مفاتيح Crisp مطلوبة — ضيفهم من إعدادات المنصة (crispId / crispKey)');
    if (!p.websiteId || !p.sessionId) return fail('Website ID ومعرّف المحادثة مطلوبين');
    var body = {
      type: 'text',
      from: p.from || 'operator',
      origin: 'chat',
      content: template(p.text, { input: ctx.input, vars: ctx.vars || {}, params: p })
    };
    var url = 'https://api.crisp.chat/v1/website/' + encodeURIComponent(p.websiteId) + '/conversation/' + encodeURIComponent(p.sessionId) + '/message';
    var res = await httpCall(ctx, { url: url, method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Crisp-Tier': 'plugin', Authorization: 'Basic ' + b64(id + ':' + key) },
      body: JSON.stringify(body), timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Crisp رفض الرسالة: ' + (((out && (out.reason || out.message)) || ('HTTP ' + res.status))), secrets));
    return ok({ sent: true, fingerprint: (out && out.data && out.data.fingerprint) || null, keyMasked: maskSecret(key) });
  }
};

function b64(s) {
  if (typeof btoa === 'function') return btoa(unescape(encodeURIComponent(String(s))));
  return Buffer.from(String(s), 'utf8').toString('base64');
}
export default node;
