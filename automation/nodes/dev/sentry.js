/* الأتمتة — Sentry
   GET p.project ? 'https://sentry.io/api/0/projects/' + encodeURIComponent(t(p.org)) + '/' + encodeURIComponent(t(p.project)) + '/issues/?limit=25' : 'https://sentry.io/api/0/organizations/' + encodeURIComponent(t(p.org)) + '/issues/?limit=25'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'sentry', group: 'برمجة', name: 'Sentry', icon: '○', color: '#362D59',
  description: 'يسرد أخطاء مشروع في Sentry.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'sentryKey' }",
    "{ key: 'org', label: 'المنظمة', type: 'text', required: true, default: '' }",
    "{ key: 'project', label: 'المشروع (اختياري)', type: 'text', required: false, default: '' }"
  ],
  subtitle: function (p) { return 'Sentry'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'sentryKey'] || secrets.sentryKey || '';
    if (!key) return fail('مفتاح Sentry غير مضبوط — ضيفه من إعدادات المنصة (sentryKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    if (!p.org) return fail('اسم المنظمة مطلوب');
    var body = null;
    var res = await httpCall(ctx, { url: p.project ? 'https://sentry.io/api/0/projects/' + encodeURIComponent(t(p.org)) + '/' + encodeURIComponent(t(p.project)) + '/issues/?limit=25' : 'https://sentry.io/api/0/organizations/' + encodeURIComponent(t(p.org)) + '/issues/?limit=25', method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Sentry رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { issues: out }, keyMasked: maskSecret(key) });
  }
};
export default node;
