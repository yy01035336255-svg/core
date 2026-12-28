/* الأتمتة — Amplitude
   POST 'https://api2.amplitude.com/2/httpapi'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'amplitude', group: 'برمجة', name: 'Amplitude', icon: '▣', color: '#1E61F0',
  description: 'يبعت حدث لـAmplitude.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'amplitudeKey' }",
    "{ key: 'event', label: 'اسم الحدث', type: 'text', required: true, default: 'automation_event' }",
    "{ key: 'userId', label: 'معرّف المستخدم', type: 'text', required: true, default: '' }",
    "{ key: 'props', label: 'الخصائص (JSON)', type: 'code', required: false, default: '{}' }"
  ],
  subtitle: function (p) { return 'Amplitude'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'amplitudeKey'] || secrets.amplitudeKey || '';
    if (!key) return fail('مفتاح Amplitude غير مضبوط — ضيفه من إعدادات المنصة (amplitudeKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var props; try { props = JSON.parse(t(p.props || '{}')); } catch (e) { props = {}; }
    var body = { api_key: key, events: [{ event_type: t(p.event || 'automation_event'), user_id: t(p.userId), event_properties: props }] };
    var res = await httpCall(ctx, { url: 'https://api2.amplitude.com/2/httpapi', method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Amplitude رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
