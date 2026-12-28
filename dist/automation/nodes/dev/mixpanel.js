/* الأتمتة — Mixpanel
   POST 'https://api.mixpanel.com/track?ip=1'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'mixpanel', group: 'برمجة', name: 'Mixpanel', icon: '▥', color: '#7856FF',
  description: 'يبعت حدث لـMixpanel.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'mixpanelToken' }",
    "{ key: 'event', label: 'اسم الحدث', type: 'text', required: true, default: 'automation_event' }",
    "{ key: 'distinctId', label: 'معرّف المستخدم', type: 'text', required: true, default: '' }",
    "{ key: 'properties', label: 'الخصائص (JSON)', type: 'code', required: false, default: '{}' }"
  ],
  subtitle: function (p) { return 'Mixpanel'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'mixpanelToken'] || secrets.mixpanelToken || '';
    if (!key) return fail('مفتاح Mixpanel غير مضبوط — ضيفه من إعدادات المنصة (mixpanelToken)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var props; try { props = JSON.parse(t(p.properties || '{}')); } catch (e) { props = {}; }
    props.token = key; props.distinct_id = t(p.distinctId); props.time = Math.floor(Date.now() / 1000);
    var body = [{ event: t(p.event || 'automation_event'), properties: props }];
    var res = await httpCall(ctx, { url: 'https://api.mixpanel.com/track?ip=1', method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/plain' }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Mixpanel رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { status: res.status, body: out }, keyMasked: maskSecret(key) });
  }
};
export default node;
