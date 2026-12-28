/* الأتمتة — تكامل MongoDB عبر Atlas Data API
 المفتاح من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

function mongoHint(status, body) {
 var msg = (body && (body.error || body.message || body.detail)) || '';
 if (typeof msg === 'object') { try { msg = msg.message || JSON.stringify(msg); } catch (e) { msg = ''; } }
 if (status === 401 || status === 403) return 'مفتاح Atlas غلط أو مش مفعّل للـ Data API — راجع الإعدادات.';
 if (status === 404) return 'الرابط أو الإجراء مش موجود — راجع رابط الـ Data API.';
 if (status === 429) return 'طلبات كتير على Atlas — استنى شوية.';
 return msg ? ('MongoDB: ' + String(msg).slice(0, 240)) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لـ Atlas من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

function parseJsonField(raw, label) {
 var t = String(raw == null ? '' : raw).trim();
 if (!t) return { value: {} };
 var r = parseJson(t);
 if (!r.ok) return { error: label + ' لازم يكون JSON صالح: ' + r.error };
 return { value: r.value };
}

var node = {
 id: 'mongodb',
 group: 'بيانات',
 name: 'MongoDB — مستندات Atlas',
 icon: '🍃',
 color: '#13aa52',
 description: 'يقرأ ويضيف ويحدّث ويحذف مستندات في MongoDB Atlas عن طريق Data API.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'endpoint', label: 'رابط الـ Data API', type: 'text', required: true, default: '',
 placeholder: 'https://data.mongodb-api.com/app/<app-id>/endpoint/data/v1' },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'mongoApiKey' },
 { key: 'dataSource', label: 'اسم الكلاستر', type: 'text', required: true, default: 'Cluster0' },
 { key: 'database', label: 'قاعدة البيانات', type: 'text', required: true, default: '' },
 { key: 'collection', label: 'المجموعة (collection)', type: 'text', required: true, default: '' },
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'find',
 options: [
 { value: 'find', label: 'قراءة مستندات' },
 { value: 'findOne', label: 'مستند واحد' },
 { value: 'insertOne', label: 'إضافة مستند' },
 { value: 'insertMany', label: 'إضافة مجموعة مستندات' },
 { value: 'updateOne', label: 'تحديث مستند' },
 { value: 'deleteOne', label: 'حذف مستند' },
 { value: 'aggregate', label: 'تجميع (aggregate)' }
 ] },
 { key: 'filter', label: 'الفلتر', type: 'code', required: false, default: '{}', help: 'JSON — مثال: {"status":"paid"}' },
 { key: 'document', label: 'المستند', type: 'code', required: false, default: '{}', showIf: { field: 'mode', in: ['insertOne', 'insertMany'] } },
 { key: 'update', label: 'التحديث', type: 'code', required: false, default: '{"$set":{}}', showIf: { field: 'mode', equals: 'updateOne' } },
 { key: 'pipeline', label: 'خط التجميع', type: 'code', required: false, default: '[{"$match":{}}]', showIf: { field: 'mode', equals: 'aggregate' } },
 { key: 'limit', label: 'أقصى عدد مستندات', type: 'number', required: false, default: 20, showIf: { field: 'mode', equals: 'find' } },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
 ],

 subtitle: function (p) {
 if (!p) return 'MongoDB';
 return String(p.mode || '') + ' · ' + (p.collection || '');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'mongoApiKey';
 var key = secrets[keyName] || '';
 if (!key) return fail('مفتاح MongoDB مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
 var endpoint = template(p.endpoint, scope).trim().replace(/\/+$/, '');
 if (!/^https?:\/\//i.test(endpoint)) return fail('رابط الـ Data API غلط — لازم يبدأ بـ https://');
 var db = template(p.database, scope).trim();
 var coll = template(p.collection, scope).trim();
 if (!db) return fail('قاعدة البيانات مطلوبة');
 if (!coll) return fail('اسم المجموعة (collection) مطلوب');

 var mode = p.mode || 'find';
 var body = { dataSource: template(p.dataSource, scope).trim() || 'Cluster0', database: db, collection: coll };
 var flt = parseJsonField(template(p.filter, scope), 'الفلتر');
 if (flt.error) return fail(flt.error);

 if (mode === 'find') { body.filter = flt.value; body.limit = Math.min(Math.max(Number(p.limit) || 20, 1), 500); }
 else if (mode === 'findOne') body.filter = flt.value;
 else if (mode === 'insertOne') {
 var doc = parseJsonField(template(p.document, scope), 'المستند');
 if (doc.error) return fail(doc.error);
 body.document = doc.value;
 } else if (mode === 'insertMany') {
 var docs = parseJsonField(template(p.document, scope), 'المستندات');
 if (docs.error) return fail(docs.error);
 if (!Array.isArray(docs.value)) return fail('إضافة مجموعة مستندات محتاجة مصفوفة JSON');
 body.documents = docs.value;
 } else if (mode === 'updateOne') {
 var upd = parseJsonField(template(p.update, scope), 'التحديث');
 if (upd.error) return fail(upd.error);
 if (!Object.keys(flt.value || {}).length) return fail('التحديث بدون فلتر مرفوض — حدد المستند المطلوب');
 body.filter = flt.value;
 body.update = upd.value;
 } else if (mode === 'deleteOne') {
 if (!Object.keys(flt.value || {}).length) return fail('الحذف بدون فلتر مرفوض — حدد المستند المطلوب');
 body.filter = flt.value;
 } else if (mode === 'aggregate') {
 var pipe = parseJsonField(template(p.pipeline, scope), 'خط التجميع');
 if (pipe.error) return fail(pipe.error);
 if (!Array.isArray(pipe.value)) return fail('خط التجميع لازم يكون مصفوفة JSON');
 body.pipeline = pipe.value;
 } else return fail('عملية غير معروفة: ' + mode);

 var res = await httpCall(ctx, { url: endpoint + '/action/' + mode, method: 'POST', timeoutMs: Number(p.timeoutMs) || 30000,
 headers: { 'api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('MongoDB رفض الطلب: ' + (mongoHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 if (mode === 'find' || mode === 'findOne') {
 var docs2 = data.documents || (data.document ? [data.document] : []);
 return ok({ count: docs2.length, documents: docs2, keyMasked: maskSecret(key) });
 }
 if (mode === 'insertOne') return ok({ insertedId: data.insertedId || null, inserted: 1, keyMasked: maskSecret(key) });
 if (mode === 'insertMany') return ok({ insertedIds: data.insertedIds || [], inserted: (data.insertedIds || []).length, keyMasked: maskSecret(key) });
 if (mode === 'updateOne') return ok({ matched: data.matchedCount != null ? data.matchedCount : null,
 modified: data.modifiedCount != null ? data.modifiedCount : null, keyMasked: maskSecret(key) });
 if (mode === 'deleteOne') return ok({ deleted: data.deletedCount != null ? data.deletedCount : null, keyMasked: maskSecret(key) });
 return ok({ count: (data.documents || []).length, documents: data.documents || [], keyMasked: maskSecret(key) });
 }
};

export default node;
