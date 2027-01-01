/* الأتمتة — Typeform (ردود)
   يقرأ ردود فورم Typeform. مفتاح: typeformToken.
   مخرج: {ok, data, error} — data = {items, count} */
import { ok, fail, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'typeform', group: 'أتمتة', name: 'Typeform', icon: '📝', color: 'var(--ink, #1c1c1c)',
  description: 'يقرأ ردود Typeform.', inputs: 1,
  outputs: [{ id: 'main', label: 'الردود' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'typeformToken' },
    { key: 'formId', label: 'معرّف الفورم', type: 'text', required: true, default: '' },
    { key: 'pageSize', label: 'عدد الردود', type: 'number', required: false, default: 25 }
  ],
  subtitle: function (p) { return (p && p.formId) ? 'فورم ' + p.formId : 'Typeform'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'typeformToken'] || secrets.typeformToken || '';
    if (!token) return fail('توكن Typeform غير مضبوط — ضيفه من إعدادات المنصة (typeformToken)');
    if (!p.formId) return fail('معرّف الفورم مطلوب');
    var url = 'https://api.typeform.com/forms/' + encodeURIComponent(p.formId) + '/responses?page_size=' + (Number(p.pageSize) || 25);
    var res = await httpCall(ctx, { url: url, method: 'GET', headers: { Authorization: 'Bearer ' + token }, timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Typeform رفض القراءة: ' + (((out && (out.description || out.code)) || ('HTTP ' + res.status))), secrets));
    var items = (out && out.items) || [];
    return ok({ items: items, count: items.length, total: (out && out.total_items) || items.length, keyMasked: maskSecret(token) });
  }
};
export default node;
