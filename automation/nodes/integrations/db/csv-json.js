/* الأتمتة — تحويل CSV و JSON (من غير شبكة)
 بيحوّل نص CSV لمصفوفة كائنات، أو مصفوفة لمصفوفة CSV، أو يتحقق من JSON ويستخرج منه مسار.
 مخرج: {ok, data, error} */
import { ok, fail, get, parseJson, toText } from '../../_util.js';

/* محلّل CSV حقيقي: بيدعم علامات التنصيص والأسطر اللي جوه الخلية */
function parseCsv(text, delim) {
 var d = delim || ',';
 var rows = [];
 var row = [];
 var cell = '';
 var inQuotes = false;
 var s = String(text == null ? '' : text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
 for (var i = 0; i < s.length; i++) {
 var ch = s[i];
 if (inQuotes) {
 if (ch === '"') {
 if (s[i + 1] === '"') { cell += '"'; i++; }
 else inQuotes = false;
 } else cell += ch;
 continue;
 }
 if (ch === '"') { inQuotes = true; continue; }
 if (ch === d) { row.push(cell); cell = ''; continue; }
 if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; continue; }
 cell += ch;
 }
 if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
 return rows.filter(function (r) { return r.length > 1 || String(r[0] || '').trim() !== ''; });
}

function csvCell(v) {
 var s = v == null ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v));
 if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
 return s;
}

function toCsv(rows, delim, headers) {
 var d = delim || ',';
 var cols = headers && headers.length ? headers : [];
 if (!cols.length) {
 var seen = {};
 rows.forEach(function (r) {
 if (r && typeof r === 'object' && !Array.isArray(r)) {
 Object.keys(r).forEach(function (k) { if (!seen[k]) { seen[k] = 1; cols.push(k); } });
 }
 });
 }
 if (!cols.length) return '';
 var lines = [cols.map(csvCell).join(d)];
 rows.forEach(function (r) {
 if (Array.isArray(r)) lines.push(r.map(csvCell).join(d));
 else lines.push(cols.map(function (c) { return csvCell(r ? r[c] : ''); }).join(d));
 });
 return lines.join('\n');
}

var node = {
 id: 'csv-json',
 group: 'بيانات',
 name: 'CSV و JSON — تحويل',
 icon: '🔁',
 color: '#0ea5e9',
 description: 'يحوّل CSV لمصفوفة كائنات، ومصفوفة لـ CSV، ويتحقق من JSON ويستخرج منه قيم.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: false,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'csv2json',
 options: [
 { value: 'csv2json', label: 'CSV → JSON' },
 { value: 'json2csv', label: 'JSON → CSV' },
 { value: 'validate', label: 'تحقق من JSON' },
 { value: 'pick', label: 'استخراج قيمة (مسار)' }
 ] },
 { key: 'source', label: 'مصدر البيانات', type: 'select', required: true, default: 'input',
 options: [{ value: 'input', label: 'مخرج العقدة اللي قبلها' }, { value: 'field', label: 'الحقل اللي تحت' }] },
 { key: 'data', label: 'البيانات', type: 'code', required: false, default: '',
 showIf: { field: 'source', equals: 'field' }, help: 'نص CSV أو JSON حسب العملية.' },
 { key: 'delimiter', label: 'الفاصل', type: 'text', required: false, default: ',',
 showIf: { field: 'mode', in: ['csv2json', 'json2csv'] }, help: 'فاصلة , أو ; أو تاب \\t' },
 { key: 'path', label: 'المسار', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'pick' }, help: 'مثال: data.items[0].name' },
 { key: 'headers', label: 'أعمدة الإخراج', type: 'text', required: false, default: '',
 showIf: { field: 'mode', equals: 'json2csv' }, help: 'أسماء الأعمدة مفصولة بفواصل — سيبه فاضي للكشف التلقائي.' }
 ],

 subtitle: function (p) {
 if (!p) return 'CSV / JSON';
 if (p.mode === 'csv2json') return 'CSV → JSON';
 if (p.mode === 'json2csv') return 'JSON → CSV';
 if (p.mode === 'pick') return 'مسار ' + (p.path || '');
 return 'تحقق';
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var mode = p.mode || 'csv2json';
 var raw = (p.source === 'field') ? p.data : ctx.input;
 if (raw && typeof raw === 'object' && mode !== 'pick') raw = toText(raw);
 var delim = p.delimiter === '\\t' ? '\t' : (p.delimiter || ',');

 if (mode === 'csv2json') {
 var text = String(raw == null ? '' : raw).trim();
 if (!text) return fail('مفيش بيانات CSV — اكتب النص أو وصّل عقدة قبلها');
 var rows = parseCsv(text, delim);
 if (!rows.length) return fail('النص مفيهوش صفوف — راجع الفاصل المستخدم');
 var headers = rows[0].map(function (h) { return String(h).trim(); });
 if (headers.length === 1) return fail('الملف عمود واحد بس — راجع الفاصل (ممكن يكون ; أو تاب)');
 var out = rows.slice(1).map(function (r) {
 var o = {};
 headers.forEach(function (h, i) { o[h] = r[i] === undefined ? null : r[i]; });
 return o;
 });
 return ok({ rows: out.length, columns: headers, data: out });
 }

 if (mode === 'json2csv') {
 var arr;
 if (Array.isArray(raw)) arr = raw;
 else {
 var parsed = parseJson(String(raw == null ? '' : raw));
 if (!parsed.ok) return fail('البيانات لازم تكون JSON صالح: ' + parsed.error);
 arr = parsed.value;
 if (arr && !Array.isArray(arr)) {
 var key = null;
 Object.keys(arr).forEach(function (k) { if (Array.isArray(arr[k]) && !key) key = k; });
 arr = key ? arr[key] : [arr];
 }
 }
 if (!Array.isArray(arr) || !arr.length) return fail('مفيش صفوف للتحويل — لازم مصفوفة فيها عنصر واحد على الأقل');
 var hdr = String(p.headers || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
 var csv = toCsv(arr, delim, hdr);
 return ok({ rows: arr.length, csv: csv, bytes: csv.length });
 }

 if (mode === 'validate') {
 var src = (typeof raw === 'string') ? raw : toText(raw);
 var r = parseJson(src);
 if (!r.ok) return fail('JSON غير صالح: ' + r.error);
 var v = r.value;
 var type = Array.isArray(v) ? 'array' : (v === null ? 'null' : typeof v);
 var keys = (type === 'object') ? Object.keys(v) : (type === 'array' && v.length && typeof v[0] === 'object' ? Object.keys(v[0] || {}) : []);
 return ok({ valid: true, type: type, length: Array.isArray(v) ? v.length : null, keys: keys, data: v });
 }

 if (mode === 'pick') {
 var path = String(p.path || '').trim();
 if (!path) return fail('اكتب المسار المطلوب (مثال: data.items[0].name)');
 var base = raw;
 if (typeof base === 'string') {
 var pj = parseJson(base);
 if (pj.ok) base = pj.value;
 }
 var value = get(base, path, undefined);
 if (value === undefined) return fail('المسار مش موجود في البيانات: ' + path);
 return ok({ path: path, value: value, type: Array.isArray(value) ? 'array' : typeof value });
 }

 return fail('عملية غير معروفة: ' + mode);
 }
};

export default node;
