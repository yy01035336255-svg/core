/* الأتمتة — Firebase Cloud Messaging (إشعار)
   يبعت إشعار لتطبيق أندرويد/iOS عبر FCM v1. مفتاح: fcmToken + Project ID.
   مخرج: {ok, data, error} — data = {sent, name} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'fcm', group: 'تواصل', name: 'Firebase Cloud Messaging', icon: '🔥', color: '#FFA000',
  description: 'يبعت إشعار بوش عبر Firebase Cloud Messaging.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'fcmToken' },
    { key: 'projectId', label: 'Project ID', type: 'text', required: true, default: '' },
    { key: 'topic', label: 'الموضوع (topic)', type: 'text', required: false, default: '', placeholder: 'news' },
    { key: 'token', label: 'توكن الجهاز', type: 'text', required: false, default: '', help: 'أو سيبه فاضي واستخدم topic.' },
    { key: 'title', label: 'العنوان', type: 'text', required: true, default: '' },
    { key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.topic) ? 'topic: ' + p.topic : 'FCM'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'fcmToken'] || secrets.fcmToken || '';
    if (!token) return fail('توكن FCM غير مضبوط — ضيفه من إعدادات المنصة (fcmToken)');
    if (!p.projectId) return fail('Project ID مطلوب');
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var body = { message: { notification: { title: template(p.title, scope), body: template(p.text, scope) } } };
    if (p.token) body.message.token = template(p.token, scope);
    else if (p.topic) body.message.topic = template(p.topic, scope);
    else return fail('حدد توكن جهاز أو topic');

    var res = await httpCall(ctx, { url: 'https://fcm.googleapis.com/v1/projects/' + encodeURIComponent(p.projectId) + '/messages:send', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(body), timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('FCM رفض الطلب: ' + (((out && out.error && out.error.message) || ('HTTP ' + res.status))), secrets));
    return ok({ sent: true, name: (out && out.name) || null, keyMasked: maskSecret(token) });
  }
};
export default node;
