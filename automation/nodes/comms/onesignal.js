/* الأتمتة — OneSignal (إشعار)
   يبعت إشعار بوش لتطبيق أو موقع. مفتاح: onesignalKey + App ID.
   مخرج: {ok, data, error} — data = {sent, id, recipients} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'onesignal', group: 'تواصل', name: 'OneSignal (إشعار)', icon: '🔔', color: '#E54B4D',
  description: 'يبعت إشعار بوش عبر OneSignal.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'onesignalKey' },
    { key: 'appId', label: 'App ID', type: 'text', required: true, default: '' },
    { key: 'title', label: 'العنوان', type: 'text', required: false, default: '' },
    { key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' },
    { key: 'segment', label: 'الشريحة', type: 'text', required: false, default: 'Subscribed Users' },
    { key: 'url', label: 'رابط عند الضغط', type: 'text', required: false, default: '' }
  ],
  subtitle: function (p) { return (p && p.appId) ? 'تطبيق ' + p.appId : 'OneSignal'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'onesignalKey'] || secrets.onesignalKey || '';
    if (!key) return fail('مفتاح OneSignal غير مضبوط — ضيفه من إعدادات المنصة (onesignalKey)');
    if (!p.appId) return fail('App ID مطلوب');
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var body = {
      app_id: template(p.appId, scope),
      included_segments: [p.segment || 'Subscribed Users'],
      contents: { en: template(p.text, scope), ar: template(p.text, scope) }
    };
    if (p.title) body.headings = { en: template(p.title, scope), ar: template(p.title, scope) };
    if (p.url) body.url = template(p.url, scope);

    var res = await httpCall(ctx, { url: 'https://api.onesignal.com/notifications?c=push', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Key ' + key },
      body: JSON.stringify(body), timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('OneSignal رفض الطلب: ' + (((out && (out.errors && out.errors[0]) || out.error) || ('HTTP ' + res.status))), secrets));
    return ok({ sent: true, id: (out && out.id) || null, recipients: (out && out.recipients) || null, keyMasked: maskSecret(key) });
  }
};
export default node;
