/* الأتمتة — Appwrite
   GET t(p.url).replace(/\/$/, '') + '/databases/' + encodeURIComponent(t(p.databaseId)) + '/collections/' + encodeURIComponent(t(p.collectionId)) + '/documents'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'appwrite', group: 'قواعد بيانات', name: 'Appwrite', icon: '■', color: '#FD366E',
  description: 'يسرد مستندات مجموعة في Appwrite.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'appwriteKey' }",
    "{ key: 'projectName', label: 'اسم مفتاح المشروع', type: 'text', required: false, default: 'appwriteProject' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://cloud.appwrite.io/v1' }",
    "{ key: 'databaseId', label: 'معرّف القاعدة', type: 'text', required: true, default: '' }",
    "{ key: 'collectionId', label: 'معرّف المجموعة', type: 'text', required: true, default: '' }"
  ],
  subtitle: function (p) { return 'Appwrite'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'appwriteKey'] || secrets.appwriteKey || '';
    if (!key) return fail('مفتاح Appwrite غير مضبوط — ضيفه من إعدادات المنصة (appwriteKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var pid = secrets[p.projectName || 'appwriteProject'] || '';
    if (!pid) return fail('معرّف مشروع Appwrite غير مضبوط (appwriteProject)');
    var body = null;
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/databases/' + encodeURIComponent(t(p.databaseId)) + '/collections/' + encodeURIComponent(t(p.collectionId)) + '/documents', method: 'GET',
      headers: { 'Content-Type': 'application/json', 'X-Appwrite-Key': key, 'X-Appwrite-Project': pid }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Appwrite رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { documents: (out && out.documents) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
