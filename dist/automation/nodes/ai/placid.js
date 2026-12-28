/* الأتمتة — Placid
   'https://api.placid.app/api/rest/images' — مفتاح: placidKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'placid', group: 'ذكاء اصطناعي', name: 'Placid', icon: '🎨', color: '#111827',
  description: 'يولّد صورة/فيديو من قالب Placid.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'placidKey' }",
    "{ key: 'templateId', label: 'معرّف القالب', type: 'text', required: true, default: '' }",
    "{ key: 'layers', label: 'الطبقات (JSON)', type: 'code', required: false, default: '{{input}}' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'placidKey'] || secrets.placidKey || '';
    if (!key) return fail('مفتاح Placid غير مضبوط — ضيفه من إعدادات المنصة (placidKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var raw = t(p.layers || '{{input}}');
    var layers; try { layers = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return fail('الطبقات مش JSON صالح'); }
    var body = { template_uuid: t(p.templateId), layers: layers };
    var res = await httpCall(ctx, { url: 'https://api.placid.app/api/rest/images', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Placid رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
