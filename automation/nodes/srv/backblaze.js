/* الأتمتة — Backblaze B2
   GET 'https://api.backblazeb2.com/b2api/v2/b2_authorize_account'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'backblaze', group: 'سيرفرات', name: 'Backblaze B2', icon: '⬡', color: '#E21E29',
  description: 'يصدّر مفتاح صلاحية في Backblaze B2.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'b2Key' }",
    "{ key: 'secretName', label: 'اسم المفتاح السري', type: 'text', required: false, default: 'b2AppKey' }"
  ],
  subtitle: function (p) { return 'Backblaze B2'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'b2Key'] || secrets.b2Key || '';
    if (!key) return fail('مفتاح Backblaze B2 غير مضبوط — ضيفه من إعدادات المنصة (b2Key)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var sec = secrets[p.secretName || 'b2AppKey'] || '';
    if (!sec) return fail('المفتاح السري لـ Backblaze غير مضبوط (b2AppKey)');
    var body = null;
    var res = await httpCall(ctx, { url: 'https://api.backblazeb2.com/b2api/v2/b2_authorize_account', method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + btoa(key + ':' + sec) }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Backblaze B2 رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { apiUrl: (out && out.apiUrl) || '', accountId: (out && out.accountId) || '' }, keyMasked: maskSecret(key) });
  }
};
export default node;
