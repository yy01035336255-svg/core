/* الأتمتة — تكامل Elasticsearch: فهرسة / بحث / قراءة / حذف
 بيانات الدخول من ctx.secrets وعمرها ما تظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

function esHint(status, body) {
 var type = (body && body.error && body.error.type) || '';
 var reason = (body && body.error && body.error.reason) || '';
 var map = {
 index_not_found_exception: 'الفهرس مش موجود — اعمله الأول أو غيّر الاسم.',
 security_exception: 'بيانات الدخول مرفوضة أو مش معاها صلاحية على الفهرس.',
 mapper_parsing_exception: 'شكل الحقل مش مطابق لمخطط الفهرس (mapping).',
 document_missing_exception: 'المستند مش موجود — راجع المعرّف.',
 illegal_argument_exception: 'بيانات الطلب غير صحيحة — راجع الاستعلام.'
 };
 if (map[type]) return map[type];
 if (status === 401) return 'بيانات دخول Elasticsearch غلط — راجع المستخدم وكلمة السر أو الـ API key.';
 if (status === 403) return 'المستخدم مش معاه صلاحية على العملية دي.';
 if (status === 404) return 'الفهرس أو المستند مش موجود — راجع الأسماء.';
 if (status === 429) return 'ضغط عالي على الكلاستر — استنى شوية.';
 return reason ? ('Elasticsearch: ' + String(reason).slice(0, 240)) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لـ Elasticsearch من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

function b64(s) {
 try { if (typeof btoa === 'function') return btoa(s); } catch (e) { /* ignore */ }
 try { return btoa(unescape(encodeURIComponent(s))); } catch (e2) { return ''; }
}

var node = {
 id: 'elasticsearch',
 group: 'بيانات',
 name: 'Elasticsearch — بحث',
 icon: '🔎',
 color: '#fec514',
 description: 'يفهرس مستندات ويبحث فيها ويقرأها ويحذفها من Elasticsearch.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'url', label: 'رابط الكلاستر', type: 'text', required: true, default: '',
 placeholder: 'https://my-cluster.es.io:9243' },
 { key: 'authMode', label: 'طريقة الدخول', type: 'select', required: true, default: 'basic',
 options: [{ value: 'basic', label: 'مستخدم وكلمة سر' }, { value: 'apikey', label: 'API key' }] },
 { key: 'userKey', label: 'اسم مفتاح المستخدم', type: 'text', required: false, default: 'elasticUser' },
 { key: 'passKey', label: 'اسم مفتاح كلمة السر', type: 'text', required: false, default: 'elasticPassword' },
 { key: 'apiKeyName', label: 'اسم مفتاح API key', type: 'text', required: false, default: 'elasticApiKey' },
 { key: 'index', label: 'الفهرس (index)', type: 'text', required: true, default: '' },
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'search',
 options: [
 { value: 'search', label: 'بحث' },
 { value: 'index', label: 'فهرسة مستند' },
 { value: 'get', label: 'قراءة مستند' },
 { value: 'delete', label: 'حذف مستند' },
 { value: 'count', label: 'عدّ المستندات' }
 ] },
 { key: 'docId', label: 'معرّف المستند', type: 'text', required: false, default: '',
 showIf: { field: 'mode', in: ['index', 'get', 'delete'] }, help: 'سيبه فاضي لو عايز Elasticsearch يولّد المعرّف.' },
 { key: 'document', label: 'المستند', type: 'code', required: true, default: '{}', showIf: { field: 'mode', equals: 'index' } },
 { key: 'query', label: 'الاستعلام', type: 'code', required: false, default: '{"query":{"match_all":{}}}',
 showIf: { field: 'mode', equals: 'search' }, help: 'JSON بصيغة Elasticsearch DSL.' },
 { key: 'size', label: 'أقصى عدد نتائج', type: 'number', required: false, default: 10, showIf: { field: 'mode', equals: 'search' } },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 25000 }
 ],

 subtitle: function (p) {
 if (!p) return 'Elasticsearch';
 return (p.mode || '') + ' · ' + (p.index || '');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var base = template(p.url, scope).trim().replace(/\/+$/, '');
 if (!/^https?:\/\//i.test(base)) return fail('رابط الكلاستر غلط — لازم يبدأ بـ https://');

 var headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
 if (p.authMode === 'apikey') {
 var ak = secrets[p.apiKeyName || 'elasticApiKey'] || '';
 if (!ak) return fail('API key بتاع Elasticsearch مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + (p.apiKeyName || 'elasticApiKey') + ')');
 headers.Authorization = 'ApiKey ' + ak;
 } else {
 var u = secrets[p.userKey || 'elasticUser'] || '';
 var pw = secrets[p.passKey || 'elasticPassword'] || '';
 if (!u || !pw) return fail('بيانات دخول Elasticsearch ناقصة — ضيف المستخدم وكلمة السر من إعدادات المنصة (اسم المفتاح: ' + (p.userKey || 'elasticUser') + ' و ' + (p.passKey || 'elasticPassword') + ')');
 headers.Authorization = 'Basic ' + b64(u + ':' + pw);
 }

 var index = template(p.index, scope).trim();
 if (!/^[a-z0-9_\-\*\.]+$/i.test(index)) return fail('اسم الفهرس غير صالح');
 var mode = p.mode || 'search';
 var url = base + '/' + encodeURIComponent(index);
 var method = 'GET';
 var body;

 if (mode === 'search') {
 url += '/_search';
 method = 'POST';
 var q = parseJson(template(p.query, scope) || '{"query":{"match_all":{}}}');
 if (!q.ok) return fail('الاستعلام لازم يكون JSON صالح: ' + q.error);
 var payload = q.value && typeof q.value === 'object' ? q.value : {};
 payload.size = Math.min(Math.max(Number(p.size) || 10, 1), 200);
 body = JSON.stringify(payload);
 } else if (mode === 'index') {
 var doc = parseJson(template(p.document, scope) || '{}');
 if (!doc.ok) return fail('المستند لازم يكون JSON صالح: ' + doc.error);
 var id = template(p.docId, scope).trim();
 url += '/_doc' + (id ? '/' + encodeURIComponent(id) : '');
 method = id ? 'PUT' : 'POST';
 body = JSON.stringify(doc.value || {});
 } else if (mode === 'get' || mode === 'delete') {
 var id2 = template(p.docId, scope).trim();
 if (!id2) return fail('معرّف المستند مطلوب');
 url += '/_doc/' + encodeURIComponent(id2);
 if (mode === 'delete') method = 'DELETE';
 } else if (mode === 'count') {
 url += '/_count';
 } else return fail('عملية غير معروفة: ' + mode);

 var res = await httpCall(ctx, { url: url, method: method, headers: headers, body: body, timeoutMs: Number(p.timeoutMs) || 25000 });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('Elasticsearch رفض الطلب: ' + (esHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 if (mode === 'search') {
 var hits = (data && data.hits) || {};
 var list = (hits.hits || []).map(function (h) {
 return { id: h._id, score: h._score != null ? h._score : null, source: h._source || null };
 });
 return ok({ total: (hits.total && (hits.total.value != null ? hits.total.value : hits.total)) || list.length,
 count: list.length, hits: list, took: data.took != null ? data.took : null });
 }
 if (mode === 'index') {
 return ok({ id: data._id || null, index: data._index || index, result: data.result || null,
 version: (data._version != null ? data._version : null) });
 }
 if (mode === 'get') return ok({ id: data._id || null, index: data._index || index, found: !!data.found, source: data._source || null });
 if (mode === 'delete') return ok({ id: template(p.docId, scope).trim(), result: data.result || null });
 return ok({ index: index, count: data.count != null ? data.count : null });
 }
};

export default node;
