/* الأتمتة — Convex
   POST t(p.url).replace(/\/$/, '') + '/api/query'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'convex', group: 'قواعد بيانات', name: 'Convex', icon: '◈', color: '#EE342F',
  description: 'يستدعي دالة استعلام في Convex.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'convexKey' }",
    "{ key: 'url', label: 'رابط النشر', type: 'text', required: true, default: 'https://xxx.convex.cloud' }",
    "{ key: 'path', label: 'مسار الدالة', type: 'text', required: true, default: '' }",
    "{ key: 'args', label: 'المعاملات (JSON)', type: 'code', required: false, default: '{}' }"
  ],
  subtitle: function (p) { return 'Convex'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'convexKey'] || secrets.convexKey || '';
    if (!key) return fail('مفتاح Convex غير مضبوط — ضيفه من إعدادات المنصة (convexKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var a; try { a = JSON.parse(t(p.args || '{}')); } catch (e) { a = {}; }
    var body = { path: t(p.path), args: a, format: 'json' };
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/api/query', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Convex رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { value: (out && out.value) !== undefined ? out.value : out }, keyMasked: maskSecret(key) });
  }
};
export default node;
