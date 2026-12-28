/* الأتمتة — Jotform (ردود)
   يقرأ ردود فورم Jotform. مفتاح: jotformKey.
   مخرج: {ok, data, error} — data = {items, count} */
import { ok, fail, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'jotform', group: 'أتمتة', name: 'Jotform', icon: '🧾', color: '#FF6100',
  description: 'يقرأ ردود Jotform.', inputs: 1,
  outputs: [{ id: 'main', label: 'الردود' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'jotformKey' },
    { key: 'formId', label: 'معرّف الفورم', type: 'text', required: true, default: '' },
    { key: 'limit', label: 'عدد الردود', type: 'number', required: false, default: 20 }
  ],
  subtitle: function (p) { return (p && p.formId) ? 'فورم ' + p.formId : 'Jotform'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'jotformKey'] || secrets.jotformKey || '';
    if (!key) return fail('مفتاح Jotform غير مضبوط — ضيفه من إعدادات المنصة (jotformKey)');
    if (!p.formId) return fail('معرّف الفورم مطلوب');
    var url = 'https://api.jotform.com/form/' + encodeURIComponent(p.formId) + '/submissions?limit=' + (Number(p.limit) || 20) + '&apiKey=' + encodeURIComponent(key);
    var res = await httpCall(ctx, { url: url, method: 'GET', timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok || (out && out.responseCode && Number(out.responseCode) !== 200)) {
      return fail(scrub('Jotform رفض القراءة: ' + (((out && out.message) || ('HTTP ' + res.status))), secrets));
    }
    var items = (out && out.content) || [];
    return ok({ items: items, count: items.length, keyMasked: maskSecret(key) });
  }
};
export default node;
