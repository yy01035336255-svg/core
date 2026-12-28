/* الأتمتة — Contentful
   GET 'https://cdn.contentful.com/spaces/' + encodeURIComponent(t(p.space)) + '/environments/' + encodeURIComponent(t(p.environment || 'master')) + '/entries?limit=25' + (p.contentType ? '&content_type=' + encodeURIComponent(t(p.contentType)) : '')
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'contentful', group: 'قواعد بيانات', name: 'Contentful', icon: '▦', color: '#2478CC',
  description: 'يسرد مدخلات في Contentful.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'contentfulKey' }",
    "{ key: 'space', label: 'معرّف المساحة', type: 'text', required: true, default: '' }",
    "{ key: 'environment', label: 'البيئة', type: 'text', required: false, default: 'master' }",
    "{ key: 'contentType', label: 'نوع المحتوى (اختياري)', type: 'text', required: false, default: '' }"
  ],
  subtitle: function (p) { return 'Contentful'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'contentfulKey'] || secrets.contentfulKey || '';
    if (!key) return fail('مفتاح Contentful غير مضبوط — ضيفه من إعدادات المنصة (contentfulKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://cdn.contentful.com/spaces/' + encodeURIComponent(t(p.space)) + '/environments/' + encodeURIComponent(t(p.environment || 'master')) + '/entries?limit=25' + (p.contentType ? '&content_type=' + encodeURIComponent(t(p.contentType)) : ''), method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Contentful رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { items: (out && out.items) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
