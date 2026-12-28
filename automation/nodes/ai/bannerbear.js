/* الأتمتة — Bannerbear
   'https://api.bannerbear.com/v2/images' — مفتاح: bannerbearKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'bannerbear', group: 'ذكاء اصطناعي', name: 'Bannerbear', icon: '🖼️', color: '#111827',
  description: 'يولّد صورة من قالب Bannerbear.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'bannerbearKey' }",
    "{ key: 'templateId', label: 'معرّف القالب', type: 'text', required: true, default: '' }",
    "{ key: 'modifications', label: 'التعديلات (JSON)', type: 'code', required: false, default: '{{input}}' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'bannerbearKey'] || secrets.bannerbearKey || '';
    if (!key) return fail('مفتاح Bannerbear غير مضبوط — ضيفه من إعدادات المنصة (bannerbearKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var raw = t(p.modifications || '{{input}}');
    var mods; try { mods = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return fail('التعديلات مش JSON صالح'); }
    var body = { template: t(p.templateId), modifications: mods };
    var res = await httpCall(ctx, { url: 'https://api.bannerbear.com/v2/images', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Bannerbear رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
