/* الأتمتة — تكامل Firestore (REST): قراءة / إضافة / تحديث / حذف / استعلام
 التوكن أو مفتاح الـ API من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

function fsHint(status, body) {
 var msg = (body && (body.error && (body.error.message || body.error.status)) || body.message) || '';
 if (status === 401 || status === 403) return 'مفتاح Firestore أو التوكن مرفوض — راجع الصلاحيات في إعدادات اللوحة.';
 if (status === 404) return 'المستند أو المشروع مش موجود — راجع معرّف المشروع والمسار.';
 if (status === 429) return 'طلبات كتير على Firestore — استنى شوية.';
 return msg ? ('Firestore: ' + String(msg).slice(0, 240)) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لـ Firestore من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

/* JS -> قيمة Firestore REST */
function toValue(v) {
 if (v === null || v === undefined) return { nullValue: null };
 if (typeof v === 'boolean') return { booleanValue: v };
 if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
 if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
 if (typeof v === 'object') return { mapValue: { fields: toFields(v) } };
 return { stringValue: String(v) };
}
function toFields(obj) {
 var out = {};
 Object.keys(obj || {}).forEach(function (k) { out[k] = toValue(obj[k]); });
 return out;
}
function fromValue(v) {
 if (!v) return null;
 if ('nullValue' in v) return null;
 if ('booleanValue' in v) return v.booleanValue;
 if ('integerValue' in v) return Number(v.integerValue);
 if ('doubleValue' in v) return Number(v.doubleValue);
 if ('timestampValue' in v) return v.timestampValue;
 if ('stringValue' in v) return v.stringValue;
 if ('arrayValue' in v) return ((v.arrayValue && v.arrayValue.values) || []).map(fromValue);
 if ('mapValue' in v) return fromFields(v.mapValue && v.mapValue.fields);
 if ('referenceValue' in v) return v.referenceValue;
 if ('geoPointValue' in v) return v.geoPointValue;
 return null;
}
function fromFields(fields) {
 var out = {};
 Object.keys(fields || {}).forEach(function (k) { out[k] = fromValue(fields[k]); });
 return out;
}

var node = {
 id: 'firestore',
 group: 'بيانات',
 name: 'Firestore — مستندات',
 icon: '🔥',
 color: '#ffca28',
 description: 'يقرأ ويضيف ويحدّث ويحذف مستندات Firestore، ويستعلم في مجموعة.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'projectId', label: 'معرّف المشروع', type: 'text', required: true, default: '',
 placeholder: 'my-project-123' },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'firestoreKey',
 help: 'مفتاح API (لـ Firestore REST) أو توكن OAuth.' },
 { key: 'authMode', label: 'طريقة المصادقة', type: 'select', required: true, default: 'key',
 options: [{ value: 'key', label: 'مفتاح API (?key=)' }, { value: 'bearer', label: 'توكن Bearer (OAuth)' }] },
 { key: 'collection', label: 'المجموعة', type: 'text', required: true, default: '' },
 { key: 'docId', label: 'معرّف المستند', type: 'text', required: false, default: '',
 showIf: { field: 'mode', in: ['get', 'set', 'update', 'delete'] } },
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'list',
 options: [
 { value: 'list', label: 'قراءة المستندات' },
 { value: 'get', label: 'مستند واحد' },
 { value: 'set', label: 'كتابة مستند' },
 { value: 'update', label: 'تحديث حقول' },
 { value: 'delete', label: 'حذف مستند' },
 { value: 'query', label: 'استعلام' }
 ] },
 { key: 'fields', label: 'الحقول', type: 'code', required: true, default: '{}', showIf: { field: 'mode', in: ['set', 'update'] }, help: 'JSON — مثال: {"name":"أحمد","age":30}' },
 { key: 'where', label: 'شرط الاستعلام', type: 'code', required: false, default: '{}', showIf: { field: 'mode', equals: 'query' },
 help: 'JSON — مثال: {"field":"status","op":"EQUAL","value":"paid"}' },
 { key: 'limit', label: 'أقصى عدد مستندات', type: 'number', required: false, default: 20, showIf: { field: 'mode', in: ['list', 'query'] } },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 25000 }
 ],

 subtitle: function (p) {
 if (!p) return 'Firestore';
 return (p.mode || '') + ' · ' + (p.collection || '');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'firestoreKey';
 var key = secrets[keyName] || '';
 if (!key) return fail('مفتاح Firestore مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 var project = template(p.projectId, scope).trim();
 if (!project) return fail('معرّف المشروع مطلوب');
 var coll = template(p.collection, scope).trim();
 if (!/^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/.test(coll)) return fail('اسم المجموعة غير صالح');

 var base = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(project) + '/databases/(default)/documents/' + coll;
 var headers = { 'Content-Type': 'application/json' };
 if (p.authMode === 'bearer') headers.Authorization = 'Bearer ' + key;
 else base += (base.indexOf('?') === -1 ? '?' : '&') + 'key=' + encodeURIComponent(key);

 var mode = p.mode || 'list';
 var method = 'GET';
 var url = base;
 var body;
 var limit = Math.min(Math.max(Number(p.limit) || 20, 1), 300);

 if (mode === 'list') url += '?pageSize=' + limit;
 else if (mode === 'get' || mode === 'delete') {
 var id = template(p.docId, scope).trim();
 if (!id) return fail('معرّف المستند مطلوب');
 url += '/' + encodeURIComponent(id);
 if (mode === 'delete') method = 'DELETE';
 } else if (mode === 'set' || mode === 'update') {
 var id2 = template(p.docId, scope).trim();
 if (!id2) return fail('معرّف المستند مطلوب');
 var f = parseJson(template(p.fields, scope) || '{}');
 if (!f.ok) return fail('الحقول لازم تكون JSON صالح: ' + f.error);
 var fields = toFields(f.value || {});
 if (mode === 'set') {
 url += '/' + encodeURIComponent(id2);
 method = 'PATCH';
 body = JSON.stringify({ fields: fields });
 } else {
 if (!Object.keys(fields).length) return fail('حدد الحقول اللي هتتحدث');
 var mask = Object.keys(fields).map(function (k) { return 'updateMask.fieldPaths=' + encodeURIComponent(k); }).join('&');
 url += '/' + encodeURIComponent(id2) + '?' + mask;
 method = 'PATCH';
 body = JSON.stringify({ fields: fields });
 }
 } else if (mode === 'query') {
 url = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(project) + '/databases/(default)/documents:runQuery';
 method = 'POST';
 var w = parseJson(template(p.where, scope) || '{}');
 if (!w.ok) return fail('شرط الاستعلام لازم يكون JSON صالح: ' + w.error);
 var structured = { from: [{ collectionId: coll }], limit: limit };
 var wv = w.value || {};
 if (wv.field) {
 structured.where = { fieldFilter: { field: { fieldPath: wv.field },
 op: String(wv.op || 'EQUAL').toUpperCase(), value: toValue(wv.value) } };
 }
 body = JSON.stringify({ structuredQuery: structured });
 } else return fail('عملية غير معروفة: ' + mode);

 var res = await httpCall(ctx, { url: url, method: method, headers: headers, body: body, timeoutMs: Number(p.timeoutMs) || 25000 });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('Firestore رفض الطلب: ' + (fsHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 if (mode === 'list') {
 var docs = (data && data.documents) || [];
 return ok({ count: docs.length, documents: docs.map(function (d) {
 return { id: String(d.name || '').split('/').pop(), fields: fromFields(d.fields), updateTime: d.updateTime || null };
 }), keyMasked: maskSecret(key) });
 }
 if (mode === 'query') {
 var arr = Array.isArray(data) ? data : [];
 var found = [];
 arr.forEach(function (row) { if (row && row.document) found.push({ id: String(row.document.name || '').split('/').pop(), fields: fromFields(row.document.fields) }); });
 return ok({ count: found.length, documents: found, keyMasked: maskSecret(key) });
 }
 if (mode === 'delete') return ok({ deleted: true, id: template(p.docId, scope).trim(), keyMasked: maskSecret(key) });
 if (data && data.fields) {
 return ok({ id: String(data.name || '').split('/').pop(), fields: fromFields(data.fields),
 updateTime: data.updateTime || null, statement: mode, keyMasked: maskSecret(key) });
 }
 return ok({ done: true, statement: mode, keyMasked: maskSecret(key) });
 }
};

export default node;
