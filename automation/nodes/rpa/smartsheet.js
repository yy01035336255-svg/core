/* الأتمتة — Smartsheet (صف)
   يضيف صف في جدول Smartsheet. مفتاح: smartsheetToken.
   مخرج: {ok, data, error} — data = {rowId, sheetId} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'smartsheet', group: 'أتمتة', name: 'Smartsheet', icon: '📑', color: '#0F6B5B',
  description: 'يضيف صف في Smartsheet.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'smartsheetToken' },
    { key: 'sheetId', label: 'معرّف الشيت', type: 'text', required: true, default: '' },
    { key: 'cells', label: 'الخلايا (JSON)', type: 'code', required: true, default: '',
      placeholder: '[{"columnId":123,"value":"{{input.name}}"}]', help: 'مصفوفة خلايا: columnId + value.' }
  ],
  subtitle: function (p) { return (p && p.sheetId) ? 'شيت ' + p.sheetId : 'Smartsheet'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'smartsheetToken'] || secrets.smartsheetToken || '';
    if (!token) return fail('توكن Smartsheet غير مضبوط — ضيفه من إعدادات المنصة (smartsheetToken)');
    if (!p.sheetId) return fail('معرّف الشيت مطلوب');
    var raw = template(p.cells, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var parsed = parseJson(raw);
    if (!parsed.ok) return fail('الخلايا مش JSON صالح');
    var body = JSON.stringify({ toBottom: true, cells: parsed.value });
    var res = await httpCall(ctx, { url: 'https://api.smartsheet.com/2.0/sheets/' + encodeURIComponent(p.sheetId) + '/rows', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: body, timeoutMs: 25000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Smartsheet رفض الطلب: ' + (((out && (out.message || (out.error && out.error.message))) || ('HTTP ' + res.status))), secrets));
    return ok({ rowId: (out && out.result && out.result.id) || null, sheetId: p.sheetId, keyMasked: maskSecret(token) });
  }
};
export default node;
