/* الأتمتة — QuestDB
   GET t(p.url).replace(/\/$/, '') + '/exec?query=' + encodeURIComponent(t(p.query))
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'questdb', group: 'قواعد بيانات', name: 'QuestDB', icon: '▫', color: '#D14671',
  description: 'ينفّذ استعلام على QuestDB.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'questdbKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://xxx.questdb.io' }",
    "{ key: 'query', label: 'الاستعلام', type: 'code', required: true, default: 'select 1' }"
  ],
  subtitle: function (p) { return 'QuestDB'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'questdbKey'] || secrets.questdbKey || '';
    if (!key) return fail('مفتاح QuestDB غير مضبوط — ضيفه من إعدادات المنصة (questdbKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/exec?query=' + encodeURIComponent(t(p.query)), method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('QuestDB رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
