/* الأتمتة — Xata
   POST t(p.url).replace(/\/$/, '') + '/tables/' + encodeURIComponent(t(p.table)) + '/query'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'xata', group: 'قواعد بيانات', name: 'Xata', icon: '⬢', color: '#FF5B5B',
  description: 'استعلام جدول في Xata.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'xataKey' }",
    "{ key: 'url', label: 'رابط القاعدة', type: 'text', required: true, default: 'https://ws.xata.sh/db/db:main' }",
    "{ key: 'table', label: 'الجدول', type: 'text', required: true, default: '' }",
    "{ key: 'filter', label: 'الفلتر (JSON)', type: 'code', required: false, default: '{}' }"
  ],
  subtitle: function (p) { return 'Xata'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'xataKey'] || secrets.xataKey || '';
    if (!key) return fail('مفتاح Xata غير مضبوط — ضيفه من إعدادات المنصة (xataKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var f; try { f = JSON.parse(t(p.filter || '{}')); } catch (e) { f = {}; }
    var body = { filter: f, page: { size: 25 } };
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/tables/' + encodeURIComponent(t(p.table)) + '/query', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Xata رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { records: (out && out.records) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
