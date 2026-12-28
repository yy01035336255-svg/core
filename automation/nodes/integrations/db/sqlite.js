/* الأتمتة — تكامل SQLite عبر libSQL / Turso (HTTP pipeline)
 المفتاح من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

function litHint(status, body) {
 var msg = (body && (body.message || body.error)) || '';
 if (typeof msg === 'object') { try { msg = msg.message || JSON.stringify(msg); } catch (e) { msg = ''; } }
 if (status === 401) return 'توكن libSQL غلط أو انتهى — راجع المفتاح في إعدادات اللوحة.';
 if (status === 403) return 'التوكن مش معاه صلاحية على القاعدة دي.';
 if (status === 404) return 'رابط القاعدة غلط — لازم يكون https://<db>-<org>.turso.io.';
 if (status === 429) return 'طلبات كتير على القاعدة — استنى شوية.';
 return msg ? ('libSQL: ' + String(msg).slice(0, 240)) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لقاعدة libSQL من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

function arg(v) {
 if (v === null || v === undefined || v === '') return { type: 'null' };
 if (typeof v === 'boolean') return { type: 'integer', value: v ? '1' : '0' };
 if (typeof v === 'number') return Number.isInteger(v) ? { type: 'integer', value: String(v) } : { type: 'float', value: String(v) };
 if (typeof v === 'object') return { type: 'text', value: JSON.stringify(v) };
 var s = String(v);
 if (/^-?\d+$/.test(s) && s.length < 16) return { type: 'integer', value: s };
 if (/^-?\d+\.\d+$/.test(s)) return { type: 'float', value: s };
 return { type: 'text', value: s };
}

function pairs(raw) {
 var out = [];
 if (Array.isArray(raw)) {
 raw.forEach(function (row) {
 if (row && typeof row === 'object') { if (row.key != null && row.key !== '') out.push(row.value); }
 else if (typeof row === 'string' && row.indexOf('=') > 0) out.push(row.slice(row.indexOf('=') + 1));
 });
 } else if (typeof raw === 'string' && raw.trim()) {
 raw.split('\n').forEach(function (line) { var i = line.indexOf('='); if (i > 0) out.push(line.slice(i + 1).trim()); });
 }
 return out;
}

function decodeCell(c) {
 if (!c || c.type === 'null') return null;
 if (c.type === 'integer') return Number(c.value);
 if (c.type === 'float') return Number(c.value);
 if (c.type === 'blob') return '[' + String(c.base64 || c.value || '').slice(0, 40) + '...]';
 return c.value;
}

var node = {
 id: 'sqlite',
 group: 'بيانات',
 name: 'SQLite — قاعدة خفيفة (Turso)',
 icon: '🗃️',
 color: '#003b57',
 description: 'يشغّل استعلامات SQLite على قاعدة libSQL / Turso عبر HTTPS، ويقرأ الجداول والأعمدة.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'dbUrl', label: 'رابط القاعدة', type: 'text', required: true, default: '',
 placeholder: 'https://my-db-myorg.turso.io', help: 'رابط قاعدة libSQL من Turso.' },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'tursoToken',
 help: 'Auth token من turso db tokens create.' },
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'query',
 options: [
 { value: 'query', label: 'استعلام (يرجّع صفوف)' },
 { value: 'execute', label: 'تنفيذ بدون صفوف' },
 { value: 'tables', label: 'قراءة الجداول' }
 ] },
 { key: 'sql', label: 'استعلام SQL', type: 'code', required: true, default: 'select 1 as one',
 showIf: { field: 'mode', in: ['query', 'execute'] }, help: 'استخدم ? لكل باراميتر.' },
 { key: 'sqlParams', label: 'باراميترات بالترتيب', type: 'keyvalue', required: false, default: [],
 showIf: { field: 'mode', in: ['query', 'execute'] }, help: 'كل صف = قيمة واحدة بالترتيب.' },
 { key: 'table', label: 'الجدول (اختياري)', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'tables' },
 help: 'لو كتبت اسم جدول بيطلع أعمدة الجدول بس.' },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 25000 }
 ],

 subtitle: function (p) {
 if (!p) return 'SQLite';
 if (p.mode === 'tables') return 'الجداول';
 if (p.mode === 'execute') return 'تنفيذ';
 return 'استعلام';
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'tursoToken';
 var token = secrets[keyName] || '';
 if (!token) return fail('توكن libSQL مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 var base = template(p.dbUrl, scope).trim().replace(/\/+$/, '');
 if (!/^https?:\/\//i.test(base)) return fail('رابط القاعدة غلط — لازم يبدأ بـ https://');

 var mode = p.mode || 'query';
 var sql, args = [];
 if (mode === 'tables') {
 var t = template(p.table, scope).trim();
 if (t) {
 if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(t)) return fail('اسم الجدول غير صالح');
 sql = 'PRAGMA table_info(' + t + ')';
 } else {
 sql = "SELECT name, type FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name";
 }
 } else {
 sql = template(p.sql, scope).trim();
 if (!sql) return fail('استعلام SQL فاضي');
 pairs(p.sqlParams).forEach(function (v) { args.push(arg(v)); });
 }

 var res = await httpCall(ctx, { url: base + '/v2/pipeline', method: 'POST', timeoutMs: Number(p.timeoutMs) || 25000,
 headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
 body: JSON.stringify({ requests: [
 { type: 'execute', stmt: { sql: sql, args: args, want_rows: true } },
 { type: 'close' }
 ] }) });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('libSQL رفض الطلب: ' + (litHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 var first = (data && data.results && data.results[0]) || {};
 if (first.type === 'error') {
 return fail(scrub('libSQL رفض الاستعلام: ' + ((first.error && first.error.message) || 'خطأ غير معروف'), secrets));
 }
 var result = (first.response && first.response.result) || {};
 var cols = (result.cols || []).map(function (c) { return c.name; });
 var rows = (result.rows || []).map(function (r) {
 var o = {};
 cols.forEach(function (name, i) { o[name] = decodeCell(r[i]); });
 return o;
 });
 return ok({ statement: mode, rowCount: rows.length, columns: cols, rows: rows.slice(0, 1000),
 affectedRows: result.affected_row_count != null ? result.affected_row_count : null,
 lastInsertRowId: result.last_insert_rowid || null, keyMasked: maskSecret(token) });
 }
};

export default node;
