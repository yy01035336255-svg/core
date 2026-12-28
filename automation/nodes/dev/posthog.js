/* الأتمتة — PostHog
   POST t(p.host || 'https://us.i.posthog.com').replace(/\/$/, '') + '/capture/'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'posthog', group: 'برمجة', name: 'PostHog', icon: '□', color: '#F54E00',
  description: 'يبعت حدث لـPostHog.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'posthogKey' }",
    "{ key: 'host', label: 'الرابط', type: 'text', required: false, default: 'https://us.i.posthog.com' }",
    "{ key: 'event', label: 'اسم الحدث', type: 'text', required: true, default: 'automation_event' }",
    "{ key: 'distinctId', label: 'معرّف المستخدم', type: 'text', required: true, default: '' }",
    "{ key: 'properties', label: 'الخصائص (JSON)', type: 'code', required: false, default: '{}' }"
  ],
  subtitle: function (p) { return 'PostHog'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'posthogKey'] || secrets.posthogKey || '';
    if (!key) return fail('مفتاح PostHog غير مضبوط — ضيفه من إعدادات المنصة (posthogKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var props; try { props = JSON.parse(t(p.properties || '{}')); } catch (e) { props = {}; }
    var body = { api_key: key, event: t(p.event || 'automation_event'), distinct_id: t(p.distinctId), properties: props };
    var res = await httpCall(ctx, { url: t(p.host || 'https://us.i.posthog.com').replace(/\/$/, '') + '/capture/', method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('PostHog رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
