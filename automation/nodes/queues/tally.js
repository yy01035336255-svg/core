/* الأتمتة — Tally (ردود)
   يقرأ ردود فورم Tally. مفتاح: tallyKey.
   مخرج: {ok, data, error} — data = {items, count} */
import { ok, fail, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'tally', group: 'أتمتة', name: 'Tally', icon: '📋', color: 'var(--ink, #1c1c1c)',
  description: 'يقرأ ردود فورم Tally.', inputs: 1,
  outputs: [{ id: 'main', label: 'الردود' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'tallyKey' },
    { key: 'formId', label: 'معرّف الفورم', type: 'text', required: true, default: '' },
    { key: 'pageSize', label: 'عدد الردود', type: 'number', required: false, default: 25 }
  ],
  subtitle: function (p) { return (p && p.formId) ? 'فورم ' + p.formId : 'Tally'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'tallyKey'] || secrets.tallyKey || '';
    if (!key) return fail('مفتاح Tally غير مضبوط — ضيفه من إعدادات المنصة (tallyKey)');
    if (!p.formId) return fail('معرّف الفورم مطلوب');
    var url = 'https://api.tally.so/forms/' + encodeURIComponent(p.formId) + '/submissions?limit=' + (Number(p.pageSize) || 25);
    var res = await httpCall(ctx, { url: url, method: 'GET', headers: { Authorization: 'Bearer ' + key }, timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Tally رفض القراءة: ' + (((out && (out.message || out.error)) || ('HTTP ' + res.status))), secrets));
    var items = (out && (out.submissions || out.data)) || [];
    return ok({ items: items, count: items.length, keyMasked: maskSecret(key) });
  }
};
export default node;
