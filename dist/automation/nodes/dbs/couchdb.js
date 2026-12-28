/* الأتمتة — CouchDB
   POST t(p.url).replace(/\/$/, '') + '/' + encodeURIComponent(t(p.database)) + '/_find'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'couchdb', group: 'قواعد بيانات', name: 'CouchDB', icon: '⬡', color: '#E42528',
  description: 'استعلام _find في CouchDB.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'couchKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://xxx.cloudant.com' }",
    "{ key: 'database', label: 'قاعدة البيانات', type: 'text', required: true, default: '' }",
    "{ key: 'selector', label: 'المحدد (JSON)', type: 'code', required: true, default: '{}' }"
  ],
  subtitle: function (p) { return 'CouchDB'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'couchKey'] || secrets.couchKey || '';
    if (!key) return fail('مفتاح CouchDB غير مضبوط — ضيفه من إعدادات المنصة (couchKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var sel; try { sel = JSON.parse(t(p.selector || '{}')); } catch (e) { return fail('المحدد مش JSON صالح'); }
    var body = { selector: sel, limit: 25 };
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/' + encodeURIComponent(t(p.database)) + '/_find', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('CouchDB رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { docs: (out && out.docs) || [], total: (out && out.total_rows) || 0 }, keyMasked: maskSecret(key) });
  }
};
export default node;
