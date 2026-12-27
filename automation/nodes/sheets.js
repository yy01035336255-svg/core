/* الأتمتة — عقدة ١٢: Google Sheets
   تضيف صف (أو صفوف) في شيت. محتاجة توكن Google من إعدادات المستخدم.
   مخرج: {ok, data, error} — data = {updatedRows, updatedRange} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from './_util.js';

var node = {
  id: 'sheets',
  group: 'integration',
  name: 'Google Sheets',
  icon: '📊',
  color: '#0f9d58',
  description: 'يضيف صف بيانات في جدول Google Sheets.',
  inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }],
  requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'googleToken',
      help: 'توكن OAuth بيبدأ بـ ya29. — بيتحفظ في إعدادات اللوحة.' },
    { key: 'spreadsheetId', label: 'معرّف الجدول', type: 'text', required: true, default: '',
      placeholder: '1AbC...xyz', help: 'الجزء اللي بين /d/ و /edit في رابط الشيت.' },
    { key: 'range', label: 'اسم الشيت', type: 'text', required: true, default: 'Sheet1' },
    { key: 'values', label: 'الصف', type: 'code', required: true, default: '[{{input}}]',
      help: 'JSON: صف واحد [قيمة1, قيمة2] أو صفوف [[...],[...]].' },
    { key: 'valueInputOption', label: 'طريقة إدخال القيم', type: 'select', required: false, default: 'USER_ENTERED',
      options: [{ value: 'USER_ENTERED', label: 'يفهم الأرقام والتواريخ' }, { value: 'RAW', label: 'نص خام' }] }
  ],

  subtitle: function (p) { return (p && p.range ? p.range : 'Sheet1'); },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || 'googleToken'] || secrets.googleToken || '';
    if (!token) return fail('توكن Google غير مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + (p.keyName || 'googleToken') + ')');
    if (!p.spreadsheetId) return fail('معرّف الجدول مطلوب');

    var raw = template(p.values, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var parsed = parseJson(raw);
    if (!parsed.ok) return fail('الصف مش JSON صالح');
    var rows = parsed.value;
    if (!Array.isArray(rows)) rows = [[rows]];
    else if (!Array.isArray(rows[0])) rows = [rows];

    var range = String(p.range || 'Sheet1');
    var url = 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(p.spreadsheetId) +
      '/values/' + encodeURIComponent(range) + ':append?valueInputOption=' + encodeURIComponent(p.valueInputOption || 'USER_ENTERED') +
      '&insertDataOption=INSERT_ROWS';

    var res = await httpCall(ctx, { url: url, method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ values: rows }), timeoutMs: 30000 });
    if (res.error) return fail(scrub(res.error, secrets));

    var body = parseJson(res.text).value;
    if (!res.ok) {
      var msg = (body && body.error && body.error.message) || String(res.text || '').slice(0, 200);
      return fail(scrub('Sheets رفض الطلب: ' + msg, secrets));
    }
    var up = (body && body.updates) || {};
    return ok({ updatedRows: up.updatedRows == null ? rows.length : up.updatedRows, updatedRange: up.updatedRange || range, keyMasked: maskSecret(token) });
  }
};

export default node;
