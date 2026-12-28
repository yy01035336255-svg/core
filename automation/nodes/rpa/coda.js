/* الأتمتة — Coda (صف)
   يضيف صف في جدول Coda. مفتاح: codaToken.
   مخرج: {ok, data, error} — data = {rowId, requestId} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'coda', group: 'أتمتة', name: 'Coda', icon: '📒', color: '#F46A54',
  description: 'يضيف صف في جدول Coda.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'codaToken' },
    { key: 'docId', label: 'معرّف المستند', type: 'text', required: true, default: '' },
    { key: 'tableId', label: 'معرّف الجدول', type: 'text', required: true, default: '' },
    { key: 'row', label: 'الصف (JSON)', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return (p && p.tableId) ? 'جدول ' + p.tableId : 'Coda'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'codaToken'] || secrets.codaToken || '';
    if (!token) return fail('توكن Coda غير مضبوط — ضيفه من إعدادات المنصة (codaToken)');
    if (!p.docId || !p.tableId) return fail('معرّف المستند والجدول مطلوبين');
    var raw = template(p.row, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var body = JSON.stringify({ rows: [{ cells: safeParse(raw) }] });
    var url = 'https://coda.io/apis/v1/docs/' + encodeURIComponent(p.docId) + '/tables/' + encodeURIComponent(p.tableId) + '/rows';
    var res = await httpCall(ctx, { url: url, method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: body, timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Coda رفض الطلب: ' + (((out && out.message) || ('HTTP ' + res.status))), secrets));
    var row = (out && out.items && out.items[0]) || {};
    return ok({ rowId: row.id || null, requestId: (out && out.requestId) || null, keyMasked: maskSecret(token) });
  }
};

function safeParse(s) { try { return JSON.parse(s); } catch (e) { return {}; } }
export default node;
