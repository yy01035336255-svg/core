/* الأتمتة — Docker Hub
   GET 'https://hub.docker.com/v2/repositories/' + encodeURIComponent(t(p.namespace)) + '/?page_size=25'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'dockerhub', group: 'سيرفرات', name: 'Docker Hub', icon: '▥', color: '#2496ED',
  description: 'يسرد مستودعات Docker Hub.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'dockerhubKey' }",
    "{ key: 'namespace', label: 'الحساب', type: 'text', required: true, default: '' }"
  ],
  subtitle: function (p) { return 'Docker Hub'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'dockerhubKey'] || secrets.dockerhubKey || '';
    if (!key) return fail('مفتاح Docker Hub غير مضبوط — ضيفه من إعدادات المنصة (dockerhubKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://hub.docker.com/v2/repositories/' + encodeURIComponent(t(p.namespace)) + '/?page_size=25', method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Docker Hub رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { results: (out && out.results) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
