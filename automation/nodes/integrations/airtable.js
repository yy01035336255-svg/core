/* الأتمتة — تكامل Airtable (قراءة / إنشاء سجل)
 التوكن من ctx.secrets (افتراضيًا airtableToken) وعمره ما يظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var API = 'https://api.airtable.com/v0/';

function airError(res, body, secrets) {
 var msg = (body && (body.error && (body.error.message || body.error.type))) || String(res.text || '').slice(0, 200) || ('HTTP ' + res.status);
 if (res.status === 401) msg = 'التوكن غلط أو انتهى — راجع مفتاح Airtable في إعدادات اللوحة';
 else if (res.status === 403) msg = 'التوكن مش معاه صلاحية على القاعدة دي';
 else if (res.status === 404) msg = 'القاعدة أو الجدول مش موجود — راجع baseId واسم الجدول';
 else if (res.status === 422) msg = msg + ' — راجع أسماء الأعمدة وقيمها';
 return fail(scrub('Airtable رفض الطلب: ' + msg, secrets), { status: res.status });
}

function pairs(v) {
 var out = [];
 if (!v) return out;
 if (Array.isArray(v)) {
 v.forEach(function (row) {
 if (row == null) return;
 if (typeof row === 'string') {
 var i = row.indexOf('=');
 if (i > 0) out.push({ key: row.slice(0, i).trim(), value: row.slice(i + 1).trim() });
 return;
 }
 if (typeof row === 'object') {
 var k = row.key != null ? row.key : row.name;
 if (k == null || String(k).trim() === '') return;
 out.push({ key: String(k).trim(), value: row.value });
 }
 });
 return out;
 }
 if (typeof v === 'string') {
 v.split('\n').forEach(function (line) {
 var i = line.indexOf('=');
 if (i > 0) out.push({ key: line.slice(0, i).trim(), value: line.slice(i + 1).trim() });
 });
 return out;
 }
 if (typeof v === 'object') Object.keys(v).forEach(function (k) { out.push({ key: k, value: v[k] }); });
 return out;
}

function coerce(value) {
 var t = String(value == null ? '' : value).trim();
 if (t === '') return '';
 if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
 if (/^(true|false)$/i.test(t)) return /^true$/i.test(t);
 if (/^\[.*\]$/.test(t) || /^\{.*\}$/.test(t)) {
 var p = parseJson(t);
 if (p.ok) return p.value;
 }
 return t;
}

var node = {
 id: 'airtable',
 group: 'بيانات',
 name: 'إيرتيبل',
 icon: '🗂️',
 color: '#f82b60',
 description: 'يقرأ سجلات من Airtable أو يضيف سجل جديد.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'read',
 options: [{ value: 'read', label: 'قراءة سجلات' }, { value: 'create', label: 'إضافة سجل' }] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'airtableToken',
 help: 'Personal access token من Airtable (بيبدأ بـ pat).' },
 { key: 'baseId', label: 'معرّف القاعدة', type: 'text', required: true, default: '',
 placeholder: 'appXXXXXXXXXXXXXX', help: 'الجزء اللي بيبدأ بـ app في رابط القاعدة.' },
 { key: 'table', label: 'الجدول', type: 'text', required: true, default: '',
 placeholder: 'Table 1 أو tblXXXX', help: 'اسم الجدول أو معرّفه.' },
 { key: 'fields', label: 'الأعمدة والقيم', type: 'keyvalue', required: true, default: '',
 showIf: { field: 'mode', equals: 'create' }, help: 'اسم العمود = القيمة.' },
 { key: 'maxRecords', label: 'أقصى عدد سجلات', type: 'number', required: false, default: 10,
 showIf: { field: 'mode', equals: 'read' } },
 { key: 'filterByFormula', label: 'فلتر (صيغة)', type: 'text', required: false, default: '',
 placeholder: "{Status}='Done'", showIf: { field: 'mode', equals: 'read' }, help: 'اختياري.' },
 { key: 'view', label: 'اسم العرض', type: 'text', required: false, default: '',
 showIf: { field: 'mode', equals: 'read' }, help: 'اختياري.' }
 ],

 subtitle: function (p) {
 if (!p) return 'إيرتيبل';
 return (p.mode === 'create' ? 'سجل جديد في ' : 'قراءة ') + (p.table || '');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'airtableToken';
 var token = secrets[keyName] || secrets.airtableToken || '';
 if (!token) return fail('مفتاح Airtable مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var baseId = template(p.baseId, scope).trim();
 var table = template(p.table, scope).trim();
 if (!baseId) return fail('معرّف القاعدة (baseId) مطلوب');
 if (!table) return fail('اسم الجدول مطلوب');

 var url = API + encodeURIComponent(baseId) + '/' + encodeURIComponent(table);
 var headers = { Authorization: 'Bearer ' + token };
 var mode = p.mode || 'read';

 if (mode === 'read') {
 var qs = [];
 qs.push('maxRecords=' + Math.min(100, Math.max(1, Number(p.maxRecords) || 10)));
 var formula = template(p.filterByFormula || '', scope).trim();
 if (formula) qs.push('filterByFormula=' + encodeURIComponent(formula));
 var view = template(p.view || '', scope).trim();
 if (view) qs.push('view=' + encodeURIComponent(view));
 var res = await httpCall(ctx, { url: url + '?' + qs.join('&'), method: 'GET', headers: headers, timeoutMs: 30000 });
 if (res.error) return fail(scrub(res.error, secrets));
 var body = parseJson(res.text).value;
 if (!res.ok) return airError(res, body, secrets);
 var records = (body && body.records) || [];
 return ok({ mode: 'read', count: records.length,
 records: records.map(function (r) { return { id: r.id, createdTime: r.createdTime, fields: r.fields }; }) });
 }

 var list = pairs(p.fields);
 if (!list.length) return fail('محتاج عمود وقيمة على الأقل');
 var fields = {};
 for (var i = 0; i < list.length; i++) {
 fields[list[i].key] = coerce(template(String(list[i].value == null ? '' : list[i].value), scope));
 }
 var createRes = await httpCall(ctx, { url: url, method: 'POST',
 headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
 body: JSON.stringify({ records: [{ fields: fields }], typecast: true }), timeoutMs: 30000 });
 if (createRes.error) return fail(scrub(createRes.error, secrets));
 var created = parseJson(createRes.text).value;
 if (!createRes.ok) return airError(createRes, created, secrets);
 var rec = (created && created.records && created.records[0]) || {};
 return ok({ mode: 'create', created: true, id: rec.id || null, fields: rec.fields || fields, keyMasked: maskSecret(token) });
 }
};

export default node;
