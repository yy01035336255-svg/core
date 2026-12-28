/* الأتمتة — NocoDB (صف)
   يضيف صف في جدول NocoDB. مفتاح: nocodbToken + رابط القاعدة.
   مخرج: {ok, data, error} — data = {id} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'nocodb', group: 'أتمتة', name: 'NocoDB', icon: '🗄️', color: '#1952B3',
  description: 'يضيف صف في جدول NocoDB.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'nocodbToken' },
    { key: 'baseUrl', label: 'رابط NocoDB', type: 'text', required: true, default: '', placeholder: 'https://app.nocodb.com' },
    { key: 'tableId', label: 'معرّف الجدول', type: 'text', required: true, default: '' },
    { key: 'fields', label: 'الحقول (JSON)', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.tableId) ? 'جدول ' + p.tableId : 'NocoDB'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'nocodbToken'] || secrets.nocodbToken || '';
    if (!token) return fail('توكن NocoDB غير مضبوط — ضيفه من إعدادات المنصة (nocodbToken)');
    if (!p.baseUrl || !p.tableId) return fail('رابط NocoDB ومعرّف الجدول مطلوبين');
    var base = String(p.baseUrl).replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(base)) base = 'https://' + base;
    var raw = template(p.fields, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var res = await httpCall(ctx, { url: base + '/api/v2/tables/' + encodeURIComponent(p.tableId) + '/records', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'xc-token': token },
      body: raw || '{}', timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('NocoDB رفض الطلب: ' + (((out && (out.msg || out.message)) || ('HTTP ' + res.status))), secrets));
    return ok({ id: (out && (out.Id || out.id)) || null, keyMasked: maskSecret(token) });
  }
};
export default node;
