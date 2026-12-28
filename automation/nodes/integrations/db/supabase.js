/* الأتمتة — تكامل Supabase (PostgREST): جداول / إضافة / تحديث / حذف / دالة
 المفتاح من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var OPS = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike', 'is', 'in'];

function sbHint(status, body) {
 var msg = (body && (body.message || body.hint || body.error_description || body.error)) || '';
 if (typeof msg === 'object') { try { msg = msg.message || JSON.stringify(msg); } catch (e) { msg = ''; } }
 var code = (body && body.code) || '';
 if (code === '42P01' || status === 404) return 'الجدول أو الدالة مش موجودة — راجع الاسم والـ schema.';
 if (code === '23505') return 'القيمة مكرّرة (unique) — السجل موجود بالفعل.';
 if (code === '23503') return 'فيه علاقة ناقصة (foreign key) — السجل المرتبط مش موجود.';
 if (code === '42501' || status === 401 || status === 403) {
 return 'الصلاحية مرفوضة — راجع المفتاح وسياسات RLS على الجدول.';
 }
 if (status === 429) return 'طلبات كتير على Supabase — استنى شوية.';
 return msg ? ('Supabase: ' + String(msg).slice(0, 240)) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لـ Supabase من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

function pairs(raw) {
 var out = [];
 if (Array.isArray(raw)) {
 raw.forEach(function (row) {
 if (row && typeof row === 'object') { if (row.key != null && row.key !== '') out.push({ key: String(row.key), value: row.value }); }
 else if (typeof row === 'string' && row.indexOf('=') > 0) out.push({ key: row.slice(0, row.indexOf('=')), value: row.slice(row.indexOf('=') + 1) });
 });
 } else if (typeof raw === 'string' && raw.trim()) {
 raw.split('\n').forEach(function (line) { var i = line.indexOf('='); if (i > 0) out.push({ key: line.slice(0, i).trim(), value: line.slice(i + 1).trim() }); });
 }
 return out;
}

function filters(list) {
 var qs = [];
 var bad = null;
 list.forEach(function (f) {
 var k = f.key, op = 'eq';
 var dot = k.lastIndexOf('.');
 if (dot > 0 && OPS.indexOf(k.slice(dot + 1)) !== -1) { op = k.slice(dot + 1); k = k.slice(0, dot); }
 if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) { bad = 'اسم عمود غير صالح في الفلتر: ' + f.key; return; }
 qs.push(k + '=' + op + '.' + String(f.value == null ? '' : f.value));
 });
 return { qs: qs, error: bad };
}

var node = {
 id: 'supabase',
 group: 'بيانات',
 name: 'Supabase — جداول',
 icon: '🟢',
 color: '#3ecf8e',
 description: 'يقرأ ويضيف ويحدّث ويحذف في جداول Supabase، وينادي دوال RPC.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'url', label: 'رابط المشروع', type: 'text', required: true, default: '',
 placeholder: 'https://xxxx.supabase.co' },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'supabaseKey',
 help: 'anon key أو service_role key حسب سياسات RLS.' },
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'select',
 options: [
 { value: 'select', label: 'قراءة صفوف' },
 { value: 'insert', label: 'إضافة صف' },
 { value: 'update', label: 'تحديث صفوف' },
 { value: 'delete', label: 'حذف صفوف' },
 { value: 'rpc', label: 'نداء دالة (RPC)' }
 ] },
 { key: 'table', label: 'الجدول', type: 'text', required: true, default: '', showIf: { field: 'mode', notEquals: 'rpc' } },
 { key: 'columns', label: 'الأعمدة', type: 'text', required: false, default: '*', showIf: { field: 'mode', equals: 'select' } },
 { key: 'filter', label: 'الفلتر', type: 'keyvalue', required: false, default: [],
 showIf: { field: 'mode', in: ['select', 'update', 'delete'] },
 help: 'مفتاح = العمود (أو العمود.op مثل price.gt)، قيمة = المطلوب. التحديث والحذف بدون فلتر بيترفض.' },
 { key: 'values', label: 'القيم', type: 'keyvalue', required: true, default: [],
 showIf: { field: 'mode', in: ['insert', 'update'] }, help: 'مفتاح = العمود، قيمة = القيمة.' },
 { key: 'orderBy', label: 'ترتيب حسب', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'select' },
 help: 'مثال: created_at.desc' },
 { key: 'limit', label: 'أقصى عدد صفوف', type: 'number', required: false, default: 50, showIf: { field: 'mode', equals: 'select' } },
 { key: 'fn', label: 'اسم الدالة', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'rpc' } },
 { key: 'args', label: 'باراميترات الدالة', type: 'code', required: false, default: '{}', showIf: { field: 'mode', equals: 'rpc' }, help: 'JSON' },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 25000 }
 ],

 subtitle: function (p) {
 if (!p) return 'Supabase';
 if (p.mode === 'rpc') return 'دالة ' + (p.fn || '');
 return (p.mode || '') + ' · ' + (p.table || '');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'supabaseKey';
 var key = secrets[keyName] || '';
 if (!key) return fail('مفتاح Supabase مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 var base = template(p.url, scope).trim().replace(/\/+$/, '');
 if (!/^https?:\/\//i.test(base)) return fail('رابط المشروع غلط — لازم يبدأ بـ https://');

 var mode = p.mode || 'select';
 var headers = { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json',
 Prefer: 'return=representation' };
 var url = base + '/rest/v1/';
 var method = 'GET';
 var body;

 if (mode === 'rpc') {
 var fn = template(p.fn, scope).trim();
 if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(fn)) return fail('اسم الدالة غير صالح');
 var args = parseJson(template(p.args, scope) || '{}');
 if (!args.ok) return fail('باراميترات الدالة لازم تكون JSON صالح: ' + args.error);
 url += 'rpc/' + fn;
 method = 'POST';
 body = JSON.stringify(args.value || {});
 } else {
 var table = template(p.table, scope).trim();
 if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(table)) return fail('اسم الجدول غير صالح');
 url += table;
 var f = filters(pairs(p.filter));
 if (f.error) return fail(f.error);
 var qs = f.qs.slice();

 if (mode === 'select') {
 qs.push('select=' + encodeURIComponent(String(template(p.columns, scope) || '*').trim() || '*'));
 var order = template(p.orderBy, scope).trim();
 if (order) qs.push('order=' + encodeURIComponent(order));
 qs.push('limit=' + Math.min(Math.max(Number(p.limit) || 50, 1), 1000));
 } else if (mode === 'insert') {
 var vals = pairs(p.values);
 if (!vals.length) return fail('لازم تحدد القيم اللي هتتضاف');
 var obj = {};
 vals.forEach(function (v) { obj[v.key] = v.value; });
 method = 'POST';
 body = JSON.stringify(obj);
 } else if (mode === 'update') {
 if (!f.qs.length) return fail('التحديث بدون فلتر مرفوض — حدد الصفوف المطلوبة');
 var vals2 = pairs(p.values);
 if (!vals2.length) return fail('لازم تحدد القيم اللي هتتحدث');
 var obj2 = {};
 vals2.forEach(function (v) { obj2[v.key] = v.value; });
 method = 'PATCH';
 body = JSON.stringify(obj2);
 } else if (mode === 'delete') {
 if (!f.qs.length) return fail('الحذف بدون فلتر مرفوض — حدد الصفوف المطلوبة');
 method = 'DELETE';
 } else return fail('عملية غير معروفة: ' + mode);

 if (qs.length) url += '?' + qs.join('&');
 }

 var res = await httpCall(ctx, { url: url, method: method, headers: headers, body: body, timeoutMs: Number(p.timeoutMs) || 25000 });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('Supabase رفض الطلب: ' + (sbHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 var rows = Array.isArray(data) ? data : (data == null ? [] : [data]);
 return ok({ count: rows.length, rows: rows.slice(0, 1000), statement: mode, keyMasked: maskSecret(key) });
 }
};

export default node;
