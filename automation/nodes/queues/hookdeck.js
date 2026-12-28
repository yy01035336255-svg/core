/* الأتمتة — Hookdeck (ويب هوك)
   ينشئ/يقرأ أحداث Hookdeck أو يبعت حدث للـ Source. مفتاح: hookdeckToken.
   مخرج: {ok, data, error} — data = {sent, id} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'hookdeck', group: 'أتمتة', name: 'Hookdeck (ويب هوك)', icon: '🪝', color: '#1E3A8A',
  description: 'يبعت حدث لـ Hookdeck أو يقرأ آخر الأحداث.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'hookdeckToken' },
    { key: 'operation', label: 'العملية', type: 'select', required: true, default: 'publish',
      options: [{ value: 'publish', label: 'إرسال حدث' }, { value: 'list', label: 'قراءة الأحداث' }] },
    { key: 'sourceUrl', label: 'رابط الـ Source', type: 'text', required: true, default: '',
      showIf: { field: 'operation', equals: 'publish' }, help: 'الرابط اللي Hookdeck بيديك له.' },
    { key: 'payload', label: 'البيانات (JSON)', type: 'code', required: false, default: '{{input}}',
      showIf: { field: 'operation', equals: 'publish' } },
    { key: 'limit', label: 'عدد الأحداث', type: 'number', required: false, default: 10, showIf: { field: 'operation', equals: 'list' } }
  ],
  subtitle: function (p) { return (p && p.operation === 'list') ? 'قراءة أحداث' : 'إرسال حدث'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'hookdeckToken'] || secrets.hookdeckToken || '';
    if (!token) return fail('توكن Hookdeck غير مضبوط — ضيفه من إعدادات المنصة (hookdeckToken)');

    if (p.operation === 'list') {
      var res1 = await httpCall(ctx, { url: 'https://api.hookdeck.com/2023-07-01/events?limit=' + (Number(p.limit) || 10), method: 'GET',
        headers: { Authorization: 'Bearer ' + token }, timeoutMs: 25000 });
      if (res1.error) return fail(scrub(res1.error, secrets));
      var out1 = parseJson(res1.text).value;
      if (!res1.ok) return fail(scrub('Hookdeck رفض القراءة: HTTP ' + res1.status, secrets));
      var items = (out1 && (out1.models || out1.data)) || [];
      return ok({ operation: 'list', items: items, count: items.length, keyMasked: maskSecret(token) });
    }

    if (!p.sourceUrl) return fail('رابط الـ Source مطلوب');
    var raw = template(p.payload, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var res = await httpCall(ctx, { url: p.sourceUrl, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: raw, timeoutMs: 20000 });
    if (res.error) return fail(scrub(res.error, secrets));
    if (!res.ok) return fail(scrub('Hookdeck رفض الحدث: HTTP ' + res.status, secrets));
    var body = parseJson(res.text).value;
    return ok({ operation: 'publish', sent: true, id: (body && body.id) || null, keyMasked: maskSecret(token) });
  }
};
export default node;
