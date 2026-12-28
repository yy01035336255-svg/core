/* الأتمتة — Baserow (صف)
   يضيف صف في جدول Baserow. مفتاح: baserowToken + رابط القاعدة.
   مخرج: {ok, data, error} — data = {id} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'baserow', group: 'أتمتة', name: 'Baserow', icon: '🧱', color: '#5190EF',
  description: 'يضيف صف في جدول Baserow.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'baserowToken' },
    { key: 'baseUrl', label: 'رابط Baserow', type: 'text', required: true, default: 'https://api.baserow.io' },
    { key: 'tableId', label: 'معرّف الجدول', type: 'text', required: true, default: '' },
    { key: 'fields', label: 'الحقول (JSON)', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.tableId) ? 'جدول ' + p.tableId : 'Baserow'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'baserowToken'] || secrets.baserowToken || '';
    if (!token) return fail('توكن Baserow غير مضبوط — ضيفه من إعدادات المنصة (baserowToken)');
    if (!p.tableId) return fail('معرّف الجدول مطلوب');
    var base = String(p.baseUrl || 'https://api.baserow.io').replace(/\/+$/, '');
    var raw = template(p.fields, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var res = await httpCall(ctx, { url: base + '/api/database/rows/table/' + encodeURIComponent(p.tableId) + '/?user_field_names=true', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Token ' + token },
      body: raw || '{}', timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Baserow رفض الطلب: ' + (((out && (out.error || out.detail)) || ('HTTP ' + res.status))), secrets));
    return ok({ id: (out && out.id) || null, keyMasked: maskSecret(token) });
  }
};
export default node;
