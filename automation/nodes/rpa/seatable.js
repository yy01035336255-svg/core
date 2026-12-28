/* الأتمتة — SeaTable (صف)
   يضيف صف في جدول SeaTable. مفتاح: seatableToken + رابط القاعدة.
   مخرج: {ok, data, error} — data = {rowId} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'seatable', group: 'أتمتة', name: 'SeaTable', icon: '🌊', color: '#1F8CEB',
  description: 'يضيف صف في جدول SeaTable.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'seatableToken' },
    { key: 'baseUrl', label: 'رابط SeaTable', type: 'text', required: true, default: 'https://cloud.seatable.io' },
    { key: 'tableName', label: 'اسم الجدول', type: 'text', required: true, default: '' },
    { key: 'fields', label: 'الحقول (JSON)', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.tableName) ? p.tableName : 'SeaTable'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'seatableToken'] || secrets.seatableToken || '';
    if (!token) return fail('توكن SeaTable غير مضبوط — ضيفه من إعدادات المنصة (seatableToken)');
    if (!p.tableName) return fail('اسم الجدول مطلوب');
    var base = String(p.baseUrl || 'https://cloud.seatable.io').replace(/\/+$/, '');
    var raw = template(p.fields, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var res = await httpCall(ctx, { url: base + '/api/v2/dtables/' + encodeURIComponent(token) + '/rows/', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Token ' + token },
      body: JSON.stringify({ table_name: p.tableName, rows: [safeParse(raw)] }), timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('SeaTable رفض الطلب: ' + (((out && (out.error_message || out.detail)) || ('HTTP ' + res.status))), secrets));
    var ids = (out && out.row_ids) || [];
    return ok({ rowId: ids[0] || null, count: ids.length, keyMasked: maskSecret(token) });
  }
};

function safeParse(s) { try { return JSON.parse(s); } catch (e) { return {}; } }
export default node;
