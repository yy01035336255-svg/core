/* الأتمتة — Quay.io
   GET 'https://quay.io/api/v1/repository?namespace=' + encodeURIComponent(t(p.namespace)) + '&limit=25'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'quay', group: 'سيرفرات', name: 'Quay.io', icon: '◆', color: '#40B4E5',
  description: 'يسرد مستودعات Quay.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'quayKey' }",
    "{ key: 'namespace', label: 'الحساب', type: 'text', required: true, default: '' }"
  ],
  subtitle: function (p) { return 'Quay.io'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'quayKey'] || secrets.quayKey || '';
    if (!key) return fail('مفتاح Quay.io غير مضبوط — ضيفه من إعدادات المنصة (quayKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://quay.io/api/v1/repository?namespace=' + encodeURIComponent(t(p.namespace)) + '&limit=25', method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Quay.io رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { repositories: (out && out.repositories) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
