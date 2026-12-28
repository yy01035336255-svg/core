/* الأتمتة — تكامل Google Sheets
 قراءة مدى، إضافة صف، تحديث صف، حذف صف.
 التوكن من ctx.secrets (افتراضيًا googleToken) وعمره ما يظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var API = 'https://sheets.googleapis.com/v4/spreadsheets/';

function statusHint(status) {
 if (status === 401) return 'توكن Google مش صالح أو انتهى — جدّده من إعدادات المنصة.';
 if (status === 403) return 'التوكن مش معاه صلاحية على الشيت — راجع صلاحيات حساب Google.';
 if (status === 404) return 'الشيت أو المدى مش موجود — راجع معرّف الجدول واسم الشيت.';
 if (status === 429) return 'تجاوزت حد طلبات Google — جرّب بعد شوية.';
 return null;
}

function sheetError(res, body, secrets, prefix) {
 var hint = statusHint(res.status);
 var msg = (body && body.error && body.error.message) || String(res.text || '').slice(0, 200) || ('HTTP ' + res.status);
 return fail(scrub((prefix || 'Sheets') + ' رفض الطلب: ' + msg + (hint ? ' — ' + hint : ''), secrets), { status: res.status });
}

/* الصف: JSON ([v1, v2] أو [[..],[..]]) أو نص مفصول بفواصل */
function parseRows(raw) {
 var t = String(raw == null ? '' : raw).trim();
 if (!t) return { ok: false, error: 'الصف فاضي — اكتب القيم' };
 var parsed = parseJson(t);
 if (parsed.ok) {
 var v = parsed.value;
 if (v == null || v === '') return { ok: false, error: 'الصف فاضي — اكتب القيم' };
 if (!Array.isArray(v)) v = [v];
 if (!Array.isArray(v[0])) v = [v];
 return { ok: true, rows: v };
 }
 return { ok: true, rows: [t.split(',').map(function (s) { return s.trim(); })] };
}

var node = {
 id: 'sheets-rows',
 group: 'بيانات',
 name: 'Google Sheets — صفوف',
 icon: '📊',
 color: '#0f9d58',
 description: 'يقرأ مدى، يضيف صف، يحدّث صف، أو يحذف صف من Google Sheets.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'read',
 options: [
 { value: 'read', label: 'قراءة مدى' },
 { value: 'append', label: 'إضافة صف' },
 { value: 'update', label: 'تحديث صف' },
 { value: 'delete', label: 'حذف صف' }
 ] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'googleToken',
 help: 'توكن Google اللي بيبدأ بـ ya29. — بيتحفظ في إعدادات المنصة.' },
 { key: 'spreadsheetId', label: 'معرّف الجدول', type: 'text', required: true, default: '',
 placeholder: '1AbC...xyz', help: 'الجزء اللي بين /d/ و /edit في رابط الشيت.' },
 { key: 'range', label: 'المدى أو اسم الشيت', type: 'text', required: true, default: 'Sheet1',
 placeholder: 'Sheet1!A1:D10', showIf: { field: 'mode', in: ['read', 'append', 'update'] } },
 { key: 'values', label: 'الصف', type: 'code', required: true, default: '[{{input}}]',
 showIf: { field: 'mode', in: ['append', 'update'] },
 help: 'JSON: [قيمة1, قيمة2] أو صفوف [[..],[..]]، أو نص مفصول بفواصل.' },
 { key: 'sheetTitle', label: 'اسم الشيت', type: 'text', required: true, default: 'Sheet1',
 showIf: { field: 'mode', equals: 'delete' } },
 { key: 'rowNumber', label: 'رقم الصف', type: 'number', required: true, default: 2,
 showIf: { field: 'mode', equals: 'delete' }, help: 'الصف الأول في الشيت = 1.' },
 { key: 'rowsCount', label: 'عدد الصفوف', type: 'number', required: false, default: 1,
 showIf: { field: 'mode', equals: 'delete' } },
 { key: 'valueInputOption', label: 'طريقة إدخال القيم', type: 'select', required: false, default: 'USER_ENTERED',
 showIf: { field: 'mode', in: ['append', 'update'] },
 options: [{ value: 'USER_ENTERED', label: 'يفهم الأرقام والتواريخ' }, { value: 'RAW', label: 'نص خام' }] },
 { key: 'asObjects', label: 'أول صف عناوين', type: 'boolean', required: false, default: true,
 showIf: { field: 'mode', equals: 'read' }, help: 'يحوّل كل صف لمفتاح وقيمة من عناوين أول صف.' }
 ],

 subtitle: function (p) {
 if (!p) return 'صفوف';
 if (p.mode === 'read') return 'قراءة ' + (p.range || 'Sheet1');
 if (p.mode === 'delete') return 'حذف صف ' + (p.rowNumber || '') + ' — ' + (p.sheetTitle || 'Sheet1');
 return (p.mode === 'update' ? 'تحديث ' : 'إضافة في ') + (p.range || 'Sheet1');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'googleToken';
 var token = secrets[keyName] || secrets.googleToken || '';
 if (!token) return fail('مفتاح Google مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
 if (!p.spreadsheetId) return fail('معرّف الجدول مطلوب');

 var id = String(p.spreadsheetId).trim();
 var mode = p.mode || 'read';
 var timeoutMs = 30000;
 var jsonHeaders = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };

 if (mode === 'read') {
 var range = String(p.range || 'Sheet1');
 var readUrl = API + encodeURIComponent(id) + '/values/' + encodeURIComponent(range) + '?majorDimension=ROWS';
 var readRes = await httpCall(ctx, { url: readUrl, method: 'GET', headers: { Authorization: 'Bearer ' + token }, timeoutMs: timeoutMs });
 if (readRes.error) return fail(scrub(readRes.error, secrets));
 var readBody = parseJson(readRes.text).value;
 if (!readRes.ok) return sheetError(readRes, readBody, secrets);

 var rows = (readBody && readBody.values) || [];
 var out = { range: (readBody && readBody.range) || range, rows: rows, count: rows.length };
 var asObjects = p.asObjects === undefined ? true : !!p.asObjects;
 if (asObjects && rows.length > 1) {
 var keys = (rows[0] || []).map(function (k, i) { return String(k == null ? '' : k).trim() || ('عمود' + (i + 1)); });
 out.items = rows.slice(1).map(function (r) {
 var o = {};
 keys.forEach(function (k, i) { o[k] = r[i] == null ? '' : r[i]; });
 return o;
 });
 out.count = out.items.length;
 }
 return ok(out);
 }

 if (mode === 'append' || mode === 'update') {
 var range2 = String(p.range || 'Sheet1');
 var parsed = parseRows(template(p.values, scope));
 if (!parsed.ok) return fail(parsed.error);
 var rows2 = parsed.rows;
 var valueInputOption = p.valueInputOption || 'USER_ENTERED';
 var url2, method2;
 if (mode === 'append') {
 url2 = API + encodeURIComponent(id) + '/values/' + encodeURIComponent(range2) + ':append?valueInputOption=' +
 encodeURIComponent(valueInputOption) + '&insertDataOption=INSERT_ROWS';
 method2 = 'POST';
 } else {
 url2 = API + encodeURIComponent(id) + '/values/' + encodeURIComponent(range2) + '?valueInputOption=' + encodeURIComponent(valueInputOption);
 method2 = 'PUT';
 }
 var writeRes = await httpCall(ctx, { url: url2, method: method2, headers: jsonHeaders,
 body: JSON.stringify({ values: rows2 }), timeoutMs: timeoutMs });
 if (writeRes.error) return fail(scrub(writeRes.error, secrets));
 var writeBody = parseJson(writeRes.text).value;
 if (!writeRes.ok) return sheetError(writeRes, writeBody, secrets);
 var up = (writeBody && writeBody.updates) || writeBody || {};
 return ok({ mode: mode, updatedRows: up.updatedRows == null ? rows2.length : up.updatedRows,
 updatedRange: up.updatedRange || range2, updatedCells: up.updatedCells == null ? null : up.updatedCells,
 keyMasked: maskSecret(token) });
 }

 /* حذف صف: محتاج رقم الشيت (sheetId) من بيانات الجدول */
 var sheetTitle = String(p.sheetTitle || 'Sheet1');
 var rowNumber = Number(p.rowNumber);
 if (!rowNumber || rowNumber < 1) return fail('رقم الصف مطلوب — الصف الأول = 1');
 var count = Math.max(1, Number(p.rowsCount) || 1);

 var metaRes = await httpCall(ctx, { url: API + encodeURIComponent(id) + '?fields=sheets.properties',
 method: 'GET', headers: { Authorization: 'Bearer ' + token }, timeoutMs: timeoutMs });
 if (metaRes.error) return fail(scrub(metaRes.error, secrets));
 var metaBody = parseJson(metaRes.text).value;
 if (!metaRes.ok) return sheetError(metaRes, metaBody, secrets);

 var sheets = (metaBody && metaBody.sheets) || [];
 var target = null;
 for (var i = 0; i < sheets.length; i++) {
 var pr = (sheets[i] && sheets[i].properties) || {};
 if (String(pr.title || '').trim().toLowerCase() === sheetTitle.trim().toLowerCase()) { target = pr; break; }
 }
 if (!target) return fail('مفيش شيت اسمه "' + sheetTitle + '" في الجدول — راجع اسم الشيت');

 var delRes = await httpCall(ctx, { url: API + encodeURIComponent(id) + ':batchUpdate', method: 'POST',
 headers: jsonHeaders, timeoutMs: timeoutMs,
 body: JSON.stringify({ requests: [{ deleteDimension: { range: {
 sheetId: target.sheetId, dimension: 'ROWS', startIndex: rowNumber - 1, endIndex: rowNumber - 1 + count } } }] }) });
 if (delRes.error) return fail(scrub(delRes.error, secrets));
 var delBody = parseJson(delRes.text).value;
 if (!delRes.ok) return sheetError(delRes, delBody, secrets);

 return ok({ mode: 'delete', deleted: count, sheet: target.title, startRow: rowNumber, keyMasked: maskSecret(token) });
 }
};

export default node;
