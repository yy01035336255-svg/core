/* الأتمتة — Honeycomb
   POST 'https://api.honeycomb.io/1/events/' + encodeURIComponent(t(p.dataset))
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'honeycomb', group: 'برمجة', name: 'Honeycomb', icon: '△', color: '#F5A623',
  description: 'يبعت حدث لـHoneycomb.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'honeycombKey' }",
    "{ key: 'dataset', label: 'الداتاسيت', type: 'text', required: true, default: '' }",
    "{ key: 'data', label: 'البيانات (JSON)', type: 'code', required: false, default: '{}' }"
  ],
  subtitle: function (p) { return 'Honeycomb'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'honeycombKey'] || secrets.honeycombKey || '';
    if (!key) return fail('مفتاح Honeycomb غير مضبوط — ضيفه من إعدادات المنصة (honeycombKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var d; try { d = JSON.parse(t(p.data || '{}')); } catch (e) { d = {}; }
    var body = d;
    var res = await httpCall(ctx, { url: 'https://api.honeycomb.io/1/events/' + encodeURIComponent(t(p.dataset)), method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Honeycomb-Team': key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Honeycomb رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
