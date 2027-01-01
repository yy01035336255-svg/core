/* الأتمتة — ngrok (نفق)
   يقرأ أو ينشئ نفق ngrok عبر الـ API. مفتاح: ngrokToken.
   مخرج: {ok, data, error} — data = {items|tunnel} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'ngrok', group: 'أتمتة', name: 'ngrok (نفق)', icon: '🌐', color: 'var(--ink, #1c1c1c)',
  description: 'يدير أنفاق ngrok (قراءة أو إنشاء).', inputs: 1,
  outputs: [{ id: 'main', label: 'الناتج' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'ngrokToken' },
    { key: 'operation', label: 'العملية', type: 'select', required: true, default: 'list',
      options: [{ value: 'list', label: 'قراءة الأنفاق' }, { value: 'create', label: 'إنشاء نفق' }] },
    { key: 'addr', label: 'العنوان المحلي', type: 'text', required: false, default: '8080', showIf: { field: 'operation', equals: 'create' } },
    { key: 'proto', label: 'البروتوكول', type: 'text', required: false, default: 'http', showIf: { field: 'operation', equals: 'create' } }
  ],
  subtitle: function (p) { return (p && p.operation === 'create') ? 'إنشاء نفق' : 'قراءة أنفاق'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'ngrokToken'] || secrets.ngrokToken || '';
    if (!token) return fail('توكن ngrok غير مضبوط — ضيفه من إعدادات المنصة (ngrokToken)');
    var headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, 'Ngrok-Version': '2' };

    if (p.operation === 'create') {
      var body = JSON.stringify({ addr: template(p.addr, { params: p }) || '8080', proto: p.proto || 'http' });
      var r = await httpCall(ctx, { url: 'https://api.ngrok.com/tunnels', method: 'POST', headers: headers, body: body, timeoutMs: 25000 });
      if (r.error) return fail(scrub(r.error, secrets));
      var o = parseJson(r.text).value;
      if (!r.ok) return fail(scrub('ngrok رفض الإنشاء: ' + (((o && o.msg) || ('HTTP ' + r.status))), secrets));
      return ok({ operation: 'create', tunnel: o, keyMasked: maskSecret(token) });
    }

    var res = await httpCall(ctx, { url: 'https://api.ngrok.com/tunnels', method: 'GET', headers: headers, timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('ngrok رفض القراءة: HTTP ' + res.status, secrets));
    var items = (out && out.tunnels) || [];
    return ok({ operation: 'list', items: items, count: items.length, keyMasked: maskSecret(token) });
  }
};
export default node;
