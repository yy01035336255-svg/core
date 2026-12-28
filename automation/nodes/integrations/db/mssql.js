/* الأتمتة — تكامل SQL Server عبر Data API / بروكسي HTTP
 الاتصال HTTP: POST {endpoint} بجسم {query, params}. المفتاح من ctx.secrets وعمره ما يظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

function msHint(status, body) {
 var code = (body && (body.code || body.error && body.error.code)) || '';
 var msg = (body && (body.message || body.error && body.error.message)) || '';
 var map = {
 '18456': 'تسجيل الدخول فشل — راجع اسم المستخدم وكلمة السر.',
 '4060': 'مش قادر تفتح قاعدة البيانات — راجع اسم القاعدة والصلاحيات.',
 '208': 'الجدول مش موجود — راجع اسم الجدول (ممكن يكون محتاج schema.).',
 '207': 'العمود مش موجود — راجع أسماء الأعمدة.',
 '2627': 'القيمة مكرّرة (unique/primary key) — السجل موجود بالفعل.',
 '547': 'فيه علاقة ناقصة (foreign key) — السجل المرتبط مش موجود.',
 '102': 'خطأ في صيغة SQL — راجع الاستعلام.'
 };
 if (code && map[code]) return map[code];
 if (status === 401 || status === 403) return 'التوكن مرفوض — راجع مفتاح قاعدة البيانات في إعدادات اللوحة.';
 if (status === 404) return 'رابط الـ Data API غلط — راجع الـ endpoint.';
 if (status === 429) return 'طلبات كتير على القاعدة — استنى شوية.';
 return msg ? ('PostgreSQL: ' + String(msg).slice(0, 240)) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لقاعدة البيانات من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

/* أسماء الجداول والأعمدة بس — ممنوع أي رموز SQL */
function ident(name, what) {
 var s = String(name || '').trim();
 if (!/^[A-Za-z_][A-Za-z0-9_$]*(\.[A-Za-z_][A-Za-z0-9_$]*)?$/.test(s)) {
 return { error: what + ' غير صالح: ' + s + ' (حروف إنجليزي وأرقام و_ بس)' };
 }
 return { value: s };
}

function pairs(raw) {
 var out = [];
 if (Array.isArray(raw)) {
 raw.forEach(function (row) {
 if (row && typeof row === 'object') {
 if (row.key != null && row.key !== '') out.push({ key: String(row.key), value: row.value });
 } else if (typeof row === 'string' && row.indexOf('=') > 0) {
 out.push({ key: row.slice(0, row.indexOf('=')), value: row.slice(row.indexOf('=') + 1) });
 }
 });
 } else if (typeof raw === 'string' && raw.trim()) {
 raw.split('\n').forEach(function (line) {
 var i = line.indexOf('=');
 if (i > 0) out.push({ key: line.slice(0, i).trim(), value: line.slice(i + 1).trim() });
 });
 }
 return out;
}

var node = {
 id: 'mssql',
 group: 'بيانات',
 name: 'SQL Server — استعلام',
 icon: '🟦',
 color: '#a91d22',
 description: 'يقرأ ويكتب في SQL Server (Microsoft) عن طريق Data API أو بروكسي HTTP.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'endpoint', label: 'رابط الـ Data API', type: 'text', required: true, default: '',
 placeholder: 'https://my-proxy.example.com/sqlserver', help: 'المسار اللي بيقبل {query, params} ويرجّع rows.' },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'mssqlKey' },
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'query',
 options: [
 { value: 'query', label: 'استعلام SQL حر' },
 { value: 'select', label: 'قراءة صفوف' },
 { value: 'insert', label: 'إضافة صف' },
 { value: 'update', label: 'تحديث صفوف' },
 { value: 'delete', label: 'حذف صفوف' }
 ] },
 { key: 'sql', label: 'استعلام SQL', type: 'code', required: true, default: 'select now() as now',
 showIf: { field: 'mode', equals: 'query' }, help: 'الباراميترات بتتبعت بالترتيب وبتتحول لـ @p1 و @p2.' },
 { key: 'sqlParams', label: 'باراميترات الاستعلام', type: 'keyvalue', required: false, default: [],
 showIf: { field: 'mode', equals: 'query' }, help: 'كل صف = قيمة واحدة بالترتيب (key للتوضيح بس).' },
 { key: 'table', label: 'الجدول', type: 'text', required: true, default: '',
 showIf: { field: 'mode', in: ['select', 'insert', 'update', 'delete'] } },
 { key: 'columns', label: 'الأعمدة', type: 'text', required: false, default: '*',
 showIf: { field: 'mode', equals: 'select' } },
 { key: 'where', label: 'شرط WHERE', type: 'keyvalue', required: false, default: [],
 showIf: { field: 'mode', in: ['select', 'update', 'delete'] },
 help: 'مفتاح = اسم العمود، قيمة = المطلوب. الحذف والتحديث بدون شرط بيترفض.' },
 { key: 'orderBy', label: 'ترتيب حسب', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'select' } },
 { key: 'limit', label: 'أقصى عدد صفوف', type: 'number', required: false, default: 100, showIf: { field: 'mode', equals: 'select' } },
 { key: 'values', label: 'القيم', type: 'keyvalue', required: true, default: [],
 showIf: { field: 'mode', in: ['insert', 'update'] }, help: 'مفتاح = العمود، قيمة = القيمة.' },
 { key: 'returning', label: 'الحقول الراجعة (RETURNING)', type: 'text', required: false, default: '*',
 showIf: { field: 'mode', in: ['insert', 'update', 'delete'] } },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
 ],

 subtitle: function (p) {
 if (!p) return 'SQL Server';
 if (p.mode === 'query') return 'SQL حر';
 return (p.mode || '') + ' ' + (p.table || '');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'postgresKey';
 var key = secrets[keyName] || '';
 if (!key) return fail('مفتاح SQL Server مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 var endpoint = template(p.endpoint, scope).trim();
 if (!/^https?:\/\//i.test(endpoint)) return fail('رابط الـ Data API غلط — لازم يبدأ بـ https://');

 var mode = p.mode || 'query';
 var sql = '';
 var params = [];

 if (mode === 'query') {
 sql = template(p.sql, scope).trim();
 if (!sql) return fail('استعلام SQL فاضي');
 pairs(p.sqlParams).forEach(function (x) { params.push(x.value); });
 } else {
 var t = ident(template(p.table, scope), 'اسم الجدول');
 if (t.error) return fail(t.error);
 var where = pairs(p.where);
 var whereSql = '';
 if (where.length) {
 var parts = [];
 where.forEach(function (w) {
 var c = ident(w.key, 'اسم العمود');
 if (c.error) { whereSql = '__ERR__' + c.error; return; }
 params.push(w.value);
 parts.push(c.value + ' = @p' + params.length);
 });
 if (whereSql.indexOf('__ERR__') === 0) return fail(whereSql.replace('__ERR__', ''));
 whereSql = ' WHERE ' + parts.join(' AND ');
 }
 if (mode === 'select') {
 var cols = String(template(p.columns, scope) || '*').trim() || '*';
 var order = template(p.orderBy, scope).trim();
 var lim = Math.min(Math.max(Number(p.limit) || 100, 1), 5000);
 sql = 'SELECT ' + cols + ' FROM ' + t.value + whereSql
 + (order ? ' ORDER BY ' + order : '') + ' LIMIT ' + lim;
 } else if (mode === 'insert') {
 var vals = pairs(p.values);
 if (!vals.length) return fail('لازم تحدد القيم اللي هتتضاف');
 var colNames = [], ph = [];
 vals.forEach(function (v) {
 var c = ident(v.key, 'اسم العمود');
 if (c.error) { colNames = null; return; }
 colNames.push(c.value);
 params.push(v.value);
 ph.push('@p' + params.length);
 });
 if (!colNames) return fail('اسم عمود غير صالح في القيم');
 sql = 'INSERT INTO ' + t.value + ' (' + colNames.join(', ') + ') VALUES (' + ph.join(', ') + ')'
 + ' RETURNING ' + (String(template(p.returning, scope) || '*').trim() || '*');
 } else if (mode === 'update') {
 var sets = pairs(p.values);
 if (!sets.length) return fail('لازم تحدد القيم اللي هتتحدث');
 if (!where.length) return fail('التحديث بدون شرط WHERE مرفوض — حدد الصفوف المطلوبة');
 var setParts = [];
 var bad = null;
 sets.forEach(function (v) {
 var c = ident(v.key, 'اسم العمود');
 if (c.error) { bad = c.error; return; }
 params.push(v.value);
 setParts.push(c.value + ' = @p' + params.length);
 });
 if (bad) return fail(bad);
 var whereParts2 = [];
 var start = params.length;
 where.forEach(function (w) {
 var c2 = ident(w.key, 'اسم العمود');
 if (c2.error) { bad = c2.error; return; }
 params.push(w.value);
 whereParts2.push(c2.value + ' = @p' + params.length);
 });
 if (bad) return fail(bad);
 sql = 'UPDATE ' + t.value + ' SET ' + setParts.join(', ') + ' WHERE ' + whereParts2.join(' AND ')
 + ' RETURNING ' + (String(template(p.returning, scope) || '*').trim() || '*');
 } else if (mode === 'delete') {
 if (!where.length) return fail('الحذف بدون شرط WHERE مرفوض — حدد الصفوف المطلوبة');
 var delParts = [];
 var bad2 = null;
 where.forEach(function (w) {
 var c3 = ident(w.key, 'اسم العمود');
 if (c3.error) { bad2 = c3.error; return; }
 params.push(w.value);
 delParts.push(c3.value + ' = @p' + params.length);
 });
 if (bad2) return fail(bad2);
 sql = 'DELETE FROM ' + t.value + ' WHERE ' + delParts.join(' AND ')
 + ' RETURNING ' + (String(template(p.returning, scope) || '*').trim() || '*');
 } else return fail('عملية غير معروفة: ' + mode);
 }

 var res = await httpCall(ctx, { url: endpoint, method: 'POST', timeoutMs: Number(p.timeoutMs) || 30000,
 headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Accept: 'application/json' },
 body: JSON.stringify({ query: sql, params: params }) });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok || (data && data.error)) {
 return fail(scrub('SQL Server رفض الاستعلام: ' + (msHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 var rows = (data && (data.rows || data.data || data.result)) || (Array.isArray(data) ? data : []);
 if (rows && !Array.isArray(rows)) rows = [rows];
 var fields = (data && data.fields) || null;
 return ok({ rowCount: rows.length, rows: rows.slice(0, 1000),
 fields: fields ? fields.map(function (f) { return (f && (f.name || f)) || null; }) : null,
 statement: mode, keyMasked: maskSecret(key) });
 }
};

export default node;
