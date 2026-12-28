/* الأتمتة — Google Forms (ردود)
   يقرأ ردود Google Form. مفتاح: googleToken.
   مخرج: {ok, data, error} — data = {items, count} */
import { ok, fail, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'googleforms', group: 'أتمتة', name: 'Google Forms', icon: '🟪', color: '#7248B9',
  description: 'يقرأ ردود Google Forms.', inputs: 1,
  outputs: [{ id: 'main', label: 'الردود' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'googleToken' },
    { key: 'formId', label: 'معرّف الفورم', type: 'text', required: true, default: '' },
    { key: 'pageSize', label: 'عدد الردود', type: 'number', required: false, default: 20 }
  ],
  subtitle: function (p) { return (p && p.formId) ? 'فورم ' + p.formId : 'Google Forms'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'googleToken'] || secrets.googleToken || '';
    if (!token) return fail('توكن Google غير مضبوط — ضيفه من إعدادات المنصة (googleToken)');
    if (!p.formId) return fail('معرّف الفورم مطلوب');
    var url = 'https://forms.googleapis.com/v1/forms/' + encodeURIComponent(p.formId) + '/responses?pageSize=' + (Number(p.pageSize) || 20);
    var res = await httpCall(ctx, { url: url, method: 'GET', headers: { Authorization: 'Bearer ' + token }, timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Google Forms رفض القراءة: ' + (((out && out.error && out.error.message) || ('HTTP ' + res.status))), secrets));
    var items = (out && out.responses) || [];
    return ok({ items: items, count: items.length, keyMasked: maskSecret(token) });
  }
};
export default node;
